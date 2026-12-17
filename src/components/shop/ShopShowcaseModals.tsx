import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { SafeImage } from '@/components/common/SafeImage';
import { cn } from '@/lib/utils';
import { formatNPR } from '@/lib/format';
import { getCategoryInfo } from '@/lib/serviceCardStyle';
import {
  uploadOptimizedShopImage,
  validateShopImageFile,
} from '@/lib/shopImageOptimizer';
import { toast } from 'sonner';
import {
  SHOP_PRODUCT_STATUS_LABELS,
  getPublicShopProductEffectivePrice,
  type HomepageSectionContentType,
  type HomepageSectionLayout,
  type HomepageServicePriceType,
  type HomepageShowcaseLinkedServiceSummary,
  type HomepageShowcaseResolvedItem,
  type HomepageShowcaseResolvedSection,
  type HomepageStaticSlotRecord,
  type ShopCategoryRecord,
  type ShopMediaRecord,
  type ShopProductRecord,
} from '@/types/shop';
import {
  Search,
  Check,
  Package,
  Wrench,
  Upload,
  Images,
  Loader2,
  X,
  Rows3,
  LayoutGrid,
  Image as ImageIcon,
} from 'lucide-react';

// ============================================================================
// 1. SECTION CREATE / EDIT MODAL
// ============================================================================

export interface SectionFormValues {
  title: string;
  subtitle: string;
  sectionType: HomepageSectionContentType;
  layout: HomepageSectionLayout;
  maxItems: string;
  isActive: boolean;
  isPublished: boolean;
  ctaLabel: string;
  ctaUrl: string;
}

