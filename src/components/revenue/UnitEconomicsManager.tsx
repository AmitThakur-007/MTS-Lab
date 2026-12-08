import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Package,
  Plus,
  Edit3,
  Archive,
  RefreshCw,
  Calculator,
  Link2,
  X,
  CheckCircle2,
  AlertCircle,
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
  DIRECT_COST_COMPONENT_FIELDS,
  DirectCostMode,
  ExtraDirectCostItem,
  VolumeClassification,
  calculateContributionPerUnit,
  calculateDirectCostPerUnit,
  calculateGrossMarginPct,
  calculateMarkupPct,
  AllocationMethod,
} from '@/lib/financialEngine';
import { UnitEconomicsSectionSkeleton } from '@/components/common/SkeletonLoaders';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { UnitEconomicsCalculator } from './UnitEconomicsCalculator';
import { toast } from 'sonner';

interface UnitEconomicsManagerProps {
  reportingMonth: string;
  onReportingMonthChange: (month: string) => void;
  onDataChanged?: () => void;
  canEdit?: boolean;
}

interface CatalogSources {
  repairServices: Array<{ id: string; brand: string; model: string; category: string; serviceName: string; price: number }>;
  products: Array<{ id: string; name: string; category: string; price: number; discountPrice?: number | null }>;
  inventoryItems: Array<{ id: string; name: string; sku?: string | null; category: string; purchasePrice?: number | null; sellingPrice?: number | null }>;
}

const DEFAULT_CATEGORIES = [
  'Display & Touch Replacement',
  'Glass & OCA Replacement',
  'Battery Replacement',
  'Charging Port / PCB Flex',
  'Motherboard & IC Repair',
  'Accessories & Retail',
  'Other Repair Service',
];

