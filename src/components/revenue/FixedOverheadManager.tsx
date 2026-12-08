import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Building2,
  Plus,
  Edit3,
  Archive,
  RefreshCw,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  AlertCircle,
  Scale,
  Save,
  History,
  Search,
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
import { formatNepalDateTime } from '@/lib/nepalDate';
import {
  AllocationMethod,
  AllocationReconciliationResult,
  DEFAULT_OVERHEAD_CATEGORIES,
  ExpenseFrequency,
  ExpenseType,
  OverheadStatus,
  allocateOverheadAndCalculate,
  convertToMonthlyOverhead,
} from '@/lib/financialEngine';
import { FixedOverheadSectionSkeleton, TableSkeleton } from '@/components/common/SkeletonLoaders';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { toast } from 'sonner';

interface FixedOverheadManagerProps {
  accountingPeriod: string;
  onAccountingPeriodChange: (period: string) => void;
  onDataChanged?: () => void;
  canEdit?: boolean;
}

export const FixedOverheadManager: React.FC<FixedOverheadManagerProps> = ({
  accountingPeriod,
  onAccountingPeriodChange,
  onDataChanged,
  canEdit = true,
}) => {
  const { isCollapsed } = useDashboardSidebar();
  const [expenses, setExpenses] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>({
    totalMonthlyOverhead: 0,
    actualMonthlyOverhead: 0,
    budgetedMonthlyOverhead: 0,
    activeCount: 0,
    categoryTotals: [],
  });
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const fetchSeqRef = useRef(0);
  const [statusFilter, setStatusFilter] = useState<'ALL' | OverheadStatus>('ACTIVE');
  const [typeFilter, setTypeFilter] = useState<'ALL' | ExpenseType>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Allocation & Audit state
  const [allocLines, setAllocLines] = useState<any[]>([]);
  const [allocOverheadSummary, setAllocOverheadSummary] = useState<any>({ totalMonthlyOverhead: 0 });
  const [allocMethod, setAllocMethod] = useState<AllocationMethod>('REVENUE_WEIGHTED');
  const [targetLineId, setTargetLineId] = useState<string>('');
  const [customPercentages, setCustomPercentages] = useState<Record<string, string>>({});
  const [savingAlloc, setSavingAlloc] = useState(false);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(false);

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Status confirmation dialog state (Deactivate / Archive)
  const [confirmStatusAction, setConfirmStatusAction] = useState<{
    expense: any;
    nextStatus: OverheadStatus;
  } | null>(null);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Form state
  const [name, setName] = useState('');
  const [categorySelect, setCategorySelect] = useState<string>(DEFAULT_OVERHEAD_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState('');
  const [amount, setAmount] = useState('');
  const [frequency, setFrequency] = useState<ExpenseFrequency>('MONTHLY');
  const [expenseType, setExpenseType] = useState<ExpenseType>('ACTUAL');
  const [formPeriod, setFormPeriod] = useState(accountingPeriod);
  const [effectiveDate, setEffectiveDate] = useState(`${accountingPeriod}-01`);
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<OverheadStatus>('ACTIVE');

  const fetchOverheadAndAllocation = async () => {
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      setLoadError(null);
      setLoadingAudit(true);

      const [ohRes, allocRes, auditRes]: any[] = await Promise.all([
        api.get('/revenue/overhead', {
          params: {
            accountingPeriod,
            status: statusFilter,
            expenseType: typeFilter,
          },
        }),
        api.get('/revenue/allocation', {
          params: { reportingMonth: accountingPeriod },
        }).catch(() => null),
        api.get('/revenue/audit-logs', {
          params: { limit: 40 },
        }).catch(() => null),
      ]);

      if (seq !== fetchSeqRef.current) return;

      if (ohRes?.success) {
        setExpenses(ohRes.expenses || []);
        setSummary(
          ohRes.summary || {
            totalMonthlyOverhead: 0,
            actualMonthlyOverhead: 0,
            budgetedMonthlyOverhead: 0,
            activeCount: 0,
            categoryTotals: [],
          }
        );
        setHasLoaded(true);
      }

      if (allocRes?.success) {
        const fetchedLines = allocRes.unitEconomicsLines || [];
        setAllocLines(fetchedLines);
        setAllocOverheadSummary(allocRes.overheadSummary || { totalMonthlyOverhead: 0 });
        const saved = allocRes.savedConfig;
        if (saved) {
          setAllocMethod(saved.method || 'REVENUE_WEIGHTED');
          setTargetLineId(saved.targetUnitEconomicsId || fetchedLines[0]?.id || '');
          const pctState: Record<string, string> = {};
          for (const it of saved.items || []) {
            pctState[it.unitEconomicsId] = String(it.allocationPercentage ?? 0);
          }
          setCustomPercentages(pctState);
        } else {
          setAllocMethod(allocRes.calculation?.method || 'REVENUE_WEIGHTED');
          setTargetLineId(fetchedLines[0]?.id || '');
          setCustomPercentages({});
        }
      }

      if (auditRes?.success) {
        setAuditLogs(auditRes.events || []);
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      const msg = err?.response?.data?.error || 'Failed to load fixed overhead records';
      setLoadError(msg);
      toast.error(msg);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
        setLoadingAudit(false);
      }
    }
  };

  useEffect(() => {
    fetchOverheadAndAllocation();
  }, [accountingPeriod, statusFilter, typeFilter]);

  useEffect(() => {
    if (!isModalOpen) {
      setFormPeriod(accountingPeriod);
      setEffectiveDate(`${accountingPeriod}-01`);
    }
  }, [accountingPeriod, isModalOpen]);

  const availableCategories = useMemo(() => {
    const set = new Set<string>(DEFAULT_OVERHEAD_CATEGORIES as readonly string[]);
    for (const exp of expenses) {
      if (exp.category) set.add(exp.category);
    }
    return Array.from(set);
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses.filter((exp) => {
      if (categoryFilter !== 'ALL' && exp.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (exp.name || '').toLowerCase().includes(q) ||
        (exp.category || '').toLowerCase().includes(q) ||
        (exp.description || '').toLowerCase().includes(q)
      );
    });
  }, [expenses, categoryFilter, searchQuery]);

  const numericCustomMap = useMemo(() => {
    const out: Record<string, number> = {};
    for (const l of allocLines) {
      const parsed = parseFloat(customPercentages[l.id] ?? '0');
      out[l.id] = Number.isFinite(parsed) ? parsed : 0;
    }
    return out;
  }, [allocLines, customPercentages]);

  const allocationPreview: { result: AllocationReconciliationResult | null; error: string | null } = useMemo(() => {
    try {
      const result = allocateOverheadAndCalculate(
        allocLines,
        Number(allocOverheadSummary?.totalMonthlyOverhead || 0),
        {
          method: allocMethod,
          targetUnitEconomicsId: targetLineId || allocLines[0]?.id || null,
          customPercentages: numericCustomMap,
        }
      );
      return { result, error: null };
    } catch (err: any) {
      return { result: null, error: err?.message || 'Invalid allocation settings' };
    }
  }, [allocLines, allocOverheadSummary, allocMethod, targetLineId, numericCustomMap]);

  const resolvedCategory = categorySelect === '__CUSTOM__' ? customCategory.trim() : categorySelect;

  const monthlyEquivalentPreview = useMemo(() => {
    const val = Number(amount);
    if (!Number.isFinite(val) || val < 0) return 0;
    try {
      return convertToMonthlyOverhead(val, frequency);
    } catch {
      return 0;
    }
  }, [amount, frequency]);

  const openCreateModal = () => {
    setEditingId(null);
    setName('');
    setCategorySelect(DEFAULT_OVERHEAD_CATEGORIES[0]);
    setCustomCategory('');
    setAmount('');
    setFrequency('MONTHLY');
    setExpenseType('ACTUAL');
    setFormPeriod(accountingPeriod);
    setEffectiveDate(`${accountingPeriod}-01`);
    setDescription('');
    setStatus('ACTIVE');
    setIsModalOpen(true);
  };

  const openEditModal = (exp: any) => {
    setEditingId(exp.id);
    setName(exp.name || '');
    const isPreset = (DEFAULT_OVERHEAD_CATEGORIES as readonly string[]).includes(exp.category);
    setCategorySelect(isPreset ? exp.category : '__CUSTOM__');
    setCustomCategory(isPreset ? '' : exp.category || '');
    setAmount(String(exp.amount ?? ''));
    setFrequency(exp.frequency === 'ANNUAL' ? 'ANNUAL' : 'MONTHLY');
    setExpenseType(exp.expenseType === 'BUDGETED' ? 'BUDGETED' : 'ACTUAL');
    setFormPeriod(exp.accountingPeriod || accountingPeriod);
    setEffectiveDate(exp.effectiveDate || `${accountingPeriod}-01`);
    setDescription(exp.description || '');
    setStatus(exp.status || 'ACTIVE');
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    if (!name.trim()) {
      return toast.error('Expense name is required.');
    }
    if (!resolvedCategory) {
      return toast.error('Please select or enter an expense category.');
    }
    const parsedAmount = Number(amount);
    if (amount.trim() === '' || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return toast.error('Expense amount must be greater than NPR 0.');
    }

    const payload = {
      name: name.trim(),
      category: resolvedCategory,
      amount: parsedAmount,
      frequency,
      expenseType,
      accountingPeriod: formPeriod,
      effectiveDate,
      description: description.trim() || null,
      status,
    };

    try {
      setSaving(true);
      if (editingId) {
        await api.put(`/revenue/overhead/${editingId}`, payload);
        toast.success('Overhead expense updated');
      } else {
        await api.post('/revenue/overhead', payload);
        toast.success('Overhead expense added');
      }
      setIsModalOpen(false);
      await fetchOverheadAndAllocation();
      onDataChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to save overhead expense');
    } finally {
      setSaving(false);
    }
  };

  const executeStatusChange = async (exp: any, nextStatus: OverheadStatus) => {
    if (!canEdit) return;
    try {
      setUpdatingStatus(true);
      await api.patch(`/revenue/overhead/${exp.id}/status`, { status: nextStatus });
      toast.success(`Updated "${exp.name}" to ${nextStatus}`);
      setConfirmStatusAction(null);
      await fetchOverheadAndAllocation();
      onDataChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to change overhead status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const requestStatusChange = (exp: any, nextStatus: OverheadStatus) => {
    if (!canEdit) return;
    if (nextStatus === 'INACTIVE' || nextStatus === 'ARCHIVED') {
      setConfirmStatusAction({ expense: exp, nextStatus });
    } else {
      executeStatusChange(exp, nextStatus);
    }
  };

  const handleSaveAllocation = async () => {
    if (!canEdit || allocationPreview.error) return;
    try {
      setSavingAlloc(true);
      await api.put('/revenue/allocation', {
        reportingMonth: accountingPeriod,
        method: allocMethod,
        targetUnitEconomicsId:
          allocMethod === 'SINGLE_PRODUCT' ? targetLineId || allocLines[0]?.id || null : null,
        customPercentages: numericCustomMap,
      });
      toast.success('Overhead allocation saved');
      await fetchOverheadAndAllocation();
      onDataChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to save overhead allocation');
    } finally {
      setSavingAlloc(false);
    }
  };

  const allocCalc = allocationPreview.result;

  const overheadAuditEvents = useMemo(() => {
    return auditLogs.filter((e) => {
      const ent = String(e.entityType || '').toUpperCase();
      return (
        ent.includes('OVERHEAD') ||
        ent.includes('ALLOCATION') ||
        String(e.action || '').toUpperCase().includes('OVERHEAD') ||
        String(e.action || '').toUpperCase().includes('ALLOCATION')
      );
    });
  }, [auditLogs]);

  if (loading && !hasLoaded) {
    return <FixedOverheadSectionSkeleton isCollapsed={isCollapsed} />;
  }

  return (
    <div className="space-y-6 min-w-0" aria-busy={loading}>
      {/* 1. Fixed Overhead Expenses Card */}
      <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
        <CardHeader className="p-4 sm:p-5 pb-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                <Building2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Monthly Fixed Overhead Management</span>
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                Recurring rent, salaries, utilities, and software costs in NPR. Annual expenses automatically convert to monthly equivalents (Amount / 12).
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={fetchOverheadAndAllocation}
                className="rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold h-9 px-3 gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </Button>
              {canEdit && (
                <Button
                  type="button"
                  size="sm"
                  onClick={openCreateModal}
                  className="rounded-xl bg-slate-950 dark:bg-indigo-600 hover:bg-slate-900 dark:hover:bg-indigo-500 text-white text-xs font-bold h-9 px-3.5 gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Overhead Expense</span>
                </Button>
              )}
            </div>
          </div>

          {/* Summary Strip (including Allocated vs Unallocated reconciliation) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3 pt-4">
            <div className="p-3 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                Total Active Overhead (F)
              </span>
              <span className="text-base sm:text-lg font-black font-mono text-slate-900 dark:text-white tabular-nums">
                {formatNPR(summary.totalMonthlyOverhead || 0)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                Actual Recorded
              </span>
              <span className="text-base sm:text-lg font-black font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                {formatNPR(summary.actualMonthlyOverhead || 0)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                Budgeted / Estimated
              </span>
              <span className="text-base sm:text-lg font-black font-mono text-amber-600 dark:text-amber-400 tabular-nums">
                {formatNPR(summary.budgetedMonthlyOverhead || 0)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                Allocated Overhead
              </span>
              <span className="text-base sm:text-lg font-black font-mono text-indigo-600 dark:text-indigo-400 tabular-nums">
                {formatNPR(allocCalc?.allocatedOverhead || 0)}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 block">
                Unallocated Pool
              </span>
              <span className="text-base sm:text-lg font-black font-mono text-amber-700 dark:text-amber-400 tabular-nums">
                {formatNPR(allocCalc?.unallocatedOverhead ?? (summary.totalMonthlyOverhead || 0))}
              </span>
            </div>
          </div>

          {/* Category Totals Strip */}
          {Array.isArray(summary.categoryTotals) && summary.categoryTotals.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 pt-3">
              <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                By Category:
              </span>
              {summary.categoryTotals.map((cat: any) => (
                <button
                  key={cat.category}
                  type="button"
                  onClick={() =>
                    setCategoryFilter((prev) => (prev === cat.category ? 'ALL' : cat.category))
                  }
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                    categoryFilter === cat.category
                      ? 'bg-slate-950 dark:bg-indigo-600 text-white border-slate-950 dark:border-indigo-500'
                      : 'bg-white dark:bg-slate-950/60 text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{cat.category}</span>
                  <span className="mx-1.5 opacity-60">·</span>
                  <span className="font-mono tabular-nums">{formatNPR(cat.monthlyTotal)}</span>
                </button>
              ))}
            </div>
          )}

          {/* Filters Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-2.5 pt-3 min-w-0">
            <div className="relative sm:col-span-2 xl:col-span-2 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search expense or notes..."
                className="h-9 pl-8 text-xs font-medium rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>
            <div className="flex items-center gap-2">
              <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Period:
              </Label>
              <Input
                type="month"
                value={accountingPeriod}
                onChange={(e) => e.target.value && onAccountingPeriodChange(e.target.value)}
                className="h-9 text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100 dark:[color-scheme:dark]"
              />
            </div>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                <SelectItem value="ALL" className="text-xs font-bold">
                  All Categories
                </SelectItem>
                {availableCategories.map((cat) => (
                  <SelectItem key={cat} value={cat} className="text-xs font-semibold">
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v as 'ALL' | ExpenseType)}>
              <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                <SelectValue placeholder="Expense Type" />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                <SelectItem value="ALL" className="text-xs font-bold">Actual &amp; Budgeted</SelectItem>
                <SelectItem value="ACTUAL" className="text-xs font-bold">Actual Only</SelectItem>
                <SelectItem value="BUDGETED" className="text-xs font-bold">Budgeted / Estimated Only</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as 'ALL' | OverheadStatus)}>
              <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                <SelectItem value="ACTIVE" className="text-xs font-bold">Active Expenses</SelectItem>
                <SelectItem value="INACTIVE" className="text-xs font-bold">Inactive Expenses</SelectItem>
                <SelectItem value="ARCHIVED" className="text-xs font-bold">Archived Expenses</SelectItem>
                <SelectItem value="ALL" className="text-xs font-bold">All Statuses</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>

        <CardContent className="p-0 min-w-0">
          {loadError && !hasLoaded ? (
            <div className="py-12 px-4 text-center space-y-2.5">
              <AlertCircle className="w-7 h-7 text-rose-500 mx-auto" />
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{loadError}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={fetchOverheadAndAllocation}
                className="rounded-xl text-xs font-bold cursor-pointer"
              >
                Retry Loading
              </Button>
            </div>
          ) : filteredExpenses.length === 0 ? (
            <div className="py-12 px-4 text-center space-y-2">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                No fixed overhead expenses match the selected filters for {accountingPeriod}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                Add Store Rent, Staff Salaries, Electricity &amp; Utilities, Internet &amp; Software, or Maintenance records to calculate real net operating profit.
              </p>
              {canEdit && (
                <Button
                  type="button"
                  size="sm"
                  onClick={openCreateModal}
                  className="mt-2 rounded-xl bg-slate-950 dark:bg-indigo-600 text-white text-xs font-bold h-9 px-4 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 mr-1.5" />
                  Add Overhead Expense
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile & Tablet Cards (< xl) */}
              <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 min-w-0">
                {filteredExpenses.map((exp) => (
                  <div
                    key={exp.id}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-extrabold text-slate-900 dark:text-white break-words">
                          {exp.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {exp.category} · {exp.effectiveDate}
                        </div>
                      </div>
                      <Badge
                        className={`text-[10px] font-bold px-2 py-0.5 border-none ${
                          exp.expenseType === 'ACTUAL'
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                            : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {exp.expenseType}
                      </Badge>
                    </div>
                    <div className="flex items-baseline justify-between p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                      <div>
                        <span className="text-[10px] text-slate-500 block">
                          Entered ({exp.frequency})
                        </span>
                        <span className="font-mono font-bold tabular-nums">
                          {formatNPR(exp.amount)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-slate-500 block">Monthly Equivalent</span>
                        <span className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                          {formatNPR(exp.monthlyEquivalent)}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <Badge variant="outline" className="text-[10px] font-bold">
                        {exp.status}
                      </Badge>
                      {canEdit && (
                        <div className="flex items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openEditModal(exp)}
                            className="h-8 px-2 text-[11px] rounded-lg cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3 mr-1" /> Edit
                          </Button>
                          {exp.status === 'ACTIVE' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => requestStatusChange(exp, 'INACTIVE')}
                              className="h-8 px-2 text-[11px] rounded-lg cursor-pointer"
                            >
                              Deactivate
                            </Button>
                          ) : exp.status !== 'ARCHIVED' ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => requestStatusChange(exp, 'ACTIVE')}
                              className="h-8 px-2 text-[11px] rounded-lg cursor-pointer"
                            >
                              Activate
                            </Button>
                          ) : null}
                        </div>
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
                    <col className="w-[23%]" />
                    <col className="w-[9.5%]" />
                    <col className="w-[9.5%]" />
                    <col className="w-[12.5%]" />
                    <col className="w-[12.5%]" />
                    <col className="w-[11%]" />
                    <col className="w-[10%]" />
                    <col className="w-[12%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="px-3 2xl:px-4 py-3">Expense &amp; Category</th>
                      <th className="px-2 2xl:px-3 py-3">Type</th>
                      <th className="px-2 2xl:px-3 py-3">Frequency</th>
                      <th className="px-2 2xl:px-3 py-3 text-right">Recorded Amount</th>
                      <th className="px-2 2xl:px-3 py-3 text-right">Monthly Equivalent</th>
                      <th className="px-2 2xl:px-3 py-3">Effective Date</th>
                      <th className="px-2 2xl:px-3 py-3 text-center">Status</th>
                      <th className="px-3 2xl:px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                    {filteredExpenses.map((exp) => (
                      <tr
                        key={exp.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-3 2xl:px-4 py-3 min-w-0">
                          <div title={exp.name} className="font-extrabold text-slate-900 dark:text-white truncate">
                            {exp.name}
                          </div>
                          <div title={`${exp.category} ${exp.description ? `· ${exp.description}` : ''}`} className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {exp.category} {exp.description ? `· ${exp.description}` : ''}
                          </div>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap">
                          <Badge
                            className={`text-[10px] font-bold px-2 py-0.5 border-none ${
                              exp.expenseType === 'ACTUAL'
                                ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                                : 'bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {exp.expenseType}
                          </Badge>
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-xs font-semibold">
                          {exp.frequency}
                        </td>
                        <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatNPR(exp.amount)}
                        </td>
                        <td className="px-3 py-3 text-right font-mono font-black text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                          {formatNPR(exp.monthlyEquivalent)}
                        </td>
                        <td className="px-3 py-3 font-mono text-[11px] whitespace-nowrap">
                          {exp.effectiveDate}
                        </td>
                        <td className="px-3 py-3 text-center whitespace-nowrap">
                          <Badge variant="outline" className="text-[10px] font-bold">
                            {exp.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {canEdit && (
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => openEditModal(exp)}
                                aria-label={`Edit ${exp.name}`}
                                className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </Button>
                              {exp.status === 'ACTIVE' ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => requestStatusChange(exp, 'INACTIVE')}
                                  aria-label={`Deactivate ${exp.name}`}
                                  className="h-7 w-7 p-0 rounded-lg text-amber-600 cursor-pointer"
                                >
                                  <PauseCircle className="w-3.5 h-3.5" />
                                </Button>
                              ) : (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => requestStatusChange(exp, 'ACTIVE')}
                                  aria-label={`Activate ${exp.name}`}
                                  className="h-7 w-7 p-0 rounded-lg text-emerald-600 cursor-pointer"
                                >
                                  <PlayCircle className="w-3.5 h-3.5" />
                                </Button>
                              )}
                              {exp.status !== 'ARCHIVED' && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => requestStatusChange(exp, 'ARCHIVED')}
                                  aria-label={`Archive ${exp.name}`}
                                  className="h-7 w-7 p-0 rounded-lg text-rose-600 cursor-pointer"
                                >
                                  <Archive className="w-3.5 h-3.5" />
                                </Button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* 2. Integrated Overhead Allocation & Reconciliation Panel */}
      <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
        <CardHeader className="p-4 sm:p-5 pb-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Scale className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>Overhead Allocation Inspector ({accountingPeriod})</span>
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Inspect and configure how monthly overhead is allocated across active product/service lines. Total Overhead = Allocated + Unallocated.
              </CardDescription>
            </div>
            {canEdit && (
              <Button
                type="button"
                size="sm"
                disabled={savingAlloc || Boolean(allocationPreview.error)}
                onClick={handleSaveAllocation}
                className="rounded-xl bg-slate-950 dark:bg-indigo-600 hover:bg-slate-900 dark:hover:bg-indigo-500 text-white text-xs font-bold h-9 px-3.5 gap-1.5 cursor-pointer self-start lg:self-auto"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingAlloc ? 'Saving...' : 'Save Allocation'}</span>
              </Button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-3">
            <div className="space-y-1">
              <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                Allocation Method
              </Label>
              <Select
                value={allocMethod}
                disabled={!canEdit}
                onValueChange={(v) => setAllocMethod(v as AllocationMethod)}
              >
                <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="SINGLE_PRODUCT" className="text-xs font-bold">
                    Single-Product Allocation (100%)
                  </SelectItem>
                  <SelectItem value="CUSTOM_PERCENTAGE" className="text-xs font-bold">
                    Custom Percentage Allocation
                  </SelectItem>
                  <SelectItem value="REVENUE_WEIGHTED" className="text-xs font-bold">
                    Revenue-Weighted Allocation
                  </SelectItem>
                  <SelectItem value="VOLUME_WEIGHTED" className="text-xs font-bold">
                    Volume-Weighted Allocation
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {allocMethod === 'SINGLE_PRODUCT' && allocLines.length > 0 && (
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                  Target Product / Service (100% Allocation)
                </Label>
                <Select
                  value={targetLineId || allocLines[0]?.id}
                  disabled={!canEdit}
                  onValueChange={setTargetLineId}
                >
                  <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {allocLines.map((l) => (
                      <SelectItem key={l.id} value={l.id} className="text-xs font-bold">
                        {l.name} ({l.category})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {allocMethod === 'CUSTOM_PERCENTAGE' && allocLines.length > 0 && (
            <div className="pt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {allocLines.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800"
                >
                  <span className="text-xs font-bold text-slate-700 dark:text-slate-200 truncate">
                    {l.name}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      disabled={!canEdit}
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

          {/* Reconciliation Verification Banner */}
          {allocationPreview.error ? (
            <div className="mt-3 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-bold text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{allocationPreview.error}</span>
            </div>
          ) : allocCalc ? (
            <div
              className={`mt-3 p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 ${
                allocCalc.isReconciled
                  ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'
                  : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200'
              }`}
            >
              <div className="flex items-center gap-2 font-bold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>
                  {allocCalc.isReconciled
                    ? 'Reconciliation Verified: Total Overhead = Allocated + Unallocated'
                    : 'Reconciliation Attention Required'}
                </span>
              </div>
              <div className="font-mono font-bold tabular-nums">
                {formatNPR(allocCalc.totalOverhead)} = {formatNPR(allocCalc.allocatedOverhead)} +{' '}
                {formatNPR(allocCalc.unallocatedOverhead)} ({allocCalc.totalPercentageAssigned.toFixed(1)}% assigned)
              </div>
            </div>
          ) : null}
        </CardHeader>

        <CardContent className="p-0 min-w-0">
          {!allocCalc || allocCalc.lines.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-slate-400 dark:text-slate-500">
              No active Unit Economics product/service lines configured for {accountingPeriod} yet.
            </div>
          ) : (
            <>
              {/* Mobile Cards (< xl) */}
              <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 min-w-0">
                {allocCalc.lines.map((line) => (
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
                          {line.category} · {line.volumeClassification} ({line.monthlyVolume} units)
                        </div>
                      </div>
                      <Badge variant="outline" className="font-mono text-[10px] font-bold shrink-0">
                        {line.allocationPercentage.toFixed(2)}%
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 font-mono text-[11px]">
                      <div>
                        <span className="font-sans text-[10px] text-slate-500 block">Alloc. Overhead</span>
                        <span className="font-bold tabular-nums">{formatNPR(line.allocatedOverhead)}</span>
                      </div>
                      <div className="text-right">
                        <span className="font-sans text-[10px] text-slate-500 block">Overhead / Unit</span>
                        <span className="font-bold tabular-nums">
                          {line.allocatedOverheadPerUnit !== null
                            ? formatNPR(line.allocatedOverheadPerUnit)
                            : 'N/A'}
                        </span>
                      </div>
                      <div>
                        <span className="font-sans text-[10px] text-slate-500 block">Alloc. Net Profit</span>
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
                      <div className="text-right">
                        <span className="font-sans text-[10px] text-slate-500 block">Net Margin</span>
                        <span className="font-bold tabular-nums">
                          {formatPercent(line.netProfitMarginPct)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table (>= xl) */}
              <div className="hidden xl:block mts-table-scroll min-w-0 w-full">
                <table className="w-full min-w-0 xl:table-fixed text-left border-collapse text-xs">
                  <colgroup>
                    <col className="w-[28%]" />
                    <col className="w-[11%]" />
                    <col className="w-[16%]" />
                    <col className="w-[14%]" />
                    <col className="w-[17%]" />
                    <col className="w-[14%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="px-4 py-2.5">Product / Service</th>
                      <th className="px-3 py-2.5 text-right">Share %</th>
                      <th className="px-3 py-2.5 text-right">Allocated Overhead</th>
                      <th className="px-3 py-2.5 text-right">Overhead / Unit</th>
                      <th className="px-3 py-2.5 text-right">Allocated Net Profit</th>
                      <th className="px-4 py-2.5 text-right">Net Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {allocCalc.lines.map((line) => (
                      <tr
                        key={line.id}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="px-4 py-2.5 min-w-0">
                          <div title={line.name} className="font-bold text-slate-900 dark:text-white truncate">{line.name}</div>
                          <div className="text-[10px] text-slate-500 truncate">
                            {line.category} · {line.volumeClassification} ({line.monthlyVolume} units)
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">
                          {line.allocationPercentage.toFixed(2)}%
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono font-bold tabular-nums">
                          {formatNPR(line.allocatedOverhead)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                          {line.allocatedOverheadPerUnit !== null
                            ? formatNPR(line.allocatedOverheadPerUnit)
                            : 'N/A'}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono font-black tabular-nums ${
                            line.allocatedNetProfit >= 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatNPR(line.allocatedNetProfit)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums">
                          {formatPercent(line.netProfitMarginPct)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* 3. Expense & Allocation Audit History */}
      <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
        <CardHeader className="p-4 sm:p-5 pb-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
          <CardTitle className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <History className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Expense &amp; Allocation Audit History</span>
          </CardTitle>
          <CardDescription className="text-xs text-slate-500 dark:text-slate-400">
            Immutable record of fixed overhead additions, edits, status changes, and allocation updates.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          {loadingAudit ? (
            <TableSkeleton rows={3} columns={4} />
          ) : overheadAuditEvents.length === 0 ? (
            <p className="text-xs text-slate-400 dark:text-slate-500">
              No overhead or allocation audit history events recorded yet.
            </p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {overheadAuditEvents.slice(0, 20).map((ev) => (
                <div
                  key={ev.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 p-2.5 rounded-xl border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-extrabold text-slate-900 dark:text-white">
                      {String(ev.action || '').replace(/_/g, ' ')}
                    </span>
                    <span className="mx-1.5 text-slate-400">·</span>
                    <span className="text-slate-600 dark:text-slate-300">
                      {ev.summary || ev.entityType}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono shrink-0">
                    {ev.actorName || 'Staff'} · {formatNepalDateTime(ev.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Add / Edit Overhead Modal */}
      <Dialog open={isModalOpen} onOpenChange={(open) => !open && setIsModalOpen(false)}>
        <DialogContent className="mts-modal-surface sm:max-w-[540px] max-h-[90dvh] overflow-y-auto rounded-2xl p-4 sm:p-6 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <DialogHeader>
            <DialogTitle className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              {editingId ? 'Edit Fixed Overhead Expense' : 'Add Fixed Overhead Expense'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              Record recurring fixed business expenses in NPR. Annual payments are converted automatically to monthly equivalents.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Expense Name *</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. New Road Flagship Store Rent"
                className="h-10 text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Category *</Label>
                <Select value={categorySelect} onValueChange={setCategorySelect}>
                  <SelectTrigger className="h-10 rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {DEFAULT_OVERHEAD_CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat} className="text-xs font-semibold">
                        {cat}
                      </SelectItem>
                    ))}
                    <SelectItem value="__CUSTOM__" className="text-xs font-bold text-indigo-600">
                      + Custom Category
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Expense Classification *</Label>
                <Select value={expenseType} onValueChange={(v) => setExpenseType(v as ExpenseType)}>
                  <SelectTrigger className="h-10 rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="ACTUAL" className="text-xs font-bold">
                      Actual Recorded Expense
                    </SelectItem>
                    <SelectItem value="BUDGETED" className="text-xs font-bold">
                      Budgeted / Estimated Expense
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {categorySelect === '__CUSTOM__' && (
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Custom Category Name *</Label>
                <Input
                  required
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="e.g. Equipment Depreciation / Security"
                  className="h-10 text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Amount (NPR) *</Label>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="h-10 font-mono text-sm font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Billing Frequency *</Label>
                <Select value={frequency} onValueChange={(v) => setFrequency(v as ExpenseFrequency)}>
                  <SelectTrigger className="h-10 rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="MONTHLY" className="text-xs font-bold">
                      Monthly
                    </SelectItem>
                    <SelectItem value="ANNUAL" className="text-xs font-bold">
                      Annual (Auto / 12)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Accounting Period *</Label>
                <Input
                  type="month"
                  required
                  value={formPeriod}
                  onChange={(e) => setFormPeriod(e.target.value)}
                  className="h-10 text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100 dark:[color-scheme:dark]"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Effective Date *</Label>
                <Input
                  type="date"
                  required
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  className="h-10 text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100 dark:[color-scheme:dark]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Description (Optional)</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Vendor, invoice ref, or allocation notes"
                className="h-10 text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>

            <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 flex items-center justify-between text-xs">
              <span className="font-bold text-slate-600 dark:text-slate-300">
                Monthly Overhead Impact:
              </span>
              <span className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                {formatNPR(monthlyEquivalentPreview)} / month
              </span>
            </div>

            <DialogFooter className="pt-2 gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsModalOpen(false)}
                className="rounded-xl text-xs font-bold h-10 cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-slate-950 dark:bg-indigo-600 text-white text-xs font-black h-10 px-5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4 mr-1.5" />
                {saving ? 'Saving...' : editingId ? 'Update Expense' : 'Record Overhead'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Deactivate / Archive Confirmation Dialog */}
      <Dialog
        open={Boolean(confirmStatusAction)}
        onOpenChange={(open) => !open && setConfirmStatusAction(null)}
      >
        <DialogContent className="mts-modal-surface sm:max-w-[420px] rounded-2xl p-6 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-slate-900 dark:text-white">
              {confirmStatusAction?.nextStatus === 'ARCHIVED'
                ? 'Archive Fixed Overhead Expense?'
                : 'Deactivate Fixed Overhead Expense?'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              {confirmStatusAction?.nextStatus === 'ARCHIVED'
                ? `Archiving "${confirmStatusAction?.expense?.name}" excludes it from active monthly overhead calculations while preserving historical audit logs and financial snapshots.`
                : `Deactivating "${confirmStatusAction?.expense?.name}" removes its ${formatNPR(
                    confirmStatusAction?.expense?.monthlyEquivalent || 0
                  )}/mo contribution from active overhead until reactivated.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-3 gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmStatusAction(null)}
              className="rounded-xl text-xs font-bold h-9 cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={updatingStatus}
              onClick={() =>
                confirmStatusAction &&
                executeStatusChange(confirmStatusAction.expense, confirmStatusAction.nextStatus)
              }
              className={`rounded-xl text-white text-xs font-bold h-9 px-4 cursor-pointer ${
                confirmStatusAction?.nextStatus === 'ARCHIVED'
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-amber-600 hover:bg-amber-700'
              }`}
            >
              {updatingStatus
                ? 'Updating...'
                : confirmStatusAction?.nextStatus === 'ARCHIVED'
                ? 'Confirm Archive'
                : 'Confirm Deactivate'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default FixedOverheadManager;
