import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { DestructiveConfirmDialog } from '@/components/common/DestructiveConfirmDialog';
import { SafeImage } from '@/components/common/SafeImage';
import { HorizontalScrollStrip } from '@/components/common/HorizontalScrollStrip';
import { ShowcaseProductCard } from '@/components/shop/HomepageProductsShowcaseSection';
import { ShopHomepageShowcaseDashboardSkeleton } from '@/components/shop/ShopSkeletons';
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
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { formatNPR } from '@/lib/format';
import {
  uploadOptimizedShopImage,
  validateShopImageFile,
} from '@/lib/shopImageOptimizer';
import { toast } from 'sonner';
import {
  DEFAULT_HOMEPAGE_SHOWCASE_CONFIG,
  SHOP_PRODUCT_STATUS_LABELS,
  getShopCapabilitiesForRole,
  getPublicShopProductEffectivePrice,
  type HomepageShowcaseAdminPayload,
  type HomepageShowcaseConfig,
  type HomepageShowcasePublicPayload,
  type HomepageShowcaseResolvedItem,
  type ShopCategoryRecord,
  type ShopMediaRecord,
  type ShopProductRecord,
} from '@/types/shop';
import {
  Package,
  Plus,
  Search,
  Edit,
  Trash2,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Eye,
  EyeOff,
  Save,
  RotateCcw,
  Loader2,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  ShoppingBag,
  Upload,
  Images,
  Check,
  LayoutList,
  X,
} from 'lucide-react';

interface ManualFormState {
  title: string;
  imageUrl: string;
  category: string;
  shortDescription: string;
  price: string;
  destinationUrl: string;
  linkedProductId: string;
  isActive: boolean;
}

const EMPTY_MANUAL_FORM: ManualFormState = {
  title: '',
  imageUrl: '',
  category: '',
  shortDescription: '',
  price: '',
  destinationUrl: '',
  linkedProductId: '',
  isActive: true,
};