export const UnitEconomicsManager: React.FC<UnitEconomicsManagerProps> = ({
  reportingMonth,
  onReportingMonthChange,
  onDataChanged,
  canEdit = true,
}) => {
  const { isCollapsed } = useDashboardSidebar();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const fetchSeqRef = useRef(0);
  const [totalMonthlyOverhead, setTotalMonthlyOverhead] = useState<number>(0);
  const [allocationMethod, setAllocationMethod] = useState<AllocationMethod>('REVENUE_WEIGHTED');
  const [volumeFilter, setVolumeFilter] = useState<'ALL' | VolumeClassification>('ALL');
  const [search, setSearch] = useState('');
  const [catalogSources, setCatalogSources] = useState<CatalogSources>({
    repairServices: [],
    products: [],
    inventoryItems: [],
  });

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmArchiveItem, setConfirmArchiveItem] = useState<any | null>(null);
  const [archiving, setArchiving] = useState(false);

  // Form fields
  const [sourceLinkKey, setSourceLinkKey] = useState<string>('CUSTOM');
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('Display & Touch Replacement');
  const [directCostMode, setDirectCostMode] = useState<DirectCostMode>('CONSOLIDATED');
  const [directCostConsolidated, setDirectCostConsolidated] = useState('0');
  const [componentCosts, setComponentCosts] = useState<Record<string, string>>({
    sparePartCost: '0',
    inboundTransportCost: '0',
    customsImportCost: '0',
    packagingCost: '0',
    adhesiveOcaCost: '0',
    consumablesCost: '0',
    otherDirectCost: '0',
  });
  const [extraComponents, setExtraComponents] = useState<Array<{ label: string; amount: string }>>([]);
  const [sellingPricePerUnit, setSellingPricePerUnit] = useState('0');
  const [monthlyVolume, setMonthlyVolume] = useState('0');
  const [formMonth, setFormMonth] = useState(reportingMonth);
  const [volumeClassification, setVolumeClassification] = useState<VolumeClassification>('ACTUAL');
  const [description, setDescription] = useState('');

  const fetchItems = async () => {
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      setLoadError(null);
      const [ueRes, allocRes]: any[] = await Promise.all([
        api.get('/revenue/unit-economics', {
          params: {
            reportingMonth,
            volumeClassification: volumeFilter,
          },
        }),
        api.get('/revenue/allocation', {
          params: { reportingMonth },
        }).catch(() => null),
      ]);
      if (seq !== fetchSeqRef.current) return;
      if (ueRes?.success) {
        setItems(ueRes.items || []);
        setHasLoaded(true);
      }
      if (allocRes?.success) {
        setTotalMonthlyOverhead(Number(allocRes.overheadSummary?.totalMonthlyOverhead || 0));
        if (allocRes.savedConfig?.method) {
          setAllocationMethod(allocRes.savedConfig.method);
        } else if (allocRes.calculation?.method) {
          setAllocationMethod(allocRes.calculation.method);
        }
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      const msg = err?.response?.data?.error || 'Failed to load unit economics lines';
      setLoadError(msg);
      toast.error(msg);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const fetchCatalog = async () => {
    try {
      const res: any = await api.get('/revenue/catalog-sources');
      if (res?.success) {
        setCatalogSources({
          repairServices: res.repairServices || [],
          products: res.products || [],
          inventoryItems: res.inventoryItems || [],
        });
      }
    } catch {
      // Optional catalog bridge; user can still create lines directly
    }
  };

  useEffect(() => {
    fetchItems();
  }, [reportingMonth, volumeFilter]);

  useEffect(() => {
    if (!isModalOpen) {
      setFormMonth(reportingMonth);
    }
  }, [reportingMonth, isModalOpen]);

  useEffect(() => {
    fetchCatalog();
  }, []);

  const computedDirectCost = useMemo(() => {
    try {
      const extras: ExtraDirectCostItem[] = extraComponents
        .filter((e) => e.label.trim())
        .map((e) => ({ label: e.label.trim(), amount: Math.max(0, Number(e.amount) || 0) }));
      return calculateDirectCostPerUnit({
        directCostMode,
        directCostPerUnit: Math.max(0, Number(directCostConsolidated) || 0),
        sparePartCost: Math.max(0, Number(componentCosts.sparePartCost) || 0),
        inboundTransportCost: Math.max(0, Number(componentCosts.inboundTransportCost) || 0),
        customsImportCost: Math.max(0, Number(componentCosts.customsImportCost) || 0),
        packagingCost: Math.max(0, Number(componentCosts.packagingCost) || 0),
        adhesiveOcaCost: Math.max(0, Number(componentCosts.adhesiveOcaCost) || 0),
        consumablesCost: Math.max(0, Number(componentCosts.consumablesCost) || 0),
        otherDirectCost: Math.max(0, Number(componentCosts.otherDirectCost) || 0),
        extraCostComponents: extras,
      });
    } catch {
      return 0;
    }
  }, [directCostMode, directCostConsolidated, componentCosts, extraComponents]);

  const previewSellingPrice = Math.max(0, Number(sellingPricePerUnit) || 0);
  const previewContribution = calculateContributionPerUnit(previewSellingPrice, computedDirectCost);
  const previewGrossMargin = calculateGrossMarginPct(previewSellingPrice, computedDirectCost);
  const previewMarkup = calculateMarkupPct(previewSellingPrice, computedDirectCost);

  const openCreateModal = () => {
    setEditingId(null);
    setSourceLinkKey('CUSTOM');
    setName('');
    setSku('');
    setCategory('Display & Touch Replacement');
    setDirectCostMode('CONSOLIDATED');
    setDirectCostConsolidated('0');
    setComponentCosts({
      sparePartCost: '0',
      inboundTransportCost: '0',
      customsImportCost: '0',
      packagingCost: '0',
      adhesiveOcaCost: '0',
      consumablesCost: '0',
      otherDirectCost: '0',
    });
    setExtraComponents([]);
    setSellingPricePerUnit('0');
    setMonthlyVolume('0');
    setFormMonth(reportingMonth);
    setVolumeClassification('ACTUAL');
    setDescription('');
    setIsModalOpen(true);
  };

  const openEditModal = (item: any) => {
    setEditingId(item.id);
    setSourceLinkKey(item.sourceType && item.sourceId ? `${item.sourceType}:${item.sourceId}` : 'CUSTOM');
    setName(item.name || '');
    setSku(item.sku || '');
    setCategory(item.category || 'Display & Touch Replacement');
    setDirectCostMode(item.directCostMode === 'ITEMIZED' ? 'ITEMIZED' : 'CONSOLIDATED');
    setDirectCostConsolidated(String(item.directCostPerUnit ?? 0));
    setComponentCosts({
      sparePartCost: String(item.sparePartCost ?? 0),
      inboundTransportCost: String(item.inboundTransportCost ?? 0),
      customsImportCost: String(item.customsImportCost ?? 0),
      packagingCost: String(item.packagingCost ?? 0),
      adhesiveOcaCost: String(item.adhesiveOcaCost ?? 0),
      consumablesCost: String(item.consumablesCost ?? 0),
      otherDirectCost: String(item.otherDirectCost ?? 0),
    });
    setExtraComponents(
      Array.isArray(item.extraCostComponents)
        ? item.extraCostComponents.map((e: any) => ({ label: e.label || '', amount: String(e.amount ?? 0) }))
        : []
    );
    setSellingPricePerUnit(String(item.sellingPricePerUnit ?? 0));
    setMonthlyVolume(String(item.monthlyVolume ?? 0));
    setFormMonth(item.reportingMonth || reportingMonth);
    setVolumeClassification(item.volumeClassification === 'PROJECTED' ? 'PROJECTED' : 'ACTUAL');
    setDescription(item.description || '');
    setIsModalOpen(true);
  };

  const handleCatalogSelection = (value: string) => {
    setSourceLinkKey(value);
    if (value === 'CUSTOM') return;

    const [type, id] = value.split(':');
    if (type === 'REPAIR_SERVICE') {
      const svc = catalogSources.repairServices.find((s) => s.id === id);
      if (svc) {
        setName(`${svc.brand} ${svc.model} — ${svc.serviceName}`.trim());
        setCategory(svc.category || 'Display & Touch Replacement');
        setSellingPricePerUnit(String(svc.price || 0));
      }
    } else if (type === 'PRODUCT') {
      const prod = catalogSources.products.find((p) => p.id === id);
      if (prod) {
        setName(prod.name);
        setCategory(prod.category || 'Accessories & Retail');
        setSellingPricePerUnit(String(prod.discountPrice || prod.price || 0));
      }
    } else if (type === 'INVENTORY_ITEM') {
      const inv = catalogSources.inventoryItems.find((i) => i.id === id);
      if (inv) {
        setName(inv.name);
        setSku(inv.sku || '');
        setCategory(inv.category || 'Spare Parts');
        if (inv.purchasePrice) {
          setDirectCostMode('ITEMIZED');
          setComponentCosts((prev) => ({ ...prev, sparePartCost: String(inv.purchasePrice) }));
        }
        if (inv.sellingPrice) {
          setSellingPricePerUnit(String(inv.sellingPrice));
        }
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.error('Product or service name is required.');
    const parsedPrice = Number(sellingPricePerUnit);
    const parsedVolume = Number(monthlyVolume);
    const parsedDirect =
      directCostMode === 'CONSOLIDATED' ? Number(directCostConsolidated) : computedDirectCost;

    if (sellingPricePerUnit.trim() === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return toast.error('Selling price must be a non-negative number.');
    }
    if (!Number.isFinite(parsedDirect) || parsedDirect < 0) {
      return toast.error('Direct cost per unit must be a non-negative number.');
    }
    if (monthlyVolume.trim() === '' || !Number.isFinite(parsedVolume) || parsedVolume < 0 || !Number.isInteger(parsedVolume)) {
      return toast.error('Monthly sales volume must be a whole non-negative integer.');
    }

    const [sourceType, sourceId] = sourceLinkKey.includes(':') ? sourceLinkKey.split(':') : ['CUSTOM', null];

    const payload = {
      name: name.trim(),
      sku: sku.trim() || null,
      category: category.trim(),
      sourceType,
      sourceId,
      directCostMode,
      directCostPerUnit: parsedDirect,
      sparePartCost: Number(componentCosts.sparePartCost) || 0,
      inboundTransportCost: Number(componentCosts.inboundTransportCost) || 0,
      customsImportCost: Number(componentCosts.customsImportCost) || 0,
      packagingCost: Number(componentCosts.packagingCost) || 0,
      adhesiveOcaCost: Number(componentCosts.adhesiveOcaCost) || 0,
      consumablesCost: Number(componentCosts.consumablesCost) || 0,
      otherDirectCost: Number(componentCosts.otherDirectCost) || 0,
      extraCostComponents: extraComponents
        .filter((item) => item.label.trim())
        .map((item) => ({ label: item.label.trim(), amount: Math.max(0, Number(item.amount) || 0) })),
      sellingPricePerUnit: parsedPrice,
      monthlyVolume: parsedVolume,
      reportingMonth: formMonth,
      volumeClassification,
      description: description.trim() || null,
    };

    try {
      setSaving(true);
      if (editingId) {
        await api.put(`/revenue/unit-economics/${editingId}`, payload);
        toast.success('Unit economics line updated');
      } else {
        await api.post('/revenue/unit-economics', payload);
        toast.success('Unit economics line added');
      }
      setIsModalOpen(false);
      await fetchItems();
      onDataChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to save unit economics line');
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async () => {
    if (!confirmArchiveItem || !canEdit) return;
    try {
      setArchiving(true);
      await api.delete(`/revenue/unit-economics/${confirmArchiveItem.id}`);
      toast.success(`Archived "${confirmArchiveItem.name}"`);
      setConfirmArchiveItem(null);
      await fetchItems();
      onDataChanged?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to archive unit economics line');
    } finally {
      setArchiving(false);
    }
  };

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        (i.name || '').toLowerCase().includes(q) ||
        (i.sku || '').toLowerCase().includes(q) ||
        (i.category || '').toLowerCase().includes(q)
    );
  }, [items, search]);

  const totals = useMemo(() => {
    return filteredItems.reduce(
      (acc, i) => {
        const rev = Number(i.sellingPricePerUnit || 0) * Number(i.monthlyVolume || 0);
        const direct = Number(i.directCostPerUnit || 0) * Number(i.monthlyVolume || 0);
        acc.revenue += rev;
        acc.direct += direct;
        acc.contribution += rev - direct;
        acc.units += Number(i.monthlyVolume || 0);
        return acc;
      },
      { revenue: 0, direct: 0, contribution: 0, units: 0 }
    );
  }, [filteredItems]);

  if (loading && !hasLoaded) {
    return <UnitEconomicsSectionSkeleton isCollapsed={isCollapsed} />;
  }

  return (
    <div className="space-y-6 min-w-0" aria-busy={loading}>
    <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
      <CardHeader className="p-4 sm:p-5 pb-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Package className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Product &amp; Service Unit Economics</span>
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
              Track direct component costs, selling prices, sales volume, and contribution margins without duplicating catalogs or double-counting overhead.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={fetchItems}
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
                <span>Add Product / Service</span>
              </Button>
            )}
          </div>
        </div>

        {/* Period & Filters Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-2.5 pt-4 min-w-0">
          <Input
            placeholder="Search name, SKU, or category..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="sm:col-span-2 xl:col-span-2 h-9 text-xs font-medium rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
          />
          <div className="flex items-center gap-2 min-w-0">
            <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">Month:</Label>
            <Input
              type="month"
              value={reportingMonth}
              onChange={(e) => e.target.value && onReportingMonthChange(e.target.value)}
              className="h-9 text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100 dark:[color-scheme:dark]"
            />
          </div>
          <Select value={volumeFilter} onValueChange={(v) => setVolumeFilter(v as 'ALL' | VolumeClassification)}>
            <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
              <SelectValue placeholder="Volume Type" />
            </SelectTrigger>
            <SelectContent className="rounded-xl shadow-xl">
              <SelectItem value="ALL" className="text-xs font-bold">Actual &amp; Projected</SelectItem>
              <SelectItem value="ACTUAL" className="text-xs font-bold">Actual Sales Volume</SelectItem>
              <SelectItem value="PROJECTED" className="text-xs font-bold">Projected Volume</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex items-center xl:justify-end min-w-0">
            <div className="bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-xl text-xs font-bold text-slate-700 dark:text-slate-200 truncate max-w-full">
              Contribution: <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums">{formatNPR(totals.contribution)}</span>
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0 min-w-0">
        {loadError && !hasLoaded ? (
          <div className="py-12 px-4 text-center space-y-2.5">
            <AlertCircle className="w-7 h-7 text-rose-500 mx-auto" />
            <p className="text-sm font-bold text-slate-800 dark:text-slate-200">{loadError}</p>
            <Button type="button" size="sm" variant="outline" onClick={fetchItems} className="rounded-xl text-xs font-bold cursor-pointer">
              Retry Loading
            </Button>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
              No unit economics lines recorded for {reportingMonth}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Add a smartphone repair service or retail product (or link an existing catalog item) to calculate contribution margin, markup, and break-even volume.
            </p>
            {canEdit && (
              <Button
                type="button"
                size="sm"
                onClick={openCreateModal}
                className="mt-2 rounded-xl bg-slate-950 dark:bg-indigo-600 text-white text-xs font-bold h-9 px-4 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 mr-1.5" />
                Create First Line
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Mobile / Tablet Stacked Cards (< xl) */}
            <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 min-w-0">
              {filteredItems.map((item) => {
                const c = Number(item.directCostPerUnit || 0);
                const p = Number(item.sellingPricePerUnit || 0);
                const q = Number(item.monthlyVolume || 0);
                const contrib = calculateContributionPerUnit(p, c);
                const gm = calculateGrossMarginPct(p, c);
                const markup = calculateMarkupPct(p, c);

                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-extrabold text-slate-900 dark:text-white break-words">{item.name}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.category} {item.sku ? `· SKU: ${item.sku}` : ''}
                        </div>
                      </div>
                      <Badge
                        variant="outline"
                        className="text-[10px] font-bold px-2 py-0.5 shrink-0 border-slate-200 dark:border-slate-700"
                      >
                        {item.volumeClassification}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800 font-mono text-[11px]">
                      <div>
                        <span className="font-sans text-[10px] text-slate-500 block">Direct Cost (C)</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">{formatNPR(c)}</span>
                      </div>
                      <div className="text-right">
                        <span className="font-sans text-[10px] text-slate-500 block">Selling Price (P)</span>
                        <span className="font-black text-slate-900 dark:text-white tabular-nums">{formatNPR(p)}</span>
                      </div>
                      <div>
                        <span className="font-sans text-[10px] text-slate-500 block">Contrib. / Unit</span>
                        <span className={`font-black tabular-nums ${contrib >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {formatNPR(contrib)}
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="font-sans text-[10px] text-slate-500 block">Margin / Markup</span>
                        <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums">
                          {formatPercent(gm)} / {formatPercent(markup)}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300 tabular-nums">
                        {q.toLocaleString()} units/mo · Rev: {formatNPR(p * q)}
                      </span>
                      {canEdit && (
                        <div className="flex items-center gap-1.5">
                          <Button type="button" size="sm" variant="outline" onClick={() => openEditModal(item)} className="h-8 px-2.5 text-[11px] rounded-lg cursor-pointer">
                            <Edit3 className="w-3 h-3 mr-1" /> Edit
                          </Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => setConfirmArchiveItem(item)} className="h-8 px-2 text-[11px] rounded-lg text-rose-600 border-rose-200 dark:border-rose-900 cursor-pointer">
                            <Archive className="w-3 h-3" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (>= xl) */}
            <div className="hidden xl:block mts-table-scroll min-w-0 w-full">
              <table className={`w-full min-w-0 xl:min-w-0 xl:table-fixed text-left border-collapse ${isCollapsed ? 'text-xs' : 'text-[11px] 2xl:text-xs'}`}>
                <colgroup>
                  <col className="w-[21%]" />
                  <col className="w-[10.5%]" />
                  <col className="w-[10.5%]" />
                  <col className="w-[10.5%]" />
                  <col className="w-[9%]" />
                  <col className="w-[9%]" />
                  <col className="w-[9%]" />
                  <col className="w-[12%]" />
                  <col className="w-[8.5%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="px-3 2xl:px-4 py-3">Product / Service</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Direct Cost (C)</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Price (P)</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Contribution</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Gross Margin</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Markup</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Volume (Q)</th>
                    <th className="px-2 2xl:px-3 py-3 text-right">Monthly Rev.</th>
                    <th className="px-3 2xl:px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                  {filteredItems.map((item) => {
                    const c = Number(item.directCostPerUnit || 0);
                    const p = Number(item.sellingPricePerUnit || 0);
                    const q = Number(item.monthlyVolume || 0);
                    const contrib = calculateContributionPerUnit(p, c);
                    const gm = calculateGrossMarginPct(p, c);
                    const markup = calculateMarkupPct(p, c);

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="px-3 2xl:px-4 py-3 min-w-0">
                          <div title={item.name} className="font-extrabold text-slate-900 dark:text-white truncate">{item.name}</div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            <span>{item.category}</span>
                            {item.sku && <span> · SKU: {item.sku}</span>}
                            <span> · {item.directCostMode === 'ITEMIZED' ? 'Itemized' : 'Consolidated'}</span>
                          </div>
                        </td>
                        <td className="px-2 2xl:px-3 py-3 text-right font-mono font-bold tabular-nums whitespace-nowrap">{formatNPR(c)}</td>
                        <td className="px-2 2xl:px-3 py-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">{formatNPR(p)}</td>
                        <td className={`px-2 2xl:px-3 py-3 text-right font-mono font-black tabular-nums whitespace-nowrap ${contrib >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                          {formatNPR(contrib)}
                        </td>
                        <td className="px-2 2xl:px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">{formatPercent(gm)}</td>
                        <td className="px-2 2xl:px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">{formatPercent(markup)}</td>
                        <td className="px-2 2xl:px-3 py-3 text-right whitespace-nowrap">
                          <span className="font-mono font-bold tabular-nums">{q.toLocaleString()}</span>
                          <span className="block text-[9px] uppercase text-slate-400">{item.volumeClassification}</span>
                        </td>
                        <td className="px-2 2xl:px-3 py-3 text-right font-mono font-bold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                          {formatNPR(p * q)}
                        </td>
                        <td className="px-3 2xl:px-4 py-3 text-right whitespace-nowrap">
                          {canEdit && (
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => openEditModal(item)}
                                aria-label={`Edit ${item.name}`}
                                className="h-7 w-7 p-0 rounded-lg cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setConfirmArchiveItem(item)}
                                aria-label={`Archive ${item.name}`}
                                className="h-7 w-7 p-0 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          )}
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

      {/* Create / Edit Unit Economics Modal */}
      <Dialog open={isModalOpen} onOpenChange={(open) => !open && setIsModalOpen(false)}>
        <DialogContent className="mts-modal-surface sm:max-w-[680px] max-h-[90dvh] overflow-y-auto rounded-2xl p-4 sm:p-6 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <DialogHeader>
            <DialogTitle className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Calculator className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              {editingId ? 'Edit Product / Service Unit Economics' : 'Add Product / Service Unit Economics'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              Enter direct unit costs only. Fixed overhead (rent, salaries, utilities) is allocated separately to avoid double-counting.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4 pt-2">
            {/* Existing Catalog Link */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-slate-400" />
                Link Existing MTS Lab Catalog Item (Optional)
              </Label>
              <Select value={sourceLinkKey} onValueChange={handleCatalogSelection}>
                <SelectTrigger className="h-10 rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue placeholder="Custom entry or select from catalog" />
                </SelectTrigger>
                <SelectContent className="rounded-xl max-h-72">
                  <SelectItem value="CUSTOM" className="text-xs font-bold">Custom Product / Repair Service</SelectItem>
                  {catalogSources.repairServices.slice(0, 60).map((s) => (
                    <SelectItem key={`rs-${s.id}`} value={`REPAIR_SERVICE:${s.id}`} className="text-xs">
                      [Service] {s.brand} {s.model} — {s.serviceName} ({formatNPR(s.price)})
                    </SelectItem>
                  ))}
                  {catalogSources.products.slice(0, 60).map((p) => (
                    <SelectItem key={`pr-${p.id}`} value={`PRODUCT:${p.id}`} className="text-xs">
                      [Product] {p.name} ({formatNPR(p.discountPrice || p.price)})
                    </SelectItem>
                  ))}
                  {catalogSources.inventoryItems.slice(0, 60).map((i) => (
                    <SelectItem key={`inv-${i.id}`} value={`INVENTORY_ITEM:${i.id}`} className="text-xs">
                      [Inventory] {i.name} {i.sku ? `(${i.sku})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Product / Service Name *</Label>
                <Input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. iPhone 14 Pro OLED Display Replacement"
                  className="h-10 text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">SKU / Internal Reference</Label>
                <Input
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="e.g. MTS-DSP-IP14P"
                  className="h-10 text-xs font-mono rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Category *</Label>
                <Select value={category} onValueChange={setCategory}>
                  <SelectTrigger className="h-10 rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                    <SelectValue placeholder="Category" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {Array.from(new Set([...DEFAULT_CATEGORIES, category].filter(Boolean))).map((c) => (
                      <SelectItem key={c} value={c} className="text-xs font-semibold">
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Reporting Month *</Label>
                <Input
                  type="month"
                  required
                  value={formMonth}
                  onChange={(e) => setFormMonth(e.target.value)}
                  className="h-10 text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100 dark:[color-scheme:dark]"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Volume Classification *</Label>
                <Select value={volumeClassification} onValueChange={(v) => setVolumeClassification(v as VolumeClassification)}>
                  <SelectTrigger className="h-10 rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="ACTUAL" className="text-xs font-bold">Actual</SelectItem>
                    <SelectItem value="PROJECTED" className="text-xs font-bold">Projected</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Direct Cost Entry Mode Toggle */}
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white">Direct Cost Per Unit (C)</p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Choose consolidated total or itemized parts &amp; consumables breakdown.
                  </p>
                </div>
                <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setDirectCostMode('CONSOLIDATED')}
                    className={`px-2.5 py-1 text-[11px] font-bold rounded-lg cursor-pointer ${
                      directCostMode === 'CONSOLIDATED'
                        ? 'bg-slate-950 dark:bg-indigo-600 text-white'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Consolidated
                  </button>
                  <button
                    type="button"
                    onClick={() => setDirectCostMode('ITEMIZED')}
                    className={`px-2.5 py-1 text-[11px] font-bold rounded-lg cursor-pointer ${
                      directCostMode === 'ITEMIZED'
                        ? 'bg-slate-950 dark:bg-indigo-600 text-white'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    Itemized Breakdown
                  </button>
                </div>
              </div>

              {directCostMode === 'CONSOLIDATED' ? (
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Total Direct Cost per Unit (NPR)</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={directCostConsolidated}
                    onChange={(e) => setDirectCostConsolidated(e.target.value)}
                    className="h-10 font-mono text-sm font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {DIRECT_COST_COMPONENT_FIELDS.map((field) => (
                      <div key={field.key} className="space-y-1">
                        <Label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">{field.label}</Label>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={componentCosts[field.key] ?? '0'}
                          onChange={(e) =>
                            setComponentCosts((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className="h-9 font-mono text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-slate-100"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Additional custom direct cost components */}
                  {extraComponents.map((extra, idx) => (
                    <div key={idx} className="flex flex-col sm:flex-row sm:items-center gap-2">
                      <Input
                        placeholder="Custom material label"
                        value={extra.label}
                        onChange={(e) =>
                          setExtraComponents((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item))
                          )
                        }
                        className="h-9 flex-1 text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-slate-100"
                      />
                      <div className="flex items-center gap-2">
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          placeholder="0.00"
                          value={extra.amount}
                          onChange={(e) =>
                            setExtraComponents((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, amount: e.target.value } : item))
                            )
                          }
                          className="h-9 flex-1 sm:w-32 font-mono text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-slate-100"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setExtraComponents((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="Remove custom material line"
                          className="h-9 w-9 p-0 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  ))}

                  <div className="flex items-center justify-between pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setExtraComponents((prev) => [...prev, { label: '', amount: '0' }])}
                      className="h-8 text-[11px] font-bold rounded-lg cursor-pointer"
                    >
                      <Plus className="w-3 h-3 mr-1" /> Add Material Line
                    </Button>
                    <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Auto Direct Cost (C):{' '}
                      <span className="font-mono font-black text-indigo-600 dark:text-indigo-400 tabular-nums">
                        {formatNPR(computedDirectCost)}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Selling Price per Unit (P in NPR) *</Label>
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={sellingPricePerUnit}
                  onChange={(e) => setSellingPricePerUnit(e.target.value)}
                  className="h-10 font-mono text-sm font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Monthly Sales Volume (Units Q) *</Label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={monthlyVolume}
                  onChange={(e) => setMonthlyVolume(e.target.value)}
                  className="h-10 font-mono text-sm font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Description / Notes (Optional)</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Assumptions, supplier grade, or repair notes"
                className="h-10 text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>

            {/* Live Formula Preview Strip */}
            <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 text-center text-xs">
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Contribution / Unit</span>
                <span className={`font-mono font-black tabular-nums ${previewContribution >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {formatNPR(previewContribution)}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Gross Margin</span>
                <span className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                  {formatPercent(previewGrossMargin)}
                </span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase text-slate-500 block">Markup</span>
                <span className="font-mono font-black text-slate-900 dark:text-white tabular-nums">
                  {formatPercent(previewMarkup)}
                </span>
              </div>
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
                {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Save Unit Economics'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {/* Archive Confirmation Dialog */}
      <Dialog open={Boolean(confirmArchiveItem)} onOpenChange={(open) => !open && setConfirmArchiveItem(null)}>
        <DialogContent className="mts-modal-surface sm:max-w-[420px] rounded-2xl p-6 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-slate-900 dark:text-white">
              Archive Unit Economics Line?
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              Archiving "{confirmArchiveItem?.name}" removes it from active monthly allocation calculations while preserving historical snapshots and audit logs.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-3 gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => setConfirmArchiveItem(null)} className="rounded-xl text-xs font-bold h-9 cursor-pointer">
              Cancel
            </Button>
            <Button type="button" disabled={archiving} onClick={handleArchive} className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold h-9 px-4 cursor-pointer">
              {archiving ? 'Archiving...' : 'Confirm Archive'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>

    <UnitEconomicsCalculator
      reportingMonth={reportingMonth}
      onReportingMonthChange={onReportingMonthChange}
      savedLines={items}
      totalMonthlyOverhead={totalMonthlyOverhead}
      defaultAllocationMethod={allocationMethod}
      canEdit={canEdit}
      onSaved={() => {
        fetchItems();
        onDataChanged?.();
      }}
    />
    </div>
  );
};

export default UnitEconomicsManager;
