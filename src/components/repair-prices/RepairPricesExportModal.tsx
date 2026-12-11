import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/services/api';
import { enqueueExportJob } from '@/hooks/useBackgroundJobs';
import { toast } from 'sonner';
import type { RepairPriceRecord } from '@/pages/dashboard/RepairPrices';

export type ExportFormat = 'xlsx' | 'csv';
export type ExportScope =
  | 'all'
  | 'filtered'
  | 'current_view'
  | 'brands'
  | 'models'
  | 'categories'
  | 'selected';

interface RepairPricesExportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  records: RepairPriceRecord[];
  currentPath: string[];
  globalSearch: string;
  statusFilter: 'ALL' | 'ACTIVE' | 'INACTIVE';
  sortBy: 'name' | 'priceAsc' | 'priceDesc' | 'updatedAt';
  selectedServiceIds: Set<string>;
}

export default function RepairPricesExportModal({
  open,
  onOpenChange,
  records,
  currentPath,
  globalSearch,
  statusFilter,
  sortBy,
  selectedServiceIds,
}: RepairPricesExportModalProps) {
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const [scope, setScope] = useState<ExportScope>('all');
  const [exportStatus, setExportStatus] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [selectedBrands, setSelectedBrands] = useState<Set<string>>(new Set());
  const [selectedModels, setSelectedModels] = useState<Set<string>>(new Set());
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(new Set());
  const [optionSearch, setOptionSearch] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hasCurrentContext = currentPath.length > 0 || Boolean(globalSearch.trim());
  const hasSelectedRows = selectedServiceIds.size > 0;

  useEffect(() => {
    if (open) {
      setErrorMsg(null);
      setOptionSearch('');
      setExportStatus(statusFilter);
      if (selectedServiceIds.size > 0) {
        setScope('selected');
      } else if (globalSearch.trim() || currentPath.length > 0) {
        setScope('current_view');
      } else {
        setScope('all');
      }
      if (currentPath[0]) {
        setSelectedBrands(new Set([currentPath[0]]));
      } else {
        setSelectedBrands(new Set());
      }
      if (currentPath[0] && currentPath[1]) {
        setSelectedModels(new Set([`${currentPath[0]}::${currentPath[1]}`]));
      } else {
        setSelectedModels(new Set());
      }
      if (currentPath[2]) {
        setSelectedCategories(new Set([currentPath[2]]));
      } else {
        setSelectedCategories(new Set());
      }
    }
  }, [open, statusFilter, globalSearch, currentPath, selectedServiceIds.size]);

  const distinctBrands = useMemo(() => {
    const map = new Map<string, string>();
    records.forEach((r) => {
      const b = (r.brand || '').trim();
      if (b && !map.has(b.toLowerCase())) map.set(b.toLowerCase(), b);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const distinctModels = useMemo(() => {
    const map = new Map<string, { key: string; brand: string; model: string }>();
    records.forEach((r) => {
      const b = (r.brand || '').trim();
      const m = (r.model || '').trim();
      if (b && m) {
        const key = `${b}::${m}`;
        if (!map.has(key.toLowerCase())) {
          map.set(key.toLowerCase(), { key, brand: b, model: m });
        }
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`)
    );
  }, [records]);

  const distinctCategories = useMemo(() => {
    const map = new Map<string, string>();
    records.forEach((r) => {
      const c = (r.category || '').trim();
      if (c && !map.has(c.toLowerCase())) map.set(c.toLowerCase(), c);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const filteredBrandOptions = useMemo(() => {
    const q = optionSearch.trim().toLowerCase();
    return q ? distinctBrands.filter((b) => b.toLowerCase().includes(q)) : distinctBrands;
  }, [distinctBrands, optionSearch]);

  const filteredModelOptions = useMemo(() => {
    const q = optionSearch.trim().toLowerCase();
    return q
      ? distinctModels.filter((m) =>
          `${m.brand} ${m.model}`.toLowerCase().includes(q)
        )
      : distinctModels;
  }, [distinctModels, optionSearch]);

  const filteredCategoryOptions = useMemo(() => {
    const q = optionSearch.trim().toLowerCase();
    return q
      ? distinctCategories.filter((c) => c.toLowerCase().includes(q))
      : distinctCategories;
  }, [distinctCategories, optionSearch]);

  // Estimate matching record count accurately
  const matchingCount = useMemo(() => {
    let list = records;
    if (exportStatus !== 'ALL') {
      list = list.filter((r) => r.status === exportStatus);
    }

    if (scope === 'selected') {
      list = list.filter((r) => selectedServiceIds.has(r.id));
    } else if (scope === 'brands') {
      const set = new Set(Array.from(selectedBrands).map((b) => b.toLowerCase()));
      list = set.size > 0 ? list.filter((r) => set.has((r.brand || '').trim().toLowerCase())) : [];
    } else if (scope === 'models') {
      const set = new Set(Array.from(selectedModels).map((m) => m.toLowerCase()));
      list =
        set.size > 0
          ? list.filter((r) =>
              set.has(`${(r.brand || '').trim()}::${(r.model || '').trim()}`.toLowerCase())
            )
          : [];
    } else if (scope === 'categories') {
      const set = new Set(Array.from(selectedCategories).map((c) => c.toLowerCase()));
      list = set.size > 0 ? list.filter((r) => set.has((r.category || '').trim().toLowerCase())) : [];
    } else if (scope === 'current_view') {
      if (globalSearch.trim()) {
        const tokens = globalSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
        list = list.filter((item) => {
          const text = [
            item.brand,
            item.model,
            item.variant || '',
            item.category,
            item.problem || '',
            item.serviceName || '',
            item.description || '',
            item.notes || '',
            String(item.price),
          ]
            .join(' ')
            .toLowerCase();
          return tokens.every((t) => text.includes(t));
        });
      } else {
        if (currentPath[0]) {
          list = list.filter((r) => (r.brand || '').toLowerCase() === currentPath[0].toLowerCase());
        }
        if (currentPath[1]) {
          list = list.filter((r) => (r.model || '').toLowerCase() === currentPath[1].toLowerCase());
        }
        if (currentPath[2]) {
          list = list.filter(
            (r) => (r.category || '').toLowerCase() === currentPath[2].toLowerCase()
          );
        }
      }
    } else if (scope === 'filtered') {
      if (globalSearch.trim()) {
        const tokens = globalSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
        list = list.filter((item) => {
          const text = [
            item.brand,
            item.model,
            item.variant || '',
            item.category,
            item.problem || '',
            item.serviceName || '',
            item.description || '',
            item.notes || '',
            String(item.price),
          ]
            .join(' ')
            .toLowerCase();
          return tokens.every((t) => text.includes(t));
        });
      }
    }

    return list.length;
  }, [
    records,
    exportStatus,
    scope,
    selectedServiceIds,
    selectedBrands,
    selectedModels,
    selectedCategories,
    globalSearch,
    currentPath,
  ]);

  const toggleSetItem = (
    setter: React.Dispatch<React.SetStateAction<Set<string>>>,
    value: string
  ) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  };

  const buildExportParamsObject = () => {
    const payload: Record<string, string> = {
      format,
      scope,
      status: exportStatus,
      sortBy,
    };
    if (globalSearch.trim() && (scope === 'filtered' || scope === 'current_view')) {
      payload.search = globalSearch.trim();
    }
    if (scope === 'current_view' && !globalSearch.trim()) {
      if (currentPath[0]) payload.currentBrand = currentPath[0];
      if (currentPath[1]) payload.currentModel = currentPath[1];
      if (currentPath[2]) payload.currentCategory = currentPath[2];
    }
    if (scope === 'brands') {
      payload.brands = Array.from(selectedBrands).join(',');
    }
    if (scope === 'models') {
      payload.models = Array.from(selectedModels).join(',');
    }
    if (scope === 'categories') {
      payload.categories = Array.from(selectedCategories).join(',');
    }
    if (scope === 'selected') {
      payload.ids = Array.from(selectedServiceIds).join(',');
    }
    return payload;
  };

  const validateScopeSelections = () => {
    setErrorMsg(null);
    if (scope === 'brands' && selectedBrands.size === 0) {
      setErrorMsg('Please select at least one brand to export.');
      return false;
    }
    if (scope === 'models' && selectedModels.size === 0) {
      setErrorMsg('Please select at least one model to export.');
      return false;
    }
    if (scope === 'categories' && selectedCategories.size === 0) {
      setErrorMsg('Please select at least one category to export.');
      return false;
    }
    if (scope === 'selected' && selectedServiceIds.size === 0) {
      setErrorMsg('No services are currently selected in the table.');
      return false;
    }
    return true;
  };

  const handleQueueExport = async () => {
    if (!validateScopeSelections()) return;
    try {
      setIsExporting(true);
      await enqueueExportJob('REPAIR_PRICES_EXPORT', buildExportParamsObject());
      onOpenChange(false);
    } catch (err: any) {
      const msg = err?.message || 'Failed to queue background export.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsExporting(false);
    }
  };

  const handleExport = async () => {
    if (!validateScopeSelections()) return;

    try {
      setIsExporting(true);
      const params = new URLSearchParams(buildExportParamsObject());
      const dateStr = new Date().toISOString().slice(0, 10);
      await api.download(
        `/repair-prices/export?${params.toString()}`,
        `MTS_LAB_Service_Prices_${dateStr}.${format}`
      );
      toast.success(
        `Exported ${matchingCount} service price record${matchingCount === 1 ? '' : 's'} as .${format.toUpperCase()}.`
      );
      onOpenChange(false);
    } catch (err: any) {
      const msg = err?.message || 'Export failed. Please try again.';
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => !isExporting && onOpenChange(next)}>
      <DialogContent className="mts-modal-surface w-[95vw] sm:max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-7 shadow-2xl max-h-[90dvh] flex flex-col gap-0 overflow-hidden">
        <DialogHeader className="pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 border border-emerald-200/70 dark:border-emerald-800/60 flex items-center justify-center shrink-0">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-lg sm:text-xl font-black text-slate-950 dark:text-white tracking-tight">
                Export Services & Repair Prices
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
                Download structured Excel or CSV files that can also be edited and re-imported safely.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto py-5 space-y-5 pr-1">
          {/* Format Selection */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              1. Export File Format
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setFormat('xlsx')}
                className={`flex items-start gap-3 p-3.5 rounded-2xl border text-left transition-all ${
                  format === 'xlsx'
                    ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-500 dark:border-emerald-500 ring-1 ring-emerald-500/30'
                    : 'bg-slate-50/60 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <FileSpreadsheet
                  className={`w-5 h-5 mt-0.5 shrink-0 ${
                    format === 'xlsx'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-slate-900 dark:text-white">
                      Excel (.xlsx)
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300">
                      Recommended
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Formatted workbook with sized columns and NPR values ready for bulk editing.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setFormat('csv')}
                className={`flex items-start gap-3 p-3.5 rounded-2xl border text-left transition-all ${
                  format === 'csv'
                    ? 'bg-indigo-50/70 dark:bg-indigo-950/30 border-indigo-500 dark:border-indigo-500 ring-1 ring-indigo-500/30'
                    : 'bg-slate-50/60 dark:bg-slate-800/50 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <FileText
                  className={`w-5 h-5 mt-0.5 shrink-0 ${
                    format === 'csv'
                      ? 'text-indigo-600 dark:text-indigo-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                />
                <div className="min-w-0">
                  <span className="font-bold text-sm text-slate-900 dark:text-white block">
                    CSV (.csv)
                  </span>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    UTF-8 BOM comma-separated file compatible with Excel, Sheets, and ERP tools.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Scope Selection */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              2. Export Scope
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {[
                {
                  id: 'all' as const,
                  title: 'All Catalog Records',
                  desc: `All ${records.length} services across every brand & model`,
                },
                {
                  id: 'current_view' as const,
                  title: 'Current Folder / View',
                  desc: hasCurrentContext
                    ? globalSearch.trim()
                      ? `Search: "${globalSearch.trim()}"`
                      : `Path: ${currentPath.join(' / ')}`
                    : 'Currently at root (exports entire catalog)',
                },
                {
                  id: 'filtered' as const,
                  title: 'Filtered & Search Results',
                  desc: globalSearch.trim()
                    ? `Matches "${globalSearch.trim()}" with status filter`
                    : 'Applies selected status filter & sort order',
                },
                {
                  id: 'brands' as const,
                  title: 'Specific Brand(s)',
                  desc: 'Pick one or multiple smartphone brands',
                },
                {
                  id: 'models' as const,
                  title: 'Specific Model(s)',
                  desc: 'Pick one or multiple device models',
                },
                {
                  id: 'categories' as const,
                  title: 'Specific Category(ies)',
                  desc: 'e.g. Display, Battery, Charging, Camera',
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setScope(opt.id);
                    setOptionSearch('');
                  }}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    scope === opt.id
                      ? 'bg-slate-900 dark:bg-indigo-600/20 border-slate-900 dark:border-indigo-400 text-white dark:text-white'
                      : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="font-bold text-xs">{opt.title}</div>
                  <div
                    className={`text-[11px] mt-0.5 line-clamp-1 ${
                      scope === opt.id
                        ? 'text-slate-300 dark:text-indigo-200'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {opt.desc}
                  </div>
                </button>
              ))}

              {hasSelectedRows && (
                <button
                  type="button"
                  onClick={() => setScope('selected')}
                  className={`p-3 rounded-xl border text-left transition-all sm:col-span-2 ${
                    scope === 'selected'
                      ? 'bg-slate-900 dark:bg-indigo-600/20 border-slate-900 dark:border-indigo-400 text-white'
                      : 'bg-white dark:bg-slate-800/60 border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="font-bold text-xs">
                    Checked Services Only ({selectedServiceIds.size} selected)
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 ${
                      scope === 'selected'
                        ? 'text-slate-300 dark:text-indigo-200'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Export only the rows currently checked in the list view.
                  </div>
                </button>
              )}
            </div>
          </div>

          {/* Multi-select Picker when scope is brands / models / categories */}
          {(scope === 'brands' || scope === 'models' || scope === 'categories') && (
            <div className="mts-surface-secondary p-3.5 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/40 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  {scope === 'brands' &&
                    `Select Brands (${selectedBrands.size} selected)`}
                  {scope === 'models' &&
                    `Select Device Models (${selectedModels.size} selected)`}
                  {scope === 'categories' &&
                    `Select Categories (${selectedCategories.size} selected)`}
                </span>
                <div className="flex items-center gap-2">
                  <Input
                    value={optionSearch}
                    onChange={(e) => setOptionSearch(e.target.value)}
                    placeholder="Filter list..."
                    className="mts-input-surface h-8 w-44 text-xs rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (scope === 'brands') setSelectedBrands(new Set());
                      if (scope === 'models') setSelectedModels(new Set());
                      if (scope === 'categories') setSelectedCategories(new Set());
                    }}
                    className="text-[11px] font-bold text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white px-2 py-1"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                {scope === 'brands' &&
                  filteredBrandOptions.map((brand) => {
                    const checked = selectedBrands.has(brand);
                    return (
                      <label
                        key={brand}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          checked
                            ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700 text-indigo-950 dark:text-indigo-200'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSetItem(setSelectedBrands, brand)}
                          className="w-3.5 h-3.5 rounded cursor-pointer"
                        />
                        <span className="truncate">{brand}</span>
                      </label>
                    );
                  })}

                {scope === 'models' &&
                  filteredModelOptions.map((m) => {
                    const checked = selectedModels.has(m.key);
                    return (
                      <label
                        key={m.key}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          checked
                            ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700 text-indigo-950 dark:text-indigo-200'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSetItem(setSelectedModels, m.key)}
                          className="w-3.5 h-3.5 rounded cursor-pointer"
                        />
                        <span className="truncate">
                          <span className="text-slate-400 dark:text-slate-500 font-medium">
                            {m.brand} ·{' '}
                          </span>
                          {m.model}
                        </span>
                      </label>
                    );
                  })}

                {scope === 'categories' &&
                  filteredCategoryOptions.map((cat) => {
                    const checked = selectedCategories.has(cat);
                    return (
                      <label
                        key={cat}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          checked
                            ? 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-700 text-indigo-950 dark:text-indigo-200'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSetItem(setSelectedCategories, cat)}
                          className="w-3.5 h-3.5 rounded cursor-pointer"
                        />
                        <span className="truncate">{cat}</span>
                      </label>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Status Filter */}
          <div className="space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" />
              <span>3. Service Status Inclusion</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { value: 'ALL' as const, label: 'All (Active + Inactive)' },
                { value: 'ACTIVE' as const, label: 'Active Only' },
                { value: 'INACTIVE' as const, label: 'Inactive Only' },
              ].map((st) => (
                <button
                  key={st.value}
                  type="button"
                  onClick={() => setExportStatus(st.value)}
                  className={`h-9 px-3 rounded-xl border text-xs font-bold transition-colors ${
                    exportStatus === st.value
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {/* Summary Strip */}
          <div className="mts-surface-secondary flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
            <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>
                Includes Service ID, Brand, Model, Variant, Category, Service Name, Price (NPR),
                Price Type, Status & Turnaround.
              </span>
            </div>
            <div className="text-xs font-black text-slate-900 dark:text-white shrink-0 tabular-nums">
              {matchingCount} {matchingCount === 1 ? 'record' : 'records'} ready
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        <DialogFooter className="pt-4 border-t border-slate-100 dark:border-slate-800 flex-col-reverse sm:flex-row gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isExporting}
            className="mts-btn-secondary rounded-xl h-10 px-4 text-xs font-bold border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
          >
            <X className="w-3.5 h-3.5 mr-1.5" />
            Cancel
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handleQueueExport}
            disabled={isExporting}
            className="rounded-xl h-10 px-4 text-xs font-bold border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
          >
            Queue in Background
          </Button>
          <Button
            type="button"
            onClick={handleExport}
            disabled={isExporting}
            className="rounded-xl h-10 px-5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                Generating .{format.toUpperCase()}...
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Download {format.toUpperCase()} ({matchingCount})
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