export default function ShopHomepageShowcasePage() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const capabilities = getShopCapabilitiesForRole(user?.role);
  const canEdit = capabilities.canManageSettings;

  const [showcase, setShowcase] = useState<HomepageShowcaseAdminPayload | null>(null);
  const [configDraft, setConfigDraft] = useState<HomepageShowcaseConfig>(
    DEFAULT_HOMEPAGE_SHOWCASE_CONFIG
  );
  const [configSnapshot, setConfigSnapshot] = useState<string>(
    JSON.stringify({
      enabled: DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.enabled,
      heading: DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.heading,
      subtitle: DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.subtitle || '',
      maxItems: DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.maxItems,
    })
  );
  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [mutatingOrder, setMutatingOrder] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  // List filter & preview states
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'EXISTING_PRODUCT' | 'MANUAL'>('ALL');
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [previewFailedKeys, setPreviewFailedKeys] = useState<Set<string>>(() => new Set());
  const [draggedId, setDraggedId] = useState<string | null>(null);

  // Existing Catalog Product Picker modal
  const [pickerOpen, setPickerOpen] = useState(false);
  const [catalogProducts, setCatalogProducts] = useState<ShopProductRecord[]>([]);
  const [catalogCategories, setCatalogCategories] = useState<ShopCategoryRecord[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCategory, setPickerCategory] = useState('ALL');
  const [pickerStatus, setPickerStatus] = useState<'ALL' | 'PUBLISHED' | 'DRAFT' | 'UNPUBLISHED'>('PUBLISHED');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [addingExisting, setAddingExisting] = useState(false);

  // Manual Item modal
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [editingManualItem, setEditingManualItem] = useState<HomepageShowcaseResolvedItem | null>(null);
  const [manualForm, setManualForm] = useState<ManualFormState>(EMPTY_MANUAL_FORM);
  const [savingManual, setSavingManual] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadStage, setUploadStage] = useState<'optimizing' | 'uploading' | null>(null);
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [mediaAssets, setMediaAssets] = useState<ShopMediaRecord[]>([]);
  const [loadingMedia, setLoadingMedia] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Remove confirmation dialog
  const [deleteTarget, setDeleteTarget] = useState<HomepageShowcaseResolvedItem | null>(null);

  const syncFromPayload = useCallback((payload: HomepageShowcaseAdminPayload) => {
    setShowcase(payload);
    const cfg = payload.config || DEFAULT_HOMEPAGE_SHOWCASE_CONFIG;
    setConfigDraft(cfg);
    setConfigSnapshot(
      JSON.stringify({
        enabled: cfg.enabled,
        heading: cfg.heading,
        subtitle: cfg.subtitle || '',
        maxItems: cfg.maxItems,
      })
    );
    setLastUpdated(new Date());
  }, []);

  const fetchShowcase = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await api.get<HomepageShowcaseAdminPayload>('/shop/homepage-showcase', {
          forceFresh: true,
        });
        syncFromPayload(res);
      } catch (err: any) {
        setError(err?.message || 'Failed to load Homepage Product Showcase.');
      } finally {
        setLoading(false);
      }
    },
    [syncFromPayload]
  );

  useEffect(() => {
    fetchShowcase();
  }, [fetchShowcase]);

  useRealtimeSync(['product', 'shopproduct', 'shopsettings', 'homepageshowcase'], () => {
    fetchShowcase(true);
  });

  const loadCatalogData = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const [productsRes, categoriesRes] = await Promise.all([
        api.get<{ products: ShopProductRecord[] }>('/shop/products', { forceFresh: true }),
        api.get<{ categories: ShopCategoryRecord[] }>('/shop/categories', { forceFresh: true }),
      ]);
      setCatalogProducts(productsRes.products || []);
      setCatalogCategories(categoriesRes.categories || []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load Shop product catalog.');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  const loadMediaLibrary = useCallback(async () => {
    setLoadingMedia(true);
    try {
      const res = await api.get<{ media: ShopMediaRecord[] }>('/shop/media?limit=100', {
        forceFresh: true,
      });
      setMediaAssets(res.media || []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load Media Library.');
    } finally {
      setLoadingMedia(false);
    }
  }, []);

  const items = showcase?.items || [];
  const counts = showcase?.counts || {
    total: 0,
    active: 0,
    existingProducts: 0,
    manualItems: 0,
    unavailableSource: 0,
  };

  const currentConfigComparable = JSON.stringify({
    enabled: configDraft.enabled,
    heading: configDraft.heading,
    subtitle: configDraft.subtitle || '',
    maxItems: configDraft.maxItems,
  });
  const hasUnsavedConfig = currentConfigComparable !== configSnapshot;

  const existingShowcaseProductIds = useMemo(
    () =>
      new Set(
        items
          .filter((item) => item.itemType === 'EXISTING_PRODUCT' && item.productId)
          .map((item) => item.productId as string)
      ),
    [items]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter !== 'ALL' && item.itemType !== typeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q) ||
        (item.shortDescription || '').toLowerCase().includes(q) ||
        (item.product?.sku || '').toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, typeFilter]);

  const previewPayload: HomepageShowcasePublicPayload = useMemo(() => {
    const activeEligible = items.filter(
      (item) => item.isActive && (item.itemType === 'MANUAL' || item.isSourceAvailable)
    );
    const maxCount = Math.max(1, Math.min(24, Number(configDraft.maxItems) || 12));
    return {
      enabled: configDraft.enabled,
      heading: configDraft.heading || DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.heading,
      subtitle: configDraft.subtitle ?? null,
      maxItems: maxCount,
      items: activeEligible.slice(0, maxCount),
      updatedAt: configDraft.updatedAt || new Date().toISOString(),
    };
  }, [items, configDraft]);

  const filteredPickerProducts = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    return catalogProducts.filter((prod) => {
      if (pickerStatus !== 'ALL' && prod.status !== pickerStatus) return false;
      if (
        pickerCategory !== 'ALL' &&
        (prod.categoryId || prod.category || '') !== pickerCategory
      ) {
        return false;
      }
      if (!q) return true;
      return (
        prod.name.toLowerCase().includes(q) ||
        (prod.sku || '').toLowerCase().includes(q) ||
        (prod.category || '').toLowerCase().includes(q) ||
        (prod.brand || '').toLowerCase().includes(q) ||
        (prod.model || '').toLowerCase().includes(q)
      );
    });
  }, [catalogProducts, pickerSearch, pickerCategory, pickerStatus]);

  const handleSaveConfig = async () => {
    if (!canEdit) return;
    if (!configDraft.heading.trim()) {
      toast.error('Section heading cannot be empty.');
      return;
    }
    setSavingConfig(true);
    try {
      const clampedMax = Math.max(1, Math.min(24, Math.round(Number(configDraft.maxItems) || 12)));
      const res = await api.put<HomepageShowcaseAdminPayload>('/shop/homepage-showcase/settings', {
        enabled: configDraft.enabled,
        heading: configDraft.heading.trim(),
        subtitle: (configDraft.subtitle || '').trim() || null,
        maxItems: clampedMax,
      });
      syncFromPayload(res);
      toast.success('Homepage Product Showcase settings saved.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save showcase settings.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetConfig = () => {
    try {
      const parsed = JSON.parse(configSnapshot);
      setConfigDraft((prev) => ({
        ...prev,
        enabled: parsed.enabled,
        heading: parsed.heading,
        subtitle: parsed.subtitle || null,
        maxItems: parsed.maxItems,
      }));
    } catch {
      fetchShowcase(true);
    }
  };

  const handleOpenPicker = () => {
    setSelectedProductIds([]);
    setPickerSearch('');
    setPickerCategory('ALL');
    setPickerStatus('PUBLISHED');
    setPickerOpen(true);
    loadCatalogData();
  };

  const handleToggleProductPick = (productId: string) => {
    if (existingShowcaseProductIds.has(productId)) return;
    setSelectedProductIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  };

  const handleAddSelectedProducts = async () => {
    if (!canEdit || selectedProductIds.length === 0) return;
    setAddingExisting(true);
    try {
      const res = await api.post<HomepageShowcaseAdminPayload>('/shop/homepage-showcase/items', {
        itemType: 'EXISTING_PRODUCT',
        productIds: selectedProductIds,
      });
      syncFromPayload(res);
      toast.success(
        `Added ${selectedProductIds.length} Shop product${selectedProductIds.length === 1 ? '' : 's'} to homepage showcase.`
      );
      setPickerOpen(false);
      setSelectedProductIds([]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add selected products.');
    } finally {
      setAddingExisting(false);
    }
  };

  const handleOpenManualCreate = () => {
    setEditingManualItem(null);
    setManualForm(EMPTY_MANUAL_FORM);
    setShowMediaPicker(false);
    setManualModalOpen(true);
    if (catalogProducts.length === 0) {
      loadCatalogData();
    }
  };

  const handleOpenManualEdit = (item: HomepageShowcaseResolvedItem) => {
    setEditingManualItem(item);
    setManualForm({
      title: item.title || '',
      imageUrl: item.imageUrl || '',
      category: item.category || '',
      shortDescription: item.shortDescription || '',
      price:
        typeof item.price === 'number' && item.price > 0
          ? String(Math.round(item.price))
          : '',
      destinationUrl: item.destinationUrl || '',
      linkedProductId: item.linkedProductId || '',
      isActive: item.isActive,
    });
    setShowMediaPicker(false);
    setManualModalOpen(true);
    if (catalogProducts.length === 0) {
      loadCatalogData();
    }
  };

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const validationErr = validateShopImageFile(file);
    if (validationErr) {
      toast.error(validationErr);
      return;
    }

    setUploadingImage(true);
    setUploadStage('optimizing');
    try {
      const media = await uploadOptimizedShopImage(file, {
        entityType: 'LIBRARY',
        altText: manualForm.title.trim() || file.name.replace(/\.[^.]+$/, ''),
        onStageChange: (stage) => setUploadStage(stage),
      });
      setManualForm((prev) => ({ ...prev, imageUrl: media.url }));
      toast.success('Showcase item image uploaded.');
      if (showMediaPicker) {
        loadMediaLibrary();
      }
    } catch (err: any) {
      toast.error(err?.message || 'Image upload failed.');
    } finally {
      setUploadingImage(false);
      setUploadStage(null);
    }
  };

  const handleSaveManualItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    if (!manualForm.title.trim()) {
      toast.error('Product title is required.');
      return;
    }

    const parsedPrice = manualForm.price.trim()
      ? Number(manualForm.price.trim())
      : null;
    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice <= 0)) {
      toast.error('Selling price must be a positive number in NPR or left blank.');
      return;
    }

    setSavingManual(true);
    try {
      const body = {
        itemType: 'MANUAL',
        title: manualForm.title.trim(),
        imageUrl: manualForm.imageUrl.trim() || null,
        category: manualForm.category.trim() || null,
        shortDescription: manualForm.shortDescription.trim() || null,
        price: parsedPrice,
        destinationUrl: manualForm.destinationUrl.trim() || null,
        linkedProductId: manualForm.linkedProductId || null,
        isActive: manualForm.isActive,
      };

      const res = editingManualItem
        ? await api.put<HomepageShowcaseAdminPayload>(
            `/shop/homepage-showcase/items/${editingManualItem.id}`,
            body
          )
        : await api.post<HomepageShowcaseAdminPayload>('/shop/homepage-showcase/items', body);

      syncFromPayload(res);
      toast.success(
        editingManualItem ? 'Showcase item updated.' : 'Manual showcase item added.'
      );
      setManualModalOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save showcase item.');
    } finally {
      setSavingManual(false);
    }
  };

  const persistReorder = async (nextOrderedIds: string[]) => {
    if (!canEdit || nextOrderedIds.length === 0) return;
    setMutatingOrder(true);
    try {
      const res = await api.patch<HomepageShowcaseAdminPayload>(
        '/shop/homepage-showcase/items/reorder',
        { orderedIds: nextOrderedIds }
      );
      syncFromPayload(res);
      toast.success('Showcase display order updated.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reorder showcase items.');
      fetchShowcase(true);
    } finally {
      setMutatingOrder(false);
    }
  };

  const handleMoveItem = (itemId: string, direction: -1 | 1) => {
    if (!canEdit || mutatingOrder) return;
    const currentIndex = items.findIndex((item) => item.id === itemId);
    const targetIndex = currentIndex + direction;
    if (currentIndex === -1 || targetIndex < 0 || targetIndex >= items.length) return;
    const reordered = [...items];
    const [moved] = reordered.splice(currentIndex, 1);
    reordered.splice(targetIndex, 0, moved);
    setShowcase((prev) => (prev ? { ...prev, items: reordered } : prev));
    persistReorder(reordered.map((item) => item.id));
  };

  const handleDropOnItem = (targetId: string) => {
    if (!canEdit || !draggedId || draggedId === targetId || mutatingOrder) {
      setDraggedId(null);
      return;
    }
    const fromIndex = items.findIndex((item) => item.id === draggedId);
    const toIndex = items.findIndex((item) => item.id === targetId);
    setDraggedId(null);
    if (fromIndex === -1 || toIndex === -1) return;
    const reordered = [...items];
    const [moved] = reordered.splice(fromIndex, 1);
    reordered.splice(toIndex, 0, moved);
    setShowcase((prev) => (prev ? { ...prev, items: reordered } : prev));
    persistReorder(reordered.map((item) => item.id));
  };

  const handleToggleItemStatus = async (item: HomepageShowcaseResolvedItem) => {
    if (!canEdit) return;
    setTogglingId(item.id);
    try {
      const res = await api.patch<HomepageShowcaseAdminPayload>(
        `/shop/homepage-showcase/items/${item.id}/status`,
        { isActive: !item.isActive }
      );
      syncFromPayload(res);
      toast.success(
        `"${item.title}" ${!item.isActive ? 'activated on homepage' : 'hidden from homepage'}.`
      );
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update showcase item visibility.');
    } finally {
      setTogglingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canEdit) return;
    try {
      const res = await api.delete<HomepageShowcaseAdminPayload>(
        `/shop/homepage-showcase/items/${deleteTarget.id}`
      );
      syncFromPayload(res);
      toast.success(`Removed "${deleteTarget.title}" from Homepage Showcase.`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to remove showcase item.');
      throw err;
    }
  };

  const handlePreviewImageError = useCallback((key: string) => {
    setPreviewFailedKeys((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);

  if (loading && !showcase) {
    return <ShopHomepageShowcaseDashboardSkeleton />;
  }

  if (error && !showcase) {
    return (
      <ErrorState
        title="Unable to load Homepage Product Showcase"
        message={error}
        onRetry={() => fetchShowcase()}
      />
    );
  }

  const categorySuggestions = Array.from(
    new Set([
      ...catalogCategories.map((c) => c.name),
      ...items.map((i) => i.category).filter(Boolean),
    ])
  ) as string[];

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            Homepage Product Showcase
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Curate the horizontal Products &amp; Accessories section displayed directly below Curated Repair Services on the MTS Lab homepage.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchShowcase(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowLivePreview((prev) => !prev)}
            className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
          >
            {showLivePreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            {showLivePreview ? 'Hide Card Preview' : 'Preview Cards'}
          </Button>
          <Link
            to="/#homepage-products-showcase"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center rounded-xl h-9 px-3 text-xs font-bold gap-1.5 border border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View Homepage
          </Link>
          {canEdit && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenPicker}
                className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                Add Existing Products
              </Button>
              <Button
                type="button"
                variant="accent"
                size="sm"
                onClick={handleOpenManualCreate}
                className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Manual Item
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Permission & Summary Banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
            <LayoutList className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
            {counts.active} Active of {counts.total} Showcase Items
          </span>
          <span>Catalog Linked: <strong className="text-[var(--text-primary)]">{counts.existingProducts}</strong></span>
          <span>Manual Items: <strong className="text-[var(--text-primary)]">{counts.manualItems}</strong></span>
          {counts.unavailableSource > 0 && (
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300 font-semibold">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              {counts.unavailableSource} unpublished/missing source item{counts.unavailableSource > 1 ? 's' : ''} hidden on public page
            </span>
          )}
        </div>

        {!canEdit && (
          <Badge variant="outline" className="text-[11px] font-bold gap-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            Read-only for Receptionist · Admin required to publish changes
          </Badge>
        )}
      </div>

      {/* Section Configuration Card */}
      <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
        <CardContent className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
            <div>
              <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                Homepage Section Settings
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Configure public section visibility, heading copy, and maximum displayed cards.
                {configDraft.updatedByName ? ` Last updated by ${configDraft.updatedByName}.` : ''}
              </p>
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5">
                <span className="text-xs font-bold text-[var(--text-primary)]">
                  {configDraft.enabled ? 'Visible on Homepage' : 'Hidden'}
                </span>
                <Switch
                  checked={configDraft.enabled}
                  disabled={!canEdit}
                  onCheckedChange={(checked) =>
                    setConfigDraft((prev) => ({ ...prev, enabled: checked }))
                  }
                  aria-label="Toggle Products and Accessories homepage section visibility"
                />
              </div>

              {canEdit && hasUnsavedConfig && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetConfig}
                  disabled={savingConfig}
                  className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Revert
                </Button>
              )}

              {canEdit && (
                <Button
                  type="button"
                  variant="accent"
                  size="sm"
                  onClick={handleSaveConfig}
                  disabled={savingConfig || !hasUnsavedConfig}
                  className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
                >
                  {savingConfig ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5" />
                  )}
                  {savingConfig ? 'Saving...' : 'Save Settings'}
                </Button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-4 space-y-1">
              <Label className="text-[11px] font-bold text-[var(--text-muted)]">
                Section Heading
              </Label>
              <Input
                value={configDraft.heading}
                disabled={!canEdit}
                onChange={(e) =>
                  setConfigDraft((prev) => ({ ...prev, heading: e.target.value }))
                }
                placeholder="Products & Accessories"
                maxLength={120}
                className="h-9 rounded-xl text-xs"
              />
            </div>

            <div className="md:col-span-6 space-y-1">
              <Label className="text-[11px] font-bold text-[var(--text-muted)]">
                Supporting Description (Optional)
              </Label>
              <Input
                value={configDraft.subtitle || ''}
                disabled={!canEdit}
                onChange={(e) =>
                  setConfigDraft((prev) => ({ ...prev, subtitle: e.target.value }))
                }
                placeholder="Explore smartphone accessories and essential products available at MTS Lab."
                maxLength={280}
                className="h-9 rounded-xl text-xs"
              />
            </div>

            <div className="md:col-span-2 space-y-1">
              <Label className="text-[11px] font-bold text-[var(--text-muted)]">
                Max Items (1-24)
              </Label>
              <Input
                type="number"
                min={1}
                max={24}
                disabled={!canEdit}
                value={configDraft.maxItems}
                onChange={(e) => {
                  const val = parseInt(e.target.value, 10);
                  setConfigDraft((prev) => ({
                    ...prev,
                    maxItems: Number.isFinite(val) ? val : 1,
                  }));
                }}
                className="h-9 rounded-xl text-xs"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Live Storefront Card Preview */}
      {showLivePreview && (
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden">
          <CardContent className="p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
                  Live Storefront Preview
                </p>
                <h3 className="text-base font-bold text-[var(--text-primary)] mt-0.5">
                  {previewPayload.heading}
                </h3>
                {previewPayload.subtitle && (
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {previewPayload.subtitle}
                  </p>
                )}
              </div>
              <Badge variant="outline" className="text-[11px] font-semibold">
                {previewPayload.enabled
                  ? `${previewPayload.items.length} Card${previewPayload.items.length === 1 ? '' : 's'} Shown on Homepage`
                  : 'Section Currently Hidden on Homepage'}
              </Badge>
            </div>

            {previewPayload.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--surface-secondary)] p-6 text-center text-xs text-[var(--text-muted)]">
                No active, publicly eligible showcase cards yet. Add Shop catalog products or active manual items to preview.
              </div>
            ) : (
              <HorizontalScrollStrip
                ariaLabel="Preview showcase cards"
                itemCount={previewPayload.items.length}
              >
                {previewPayload.items.map((item) => (
                  <ShowcaseProductCard
                    key={item.id}
                    item={item}
                    failedImageKeys={previewFailedKeys}
                    onImageError={handlePreviewImageError}
                  />
                ))}
              </HorizontalScrollStrip>
            )}
          </CardContent>
        </Card>
      )}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search showcase items by title, category, or SKU..."
            className="pl-9 h-9 rounded-xl text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'ALL', label: `All (${items.length})` },
              { id: 'EXISTING_PRODUCT', label: `Shop Catalog (${counts.existingProducts})` },
              { id: 'MANUAL', label: `Manual (${counts.manualItems})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeFilter(tab.id)}
              className={cn(
                'px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer border',
                typeFilter === tab.id
                  ? 'bg-[var(--text-primary)] text-[var(--surface-primary)] border-[var(--text-primary)]'
                  : 'bg-[var(--surface-primary)] text-[var(--text-secondary)] border-[var(--border-default)] hover:bg-[var(--surface-hover)]'
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Showcase Item List (No horizontal tables; responsive cards) */}
      {items.length === 0 ? (
        <EmptyState
          icon={Package}
          title="No Homepage Showcase Items Yet"
          description="Select existing products from your Shop catalog or create manual showcase items to display on the homepage horizontal strip."
          actionLabel={canEdit ? 'Add Existing Products' : undefined}
          onAction={canEdit ? handleOpenPicker : undefined}
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No Matching Showcase Items"
          description="Try clearing your search query or switching the item type filter."
          actionLabel="Clear Filters"
          onAction={() => {
            setSearchQuery('');
            setTypeFilter('ALL');
          }}
        />
      ) : (
        <div className="space-y-3" data-testid="homepage-showcase-items-list">
          {filteredItems.map((item) => {
            const globalIndex = items.findIndex((entry) => entry.id === item.id);
            const hasPrice = Boolean(item.showPrice && typeof item.price === 'number' && item.price > 0);
            const hasOriginal = Boolean(
              hasPrice &&
                typeof item.originalPrice === 'number' &&
                item.originalPrice > (item.price || 0)
            );
            const sourceUnavailable =
              item.itemType === 'EXISTING_PRODUCT' && !item.isSourceAvailable;

            return (
              <div
                key={item.id}
                draggable={canEdit && typeFilter === 'ALL' && !searchQuery.trim()}
                onDragStart={() => setDraggedId(item.id)}
                onDragOver={(e) => {
                  if (canEdit && typeFilter === 'ALL' && !searchQuery.trim()) {
                    e.preventDefault();
                  }
                }}
                onDrop={() => handleDropOnItem(item.id)}
                onDragEnd={() => setDraggedId(null)}
                className={cn(
                  'mts-surface-card rounded-2xl border bg-[var(--surface-primary)] p-3.5 sm:p-4 transition-colors',
                  item.isActive && !sourceUnavailable
                    ? 'border-[var(--border-default)]'
                    : 'border-[var(--border-subtle)] opacity-85',
                  draggedId === item.id && 'ring-2 ring-[var(--accent-primary)]'
                )}
              >
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  {/* Left: Drag Handle + Order + Image + Details */}
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {canEdit && (
                      <div
                        className="hidden sm:flex items-center justify-center pt-2 text-[var(--text-muted)] cursor-grab active:cursor-grabbing shrink-0"
                        title={
                          typeFilter === 'ALL' && !searchQuery.trim()
                            ? 'Drag to reorder'
                            : 'Clear filters to drag-reorder'
                        }
                      >
                        <GripVertical className="w-4 h-4" />
                      </div>
                    )}

                    <div className="w-8 h-8 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] flex items-center justify-center text-xs font-black text-[var(--text-primary)] shrink-0 mt-1">
                      #{globalIndex + 1}
                    </div>

                    <div className="w-16 h-16 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] overflow-hidden flex items-center justify-center shrink-0">
                      {item.imageUrl ? (
                        <SafeImage
                          src={item.imageUrl}
                          alt={item.title}
                          className="w-full h-full object-contain p-1"
                        />
                      ) : (
                        <Package className="w-6 h-6 text-[var(--text-muted)] opacity-50" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <h4 className="text-sm font-extrabold text-[var(--text-primary)] truncate max-w-full">
                          {item.title}
                        </h4>
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[10px] font-bold rounded-md px-2 py-0.5',
                            item.itemType === 'EXISTING_PRODUCT'
                              ? 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700'
                              : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                          )}
                        >
                          {item.itemType === 'EXISTING_PRODUCT' ? 'Shop Catalog' : 'Manual Item'}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[10px] font-bold rounded-md px-2 py-0.5',
                            item.isActive
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                              : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                          )}
                        >
                          {item.isActive ? 'Active' : 'Inactive'}
                        </Badge>
                        {sourceUnavailable && (
                          <Badge
                            variant="outline"
                            className="text-[10px] font-bold rounded-md px-2 py-0.5 bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800"
                          >
                            Source {item.sourceStatus || 'Unavailable'} · Hidden Publicly
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
                        {item.category && <span>Category: {item.category}</span>}
                        {hasPrice ? (
                          <span className="font-bold text-[var(--text-primary)]">
                            {formatNPR(item.price!, { decimals: 0 })}
                            {hasOriginal && (
                              <span className="ml-1.5 text-[11px] font-normal text-[var(--text-muted)] line-through">
                                {formatNPR(item.originalPrice!, { decimals: 0 })}
                              </span>
                            )}
                          </span>
                        ) : item.priceLabel ? (
                          <span>{item.priceLabel}</span>
                        ) : (
                          <span className="text-[var(--text-muted)]">No price shown</span>
                        )}
                        {item.availabilityLabel && (
                          <span>· {item.availabilityLabel}</span>
                        )}
                        {item.destinationUrl && (
                          <span className="text-[11px] font-mono text-[var(--text-muted)] truncate max-w-[220px]">
                            → {item.destinationUrl}
                          </span>
                        )}
                      </div>

                      {item.shortDescription && (
                        <p className="text-xs text-[var(--text-muted)] line-clamp-2">
                          {item.shortDescription}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Right: Actions */}
                  <div className="flex flex-wrap items-center justify-end gap-2 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-[var(--border-subtle)]">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={!canEdit || mutatingOrder || globalIndex <= 0}
                      onClick={() => handleMoveItem(item.id, -1)}
                      title="Move up"
                      aria-label={`Move ${item.title} up`}
                      className="h-8 w-8 rounded-xl cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={!canEdit || mutatingOrder || globalIndex >= items.length - 1}
                      onClick={() => handleMoveItem(item.id, 1)}
                      title="Move down"
                      aria-label={`Move ${item.title} down`}
                      className="h-8 w-8 rounded-xl cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </Button>

                    <div className="px-1.5 flex items-center">
                      <Switch
                        checked={item.isActive}
                        disabled={!canEdit || togglingId === item.id}
                        onCheckedChange={() => handleToggleItemStatus(item)}
                        aria-label={`Toggle ${item.title} active status`}
                      />
                    </div>

                    {item.itemType === 'EXISTING_PRODUCT' ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigate('/dashboard/shop/products')}
                        className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        Catalog
                      </Button>
                    ) : (
                      canEdit && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenManualEdit(item)}
                          className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                          Edit
                        </Button>
                      )
                    )}

                    {canEdit && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => setDeleteTarget(item)}
                        title="Remove from homepage showcase"
                        aria-label={`Remove ${item.title} from homepage showcase`}
                        className="h-8 w-8 rounded-xl text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Existing Catalog Product Picker Dialog */}
      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col p-0 overflow-hidden rounded-3xl bg-[var(--modal-surface)] border border-[var(--border-default)]">
          <DialogHeader className="p-5 pb-3 border-b border-[var(--border-default)]">
            <DialogTitle className="text-lg font-black text-[var(--text-primary)]">
              Add Existing Shop Products
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--text-muted)]">
              Select products directly from the Shop Page catalog. Updates to the source product stay synchronized automatically without duplicating records.
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 border-b border-[var(--border-subtle)] bg-[var(--surface-secondary)] flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="Search by product name, SKU, brand, or model..."
                className="pl-9 h-9 rounded-xl text-xs"
              />
            </div>

            <select
              value={pickerCategory}
              onChange={(e) => setPickerCategory(e.target.value)}
              className="h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
              aria-label="Filter by category"
            >
              <option value="ALL">All Categories</option>
              {catalogCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              value={pickerStatus}
              onChange={(e) => setPickerStatus(e.target.value as any)}
              className="h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 text-xs font-semibold text-[var(--text-primary)]"
              aria-label="Filter by status"
            >
              <option value="PUBLISHED">Published Only</option>
              <option value="ALL">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="UNPUBLISHED">Unpublished</option>
            </select>
          </div>

          <div className="flex-1 min-h-[260px] overflow-y-auto p-4 space-y-2">
            {loadingCatalog ? (
              <div className="py-12 flex flex-col items-center justify-center gap-2 text-xs text-[var(--text-muted)]">
                <Loader2 className="w-5 h-5 animate-spin" />
                Loading Shop catalog products...
              </div>
            ) : filteredPickerProducts.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--text-muted)]">
                No Shop products match your current filters.
              </div>
            ) : (
              filteredPickerProducts.map((prod) => {
                const alreadyAdded = existingShowcaseProductIds.has(prod.id);
                const isSelected = selectedProductIds.includes(prod.id);
                const effPrice = getPublicShopProductEffectivePrice(prod);

                return (
                  <button
                    key={prod.id}
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() => handleToggleProductPick(prod.id)}
                    className={cn(
                      'w-full text-left rounded-2xl border p-3 flex items-center gap-3 transition-colors',
                      alreadyAdded
                        ? 'opacity-60 cursor-not-allowed bg-[var(--surface-secondary)] border-[var(--border-subtle)]'
                        : isSelected
                        ? 'bg-[var(--nav-active-bg)] border-[var(--accent-primary)] cursor-pointer'
                        : 'bg-[var(--surface-primary)] border-[var(--border-default)] hover:bg-[var(--surface-hover)] cursor-pointer'
                    )}
                  >
                    <div
                      className={cn(
                        'w-5 h-5 rounded-md border flex items-center justify-center shrink-0',
                        alreadyAdded
                          ? 'bg-[var(--surface-secondary)] border-[var(--border-default)] text-[var(--text-muted)]'
                          : isSelected
                          ? 'bg-[var(--accent-primary)] border-[var(--accent-primary)] text-white'
                          : 'border-[var(--border-default)] bg-[var(--surface-primary)]'
                      )}
                    >
                      {(alreadyAdded || isSelected) && <Check className="w-3.5 h-3.5" />}
                    </div>

                    <div className="w-12 h-12 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] overflow-hidden flex items-center justify-center shrink-0">
                      {prod.imageUrl ? (
                        <SafeImage
                          src={prod.imageUrl}
                          alt={prod.name}
                          className="w-full h-full object-contain p-1"
                        />
                      ) : (
                        <Package className="w-5 h-5 text-[var(--text-muted)] opacity-50" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                          {prod.name}
                        </span>
                        <Badge variant="outline" className="text-[10px] font-semibold">
                          {SHOP_PRODUCT_STATUS_LABELS[prod.status] || prod.status}
                        </Badge>
                        {alreadyAdded && (
                          <Badge variant="outline" className="text-[10px] font-bold">
                            Already Added
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-[var(--text-muted)] mt-0.5">
                        <span>{prod.category || 'Uncategorized'}</span>
                        {prod.sku && <span className="font-mono">SKU: {prod.sku}</span>}
                        {effPrice !== null ? (
                          <span className="font-bold text-[var(--text-primary)]">
                            {formatNPR(effPrice, { decimals: 0 })}
                          </span>
                        ) : (
                          <span>Price on Enquiry</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <DialogFooter className="p-4 border-t border-[var(--border-default)] bg-[var(--surface-secondary)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-muted)]">
              {selectedProductIds.length} product{selectedProductIds.length === 1 ? '' : 's'} selected
            </span>
            <div className="flex items-center gap-2 justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPickerOpen(false)}
                className="rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="accent"
                disabled={selectedProductIds.length === 0 || addingExisting}
                onClick={handleAddSelectedProducts}
                className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
              >
                {addingExisting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                Add Selected ({selectedProductIds.length})
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Manual Showcase Item Create / Edit Dialog */}
      <Dialog open={manualModalOpen} onOpenChange={setManualModalOpen}>
        <DialogContent className="max-w-2xl max-h-[92vh] overflow-y-auto rounded-3xl bg-[var(--modal-surface)] border border-[var(--border-default)]">
          <DialogHeader>
            <DialogTitle className="text-lg font-black text-[var(--text-primary)]">
              {editingManualItem ? 'Edit Manual Showcase Item' : 'Add Manual Showcase Item'}
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--text-muted)]">
              Create a curated homepage product or accessory card without adding a separate duplicate catalog entry. Leave optional fields blank if unavailable.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveManualItem} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-bold text-[var(--text-primary)]">
                  Product / Accessory Title <span className="text-rose-500">*</span>
                </Label>
                <Input
                  required
                  value={manualForm.title}
                  onChange={(e) => setManualForm((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="e.g., Anker 65W GaN Fast Charger"
                  maxLength={140}
                  className="h-9 rounded-xl text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-[var(--text-primary)]">
                  Category (Optional)
                </Label>
                <Input
                  list="showcase-category-suggestions"
                  value={manualForm.category}
                  onChange={(e) => setManualForm((prev) => ({ ...prev, category: e.target.value }))}
                  placeholder="e.g., Chargers & Cables"
                  maxLength={80}
                  className="h-9 rounded-xl text-xs"
                />
                <datalist id="showcase-category-suggestions">
                  {categorySuggestions.map((catName) => (
                    <option key={catName} value={catName} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-[var(--text-primary)]">
                  Selling Price NPR (Optional)
                </Label>
                <Input
                  type="number"
                  min={1}
                  step="1"
                  value={manualForm.price}
                  onChange={(e) => setManualForm((prev) => ({ ...prev, price: e.target.value }))}
                  placeholder="Leave blank if price not fixed"
                  className="h-9 rounded-xl text-xs"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-bold text-[var(--text-primary)]">
                  Short Description (Optional)
                </Label>
                <Textarea
                  value={manualForm.shortDescription}
                  onChange={(e) =>
                    setManualForm((prev) => ({ ...prev, shortDescription: e.target.value }))
                  }
                  placeholder="Concise highlight shown on the homepage card (optional)..."
                  rows={2}
                  maxLength={240}
                  className="rounded-xl text-xs resize-none"
                />
              </div>
            </div>

            {/* Image Upload / Media Picker */}
            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label className="text-xs font-bold text-[var(--text-primary)]">
                  Product Image (Optional)
                </Label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleImageFileSelect}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploadingImage}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-8 rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                  >
                    {uploadingImage ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    {uploadStage === 'optimizing'
                      ? 'Optimizing...'
                      : uploadStage === 'uploading'
                      ? 'Uploading...'
                      : 'Upload Image'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const next = !showMediaPicker;
                      setShowMediaPicker(next);
                      if (next && mediaAssets.length === 0) {
                        loadMediaLibrary();
                      }
                    }}
                    className="h-8 rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                  >
                    <Images className="w-3.5 h-3.5" />
                    {showMediaPicker ? 'Hide Media Library' : 'Choose from Library'}
                  </Button>
                  {manualForm.imageUrl && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setManualForm((prev) => ({ ...prev, imageUrl: '' }))}
                      className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Clear
                    </Button>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
                <div className="w-20 h-20 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden flex items-center justify-center shrink-0">
                  {manualForm.imageUrl ? (
                    <SafeImage
                      src={manualForm.imageUrl}
                      alt={manualForm.title || 'Preview'}
                      className="w-full h-full object-contain p-1"
                    />
                  ) : (
                    <Package className="w-7 h-7 text-[var(--text-muted)] opacity-45" />
                  )}
                </div>

                <div className="flex-1 w-full space-y-1">
                  <Label className="text-[11px] font-semibold text-[var(--text-muted)]">
                    Or paste image URL (/assets/... or https://...)
                  </Label>
                  <Input
                    value={manualForm.imageUrl}
                    onChange={(e) =>
                      setManualForm((prev) => ({ ...prev, imageUrl: e.target.value }))
                    }
                    placeholder="https://... or /assets/images/..."
                    className="h-9 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>

              {showMediaPicker && (
                <div className="pt-2 border-t border-[var(--border-subtle)]">
                  {loadingMedia ? (
                    <div className="py-4 text-center text-xs text-[var(--text-muted)]">
                      Loading Shop Media Library...
                    </div>
                  ) : mediaAssets.length === 0 ? (
                    <div className="py-4 text-center text-xs text-[var(--text-muted)]">
                      No media assets found in library yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-40 overflow-y-auto p-1">
                      {mediaAssets.map((asset) => (
                        <button
                          key={asset.id}
                          type="button"
                          onClick={() => {
                            setManualForm((prev) => ({ ...prev, imageUrl: asset.url }));
                            setShowMediaPicker(false);
                          }}
                          className={cn(
                            'aspect-square rounded-xl border bg-[var(--surface-primary)] p-1 overflow-hidden transition-all cursor-pointer',
                            manualForm.imageUrl === asset.url
                              ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]'
                              : 'border-[var(--border-default)] hover:border-[var(--text-secondary)]'
                          )}
                          title={asset.fileName || asset.altText || 'Select image'}
                        >
                          <SafeImage
                            src={asset.url}
                            alt={asset.altText || asset.fileName || 'Shop media'}
                            className="w-full h-full object-contain"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Destination Link / Optional Catalog Link */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-[var(--text-primary)]">
                  Link Existing Shop Product (Optional)
                </Label>
                <select
                  value={manualForm.linkedProductId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    const linked = catalogProducts.find((p) => p.id === nextId);
                    setManualForm((prev) => ({
                      ...prev,
                      linkedProductId: nextId,
                      destinationUrl:
                        !prev.destinationUrl && linked
                          ? `/shop/${linked.slug || linked.id}`
                          : prev.destinationUrl,
                    }));
                  }}
                  className="w-full h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 text-xs text-[var(--text-primary)]"
                >
                  <option value="">None (Standalone Showcase Card)</option>
                  {catalogProducts
                    .filter((p) => p.status === 'PUBLISHED')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-[var(--text-primary)]">
                  Destination URL (Optional)
                </Label>
                <Input
                  value={manualForm.destinationUrl}
                  onChange={(e) =>
                    setManualForm((prev) => ({ ...prev, destinationUrl: e.target.value }))
                  }
                  placeholder="/shop or https://..."
                  className="h-9 rounded-xl text-xs font-mono"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3.5 py-2.5">
              <div>
                <p className="text-xs font-bold text-[var(--text-primary)]">Active on Homepage</p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Inactive items stay saved in the dashboard without appearing publicly.
                </p>
              </div>
              <Switch
                checked={manualForm.isActive}
                onCheckedChange={(checked) =>
                  setManualForm((prev) => ({ ...prev, isActive: checked }))
                }
                aria-label="Toggle manual showcase item active status"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setManualModalOpen(false)}
                className="rounded-xl text-xs font-bold cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="accent"
                disabled={savingManual || uploadingImage}
                className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
              >
                {savingManual && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {editingManualItem ? 'Save Changes' : 'Add to Showcase'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Destructive Removal Confirm Dialog */}
      <DestructiveConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title="Remove Item from Homepage Showcase?"
        description={
          deleteTarget?.itemType === 'EXISTING_PRODUCT'
            ? 'This removes the product reference from the Homepage Products & Accessories section. Your original product record in the Shop catalog will NOT be deleted.'
            : 'This permanently removes this manual item from the Homepage Products & Accessories showcase.'
        }
        itemName={deleteTarget?.title}
        confirmButtonText="Remove from Showcase"
        destructiveActionLabel="Homepage Showcase"
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
