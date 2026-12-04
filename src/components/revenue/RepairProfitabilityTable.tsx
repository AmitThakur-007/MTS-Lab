import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Filter,
  ArrowUpDown,
  Download,
  CreditCard,
  ExternalLink,
  RefreshCw,
  Clock,
  CheckCircle,
  AlertCircle,
  Smartphone,
  Layers,
  FileSpreadsheet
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
import { api } from '@/services/api';
import { formatNPR } from '@/lib/format';
import { exportToCSV, generateRepairProfitabilityReport } from '@/services/reportService';
import { RecordPaymentModal } from './RecordPaymentModal';
import { toast } from 'sonner';
import { Pagination } from '@/components/common/Pagination';
import { TableSkeleton } from '@/components/common/SkeletonLoaders';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { clampPage } from '@/lib/pagination';

interface RepairProfitabilityTableProps {
  timeframe: string;
  startDate?: string;
  endDate?: string;
  onDataChanged?: () => void;
  userRole?: string;
}

export const RepairProfitabilityTable: React.FC<RepairProfitabilityTableProps> = ({
  timeframe,
  startDate,
  endDate,
  onDataChanged,
  userRole,
}) => {
  const navigate = useNavigate();
  const { isCollapsed } = useDashboardSidebar();
  const [repairs, setRepairs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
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

  const fetchRepairs = async () => {
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      const params: any = {
        page,
        limit: 15,
        search,
        timeframe,
        startDate,
        endDate,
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
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      console.error('[FETCH REPAIR PROFITABILITY ERROR]', err);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchRepairs();
  }, [page, search, paymentStatusFilter, statusFilter, brandFilter, sortBy, sortOrder, timeframe, startDate, endDate]);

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
      r.deviceBrand,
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

  const handleExportPDF = () => {
    if (repairs.length === 0) {
      return toast.error('No repairs to export');
    }
    generateRepairProfitabilityReport(repairs, `Repair Profitability Ledger (${timeframe})`);
    toast.success('PDF Ledger generated');
  };

  return (
    <Card className="min-w-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
      <CardHeader className="p-4 sm:p-5 pb-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 min-w-0">
          <div className="min-w-0">
            <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Layers className="w-4 h-4 text-slate-900 dark:text-indigo-400 shrink-0" />
              <span className="truncate">Repair-Level Profitability &amp; Billing Ledger</span>
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
              Granular breakdown of quoted charges, customer collections, parts cost, damage deduction, and net ticket margins.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCSV}
              className="rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold h-9 px-3 gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Export CSV</span>
            </Button>
            <Button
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

        {/* Filter Controls Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2.5 pt-4 min-w-0">
          <div className="relative lg:col-span-2 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 shrink-0" />
            <Input
              placeholder="Search job#, customer, phone, device..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="pl-9 h-9 text-xs font-medium rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
            />
          </div>

          <div className="min-w-0">
            <Select
              value={paymentStatusFilter}
              onValueChange={(val) => {
                setPaymentStatusFilter(val);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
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

          <div className="min-w-0">
            <Select
              value={statusFilter}
              onValueChange={(val) => {
                setStatusFilter(val);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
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

          <div className="min-w-0">
            <Select
              value={brandFilter}
              onValueChange={(val) => {
                setBrandFilter(val);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                <SelectValue placeholder="Brand" />
              </SelectTrigger>
              <SelectContent className="rounded-xl shadow-xl">
                <SelectItem value="ALL" className="text-xs font-bold">All Brands</SelectItem>
                <SelectItem value="Apple" className="text-xs font-bold">Apple</SelectItem>
                <SelectItem value="Samsung" className="text-xs font-bold">Samsung</SelectItem>
                <SelectItem value="Xiaomi" className="text-xs font-bold">Xiaomi / Redmi</SelectItem>
                <SelectItem value="Vivo" className="text-xs font-bold">Vivo</SelectItem>
                <SelectItem value="Oppo" className="text-xs font-bold">Oppo</SelectItem>
                <SelectItem value="OnePlus" className="text-xs font-bold">OnePlus</SelectItem>
                <SelectItem value="Realme" className="text-xs font-bold">Realme</SelectItem>
                <SelectItem value="Other" className="text-xs font-bold">Other Brands</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0">
            <Select
              value={sortBy}
              onValueChange={(val) => {
                setSortBy(val);
                setPage(1);
              }}
            >
              <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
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
      </CardHeader>

      <CardContent className="p-0 min-w-0">
        {loading ? (
          <div className="p-4 sm:p-5">
            <TableSkeleton rows={6} columns={8} />
          </div>
        ) : repairs.length === 0 ? (
          <div className="py-12 text-center text-slate-400 dark:text-slate-500 text-xs">
            No repair tickets match the selected filters.
          </div>
        ) : (
          <>
            {/* Mobile Stacked Cards (< md) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {repairs.map((r) => {
                const isFullyPaid = r.paymentStatus === 'PAID';
                const isPartial = r.paymentStatus === 'PARTIAL';
                const isProfitable = r.grossProfit >= 0;

                return (
                  <div key={r.id} className="p-4 space-y-2.5 text-xs min-w-0">
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <div className="font-mono font-black text-slate-900 dark:text-white">#{r.repairNumber}</div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold">{r.nepalDate}</div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-black px-2 py-0.5 ${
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
                          className={`text-[10px] font-extrabold uppercase px-2 py-0.5 border-none shadow-none ${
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
                      <div className="font-extrabold text-slate-900 dark:text-white break-words">{r.customerName}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                        {r.deviceBrand} {r.deviceModel} · {r.category}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 font-mono text-[11px]">
                      <div>
                        <span className="text-[10px] font-sans text-slate-400 block">Quoted / Collected</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200">{formatNPR(r.estimatedCost)}</span>
                        {' / '}
                        <span className="font-black text-emerald-700 dark:text-emerald-400">{formatNPR(r.totalPaid)}</span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] font-sans text-slate-400 block">Profit / Due</span>
                        <span className={isProfitable ? 'font-black text-emerald-700 dark:text-emerald-400' : 'font-black text-rose-600 dark:text-rose-400'}>
                          {formatNPR(r.grossProfit)}
                        </span>
                        {r.balanceDue > 0 && (
                          <span className="text-amber-600 dark:text-amber-400 font-bold block">Due: {formatNPR(r.balanceDue)}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      {r.balanceDue > 0 && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedRepairForPayment(r);
                            setIsPaymentModalOpen(true);
                          }}
                          className="h-8 px-2.5 text-[11px] font-bold rounded-lg border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5 mr-1 shrink-0" />
                          Record Payment
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => navigate(`/dashboard/repairs/${r.id}`)}
                        aria-label={`Open repair #${r.repairNumber}`}
                        className="h-8 px-2.5 text-[11px] font-bold rounded-lg border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 mr-1 shrink-0" />
                        View Ticket
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block mts-table-scroll">
              <table className={`w-full text-left border-collapse ${isCollapsed ? 'min-w-[820px] lg:min-w-0' : 'min-w-[880px] xl:min-w-0'}`}>
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="px-3 xl:px-4 py-3.5 whitespace-nowrap">Job / Date</th>
                    <th className="px-3 xl:px-4 py-3.5">Customer &amp; Device</th>
                    <th className="px-2.5 xl:px-4 py-3.5 text-right whitespace-nowrap">Quoted Bill</th>
                    <th className="px-2.5 xl:px-4 py-3.5 text-right whitespace-nowrap">Collected</th>
                    <th className="px-2.5 xl:px-4 py-3.5 text-right whitespace-nowrap">Balance Due</th>
                    <th className="px-2.5 xl:px-4 py-3.5 text-right whitespace-nowrap">Parts Cost</th>
                    <th className="px-2.5 xl:px-4 py-3.5 text-right whitespace-nowrap">Gross Profit</th>
                    <th className="px-2.5 xl:px-3 py-3.5 text-center whitespace-nowrap">Margin</th>
                    <th className="px-2.5 xl:px-3 py-3.5 text-center whitespace-nowrap">Payment</th>
                    <th className="px-3 xl:px-4 py-3.5 text-right whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300">
                  {repairs.map((r) => {
                    const isFullyPaid = r.paymentStatus === 'PAID';
                    const isPartial = r.paymentStatus === 'PARTIAL';
                    const isProfitable = r.grossProfit >= 0;

                    return (
                      <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        {/* Job ID & Date */}
                        <td className="px-3 xl:px-4 py-3.5 whitespace-nowrap">
                          <div className="font-mono font-black text-slate-900 dark:text-white">{r.repairNumber}</div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold">{r.nepalDate}</div>
                        </td>

                        {/* Customer & Device */}
                        <td className="px-3 xl:px-4 py-3.5 min-w-0 max-w-[190px]">
                          <div className="font-extrabold text-slate-900 dark:text-white truncate" title={r.customerName}>
                            {r.customerName}
                          </div>
                          <div
                            className="text-[11px] text-slate-500 dark:text-slate-400 font-medium truncate"
                            title={`${r.deviceBrand || ''} ${r.deviceModel || ''}`.trim()}
                          >
                            {r.deviceBrand} {r.deviceModel}
                          </div>
                          <div className="text-[10px] text-slate-400 dark:text-slate-500 truncate" title={r.category}>{r.category}</div>
                        </td>

                        {/* Quoted Cost */}
                        <td className="px-2.5 xl:px-4 py-3.5 text-right font-mono font-bold text-slate-800 dark:text-slate-200 whitespace-nowrap tabular-nums">
                          {formatNPR(r.estimatedCost)}
                        </td>

                        {/* Collected / Total Paid */}
                        <td className="px-2.5 xl:px-4 py-3.5 text-right font-mono font-black text-emerald-700 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                          {formatNPR(r.totalPaid)}
                          {r.advancePaid > 0 && r.advancePaid < r.totalPaid && (
                            <div className="text-[9px] text-slate-400 dark:text-slate-500 font-normal">Adv: {formatNPR(r.advancePaid)}</div>
                          )}
                        </td>

                        {/* Balance Due */}
                        <td className="px-2.5 xl:px-4 py-3.5 text-right font-mono font-bold whitespace-nowrap tabular-nums">
                          {r.balanceDue > 0 ? (
                            <span className="text-amber-600 dark:text-amber-400">{formatNPR(r.balanceDue)}</span>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600 font-normal">0.00</span>
                          )}
                        </td>

                        {/* Parts Cost */}
                        <td className="px-2.5 xl:px-4 py-3.5 text-right font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {formatNPR(r.partsCost)}
                          {r.damageCost > 0 && (
                            <div className="text-[9px] text-rose-500 dark:text-rose-400 font-semibold">+Dmg: {formatNPR(r.damageCost)}</div>
                          )}
                        </td>

                        {/* Gross Profit */}
                        <td className="px-2.5 xl:px-4 py-3.5 text-right font-mono font-black whitespace-nowrap tabular-nums">
                          <span className={isProfitable ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                            {formatNPR(r.grossProfit)}
                          </span>
                        </td>

                        {/* Margin % */}
                        <td className="px-2.5 xl:px-3 py-3.5 text-center whitespace-nowrap">
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-black px-2 py-0.5 ${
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

                        {/* Payment Status Badge */}
                        <td className="px-2.5 xl:px-3 py-3.5 text-center whitespace-nowrap">
                          <Badge
                            className={`text-[10px] font-extrabold uppercase px-2 py-0.5 border-none shadow-none ${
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

                        {/* Actions */}
                        <td className="px-3 xl:px-4 py-3.5 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            {r.balanceDue > 0 && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setSelectedRepairForPayment(r);
                                  setIsPaymentModalOpen(true);
                                }}
                                title={`Record payment for #${r.repairNumber}`}
                                className="h-7 px-2 text-[11px] font-bold rounded-lg border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer shrink-0"
                              >
                                <CreditCard className="w-3 h-3 mr-1 shrink-0" />
                                Pay
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => navigate(`/dashboard/repairs/${r.id}`)}
                              aria-label={`View repair #${r.repairNumber}`}
                              title={`View repair #${r.repairNumber}`}
                              className="h-7 w-7 p-0 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
                            >
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {/* Pagination & Filter Statistics Footer */}
        {sliceSummary && totalCount > 0 && (
          <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 font-medium">
            <span className="font-semibold text-slate-600 dark:text-slate-300">Filtered Slice Summary:</span>
            <span className="inline-flex flex-wrap items-center gap-3">
              <span>Revenue: <strong className="text-slate-900 dark:text-white font-mono tabular-nums">{formatNPR(sliceSummary.totalFilteredRevenue || 0)}</strong></span>
              <span>Profit: <strong className="text-emerald-700 dark:text-emerald-400 font-mono tabular-nums">{formatNPR(sliceSummary.totalFilteredProfit || 0)}</strong></span>
              <span>Due: <strong className="text-amber-600 dark:text-amber-400 font-mono tabular-nums">{formatNPR(sliceSummary.totalFilteredReceivables || 0)}</strong></span>
            </span>
          </div>
        )}
        {totalCount > 0 && (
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
