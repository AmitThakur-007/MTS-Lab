import React, { useState, useEffect, useMemo, useRef, Suspense, lazy } from 'react';
import {
  Search,
  RefreshCw,
  Eye,
  Edit3,
  AlertCircle,
  Package,
  TrendingUp,
  TrendingDown,
  CheckCircle2,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { api } from '@/services/api';
import { formatNPR, formatPercent } from '@/lib/format';
import {
  AllocationReconciliationResult,
  ProductUnitEconomicsResult,
  VolumeClassification,
} from '@/lib/financialEngine';
import { paginateArray, clampPage } from '@/lib/pagination';
import { Pagination } from '@/components/common/Pagination';
import { ProductProfitabilitySkeleton } from '@/components/common/SkeletonLoaders';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { toast } from 'sonner';

const ProductProfitabilityDetailModal = lazy(() =>
  import('./ProductProfitabilityDetailModal').then((m) => ({
    default: m.ProductProfitabilityDetailModal,
  }))
);

interface ProductProfitabilityTableProps {
  reportingMonth: string;
  onReportingMonthChange: (month: string) => void;
  canEdit?: boolean;
  refreshSignal?: number;
  onDataChanged?: () => void;
}

const PAGE_SIZE = 15;

export const ProductProfitabilityTable: React.FC<ProductProfitabilityTableProps> = ({
  reportingMonth,
  onReportingMonthChange,
  canEdit = false,
  refreshSignal = 0,
  onDataChanged,
}) => {
  const { isCollapsed } = useDashboardSidebar();
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [calculation, setCalculation] = useState<AllocationReconciliationResult | null>(null);
  const [rawLines, setRawLines] = useState<any[]>([]);
  const fetchSeqRef = useRef(0);

  // Filters & Pagination
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [volumeScope, setVolumeScope] = useState<'ALL' | VolumeClassification>('ALL');
  const [page, setPage] = useState(1);

  // Detail modal
  const [detailLine, setDetailLine] = useState<ProductUnitEconomicsResult | null>(null);

  // Quick Edit modal (permission-gated)
  const [editingRaw, setEditingRaw] = useState<any | null>(null);
  const [editPrice, setEditPrice] = useState('0');
  const [editDirectCost, setEditDirectCost] = useState('0');
  const [editVolume, setEditVolume] = useState('0');
  const [editClassification, setEditClassification] = useState<VolumeClassification>('ACTUAL');
  const [savingEdit, setSavingEdit] = useState(false);

  const fetchProfitability = async () => {
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      setLoadError(null);
      const res: any = await api.get('/revenue/allocation', {
        params: {
          reportingMonth,
          volumeScope,
        },
      });
      if (seq !== fetchSeqRef.current) return;
      if (res?.success) {
        setCalculation(res.calculation || null);
        setRawLines(res.unitEconomicsLines || []);
        setHasLoaded(true);
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      const msg = err?.response?.data?.error || 'Failed to load product/service profitability';
      setLoadError(msg);
      toast.error(msg);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchProfitability();
  }, [reportingMonth, volumeScope, refreshSignal]);

  const rawMap = useMemo(() => {
    const map = new Map<string, any>();
    for (const r of rawLines) {
      map.set(r.id, r);
    }
    return map;
  }, [rawLines]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const l of calculation?.lines || []) {
      if (l.category) set.add(l.category);
    }
    return Array.from(set).sort();
  }, [calculation]);

  const filteredLines = useMemo(() => {
    const lines = calculation?.lines || [];
    const q = search.trim().toLowerCase();
    return lines.filter((l) => {
      if (categoryFilter !== 'ALL' && l.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        (l.sku || '').toLowerCase().includes(q) ||
        l.category.toLowerCase().includes(q)
      );
    });
  }, [calculation, search, categoryFilter]);

  useEffect(() => {
    setPage((prev) => clampPage(prev, filteredLines.length, PAGE_SIZE));
  }, [filteredLines.length]);

  const paginated = useMemo(
    () => paginateArray(filteredLines, page, PAGE_SIZE),
    [filteredLines, page]
  );

  const openQuickEdit = (raw: any) => {
    if (!canEdit || !raw) return;
    setEditingRaw(raw);
    setEditPrice(String(raw.sellingPricePerUnit ?? 0));
    setEditDirectCost(String(raw.directCostPerUnit ?? 0));
    setEditVolume(String(raw.monthlyVolume ?? 0));
    setEditClassification(raw.volumeClassification === 'PROJECTED' ? 'PROJECTED' : 'ACTUAL');
  };

  const handleSaveQuickEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit || !editingRaw) return;
    const isItemized = editingRaw.directCostMode === 'ITEMIZED';
    const parsedPrice = Number(editPrice);
    const parsedDirectCost = Number(editDirectCost);
    const parsedVolume = Number(editVolume);

    if (editPrice.trim() === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return toast.error('Selling price must be a non-negative number.');
    }
    if (!isItemized && (editDirectCost.trim() === '' || !Number.isFinite(parsedDirectCost) || parsedDirectCost < 0)) {
      return toast.error('Direct cost per unit must be a non-negative number.');
    }
    if (editVolume.trim() === '' || !Number.isFinite(parsedVolume) || parsedVolume < 0 || !Number.isInteger(parsedVolume)) {
      return toast.error('Monthly sales volume must be a whole non-negative integer.');
    }

    const updatePayload: Record<string, any> = {
      sellingPricePerUnit: parsedPrice,
      monthlyVolume: parsedVolume,
      volumeClassification: editClassification,
    };
    if (!isItemized) {
      updatePayload.directCostMode = editingRaw.directCostMode || 'CONSOLIDATED';
      updatePayload.directCostPerUnit = parsedDirectCost;
    }

    try {
      setSavingEdit(true);
      await api.put(`/revenue/unit-economics/${editingRaw.id}`, updatePayload);
      toast.success(`Updated "${editingRaw.name}"`);
      setEditingRaw(null);
      await fetchProfitability();
      onDataChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to update product/service line');
    } finally {
      setSavingEdit(false);
    }
  };

  const companySummary = calculation?.companySummary;

  return (
    <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
      <CardHeader className="p-4 sm:p-5 pb-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Package className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Product &amp; Service Profitability Analysis</span>
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
              Allocated overhead, net profitability, and margins per product/service line for {reportingMonth}. Actual and projected lines are explicitly marked.
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={fetchProfitability}
            className="rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold h-9 px-3 gap-1.5 cursor-pointer self-start lg:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </Button>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2.5 pt-4 min-w-0">
          <div className="relative sm:col-span-2 xl:col-span-2 min-w-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search product, SKU, category..."
              className="h-9 pl-8 text-xs font-medium rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
            />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Month:
            </Label>
            <Input
              type="month"
              value={reportingMonth}
              onChange={(e) => {
                if (e.target.value) {
                  onReportingMonthChange(e.target.value);
                  setPage(1);
                }
              }}
              className="h-9 text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100 dark:[color-scheme:dark]"
            />
          </div>
          <Select
            value={categoryFilter}
            onValueChange={(v) => {
              setCategoryFilter(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              <SelectItem value="ALL" className="text-xs font-bold">
                All Categories
              </SelectItem>
              {categories.map((cat) => (
                <SelectItem key={cat} value={cat} className="text-xs font-semibold">
                  {cat}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={volumeScope}
            onValueChange={(v) => {
              setVolumeScope(v as 'ALL' | VolumeClassification);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
              <SelectValue placeholder="Classification" />
            </SelectTrigger>
            <SelectContent className="rounded-xl">
              <SelectItem value="ALL" className="text-xs font-bold">
                Actual &amp; Projected Lines
              </SelectItem>
              <SelectItem value="ACTUAL" className="text-xs font-bold">
                Actual Sales Volume Only
              </SelectItem>
              <SelectItem value="PROJECTED" className="text-xs font-bold">
                Projected Volume Only
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Portfolio Reconciliation Summary */}
        {companySummary && calculation && (
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                Portfolio Revenue
              </span>
              <span className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                {formatNPR(companySummary.totalRevenue)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                Contribution
              </span>
              <span className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                {formatNPR(companySummary.totalContribution)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                Overhead ({calculation.method.replace(/_/g, ' ')})
              </span>
              <span className="font-mono font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                {formatNPR(calculation.allocatedOverhead)} / {formatNPR(calculation.totalOverhead)}
              </span>
            </div>
            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">
                Company Operating Profit
              </span>
              <span
                className={`font-mono font-black tabular-nums ${
                  companySummary.companyOperatingProfit >= 0
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatNPR(companySummary.companyOperatingProfit)}
              </span>
            </div>
          </div>
        )}
      </CardHeader>

      <CardContent className="p-0 min-w-0" aria-busy={loading}>
        {loading && !hasLoaded ? (
          <div className="p-4 sm:p-5">
            <ProductProfitabilitySkeleton isCollapsed={isCollapsed} />
          </div>
        ) : loadError && !hasLoaded ? (
          <div className="py-12 px-4 text-center space-y-2.5">
            <AlertCircle className="w-7 h-7 text-rose-500 mx-auto" />
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{loadError}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={fetchProfitability}
              className="rounded-xl text-xs font-bold cursor-pointer"
            >
              Retry Loading
            </Button>
          </div>
        ) : paginated.data.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
              No product or service lines match the selected period and filters
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Add active Unit Economics lines in the Unit Economics tab for {reportingMonth} to review per-line profitability and overhead allocation.
            </p>
          </div>
        ) : (
          <>
            {/* Mobile & Tablet Cards (< xl) */}
            <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 min-w-0">
              {paginated.data.map((line) => (
                <div
                  key={line.id}
                  className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-extrabold text-slate-900 dark:text-white break-words">
                        {line.name}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {line.sku || 'No SKU'} · {line.monthlyVolume.toLocaleString()} units ({line.volumeClassification})
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className={`text-[10px] font-bold shrink-0 ${
                        line.allocatedNetProfit >= 0
                          ? 'text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800'
                          : 'text-rose-600 dark:text-rose-400 border-rose-300 dark:border-rose-800'
                      }`}
                    >
                      {formatPercent(line.netProfitMarginPct)}
                    </Badge>
                  </div>
                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 font-mono text-[11px]">
                    <div>
                      <span className="font-sans text-[10px] text-slate-500 block">Price / Cost</span>
                      <span className="font-bold tabular-nums">
                        {formatNPR(line.sellingPricePerUnit)} / {formatNPR(line.directCostPerUnit)}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="font-sans text-[10px] text-slate-500 block">Revenue</span>
                      <span className="font-bold tabular-nums">{formatNPR(line.monthlyRevenue)}</span>
                    </div>
                    <div>
                      <span className="font-sans text-[10px] text-slate-500 block">Alloc. Overhead</span>
                      <span className="font-bold tabular-nums">{formatNPR(line.allocatedOverhead)}</span>
                    </div>
                    <div className="text-right">
                      <span className="font-sans text-[10px] text-slate-500 block">Net Profit</span>
                      <span
                        className={`font-black tabular-nums ${
                          line.allocatedNetProfit >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatNPR(line.allocatedNetProfit)}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setDetailLine(line)}
                      className="h-8 px-2.5 text-[11px] rounded-lg cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 mr-1" /> View Details
                    </Button>
                    {canEdit && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openQuickEdit(rawMap.get(line.id))}
                        className="h-8 px-2.5 text-[11px] rounded-lg cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5 mr-1" /> Edit
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table (>= xl) */}
            <div className="hidden xl:block mts-table-scroll min-w-0 w-full">
              <table
                className={`w-full min-w-0 xl:min-w-0 xl:table-fixed text-left border-collapse ${
                  isCollapsed ? 'text-xs' : 'text-[11px] 2xl:text-xs'
                }`}
              >
                <colgroup>
                  <col className="w-[15%]" />
                  <col className="w-[8%]" />
                  <col className="w-[8%]" />
                  <col className="w-[8%]" />
                  <col className="w-[6%]" />
                  <col className="w-[9%]" />
                  <col className="w-[9%]" />
                  <col className="w-[9.5%]" />
                  <col className="w-[9.5%]" />
                  <col className="w-[7%]" />
                  <col className="w-[11%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 text-[9.5px] 2xl:text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="px-2.5 2xl:px-4 py-3">Product / Service</th>
                    <th className="px-2 2xl:px-3 py-3">SKU / Ref</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Selling Price</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Direct Cost</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Units Sold</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Revenue</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Gross Profit / Contrib.</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Allocated Overhead</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Net Profit</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Net Margin</th>
                    <th className="px-2.5 2xl:px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                  {paginated.data.map((line) => (
                    <tr
                      key={line.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-2.5 2xl:px-4 py-3 min-w-0">
                        <div title={line.name} className="font-extrabold text-slate-900 dark:text-white truncate">
                          {line.name}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {line.category} ·{' '}
                          <span
                            className={
                              line.volumeClassification === 'ACTUAL'
                                ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                                : 'text-amber-700 dark:text-amber-400 font-bold'
                            }
                          >
                            {line.volumeClassification}
                          </span>
                        </div>
                      </td>
                      <td title={line.sku || '—'} className="px-2 2xl:px-3 py-3 font-mono text-[11px] truncate">
                        {line.sku || '—'}
                      </td>
                      <td className="px-2 2xl:px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatNPR(line.sellingPricePerUnit)}
                      </td>
                      <td className="px-2 2xl:px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatNPR(line.directCostPerUnit)}
                      </td>
                      <td className="px-2 2xl:px-3 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap">
                        {line.monthlyVolume.toLocaleString()}
                      </td>
                      <td className="px-2 2xl:px-3 py-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        {formatNPR(line.monthlyRevenue)}
                      </td>
                      <td className="px-2 2xl:px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        {formatNPR(line.monthlyContribution)}
                      </td>
                      <td className="px-2 2xl:px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <span>{formatNPR(line.allocatedOverhead)}</span>
                        <span className="block text-[10px] text-slate-400">
                          {line.allocationPercentage.toFixed(1)}%
                        </span>
                      </td>
                      <td
                        className={`px-2 2xl:px-3 py-3 text-right font-mono font-black tabular-nums whitespace-nowrap ${
                          line.allocatedNetProfit >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1 justify-end">
                          {line.allocatedNetProfit >= 0 ? (
                            <TrendingUp className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <TrendingDown className="w-3.5 h-3.5 shrink-0" />
                          )}
                          {formatNPR(line.allocatedNetProfit)}
                        </span>
                      </td>
                      <td
                        className={`px-2 2xl:px-3 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          (line.netProfitMarginPct ?? 0) >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatPercent(line.netProfitMarginPct)}
                      </td>
                      <td className="px-2.5 2xl:px-4 py-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setDetailLine(line)}
                            aria-label={`View details for ${line.name}`}
                            className="h-7 px-2 text-[10.5px] 2xl:text-[11px] font-bold rounded-lg cursor-pointer"
                          >
                            <Eye className="w-3 h-3 mr-1 shrink-0" />
                            <span className="hidden 2xl:inline mr-1">View</span>
                            <span>Details</span>
                          </Button>
                          {canEdit && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => openQuickEdit(rawMap.get(line.id))}
                              aria-label={`Edit ${line.name}`}
                              className="h-7 w-7 p-0 rounded-lg cursor-pointer shrink-0"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="p-3 sm:p-4 border-t border-slate-100 dark:border-slate-800">
              <Pagination
                currentPage={paginated.meta.page}
                totalItems={paginated.meta.total}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
                itemLabel="product/service"
                itemsLabel="products/services"
                hideNavigationOnSinglePage
              />
            </div>
          </>
        )}
      </CardContent>

      {/* Product / Service Profitability Detail Modal */}
      {detailLine && (
        <Suspense fallback={null}>
          <ProductProfitabilityDetailModal
            open={Boolean(detailLine)}
            onClose={() => setDetailLine(null)}
            line={detailLine}
            rawRecord={rawMap.get(detailLine.id)}
            allocationMethod={calculation?.method}
            canEdit={canEdit}
            onEditRequested={openQuickEdit}
          />
        </Suspense>
      )}

      {/* Permission-Aware Quick Edit Modal */}
      <Dialog open={Boolean(editingRaw)} onOpenChange={(open) => !open && setEditingRaw(null)}>
        <DialogContent className="mts-modal-surface sm:max-w-[460px] max-h-[90dvh] overflow-y-auto rounded-2xl p-4 sm:p-6 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-slate-900 dark:text-white">
              Edit {editingRaw?.name}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              Updates the saved unit economics record for {editingRaw?.reportingMonth}. Historical snapshots remain unchanged.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveQuickEdit} className="space-y-3 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Selling Price (NPR)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={editPrice}
                  onChange={(e) => setEditPrice(e.target.value)}
                  className="h-9 font-mono text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Direct Cost / Unit (NPR)</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  disabled={editingRaw?.directCostMode === 'ITEMIZED'}
                  value={editDirectCost}
                  onChange={(e) => setEditDirectCost(e.target.value)}
                  className="h-9 font-mono text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100 disabled:opacity-60"
                />
                {editingRaw?.directCostMode === 'ITEMIZED' && (
                  <p className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
                    Itemized cost preserved — edit components in Unit Economics tab.
                  </p>
                )}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Monthly Volume (Units)</Label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={editVolume}
                  onChange={(e) => setEditVolume(e.target.value)}
                  className="h-9 font-mono text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Volume Classification</Label>
                <Select
                  value={editClassification}
                  onValueChange={(v) => setEditClassification(v as VolumeClassification)}
                >
                  <SelectTrigger className="h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="ACTUAL" className="text-xs font-bold">Actual</SelectItem>
                    <SelectItem value="PROJECTED" className="text-xs font-bold">Projected</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter className="pt-2 gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => setEditingRaw(null)} className="rounded-xl text-xs font-bold h-9 cursor-pointer">
                Cancel
              </Button>
              <Button type="submit" disabled={savingEdit} className="rounded-xl bg-slate-950 dark:bg-indigo-600 text-white text-xs font-bold h-9 px-4 cursor-pointer">
                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                {savingEdit ? 'Saving...' : 'Save Changes'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default ProductProfitabilityTable;
