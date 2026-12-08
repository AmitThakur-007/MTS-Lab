import React, { useState, useEffect, useMemo } from 'react';
import {
  Calculator,
  Save,
  RotateCcw,
  Plus,
  AlertTriangle,
  CheckCircle2,
  Info,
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
import { formatNPR, formatPercent } from '@/lib/format';
import {
  AllocationMethod,
  DIRECT_COST_COMPONENT_FIELDS,
  DirectCostMode,
  ExtraDirectCostItem,
  UnitEconomicsLineInput,
  VolumeClassification,
  allocateOverheadAndCalculate,
  calculateDirectCostPerUnit,
  calculateTargetSellingPrice,
} from '@/lib/financialEngine';
import { UnitEconomicsCalculatorSkeleton } from '@/components/common/SkeletonLoaders';
import { toast } from 'sonner';

interface UnitEconomicsCalculatorProps {
  reportingMonth: string;
  onReportingMonthChange: (month: string) => void;
  savedLines: any[];
  totalMonthlyOverhead: number;
  defaultAllocationMethod?: AllocationMethod;
  canEdit: boolean;
  loading?: boolean;
  onSaved?: () => void;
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

export const UnitEconomicsCalculator: React.FC<UnitEconomicsCalculatorProps> = ({
  reportingMonth,
  onReportingMonthChange,
  savedLines,
  totalMonthlyOverhead,
  defaultAllocationMethod = 'REVENUE_WEIGHTED',
  canEdit,
  loading = false,
  onSaved,
}) => {
  const [selectedLineId, setSelectedLineId] = useState<string>('__NEW__');
  const [name, setName] = useState('New Scenario Product / Service');
  const [sku, setSku] = useState('');
  const [category, setCategory] = useState('Display & Touch Replacement');
  const [directCostMode, setDirectCostMode] = useState<DirectCostMode>('CONSOLIDATED');
  const [directCostConsolidated, setDirectCostConsolidated] = useState('1000');
  const [componentCosts, setComponentCosts] = useState<Record<string, string>>({
    sparePartCost: '850',
    inboundTransportCost: '40',
    customsImportCost: '40',
    packagingCost: '15',
    adhesiveOcaCost: '30',
    consumablesCost: '25',
    otherDirectCost: '0',
  });
  const [extraCostComponents, setExtraCostComponents] = useState<ExtraDirectCostItem[]>([]);
  const [sellingPrice, setSellingPrice] = useState('1500');
  const [monthlyVolume, setMonthlyVolume] = useState('100');
  const [volumeClassification, setVolumeClassification] = useState<VolumeClassification>('PROJECTED');
  const [allocationMethod, setAllocationMethod] = useState<AllocationMethod>(defaultAllocationMethod);
  const [customSharePct, setCustomSharePct] = useState('100');
  const [targetMarginPct, setTargetMarginPct] = useState('20');
  const [saving, setSaving] = useState(false);

  const selectedSavedLine = useMemo(
    () => savedLines.find((l) => l.id === selectedLineId) || null,
    [savedLines, selectedLineId]
  );

  const applySavedLine = (line: any) => {
    if (!line) return;
    setName(line.name || '');
    setSku(line.sku || '');
    setCategory(line.category || 'Display & Touch Replacement');
    setDirectCostMode(line.directCostMode === 'ITEMIZED' ? 'ITEMIZED' : 'CONSOLIDATED');
    setDirectCostConsolidated(String(line.directCostPerUnit ?? 0));
    setComponentCosts({
      sparePartCost: String(line.sparePartCost ?? 0),
      inboundTransportCost: String(line.inboundTransportCost ?? 0),
      customsImportCost: String(line.customsImportCost ?? 0),
      packagingCost: String(line.packagingCost ?? 0),
      adhesiveOcaCost: String(line.adhesiveOcaCost ?? 0),
      consumablesCost: String(line.consumablesCost ?? 0),
      otherDirectCost: String(line.otherDirectCost ?? 0),
    });
    setExtraCostComponents(
      Array.isArray(line.extraCostComponents)
        ? line.extraCostComponents.map((ex: any) => ({
            label: String(ex?.label || ''),
            amount: Math.max(0, Number(ex?.amount) || 0),
          }))
        : []
    );
    setSellingPrice(String(line.sellingPricePerUnit ?? 0));
    setMonthlyVolume(String(line.monthlyVolume ?? 0));
    setVolumeClassification(line.volumeClassification === 'PROJECTED' ? 'PROJECTED' : 'ACTUAL');
  };

  useEffect(() => {
    setAllocationMethod(defaultAllocationMethod);
  }, [defaultAllocationMethod]);

  useEffect(() => {
    if (selectedLineId !== '__NEW__' && !savedLines.some((l) => l.id === selectedLineId)) {
      setSelectedLineId('__NEW__');
      setExtraCostComponents([]);
    }
  }, [savedLines, selectedLineId]);

  useEffect(() => {
    if (selectedLineId === '__NEW__') {
      setExtraCostComponents([]);
    } else if (selectedSavedLine) {
      applySavedLine(selectedSavedLine);
    }
  }, [selectedLineId]);

  const isDirtyVsSaved = useMemo(() => {
    if (!selectedSavedLine) return true;
    const sp = Number(sellingPrice);
    const vol = Number(monthlyVolume);
    const extraTotal = extraCostComponents.reduce((s, ex) => s + (Number(ex.amount) || 0), 0);
    const dc =
      directCostMode === 'CONSOLIDATED'
        ? Number(directCostConsolidated)
        : Object.values(componentCosts).reduce((s, v) => s + (Number(v) || 0), 0) + extraTotal;

    return (
      name.trim() !== (selectedSavedLine.name || '').trim() ||
      (sku.trim() || '') !== (selectedSavedLine.sku || '') ||
      category !== selectedSavedLine.category ||
      directCostMode !== (selectedSavedLine.directCostMode === 'ITEMIZED' ? 'ITEMIZED' : 'CONSOLIDATED') ||
      Math.abs(dc - Number(selectedSavedLine.directCostPerUnit || 0)) > 0.001 ||
      Math.abs(sp - Number(selectedSavedLine.sellingPricePerUnit || 0)) > 0.001 ||
      vol !== Number(selectedSavedLine.monthlyVolume || 0) ||
      volumeClassification !== selectedSavedLine.volumeClassification
    );
  }, [
    selectedSavedLine,
    name,
    sku,
    category,
    directCostMode,
    directCostConsolidated,
    componentCosts,
    extraCostComponents,
    sellingPrice,
    monthlyVolume,
    volumeClassification,
  ]);

  const calculationState = useMemo(() => {
    const errors: string[] = [];

    const pNum = Number(sellingPrice);
    if (!Number.isFinite(pNum) || pNum < 0) errors.push('Selling price must be 0 or greater.');

    const qNum = Number(monthlyVolume);
    if (!Number.isFinite(qNum) || qNum < 0 || !Number.isInteger(qNum)) {
      errors.push('Monthly sales volume must be a whole non-negative integer.');
    }

    const marginNum = Number(targetMarginPct);
    if (!Number.isFinite(marginNum) || marginNum < 0 || marginNum >= 100) {
      errors.push('Target net margin must be at least 0% and strictly below 100%.');
    }

    let cNum = 0;
    try {
      cNum = calculateDirectCostPerUnit({
        directCostMode,
        directCostPerUnit: Number(directCostConsolidated),
        sparePartCost: Number(componentCosts.sparePartCost),
        inboundTransportCost: Number(componentCosts.inboundTransportCost),
        customsImportCost: Number(componentCosts.customsImportCost),
        packagingCost: Number(componentCosts.packagingCost),
        adhesiveOcaCost: Number(componentCosts.adhesiveOcaCost),
        consumablesCost: Number(componentCosts.consumablesCost),
        otherDirectCost: Number(componentCosts.otherDirectCost),
        extraCostComponents,
      });
    } catch (err: any) {
      errors.push(err?.message || 'Direct cost values must be valid non-negative numbers.');
    }

    if (allocationMethod === 'CUSTOM_PERCENTAGE') {
      const pct = Number(customSharePct);
      if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
        errors.push('Custom overhead share must be between 0% and 100%.');
      }
    }

    if (errors.length > 0) {
      return { valid: false as const, errors, lineResult: null, targetPrice: null, customPctSum: 0 };
    }

    const scenarioId = selectedSavedLine ? selectedSavedLine.id : '__SCENARIO__';
    const scenarioLine: UnitEconomicsLineInput = {
      id: scenarioId,
      name: name.trim() || 'Scenario Product',
      sku: sku.trim() || null,
      category,
      directCostMode,
      directCostPerUnit: cNum,
      sparePartCost: Number(componentCosts.sparePartCost) || 0,
      inboundTransportCost: Number(componentCosts.inboundTransportCost) || 0,
      customsImportCost: Number(componentCosts.customsImportCost) || 0,
      packagingCost: Number(componentCosts.packagingCost) || 0,
      adhesiveOcaCost: Number(componentCosts.adhesiveOcaCost) || 0,
      consumablesCost: Number(componentCosts.consumablesCost) || 0,
      otherDirectCost: Number(componentCosts.otherDirectCost) || 0,
      extraCostComponents,
      sellingPricePerUnit: pNum,
      monthlyVolume: qNum,
      reportingMonth,
      volumeClassification,
      isActive: true,
    };

    const otherLines: UnitEconomicsLineInput[] = savedLines.filter((l) => l.id !== scenarioId);
    const allLines = [scenarioLine, ...otherLines];

    const customPercentages: Record<string, number> = {};
    if (allocationMethod === 'CUSTOM_PERCENTAGE') {
      const targetPct = Number(customSharePct) || 0;
      customPercentages[scenarioId] = targetPct;
      const remaining = Math.max(0, 100 - targetPct);
      if (otherLines.length > 0 && remaining > 0) {
        const even = remaining / otherLines.length;
        for (const ol of otherLines) {
          customPercentages[ol.id] = even;
        }
      }
    }

    const alloc = allocateOverheadAndCalculate(allLines, totalMonthlyOverhead, {
      method: allocationMethod,
      targetUnitEconomicsId: allocationMethod === 'SINGLE_PRODUCT' ? scenarioId : null,
      customPercentages,
    });

    const lineResult = alloc.lines.find((l) => l.id === scenarioId) || null;
    const targetPrice = lineResult
      ? calculateTargetSellingPrice(
          lineResult.directCostPerUnit,
          lineResult.allocatedOverhead,
          lineResult.monthlyVolume,
          marginNum / 100
        )
      : null;

    return {
      valid: true as const,
      errors: [],
      lineResult,
      targetPrice,
      alloc,
    };
  }, [
    sellingPrice,
    monthlyVolume,
    targetMarginPct,
    directCostMode,
    directCostConsolidated,
    componentCosts,
    extraCostComponents,
    allocationMethod,
    customSharePct,
    selectedSavedLine,
    name,
    sku,
    category,
    reportingMonth,
    volumeClassification,
    savedLines,
    totalMonthlyOverhead,
  ]);

  const buildPayload = () => ({
    name: name.trim(),
    sku: sku.trim() || null,
    category,
    directCostMode,
    directCostPerUnit:
      directCostMode === 'CONSOLIDATED'
        ? Number(directCostConsolidated)
        : calculationState.lineResult?.directCostPerUnit || 0,
    sparePartCost: Number(componentCosts.sparePartCost) || 0,
    inboundTransportCost: Number(componentCosts.inboundTransportCost) || 0,
    customsImportCost: Number(componentCosts.customsImportCost) || 0,
    packagingCost: Number(componentCosts.packagingCost) || 0,
    adhesiveOcaCost: Number(componentCosts.adhesiveOcaCost) || 0,
    consumablesCost: Number(componentCosts.consumablesCost) || 0,
    otherDirectCost: Number(componentCosts.otherDirectCost) || 0,
    extraCostComponents,
    sellingPricePerUnit: Number(sellingPrice),
    monthlyVolume: parseInt(monthlyVolume, 10),
    reportingMonth,
    volumeClassification,
  });

  const handleSaveAsNew = async () => {
    if (!canEdit || !calculationState.valid) return;
    if (!name.trim()) return toast.error('Enter a product or service name before saving.');
    try {
      setSaving(true);
      const res: any = await api.post('/revenue/unit-economics', buildPayload());
      toast.success('Scenario saved as a new Unit Economics record');
      if (res?.item?.id) {
        setSelectedLineId(res.item.id);
      }
      onSaved?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to save unit economics record');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateSelected = async () => {
    if (!canEdit || !selectedSavedLine || !calculationState.valid) return;
    try {
      setSaving(true);
      await api.put(`/revenue/unit-economics/${selectedSavedLine.id}`, buildPayload());
      toast.success(`Updated "${selectedSavedLine.name}"`);
      onSaved?.();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || 'Failed to update unit economics record');
    } finally {
      setSaving(false);
    }
  };

  const lr = calculationState.lineResult;

  if (loading && savedLines.length === 0) {
    return <UnitEconomicsCalculatorSkeleton />;
  }

  return (
    <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
      <CardHeader className="p-4 sm:p-5 pb-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Calculator className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Interactive Unit Economics Calculator</span>
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Live scenario modeling powered by the Phase 1 engine. Scenario edits stay unsaved until you explicitly save or update.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-lg ${
                isDirtyVsSaved
                  ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800'
                  : 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
              }`}
            >
              {isDirtyVsSaved ? (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Unsaved Scenario</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Matches Saved Record</span>
                </>
              )}
            </span>

            {selectedSavedLine && isDirtyVsSaved && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => applySavedLine(selectedSavedLine)}
                className="h-9 rounded-xl text-xs font-bold cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                Reset to Saved
              </Button>
            )}

            {canEdit && selectedSavedLine && (
              <Button
                type="button"
                size="sm"
                disabled={saving || !calculationState.valid}
                onClick={handleUpdateSelected}
                className="h-9 rounded-xl bg-slate-950 dark:bg-indigo-600 text-white text-xs font-bold px-3.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 mr-1.5" />
                {saving ? 'Updating...' : 'Update Selected'}
              </Button>
            )}

            {canEdit && (
              <Button
                type="button"
                size="sm"
                variant={selectedSavedLine ? 'outline' : 'default'}
                disabled={saving || !calculationState.valid}
                onClick={handleSaveAsNew}
                className={`h-9 rounded-xl text-xs font-bold px-3.5 cursor-pointer ${
                  !selectedSavedLine ? 'bg-slate-950 dark:bg-indigo-600 text-white' : ''
                }`}
              >
                <Plus className="w-3.5 h-3.5 mr-1.5" />
                Save as New
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-5 grid grid-cols-1 xl:grid-cols-12 gap-6 min-w-0">
        {/* Left Inputs Panel */}
        <div className="xl:col-span-6 space-y-4 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Load Saved Product / Service</Label>
              <Select value={selectedLineId} onValueChange={setSelectedLineId}>
                <SelectTrigger className="w-full h-9 rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="__NEW__" className="text-xs font-bold">
                    + Custom Scenario Line
                  </SelectItem>
                  {savedLines.map((l) => (
                    <SelectItem key={l.id} value={l.id} className="text-xs font-semibold">
                      {l.name} ({l.volumeClassification})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Reporting Period</Label>
              <Input
                type="month"
                value={reportingMonth}
                onChange={(e) => e.target.value && onReportingMonthChange(e.target.value)}
                className="h-9 text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100 dark:[color-scheme:dark]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1.5">
              <Label className="text-xs font-bold">Product / Service Name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="h-9 text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">SKU / Reference</Label>
              <Input
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="Optional"
                className="h-9 font-mono text-xs rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger className="w-full h-9 rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {Array.from(new Set([...DEFAULT_CATEGORIES, category].filter(Boolean))).map((c) => (
                    <SelectItem key={c} value={c} className="text-xs">
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Volume Classification</Label>
              <Select
                value={volumeClassification}
                onValueChange={(v) => setVolumeClassification(v as VolumeClassification)}
              >
                <SelectTrigger className="w-full h-9 rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="ACTUAL" className="text-xs font-bold">Actual Sales Volume</SelectItem>
                  <SelectItem value="PROJECTED" className="text-xs font-bold">Projected Volume</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Target Net Margin (%)</Label>
              <Input
                type="number"
                min="0"
                max="99.9"
                step="0.5"
                value={targetMarginPct}
                onChange={(e) => setTargetMarginPct(e.target.value)}
                className="h-9 font-mono text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Direct Cost Entry */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                Direct Cost per Unit (C)
              </span>
              <div className="flex items-center gap-1 bg-white dark:bg-slate-900 p-1 rounded-lg border border-slate-200 dark:border-slate-700">
                <button
                  type="button"
                  onClick={() => setDirectCostMode('CONSOLIDATED')}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md cursor-pointer ${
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
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-md cursor-pointer ${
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
              <Input
                type="number"
                min="0"
                step="0.01"
                value={directCostConsolidated}
                onChange={(e) => setDirectCostConsolidated(e.target.value)}
                className="h-9 font-mono text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-slate-100"
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {DIRECT_COST_COMPONENT_FIELDS.map((field) => (
                  <div key={field.key} className="space-y-1">
                    <Label className="text-[11px] text-slate-600 dark:text-slate-300">{field.label}</Label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={componentCosts[field.key] ?? '0'}
                      onChange={(e) =>
                        setComponentCosts((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className="h-8 font-mono text-xs rounded-lg border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 dark:text-slate-100"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Selling Price per Unit (P in NPR)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="h-9 font-mono text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Monthly Sales Volume (Q Units)</Label>
              <Input
                type="number"
                min="0"
                step="1"
                value={monthlyVolume}
                onChange={(e) => setMonthlyVolume(e.target.value)}
                className="h-9 font-mono text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Overhead Allocation Method</Label>
              <Select
                value={allocationMethod}
                onValueChange={(v) => setAllocationMethod(v as AllocationMethod)}
              >
                <SelectTrigger className="w-full h-9 rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="SINGLE_PRODUCT" className="text-xs font-bold">Single-Product (100%)</SelectItem>
                  <SelectItem value="CUSTOM_PERCENTAGE" className="text-xs font-bold">Custom Percentage</SelectItem>
                  <SelectItem value="REVENUE_WEIGHTED" className="text-xs font-bold">Revenue-Weighted</SelectItem>
                  <SelectItem value="VOLUME_WEIGHTED" className="text-xs font-bold">Volume-Weighted</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {allocationMethod === 'CUSTOM_PERCENTAGE' ? (
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Overhead Share Assigned (%)</Label>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="0.01"
                  value={customSharePct}
                  onChange={(e) => setCustomSharePct(e.target.value)}
                  className="h-9 font-mono text-xs font-bold rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Active Monthly Overhead Pool (F)</Label>
                <div className="h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 flex items-center font-mono text-xs font-bold tabular-nums">
                  {formatNPR(totalMonthlyOverhead)}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Live Output Panel */}
        <div className="xl:col-span-6 space-y-4 min-w-0">
          {!calculationState.valid ? (
            <div className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-extrabold text-rose-700 dark:text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>Invalid Scenario Inputs</span>
              </div>
              <ul className="list-disc pl-5 text-xs text-rose-700 dark:text-rose-300 space-y-0.5">
                {calculationState.errors.map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          ) : lr ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Contribution / Unit</span>
                  <span className={`text-sm font-black font-mono tabular-nums ${lr.contributionPerUnit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {formatNPR(lr.contributionPerUnit)}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Gross Margin</span>
                  <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                    {formatPercent(lr.grossMarginPct)}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Markup</span>
                  <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                    {formatPercent(lr.markupPct)}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Allocated Overhead</span>
                  <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                    {formatNPR(lr.allocatedOverhead)}
                  </span>
                  <span className="text-[10px] text-slate-500 block font-mono">
                    {lr.allocationPercentage.toFixed(1)}% share
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Overhead / Unit</span>
                  <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                    {lr.allocatedOverheadPerUnit !== null ? formatNPR(lr.allocatedOverheadPerUnit) : 'N/A'}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">All-In Cost / Unit</span>
                  <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                    {lr.allInCostPerUnit !== null ? formatNPR(lr.allInCostPerUnit) : 'N/A'}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Break-Even Units</span>
                  <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                    {lr.breakEvenReachable && lr.breakEvenUnits !== null ? `${lr.breakEvenUnits} units` : 'Unreachable'}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Monthly Revenue</span>
                  <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                    {formatNPR(lr.monthlyRevenue)}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Monthly Direct Costs</span>
                  <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                    {formatNPR(lr.monthlyDirectCosts)}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Monthly Contribution</span>
                  <span className="text-sm font-black font-mono text-slate-900 dark:text-white tabular-nums">
                    {formatNPR(lr.monthlyContribution)}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Allocated Net Profit</span>
                  <span className={`text-sm font-black font-mono tabular-nums ${lr.allocatedNetProfit >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {formatNPR(lr.allocatedNetProfit)}
                  </span>
                </div>
                <div className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
                  <span className="text-[10px] font-bold uppercase text-slate-500 block">Net Margin</span>
                  <span className={`text-sm font-black font-mono tabular-nums ${(lr.netProfitMarginPct ?? 0) >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {formatPercent(lr.netProfitMarginPct)}
                  </span>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/60 dark:bg-indigo-950/30 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-extrabold text-indigo-900 dark:text-indigo-200 block">
                    Target Selling Price ({targetMarginPct}% Net Margin Goal)
                  </span>
                  <span className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
                    Reference target only — does not overwrite actual selling price automatically.
                  </span>
                </div>
                <span className="text-base font-black font-mono text-indigo-700 dark:text-indigo-300 tabular-nums">
                  {calculationState.targetPrice !== null ? formatNPR(calculationState.targetPrice) : 'N/A (Volume = 0)'}
                </span>
              </div>

              {/* Helpful Explanations for Unavailable Metrics */}
              {(lr.monthlyVolume === 0 || lr.sellingPricePerUnit === 0 || lr.directCostPerUnit === 0 || !lr.breakEvenReachable) && (
                <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 shrink-0" />
                    <span>Calculation Notes</span>
                  </div>
                  {lr.monthlyVolume === 0 && (
                    <p>Overhead per unit, all-in cost per unit, net margin, and target selling price are unavailable when monthly sales volume is 0.</p>
                  )}
                  {lr.sellingPricePerUnit === 0 && (
                    <p>Gross margin and net margin require Selling Price &gt; NPR 0.00.</p>
                  )}
                  {lr.directCostPerUnit === 0 && (
                    <p>Markup % is undefined (N/A) when Direct Cost per unit is NPR 0.00.</p>
                  )}
                  {!lr.breakEvenReachable && lr.breakEvenNote && (
                    <p>{lr.breakEvenNote}</p>
                  )}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
};

export default UnitEconomicsCalculator;
