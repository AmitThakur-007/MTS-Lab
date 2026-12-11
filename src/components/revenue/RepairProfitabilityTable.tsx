import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Download,
  CreditCard,
  ExternalLink,
  RefreshCw,
  Layers,
  FileSpreadsheet,
  X
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { api } from '@/services/api';
import { formatNPR } from '@/lib/format';
import { DEVICE_BRANDS, formatDeviceName, normalizeDeviceBrand } from '@/lib/device';
import { normalizeRole } from '@/lib/roles';
import { exportToCSV, generateRepairProfitabilityReport } from '@/services/reportService';
import { RecordPaymentModal } from './RecordPaymentModal';
import { toast } from 'sonner';
import { Pagination } from '@/components/common/Pagination';
import { RevenueLedgerTableSkeleton } from '@/components/common/SkeletonLoaders';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { clampPage } from '@/lib/pagination';

const PAYMENT_RECORD_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMIN',
]);

interface RepairProfitabilityTableProps {
  timeframe: string;
  startDate?: string;
  endDate?: string;
  reportingMonth?: string;
  onDataChanged?: () => void;
  userRole?: string;
}

export const RepairProfitabilityTable: React.FC<RepairProfitabilityTableProps> = ({
  timeframe,
  startDate,
  endDate,
  reportingMonth,
  onDataChanged,
  userRole,
}) => {
  const navigate = useNavigate();
  const { isCollapsed } = useDashboardSidebar();
  const [repairs, setRepairs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [brandFilter, setBrandFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [sliceSummary, setSliceSummary] = useState<any>({
    totalFilteredRevenue: 0,
    totalFilteredProfit: 0,
    totalFilteredReceivables: 0,
  });
  const fetchSeqRef = useRef(0);

  // Modal State for Recording Payment
  const [selectedRepairForPayment, setSelectedRepairForPayment] = useState<any | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  const canRecordPayment = Boolean(userRole) && PAYMENT_RECORD_ROLES.has(normalizeRole(userRole));

  const fetchRepairs = async () => {
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      setLoadError(null);
      const params: any = {
        page,
        limit: 15,
        search,
        timeframe,
        startDate,
        endDate,
        reportingMonth,
        paymentStatus: paymentStatusFilter,
        status: statusFilter,
        brand: brandFilter,
        sortBy,
        sortOrder,
      };

      const res: any = await api.get('/revenue/repairs', { params });
      if (seq !== fetchSeqRef.current) return;
      if (res?.success) {
        const nextTotal = res.pagination?.totalCount || 0;
        const nextServerPage = res.pagination?.page;
        setRepairs(res.repairs || []);
        setTotalCount(nextTotal);
        setSliceSummary(res.sliceSummary || {});
        if (typeof nextServerPage === 'number' && nextServerPage >= 1 && nextServerPage !== page) {
          setPage(nextServerPage);
        }
        setHasLoaded(true);
      } else {
        throw new Error(res?.error || 'Failed to load repair profitability ledger');
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      console.error('[FETCH REPAIR PROFITABILITY ERROR]', err);
      const msg = err?.response?.data?.error || err?.message || 'Failed to load repair profitability ledger';
      setLoadError(msg);
      if (hasLoaded) toast.error(msg);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchRepairs();
  }, [page, search, paymentStatusFilter, statusFilter, brandFilter, sortBy, sortOrder, timeframe, startDate, endDate, reportingMonth]);

  const handleExportCSV = () => {
    if (repairs.length === 0) {
      return toast.error('No repairs to export');
    }

    const headers = [
      'Job Number',
      'Customer Name',
      'Customer Phone',
      'Device Brand',
      'Device Model',
      'Service Category',
      'Repair Status',
      'Quoted Cost (NPR)',
      'Advance Paid (NPR)',
      'Total Paid (NPR)',
      'Balance Due (NPR)',
      'Parts Cost (NPR)',
      'Damage Loss (NPR)',
      'Gross Profit (NPR)',
      'Profit Margin (%)',
      'Payment Status',
      'Technician',
      'Date',
    ];

    const rows = repairs.map((r) => [
      r.repairNumber,
      r.customerName,
      r.customerPhone,
      normalizeDeviceBrand(r.deviceBrand) || r.deviceBrand,
      r.deviceModel,
      r.category,
      r.status,
      r.estimatedCost,
      r.advancePaid,
      r.totalPaid,
      r.balanceDue,
      r.partsCost,
      r.damageCost,
      r.grossProfit,
      r.profitMargin,
      r.paymentStatus,
      r.technicianName,
      r.nepalDate,
    ]);

    exportToCSV(`MTS_LAB_REPAIR_PROFITABILITY_${timeframe}`, headers, rows);
    toast.success('CSV Export downloaded successfully');
  };

  const handleExportPDF = async () => {
    if (repairs.length === 0) {
      return toast.error('No repairs to export');
    }
    try {
      await generateRepairProfitabilityReport(repairs, `Repair Profitability Ledger (${timeframe})`);
      toast.success('PDF Ledger generated');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to generate PDF ledger');
    }
  };

  const isInitialLoading = loading && !hasLoaded;
  const isBackgroundRefreshing = loading && hasLoaded;
  const edgePad = isCollapsed ? 'px-2 2xl:px-3' : 'px-1.5 2xl:px-2.5';
  const numPad = isCollapsed ? 'px-1.5 2xl:px-2.5' : 'px-1 2xl:px-2';
  const badgePad = isCollapsed ? 'px-1 2xl:px-2' : 'px-0.5 2xl:px-1.5';

  return (
    <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
      <CardHeader className="p-4 sm:p-5 pb-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 min-w-0">
          <div className="min-w-0 flex-1">
            <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2 min-w-0">
              <Layers className="w-4 h-4 text-slate-900 dark:text-indigo-400 shrink-0" />
              <span className="break-words">Repair-Level Profitability &amp; Billing Ledger</span>
              {isBackgroundRefreshing && (
                <RefreshCw
                  className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 animate-spin motion-reduce:animate-none shrink-0"
                  aria-label="Refreshing ledger data"
                />
              )}
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5 break-words">
              Granular breakdown of quoted charges, customer collections, parts cost, damage deduction, and net ticket margins.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportCSV}
              className="rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold h-9 px-3 gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Export CSV</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportPDF}
              className="rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold h-9 px-3 gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <Download className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Export PDF</span>
            </Button>
          </div>
        </div>

        {/* Responsive Filter & Sort Controls Bar */}
        <div className="flex flex-col 2xl:flex-row 2xl:items-center gap-2.5 pt-4 min-w-0">
          <div className="relative w-full 2xl:flex-1 2xl:min-w-[220px] min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none shrink-0" />
            <Input
              aria-label="Search repair profitability ledger"
              placeholder="Search job#, customer, phone, device..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9 pr-8 h-9 text-xs font-medium rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100 w-full min-w-0"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setPage(1);
                }}
                aria-label="Clear ledger search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-4 2xl:flex 2xl:items-center gap-2 min-w-0">
            <div className="min-w-0 2xl:w-[144px]">
              <Select
                value={paymentStatusFilter}
                onValueChange={(val) => {
                  setPaymentStatusFilter(val);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter by payment status" className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue placeholder="Payment Status" />
                </SelectTrigger>
                <SelectContent className="rounded-xl shadow-xl">
                  <SelectItem value="ALL" className="text-xs font-bold">All Payments</SelectItem>
                  <SelectItem value="PAID" className="text-xs font-bold text-emerald-700 dark:text-emerald-400">Fully Paid</SelectItem>
                  <SelectItem value="PARTIAL" className="text-xs font-bold text-amber-700 dark:text-amber-400">Partial Payment</SelectItem>
                  <SelectItem value="UNPAID" className="text-xs font-bold text-rose-700 dark:text-rose-400">Unpaid Due</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="min-w-0 2xl:w-[144px]">
              <Select
                value={statusFilter}
                onValueChange={(val) => {
                  setStatusFilter(val);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter by repair status" className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue placeholder="Repair Status" />
                </SelectTrigger>
                <SelectContent className="rounded-xl shadow-xl">
                  <SelectItem value="ALL" className="text-xs font-bold">All Statuses</SelectItem>
                  <SelectItem value="DELIVERED" className="text-xs font-bold">Delivered</SelectItem>
                  <SelectItem value="READY_FOR_PICKUP" className="text-xs font-bold">Ready for Pickup</SelectItem>
                  <SelectItem value="IN_PROCESS" className="text-xs font-bold">In Process</SelectItem>
                  <SelectItem value="RECEIVED" className="text-xs font-bold">Received</SelectItem>
                  <SelectItem value="CANNOT_REPAIR" className="text-xs font-bold">Cannot Repair</SelectItem>
                  <SelectItem value="CANCELLED" className="text-xs font-bold">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="min-w-0 2xl:w-[144px]">
              <Select
                value={brandFilter}
                onValueChange={(val) => {
                  setBrandFilter(val);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Filter by device brand" className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue placeholder="Brand" />
                </SelectTrigger>
                <SelectContent className="rounded-xl shadow-xl max-h-72">
                  <SelectItem value="ALL" className="text-xs font-bold">All Brands</SelectItem>
                  {DEVICE_BRANDS.map((brand) => (
                    <SelectItem key={brand.value} value={brand.value} className="text-xs font-bold">
                      {brand.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="min-w-0 2xl:w-[158px]">
              <Select
                value={sortBy}
                onValueChange={(val) => {
                  setSortBy(val);
                  setPage(1);
                }}
              >
                <SelectTrigger aria-label="Sort ledger records" className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue placeholder="Sort By" />
                </SelectTrigger>
                <SelectContent className="rounded-xl shadow-xl">
                  <SelectItem value="createdAt" className="text-xs font-bold">Sort: Date</SelectItem>
                  <SelectItem value="totalPaid" className="text-xs font-bold">Sort: Revenue Paid</SelectItem>
                  <SelectItem value="estimatedCost" className="text-xs font-bold">Sort: Quoted Amount</SelectItem>
                  <SelectItem value="balanceDue" className="text-xs font-bold">Sort: Balance Due</SelectItem>
                  <SelectItem value="grossProfit" className="text-xs font-bold">Sort: Profit Margin</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0 min-w-0">
        {isInitialLoading ? (
          <RevenueLedgerTableSkeleton rows={8} isCollapsed={isCollapsed} />
        ) : loadError && !hasLoaded ? (
          <div className="p-6 text-center space-y-3">
            <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{loadError}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={fetchRepairs}
              className="rounded-xl text-xs font-bold h-8 px-3 cursor-pointer"
            >
              Retry
            </Button>
          </div>
        ) : repairs.length === 0 ? (
          <div className="py-12 px-4 text-center text-slate-400 dark:text-slate-500 text-xs">
            No repair tickets match the selected filters.
          </div>
        ) : (
          <div
            aria-busy={isBackgroundRefreshing}
            className={`min-w-0 transition-opacity duration-150 ${isBackgroundRefreshing ? 'opacity-65' : 'opacity-100'}`}
          >
            {/* Tablet & Mobile Stacked Cards (< xl / 1280px) */}
            <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 min-w-0">
              {repairs.map((r) => {
                const isFullyPaid = r.paymentStatus === 'PAID';
                const isPartial = r.paymentStatus === 'PARTIAL';
                const isProfitable = r.grossProfit >= 0;
                const deviceFullName = formatDeviceName(r.deviceBrand, r.deviceModel).fullName;

                return (
                  <div
                    key={r.id}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5 text-xs min-w-0 flex flex-col justify-between shadow-2xs"
                  >
                    <div className="space-y-2.5 min-w-0">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <div className="font-mono font-black text-slate-900 dark:text-white break-all">
                            #{r.repairNumber}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold">
                            {r.nepalDate}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge
                            variant="outline"
                            className={`h-auto min-h-5 text-[10px] font-black px-2 py-0.5 whitespace-nowrap ${
                              r.profitMargin >= 50
                                ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                : r.profitMargin > 0
                                ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                                : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                            }`}
                          >
                            {r.profitMargin}%
                          </Badge>
                          <Badge
                            className={`h-auto min-h-5 text-[10px] font-extrabold uppercase px-2 py-0.5 border-none shadow-none whitespace-nowrap ${
                              isFullyPaid
                                ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                                : isPartial
                                ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                                : 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300'
                            }`}
                          >
                            {r.paymentStatus}
                          </Badge>
                        </div>
                      </div>

                      <div className="min-w-0">
                        <div className="font-extrabold text-slate-900 dark:text-white break-words">
                          {r.customerName}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                          {deviceFullName} · {r.category}
                        </div>
                      </div>

                      {/* Complete 6-metric 2-column financial summary */}
                      <div className="grid grid-cols-2 gap-x-3 gap-y-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 font-mono text-[11px] min-w-0">
                        <div className="min-w-0">
                          <span className="text-[10px] font-sans font-semibold text-slate-500 dark:text-slate-400 block">
                            Quoted Bill
                          </span>
                          <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums whitespace-nowrap">
                            {formatNPR(r.estimatedCost)}
                          </span>
                        </div>
                        <div className="text-right min-w-0">
                          <span className="text-[10px] font-sans font-semibold text-slate-500 dark:text-slate-400 block">
                            Collected
                          </span>
                          <span className="font-black text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                            {formatNPR(r.totalPaid)}
                          </span>
                          {r.advancePaid > 0 && r.advancePaid < r.totalPaid && (
                            <span className="text-[9px] text-slate-400 dark:text-slate-500 font-normal block tabular-nums whitespace-nowrap">
                              Adv: {formatNPR(r.advancePaid)}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] font-sans font-semibold text-slate-500 dark:text-slate-400 block">
                            Balance Due
                          </span>
                          <span
                            className={`tabular-nums whitespace-nowrap ${
                              r.balanceDue > 0
                                ? 'text-amber-600 dark:text-amber-400 font-bold'
                                : 'text-slate-500 dark:text-slate-400 font-medium'
                            }`}
                          >
                            {formatNPR(r.balanceDue)}
                          </span>
                        </div>
                        <div className="text-right min-w-0">
                          <span className="text-[10px] font-sans font-semibold text-slate-500 dark:text-slate-400 block">
                            Parts Cost
                          </span>
                          <span className="font-semibold text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                            {formatNPR(r.partsCost)}
                          </span>
                          {r.damageCost > 0 && (
                            <span className="text-[9px] text-rose-500 dark:text-rose-400 font-semibold block tabular-nums whitespace-nowrap">
                              +Dmg: {formatNPR(r.damageCost)}
                            </span>
                          )}
                        </div>
                        <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 min-w-0">
                          <span className="text-[10px] font-sans font-semibold text-slate-500 dark:text-slate-400 block">
                            Gross Profit
                          </span>
                          <span
                            className={`tabular-nums whitespace-nowrap ${
                              isProfitable
                                ? 'font-black text-emerald-700 dark:text-emerald-400'
                                : 'font-black text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {formatNPR(r.grossProfit)}
                          </span>
                        </div>
                        <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-700/70 text-right min-w-0">
                          <span className="text-[10px] font-sans font-semibold text-slate-500 dark:text-slate-400 block">
                            Margin
                          </span>
                          <span
                            className={`font-black tabular-nums whitespace-nowrap ${
                              r.profitMargin >= 50
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : r.profitMargin > 0
                                ? 'text-blue-700 dark:text-blue-400'
                                : 'text-rose-600 dark:text-rose-400'
                            }`}
                          >
                            {r.profitMargin}%
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                      {r.balanceDue > 0 && canRecordPayment && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedRepairForPayment(r);
                            setIsPaymentModalOpen(true);
                          }}
                          className="h-9 px-2.5 text-[11px] font-bold rounded-lg border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5 mr-1 shrink-0" />
                          Record Payment
                        </Button>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => navigate(`/dashboard/repairs/${r.id}`)}
                        aria-label={`Open repair #${r.repairNumber}`}
                        className="h-9 px-2.5 text-[11px] font-bold rounded-lg border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 mr-1 shrink-0" />
                        View Ticket
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop 10-Column Fixed Table (>= xl / 1280px) */}
            <TooltipProvider>
              <div className="hidden xl:block mts-table-scroll min-w-0 w-full">
                <table className="w-full min-w-0 xl:min-w-0 xl:table-fixed text-left border-collapse">
                  <colgroup>
                    <col className="w-[11.5%]" />
                    <col className="w-[16%]" />
                    <col className="w-[9.5%]" />
                    <col className="w-[9.5%]" />
                    <col className="w-[9%]" />
                    <col className="w-[9%]" />
                    <col className="w-[9.5%]" />
                    <col className="w-[6.5%]" />
                    <col className="w-[9%]" />
                    <col className="w-[10.5%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 text-[9.5px] xl:text-[10px] font-black uppercase tracking-wide text-slate-500 dark:text-slate-400">
                      <th className={`${edgePad} py-3 leading-tight`}>Job / Date</th>
                      <th className={`${edgePad} py-3 leading-tight`}>Customer &amp; Device</th>
                      <th className={`${numPad} py-3 text-right leading-tight`}>Quoted Bill</th>
                      <th className={`${numPad} py-3 text-right leading-tight whitespace-nowrap`}>Collected</th>
                      <th className={`${numPad} py-3 text-right leading-tight`}>Balance Due</th>
                      <th className={`${numPad} py-3 text-right leading-tight`}>Parts Cost</th>
                      <th className={`${numPad} py-3 text-right leading-tight`}>Gross Profit</th>
                      <th className={`${badgePad} py-3 text-center leading-tight whitespace-nowrap`}>Margin</th>
                      <th className={`${badgePad} py-3 text-center leading-tight whitespace-nowrap`}>Payment</th>
                      <th className={`${edgePad} py-3 text-right leading-tight whitespace-nowrap`}>Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[11px] xl:text-xs font-medium text-slate-700 dark:text-slate-300">
                    {repairs.map((r) => {
                      const isFullyPaid = r.paymentStatus === 'PAID';
                      const isPartial = r.paymentStatus === 'PARTIAL';
                      const isProfitable = r.grossProfit >= 0;
                      const deviceFullName = formatDeviceName(r.deviceBrand, r.deviceModel).fullName;

                      return (
                        <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                          {/* 1. Job ID & Date */}
                          <td className={`${edgePad} py-3 align-middle min-w-0`}>
                            <Tooltip content={r.repairNumber} side="top">
                              <div className="font-mono font-black text-slate-900 dark:text-white leading-tight truncate">
                                {r.repairNumber}
                              </div>
                            </Tooltip>
                            <div className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold leading-tight mt-0.5 truncate">
                              {r.nepalDate}
                            </div>
                          </td>

                          {/* 2. Customer & Device */}
                          <td className={`${edgePad} py-3 align-middle min-w-0`}>
                            <Tooltip content={r.customerName} side="top">
                              <div className="font-extrabold text-slate-900 dark:text-white truncate leading-snug">
                                {r.customerName}
                              </div>
                            </Tooltip>
                            <Tooltip content={deviceFullName} side="top">
                              <div className="text-[10.5px] xl:text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate leading-snug">
                                {deviceFullName}
                              </div>
                            </Tooltip>
                            <Tooltip content={r.category} side="top">
                              <div className="text-[9.5px] xl:text-[10px] text-slate-400 dark:text-slate-500 truncate leading-tight">
                                {r.category}
                              </div>
                            </Tooltip>
                          </td>

                          {/* 3. Quoted Bill */}
                          <td className={`${numPad} py-3 align-middle text-right font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap tabular-nums`}>
                            <Tooltip content={formatNPR(r.estimatedCost)} side="top">
                              <span>{formatNPR(r.estimatedCost)}</span>
                            </Tooltip>
                          </td>

                          {/* 4. Collected / Total Paid */}
                          <td className={`${numPad} py-3 align-middle text-right font-mono font-black text-emerald-700 dark:text-emerald-400 whitespace-nowrap tabular-nums`}>
                            <Tooltip content={formatNPR(r.totalPaid)} side="top">
                              <div>
                                <div>{formatNPR(r.totalPaid)}</div>
                                {r.advancePaid > 0 && r.advancePaid < r.totalPaid && (
                                  <div className="text-[9px] text-slate-400 dark:text-slate-500 font-normal leading-tight">
                                    Adv: {formatNPR(r.advancePaid)}
                                  </div>
                                )}
                              </div>
                            </Tooltip>
                          </td>

                          {/* 5. Balance Due */}
                          <td className={`${numPad} py-3 align-middle text-right font-mono font-bold whitespace-nowrap tabular-nums`}>
                            <Tooltip content={formatNPR(r.balanceDue)} side="top">
                              {r.balanceDue > 0 ? (
                                <span className="text-amber-600 dark:text-amber-400">{formatNPR(r.balanceDue)}</span>
                              ) : (
                                <span className="text-slate-400 dark:text-slate-500 font-medium">{formatNPR(0)}</span>
                              )}
                            </Tooltip>
                          </td>

                          {/* 6. Parts Cost */}
                          <td className={`${numPad} py-3 align-middle text-right font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums`}>
                            <Tooltip content={formatNPR(r.partsCost)} side="top">
                              <div>
                                <div>{formatNPR(r.partsCost)}</div>
                                {r.damageCost > 0 && (
                                  <div className="text-[9px] text-rose-500 dark:text-rose-400 font-semibold leading-tight">
                                    +Dmg: {formatNPR(r.damageCost)}
                                  </div>
                                )}
                              </div>
                            </Tooltip>
                          </td>

                          {/* 7. Gross Profit */}
                          <td className={`${numPad} py-3 align-middle text-right font-mono font-black whitespace-nowrap tabular-nums`}>
                            <Tooltip content={formatNPR(r.grossProfit)} side="top">
                              <span className={isProfitable ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                                {formatNPR(r.grossProfit)}
                              </span>
                            </Tooltip>
                          </td>

                          {/* 8. Margin % */}
                          <td className={`${badgePad} py-3 align-middle text-center whitespace-nowrap`}>
                            <Badge
                              variant="outline"
                              className={`h-auto min-h-5 text-[9.5px] xl:text-[10px] font-black px-1.5 xl:px-2 py-0.5 tabular-nums whitespace-nowrap ${
                                r.profitMargin >= 50
                                  ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                  : r.profitMargin > 0
                                  ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800'
                                  : 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                              }`}
                            >
                              {r.profitMargin}%
                            </Badge>
                          </td>

                          {/* 9. Payment Status Badge */}
                          <td className={`${badgePad} py-3 align-middle text-center whitespace-nowrap`}>
                            <Badge
                              className={`h-auto min-h-5 text-[9.5px] xl:text-[10px] font-extrabold uppercase px-1.5 xl:px-2 py-0.5 border-none shadow-none whitespace-nowrap ${
                                isFullyPaid
                                  ? 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300'
                                  : isPartial
                                  ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                                  : 'bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300'
                              }`}
                            >
                              {r.paymentStatus}
                            </Badge>
                          </td>

                          {/* 10. Actions */}
                          <td className={`${numPad} py-3 align-middle text-right whitespace-nowrap`}>
                            <div className="flex items-center justify-end gap-1">
                              {r.balanceDue > 0 && canRecordPayment && (
                                <Tooltip>
                                  <TooltipTrigger
                                    render={
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => {
                                          setSelectedRepairForPayment(r);
                                          setIsPaymentModalOpen(true);
                                        }}
                                        aria-label={`Record payment for #${r.repairNumber}`}
                                        className="h-7 px-1.5 xl:px-2 text-[10px] xl:text-[11px] font-bold rounded-lg border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer shrink-0 gap-0.5 xl:gap-1"
                                      >
                                        <CreditCard className="w-3 h-3 shrink-0" />
                                        <span>Pay</span>
                                      </Button>
                                    }
                                  />
                                  <TooltipContent side="top">
                                    Record payment for #{r.repairNumber}
                                  </TooltipContent>
                                </Tooltip>
                              )}
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => navigate(`/dashboard/repairs/${r.id}`)}
                                      aria-label={`View repair #${r.repairNumber}`}
                                      className="h-7 w-7 p-0 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                                    </Button>
                                  }
                                />
                                <TooltipContent side="top">
                                  View ticket #{r.repairNumber}
                                </TooltipContent>
                              </Tooltip>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </TooltipProvider>
          </div>
        )}

        {/* Pagination & Filter Statistics Footer */}
        {!isInitialLoading && sliceSummary && totalCount > 0 && (
          <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-medium">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Filtered Slice Summary:</span>
            <span className="inline-flex flex-wrap items-center gap-3">
              <span>Revenue: <strong className="text-slate-900 dark:text-white font-mono tabular-nums">{formatNPR(sliceSummary.totalFilteredRevenue || 0)}</strong></span>
              <span>Profit: <strong className="text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">{formatNPR(sliceSummary.totalFilteredProfit || 0)}</strong></span>
              <span>Due: <strong className="text-amber-600 dark:text-amber-400 font-mono tabular-nums">{formatNPR(sliceSummary.totalFilteredReceivables || 0)}</strong></span>
            </span>
          </div>
        )}
        {!isInitialLoading && totalCount > 0 && (
          <Pagination
            currentPage={page}
            totalItems={totalCount}
            pageSize={15}
            onPageChange={(p) => setPage(clampPage(p, totalCount, 15))}
            itemLabel="ticket"
            itemsLabel="tickets"
            disabled={loading}
            hideNavigationOnSinglePage
            className="rounded-none border-x-0 border-b-0 border-t border-slate-100 dark:border-slate-800 shadow-none"
          />
        )}
      </CardContent>

      {/* Record Payment Modal */}
      <RecordPaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setSelectedRepairForPayment(null);
        }}
        repair={selectedRepairForPayment}
        onPaymentSuccess={() => {
          fetchRepairs();
          if (onDataChanged) onDataChanged();
        }}
      />
    </Card>
  );
};

export default RepairProfitabilityTable;