export function ShowcaseSectionFormDialog({
  open,
  onOpenChange,
  editingSection,
  saving,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingSection: HomepageShowcaseResolvedSection | null;
  saving: boolean;
  onSubmit: (values: SectionFormValues) => Promise<void>;
}) {
  const [form, setForm] = useState<SectionFormValues>({
    title: '',
    subtitle: '',
    sectionType: 'PRODUCTS',
    layout: 'HORIZONTAL',
    maxItems: '12',
    isActive: true,
    isPublished: true,
    ctaLabel: '',
    ctaUrl: '',
  });

  useEffect(() => {
    if (!open) return;
    if (editingSection) {
      setForm({
        title: editingSection.title,
        subtitle: editingSection.subtitle || '',
        sectionType: editingSection.sectionType,
        layout: editingSection.layout,
        maxItems: editingSection.maxItems ? String(editingSection.maxItems) : '',
        isActive: editingSection.isActive,
        isPublished: editingSection.isPublished,
        ctaLabel: editingSection.ctaLabel || '',
        ctaUrl: editingSection.ctaUrl || '',
      });
    } else {
      setForm({
        title: '',
        subtitle: '',
        sectionType: 'PRODUCTS',
        layout: 'HORIZONTAL',
        maxItems: '12',
        isActive: true,
        isPublished: true,
        ctaLabel: '',
        ctaUrl: '',
      });
    }
  }, [open, editingSection]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim() || form.title.trim().length < 2) {
      toast.error('Section title must be at least 2 characters.');
      return;
    }
    await onSubmit(form);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {editingSection ? 'Edit Homepage Section' : 'Create New Homepage Section'}
          </DialogTitle>
          <DialogDescription>
            Configure a custom product or service showcase section, its scroll or grid layout, and publishing visibility.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="section-title-input">Section Title *</Label>
            <Input
              id="section-title-input"
              placeholder="e.g. iPhone Accessories, Featured Repairs, Premium Chargers"
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              maxLength={120}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="section-subtitle-input">Supporting Description (optional)</Label>
            <Textarea
              id="section-subtitle-input"
              rows={2}
              placeholder="Short supporting line displayed below the section title on the homepage."
              value={form.subtitle}
              onChange={(e) => setForm((prev) => ({ ...prev, subtitle: e.target.value }))}
              maxLength={280}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Section Content Type</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={Boolean(editingSection && editingSection.items.length > 0)}
                  onClick={() => setForm((p) => ({ ...p, sectionType: 'PRODUCTS' }))}
                  className={cn(
                    'flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed',
                    form.sectionType === 'PRODUCTS'
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                  )}
                >
                  <Package className="w-3.5 h-3.5" />
                  Products
                </button>
                <button
                  type="button"
                  disabled={Boolean(editingSection && editingSection.items.length > 0)}
                  onClick={() => setForm((p) => ({ ...p, sectionType: 'SERVICES' }))}
                  className={cn(
                    'flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed',
                    form.sectionType === 'SERVICES'
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                  )}
                >
                  <Wrench className="w-3.5 h-3.5" />
                  Services
                </button>
              </div>
              {editingSection && editingSection.items.length > 0 && (
                <p className="text-[11px] text-slate-500">
                  Content type is locked while items exist inside this section.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Layout Mode</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, layout: 'HORIZONTAL' }))}
                  className={cn(
                    'flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer',
                    form.layout === 'HORIZONTAL'
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                  )}
                >
                  <Rows3 className="w-3.5 h-3.5" />
                  Horizontal
                </button>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, layout: 'GRID' }))}
                  className={cn(
                    'flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-xl border text-xs font-semibold transition-colors cursor-pointer',
                    form.layout === 'GRID'
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-white dark:bg-white dark:text-slate-900'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                  )}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Normal Grid
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="section-max-items">Max Displayed Items</Label>
              <Input
                id="section-max-items"
                type="number"
                min={1}
                max={48}
                placeholder="Unlimited"
                value={form.maxItems}
                onChange={(e) => setForm((p) => ({ ...p, maxItems: e.target.value }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="section-cta-label">Button Label (optional)</Label>
              <Input
                id="section-cta-label"
                placeholder={form.sectionType === 'SERVICES' ? 'View All Services' : 'Browse Shop'}
                value={form.ctaLabel}
                onChange={(e) => setForm((p) => ({ ...p, ctaLabel: e.target.value }))}
                maxLength={60}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="section-cta-url">Button URL (optional)</Label>
              <Input
                id="section-cta-url"
                placeholder={form.sectionType === 'SERVICES' ? '/services' : '/shop'}
                value={form.ctaUrl}
                onChange={(e) => setForm((p) => ({ ...p, ctaUrl: e.target.value }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">Section Active</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Enable or temporarily disable this section
                </p>
              </div>
              <Switch
                checked={form.isActive}
                onCheckedChange={(checked) => setForm((p) => ({ ...p, isActive: checked }))}
              />
            </div>

            <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">Published</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Unpublished sections stay saved as drafts
                </p>
              </div>
              <Switch
                checked={form.isPublished}
                onCheckedChange={(checked) => setForm((p) => ({ ...p, isPublished: checked }))}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              {editingSection ? 'Save Section' : 'Create Section'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 2. EXISTING PRODUCTS MULTI-SELECT PICKER
// ============================================================================

export function ShowcaseExistingProductPickerDialog({
  open,
  onOpenChange,
  sectionTitle,
  products,
  categories,
  loadingCatalog,
  existingProductIdsInSection,
  submitting,
  onAddProducts,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sectionTitle: string;
  products: ShopProductRecord[];
  categories: ShopCategoryRecord[];
  loadingCatalog: boolean;
  existingProductIdsInSection: Set<string>;
  submitting: boolean;
  onAddProducts: (productIds: string[]) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PUBLISHED' | 'DRAFT' | 'UNPUBLISHED'>('PUBLISHED');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      setSelectedIds([]);
      setSearch('');
      setCategory('ALL');
      setStatusFilter('PUBLISHED');
    }
  }, [open]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (category !== 'ALL' && p.category !== category && p.categoryId !== category) return false;
      if (!q) return true;
      return `${p.name} ${p.category} ${p.brand || ''} ${p.model || ''} ${p.sku || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [products, search, category, statusFilter]);

  const toggleSelection = (id: string) => {
    if (existingProductIdsInSection.has(id)) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[88vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Add Products to “{sectionTitle}”</DialogTitle>
          <DialogDescription>
            Select Shop catalog products to feature in this section. Price, image, and availability sync live from the Shop catalog.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, brand, SKU..."
              className="pl-9"
            />
          </div>

          <select
            aria-label="Filter products by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white"
          >
            <option value="ALL">All Categories</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.name}>
                {cat.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter products by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white"
          >
            <option value="PUBLISHED">Published Only</option>
            <option value="ALL">All Statuses</option>
            <option value="DRAFT">Draft</option>
            <option value="UNPUBLISHED">Unpublished</option>
          </select>
        </div>

        <div className="flex-1 min-h-[260px] max-h-[420px] overflow-y-auto space-y-2 pr-1">
          {loadingCatalog ? (
            <div className="py-12 text-center text-sm text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
              Loading Shop catalog products...
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No Shop products match your current filter.
            </div>
          ) : (
            filteredProducts.map((product) => {
              const alreadyAdded = existingProductIdsInSection.has(product.id);
              const isSelected = selectedIds.includes(product.id);
              const effectivePrice = getPublicShopProductEffectivePrice(product);
              return (
                <button
                  key={product.id}
                  type="button"
                  disabled={alreadyAdded}
                  onClick={() => toggleSelection(product.id)}
                  className={cn(
                    'w-full text-left p-3 rounded-xl border flex items-center gap-3 transition-colors',
                    alreadyAdded
                      ? 'opacity-60 cursor-not-allowed border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40'
                      : isSelected
                      ? 'border-slate-900 dark:border-amber-500 bg-slate-50 dark:bg-slate-800/80 cursor-pointer'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer'
                  )}
                >
                  <div className="w-12 h-12 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden flex items-center justify-center shrink-0">
                    {product.imageUrl ? (
                      <SafeImage
                        src={product.imageUrl}
                        alt={product.name}
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <Package className="w-5 h-5 text-slate-400" />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {product.name}
                      </p>
                      <Badge variant="outline" className="text-[10px]">
                        {SHOP_PRODUCT_STATUS_LABELS[product.status] || product.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {product.category}
                      {product.showPublicPrice && effectivePrice
                        ? ` · ${formatNPR(effectivePrice, { decimals: 0 })}`
                        : product.priceLabel
                        ? ` · ${product.priceLabel}`
                        : ''}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {alreadyAdded ? (
                      <Badge variant="secondary" className="text-[11px]">
                        Already Added
                      </Badge>
                    ) : (
                      <div
                        className={cn(
                          'w-6 h-6 rounded-md border flex items-center justify-center',
                          isSelected
                            ? 'bg-slate-900 border-slate-900 text-white dark:bg-amber-500 dark:border-amber-500 dark:text-slate-950'
                            : 'border-slate-300 dark:border-slate-600'
                        )}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5" />}
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        <DialogFooter className="flex-row items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {selectedIds.length} product(s) selected
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={selectedIds.length === 0 || submitting}
              onClick={() => onAddProducts(selectedIds)}
            >
              {submitting && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              Add Selected ({selectedIds.length})
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 3. EXISTING SERVICES MULTI-SELECT PICKER
// ============================================================================

export function ShowcaseExistingServicePickerDialog({
  open,
  onOpenChange,
  sectionTitle,
  services,
  loadingServices,
  existingServiceIdsInSection,
  submitting,
  onAddServices,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sectionTitle: string;
  services: HomepageShowcaseLinkedServiceSummary[];
  loadingServices: boolean;
  existingServiceIdsInSection: Set<string>;
  submitting: boolean;
  onAddServices: (serviceIds: string[]) => Promise<void>;
}) {
  const [search, setSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ACTIVE');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  useEffect(() => {
    if (open) {
      setSelectedIds([]);
      setSearch('');
      setBrandFilter('ALL');
      setCategoryFilter('ALL');
      setStatusFilter('ACTIVE');
    }
  }, [open]);

  const brands = useMemo(
    () =>
      Array.from(new Set(services.map((s) => s.brand).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b)
      ),
    [services]
  );

  const categories = useMemo(
    () =>
      Array.from(new Set(services.map((s) => s.category).filter(Boolean))).sort((a, b) =>
        a.localeCompare(b)
      ),
    [services]
  );

  const filteredServices = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      if (statusFilter !== 'ALL' && s.status !== statusFilter) return false;
      if (brandFilter !== 'ALL' && s.brand !== brandFilter) return false;
      if (categoryFilter !== 'ALL' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return `${s.brand} ${s.model} ${s.category} ${s.serviceName} ${s.problem || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [services, search, brandFilter, categoryFilter, statusFilter]);

  const toggleSelection = (id: string) => {
    if (existingServiceIdsInSection.has(id)) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[88vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Add Repair Services to “{sectionTitle}”</DialogTitle>
          <DialogDescription>
            Select active repair price records to showcase. Pricing, status, and service URLs stay synchronized automatically with Repair Prices.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search model or repair..."
              className="pl-9"
            />
          </div>

          <select
            aria-label="Filter services by brand"
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white"
          >
            <option value="ALL">All Brands</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter services by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white"
          >
            <option value="ALL">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter services by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white"
          >
            <option value="ACTIVE">Active Services Only</option>
            <option value="ALL">All Statuses</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>
        </div>

        <div className="flex-1 min-h-[260px] max-h-[420px] overflow-y-auto space-y-2 pr-1">
          {loadingServices ? (
            <div className="py-12 text-center text-sm text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
              Loading repair services catalog...
            </div>
          ) : filteredServices.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              No repair services match your filter.
            </div>
          ) : (
            filteredServices.slice(0, 120).map((srv) => {
              const alreadyAdded = existingServiceIdsInSection.has(srv.id);
              const isSelected = selectedIds.includes(srv.id);
              const catInfo = getCategoryInfo(srv.category, srv.serviceName);
              const CatIcon = catInfo.icon;

              const priceSummary =
                srv.priceType === 'ON_INSPECTION'
                  ? 'On Inspection'
                  : srv.priceType === 'CONTACT_FOR_PRICE'
                  ? 'Contact for Price'
                  : `${srv.priceType === 'STARTING_FROM' ? 'From ' : ''}${formatNPR(srv.price, { decimals: 0 })}`;

              return (
                <button
                  key={srv.id}
                  type="button"
                  disabled={alreadyAdded}
                  onClick={() => toggleSelection(srv.id)}
                  className={cn(
                    'w-full text-left p-3 rounded-xl border flex items-center gap-3 transition-colors',
                    alreadyAdded
                      ? 'opacity-60 cursor-not-allowed border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/40'
                      : isSelected
                      ? 'border-slate-900 dark:border-amber-500 bg-slate-50 dark:bg-slate-800/80 cursor-pointer'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 cursor-pointer'
                  )}
                >
                  <div className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    <CatIcon className={cn('w-4 h-4', catInfo.iconClass)} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {srv.serviceName}
                      </p>
                      <Badge variant="outline" className="text-[10px]">
                        {srv.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {srv.brand} {srv.model} · {srv.category} · {priceSummary}
                    </p>
                  </div>

                  <div className="shrink-0">
                    {alreadyAdded ? (
                      <Badge variant="secondary" className="text-[11px]">
                        Already Added
                      </Badge>
                    ) : (
                      <div
                        className={cn(
                          'w-6 h-6 rounded-md border flex items-center justify-center',
                          isSelected
                            ? 'bg-slate-900 border-slate-900 text-white dark:bg-amber-500 dark:border-amber-500 dark:text-slate-950'
                            : 'border-slate-300 dark:border-slate-600'
                        )}
                      >
                        {isSelected && <Check className="w-3.5 h-3.5" />}
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
          {filteredServices.length > 120 && (
            <p className="text-[11px] text-center text-slate-500 pt-2">
              Showing first 120 matching services. Refine search or brand filter to narrow further.
            </p>
          )}
        </div>

        <DialogFooter className="flex-row items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {selectedIds.length} service(s) selected
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={selectedIds.length === 0 || submitting}
              onClick={() => onAddServices(selectedIds)}
            >
              {submitting && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              Add Selected ({selectedIds.length})
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 4. SHARED MEDIA PICKER HELPER + IMAGE UPLOAD FIELD
// ============================================================================

function ShowcaseImagePickerField({
  label,
  value,
  onChange,
  mediaAssets,
  loadingMedia,
  onRequestMediaLibrary,
  entityType = 'LIBRARY',
}: {
  label: string;
  value: string;
  onChange: (nextUrl: string) => void;
  mediaAssets: ShopMediaRecord[];
  loadingMedia: boolean;
  onRequestMediaLibrary: () => void;
  entityType?: 'PRODUCT' | 'BANNER' | 'LIBRARY';
}) {
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState<'optimizing' | 'uploading' | null>(null);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validationError = validateShopImageFile(file);
    if (validationError) {
      toast.error(validationError);
      return;
    }

    setUploading(true);
    try {
      const uploaded = await uploadOptimizedShopImage(file, {
        entityType,
        onStageChange: (stage) => setUploadStage(stage),
      });
      onChange(uploaded.url);
      toast.success('Image uploaded successfully.');
    } catch (err: any) {
      toast.error(err?.message || 'Image upload failed.');
    } finally {
      setUploading(false);
      setUploadStage(null);
    }
  };

  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={handleFileChange}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
        >
          {uploading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              {uploadStage === 'optimizing' ? 'Optimizing...' : 'Uploading...'}
            </>
          ) : (
            <>
              <Upload className="w-3.5 h-3.5 mr-1.5" />
              Upload Image
            </>
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            onRequestMediaLibrary();
            setLibraryOpen((prev) => !prev);
          }}
        >
          <Images className="w-3.5 h-3.5 mr-1.5" />
          Media Library
        </Button>

        {value && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onChange('')}
            className="text-rose-600 hover:text-rose-700"
          >
            <X className="w-3.5 h-3.5 mr-1" />
            Remove Image
          </Button>
        )}
      </div>

      <Input
        placeholder="Or paste safe HTTPS / uploaded /uploads/... image URL"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />

      {value && (
        <div className="w-full max-w-[240px] aspect-[4/3] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-2 flex items-center justify-center overflow-hidden">
          <SafeImage src={value} alt="Selected preview" className="w-full h-full object-contain" />
        </div>
      )}

      {libraryOpen && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Select from Shop Media Library
            </span>
            <button
              type="button"
              onClick={() => setLibraryOpen(false)}
              className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>
          {loadingMedia ? (
            <div className="py-4 text-center text-xs text-slate-500">Loading media...</div>
          ) : mediaAssets.length === 0 ? (
            <div className="py-4 text-center text-xs text-slate-500">
              No images uploaded to the Media Library yet.
            </div>
          ) : (
            <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-44 overflow-y-auto">
              {mediaAssets.map((asset) => (
                <button
                  key={asset.id}
                  type="button"
                  onClick={() => {
                    onChange(asset.url);
                    setLibraryOpen(false);
                  }}
                  className={cn(
                    'aspect-square rounded-lg border overflow-hidden p-1 bg-white dark:bg-slate-950 cursor-pointer',
                    value === asset.url
                      ? 'border-slate-900 dark:border-amber-500 ring-2 ring-slate-900/20'
                      : 'border-slate-200 dark:border-slate-800'
                  )}
                >
                  <SafeImage
                    src={asset.url}
                    alt={asset.altText || asset.fileName || 'Media asset'}
                    className="w-full h-full object-contain"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 5. MANUAL ITEM / SERVICE IMAGE OVERRIDE DIALOG
// ============================================================================

export interface ManualItemFormValues {
  title: string;
  imageUrl: string;
  category: string;
  brand: string;
  model: string;
  estimatedTime: string;
  shortDescription: string;
  price: string;
  originalPrice: string;
  priceType: HomepageServicePriceType | '';
  destinationUrl: string;
  linkedProductId: string;
  isActive: boolean;
}

export function ShowcaseManualItemDialog({
  open,
  onOpenChange,
  sectionType,
  editingItem,
  catalogProducts,
  mediaAssets,
  loadingMedia,
  onRequestMediaLibrary,
  saving,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sectionType: HomepageSectionContentType;
  editingItem: HomepageShowcaseResolvedItem | null;
  catalogProducts: ShopProductRecord[];
  mediaAssets: ShopMediaRecord[];
  loadingMedia: boolean;
  onRequestMediaLibrary: () => void;
  saving: boolean;
  onSubmit: (values: ManualItemFormValues) => Promise<void>;
}) {
  const isServiceImageOverrideOnly = Boolean(editingItem && editingItem.itemType === 'EXISTING_SERVICE');
  const isService = sectionType === 'SERVICES';

  const [form, setForm] = useState<ManualItemFormValues>({
    title: '',
    imageUrl: '',
    category: '',
    brand: '',
    model: '',
    estimatedTime: '',
    shortDescription: '',
    price: '',
    originalPrice: '',
    priceType: '',
    destinationUrl: '',
    linkedProductId: '',
    isActive: true,
  });

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setForm({
        title: editingItem.title || '',
        imageUrl: editingItem.imageUrl || '',
        category: editingItem.category || '',
        brand: editingItem.brand || '',
        model: editingItem.model || '',
        estimatedTime: editingItem.estimatedTime || '',
        shortDescription: editingItem.shortDescription || '',
        price: editingItem.price ? String(editingItem.price) : '',
        originalPrice: editingItem.originalPrice ? String(editingItem.originalPrice) : '',
        priceType: editingItem.priceType || '',
        destinationUrl: editingItem.destinationUrl || '',
        linkedProductId: editingItem.linkedProductId || '',
        isActive: editingItem.isActive,
      });
    } else {
      setForm({
        title: '',
        imageUrl: '',
        category: '',
        brand: '',
        model: '',
        estimatedTime: '',
        shortDescription: '',
        price: '',
        originalPrice: '',
        priceType: isService ? 'STARTING_FROM' : '',
        destinationUrl: '',
        linkedProductId: '',
        isActive: true,
      });
    }
  }, [open, editingItem, isService]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isServiceImageOverrideOnly && (!form.title.trim() || form.title.trim().length < 2)) {
      toast.error('Title must be at least 2 characters.');
      return;
    }
    await onSubmit(form);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isServiceImageOverrideOnly
              ? 'Attach Custom Service Card Image'
              : editingItem
              ? 'Edit Manual Showcase Item'
              : isService
              ? 'Add Manual Service Item'
              : 'Add Manual Product Item'}
          </DialogTitle>
          <DialogDescription>
            {isServiceImageOverrideOnly
              ? `Attach or clear a visual image for "${editingItem?.title}" inside this homepage section. Source service pricing and details remain unchanged.`
              : 'Leave optional fields blank to omit them on the public card—no values are fabricated.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isServiceImageOverrideOnly && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="manual-title-input">Title *</Label>
                  <Input
                    id="manual-title-input"
                    value={form.title}
                    onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder={isService ? 'e.g. Precision Back Glass Laser Service' : 'e.g. MagSafe Cooling Case'}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="manual-category-input">Category (optional)</Label>
                  <Input
                    id="manual-category-input"
                    value={form.category}
                    onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                    placeholder={isService ? 'e.g. Display, Battery, Motherboard' : 'e.g. Cases, Chargers'}
                  />
                </div>
              </div>

              {isService && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="manual-brand-input">Device Brand (optional)</Label>
                    <Input
                      id="manual-brand-input"
                      value={form.brand}
                      onChange={(e) => setForm((p) => ({ ...p, brand: e.target.value }))}
                      placeholder="e.g. Apple, Samsung"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="manual-model-input">Device Model (optional)</Label>
                    <Input
                      id="manual-model-input"
                      value={form.model}
                      onChange={(e) => setForm((p) => ({ ...p, model: e.target.value }))}
                      placeholder="e.g. iPhone 15 Pro"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="manual-time-input">Turnaround Time (optional)</Label>
                    <Input
                      id="manual-time-input"
                      value={form.estimatedTime}
                      onChange={(e) => setForm((p) => ({ ...p, estimatedTime: e.target.value }))}
                      placeholder="e.g. 1-2 Hours"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="manual-desc-input">Short Description (optional)</Label>
                <Textarea
                  id="manual-desc-input"
                  rows={2}
                  value={form.shortDescription}
                  onChange={(e) => setForm((p) => ({ ...p, shortDescription: e.target.value }))}
                  placeholder="Concise factual summary."
                  maxLength={320}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="manual-price-input">Price NPR (optional)</Label>
                  <Input
                    id="manual-price-input"
                    type="number"
                    min={0}
                    step="1"
                    value={form.price}
                    onChange={(e) => setForm((p) => ({ ...p, price: e.target.value }))}
                    placeholder="Omit if hidden"
                  />
                </div>

                {isService ? (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="manual-orig-price-input">Original Price (optional)</Label>
                      <Input
                        id="manual-orig-price-input"
                        type="number"
                        min={0}
                        step="1"
                        value={form.originalPrice}
                        onChange={(e) => setForm((p) => ({ ...p, originalPrice: e.target.value }))}
                        placeholder="Optional strikethrough"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="manual-price-type-select">Price Mode</Label>
                      <select
                        id="manual-price-type-select"
                        value={form.priceType}
                        onChange={(e) => setForm((p) => ({ ...p, priceType: e.target.value as any }))}
                        className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white"
                      >
                        <option value="">Hide price if empty</option>
                        <option value="FIXED">Fixed Price</option>
                        <option value="STARTING_FROM">Starting From</option>
                        <option value="ON_INSPECTION">On Inspection</option>
                        <option value="CONTACT_FOR_PRICE">Contact for Price</option>
                      </select>
                    </div>
                  </>
                ) : (
                  <div className="sm:col-span-2 space-y-1.5">
                    <Label htmlFor="manual-linked-product">Link to Shop Product (optional)</Label>
                    <select
                      id="manual-linked-product"
                      value={form.linkedProductId}
                      onChange={(e) => setForm((p) => ({ ...p, linkedProductId: e.target.value }))}
                      className="w-full h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-sm text-slate-900 dark:text-white"
                    >
                      <option value="">None (use Destination URL below)</option>
                      {catalogProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({SHOP_PRODUCT_STATUS_LABELS[p.status] || p.status})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-dest-url">Destination URL (optional)</Label>
                <Input
                  id="manual-dest-url"
                  value={form.destinationUrl}
                  onChange={(e) => setForm((p) => ({ ...p, destinationUrl: e.target.value }))}
                  placeholder={isService ? '/services or https://...' : '/shop/... or https://...'}
                />
              </div>
            </>
          )}

          <ShowcaseImagePickerField
            label={isServiceImageOverrideOnly ? 'Service Card Visual (optional)' : 'Card Image (optional)'}
            value={form.imageUrl}
            onChange={(url) => setForm((p) => ({ ...p, imageUrl: url }))}
            mediaAssets={mediaAssets}
            loadingMedia={loadingMedia}
            onRequestMediaLibrary={onRequestMediaLibrary}
            entityType="PRODUCT"
          />

          <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
            <div>
              <p className="text-xs font-semibold text-slate-900 dark:text-white">Item Active</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Inactive items stay hidden from the public homepage
              </p>
            </div>
            <Switch
              checked={form.isActive}
              onCheckedChange={(checked) => setForm((p) => ({ ...p, isActive: checked }))}
            />
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              {editingItem ? 'Save Changes' : 'Add Item'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ============================================================================
// 6. STATIC IMAGE SLOT CREATE / EDIT DIALOG
// ============================================================================

export interface StaticSlotFormValues {
  name: string;
  heading: string;
  description: string;
  imageUrl: string;
  mobileImageUrl: string;
  altText: string;
  destinationUrl: string;
  isActive: boolean;
  isPublished: boolean;
}

export function ShowcaseStaticSlotDialog({
  open,
  onOpenChange,
  editingSlot,
  mediaAssets,
  loadingMedia,
  onRequestMediaLibrary,
  saving,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingSlot: HomepageStaticSlotRecord | null;
  mediaAssets: ShopMediaRecord[];
  loadingMedia: boolean;
  onRequestMediaLibrary: () => void;
  saving: boolean;
  onSubmit: (values: StaticSlotFormValues) => Promise<void>;
}) {
  const [form, setForm] = useState<StaticSlotFormValues>({
    name: '',
    heading: '',
    description: '',
    imageUrl: '',
    mobileImageUrl: '',
    altText: '',
    destinationUrl: '',
    isActive: true,
    isPublished: true,
  });

  useEffect(() => {
    if (!open) return;
    if (editingSlot) {
      setForm({
        name: editingSlot.name,
        heading: editingSlot.heading || '',
        description: editingSlot.description || '',
        imageUrl: editingSlot.imageUrl,
        mobileImageUrl: editingSlot.mobileImageUrl || '',
        altText: editingSlot.altText || '',
        destinationUrl: editingSlot.destinationUrl || '',
        isActive: editingSlot.isActive,
        isPublished: editingSlot.isPublished,
      });
    } else {
      setForm({
        name: '',
        heading: '',
        description: '',
        imageUrl: '',
        mobileImageUrl: '',
        altText: '',
        destinationUrl: '',
        isActive: true,
        isPublished: true,
      });
    }
  }, [open, editingSlot]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || form.name.trim().length < 2) {
      toast.error('Static slot name must be at least 2 characters.');
      return;
    }
    if (!form.imageUrl.trim()) {
      toast.error('Desktop / primary image is required for a Static Image Slot.');
      return;
    }
    await onSubmit(form);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4" />
            {editingSlot ? 'Edit Static Image Slot' : 'Add Homepage Static Image Slot'}
          </DialogTitle>
          <DialogDescription>
            Static Image Slots appear below your configured product & service showcase sections without cropping natural proportions.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="slot-name-input">Slot Name *</Label>
              <Input
                id="slot-name-input"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g. MTS Lab Repair Guarantee Banner"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="slot-alt-input">Accessible Alt Description *</Label>
              <Input
                id="slot-alt-input"
                value={form.altText}
                onChange={(e) => setForm((p) => ({ ...p, altText: e.target.value }))}
                placeholder="Describes the image for screen readers"
              />
            </div>
          </div>

          <ShowcaseImagePickerField
            label="Desktop / Primary Image *"
            value={form.imageUrl}
            onChange={(url) => setForm((p) => ({ ...p, imageUrl: url }))}
            mediaAssets={mediaAssets}
            loadingMedia={loadingMedia}
            onRequestMediaLibrary={onRequestMediaLibrary}
            entityType="BANNER"
          />

          <ShowcaseImagePickerField
            label="Mobile Portrait Image (optional — falls back to desktop image)"
            value={form.mobileImageUrl}
            onChange={(url) => setForm((p) => ({ ...p, mobileImageUrl: url }))}
            mediaAssets={mediaAssets}
            loadingMedia={loadingMedia}
            onRequestMediaLibrary={onRequestMediaLibrary}
            entityType="BANNER"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="slot-heading-input">Optional Caption Heading</Label>
              <Input
                id="slot-heading-input"
                value={form.heading}
                onChange={(e) => setForm((p) => ({ ...p, heading: e.target.value }))}
                placeholder="Displayed cleanly below image"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="slot-dest-input">Destination Link (optional)</Label>
              <Input
                id="slot-dest-input"
                value={form.destinationUrl}
                onChange={(e) => setForm((p) => ({ ...p, destinationUrl: e.target.value }))}
                placeholder="/shop, /services, or https://..."
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="slot-desc-input">Optional Supporting Caption</Label>
            <Textarea
              id="slot-desc-input"
              rows={2}
              value={form.description}
              onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
              placeholder="Optional caption text displayed cleanly outside the image"
              maxLength={320}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">Slot Active</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Inactive slots are hidden everywhere on the site
                </p>
              </div>
              <Switch
                checked={form.isActive}
                onCheckedChange={(checked) => setForm((p) => ({ ...p, isActive: checked }))}
              />
            </div>

            <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
              <div>
                <p className="text-xs font-semibold text-slate-900 dark:text-white">Published</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Unpublished slots remain in draft state
                </p>
              </div>
              <Switch
                checked={form.isPublished}
                onCheckedChange={(checked) => setForm((p) => ({ ...p, isPublished: checked }))}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
              {editingSlot ? 'Save Slot' : 'Add Static Slot'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
