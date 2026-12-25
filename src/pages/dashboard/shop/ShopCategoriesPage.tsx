import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import { useDashboardSidebar } from '@/context/SidebarContext';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ShopCategoriesListSkeleton } from '@/components/shop/ShopSkeletons';
import { uploadOptimizedShopImage } from '@/lib/shopImageOptimizer';
import { SafeImage } from '@/components/common/SafeImage';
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
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  getShopCapabilitiesForRole,
  slugifyShopText,
  SHOP_CATEGORY_STATUS_LABELS,
  type ShopCategoryRecord,
  type ShopCategoryStatus,
} from '@/types/shop';
import {
  FolderTree,
  Plus,
  Search,
  Edit,
  Archive,
  Trash2,
  Upload,
  Loader2,
  ChevronDown,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';

export default function ShopCategoriesPage() {
  const { user } = useAuthStore();
  const { isCollapsed } = useDashboardSidebar();
  const capabilities = getShopCapabilitiesForRole(user?.role);

  const [categories, setCategories] = useState<ShopCategoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);

  // Create/Edit Modal
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<ShopCategoryRecord | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [displayOrder, setDisplayOrder] = useState('0');
  const [status, setStatus] = useState<ShopCategoryStatus>('ACTIVE');
  const [seoOpen, setSeoOpen] = useState(false);
  const [seoMetaTitle, setSeoMetaTitle] = useState('');
  const [seoMetaDescription, setSeoMetaDescription] = useState('');
  const [seoCanonicalSlug, setSeoCanonicalSlug] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Delete / Reassign Dialog
  const [deleteTarget, setDeleteTarget] = useState<ShopCategoryRecord | null>(null);
  const [reassignTargetId, setReassignTargetId] = useState<string>('');
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fetchCategories = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ categories: ShopCategoryRecord[] }>(
        `/shop/categories?includeArchived=${includeArchived ? 'true' : 'false'}`
      );
      setCategories(res.categories || []);
      setLastUpdated(new Date());
    } catch (err: any) {
      setError(err?.message || 'Failed to load shop categories.');
    } finally {
      setLoading(false);
    }
  }, [includeArchived]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  useRealtimeSync(['shopcategory', 'product'], () => {
    fetchCategories(true);
  });

  const openCreateModal = () => {
    setEditingCat(null);
    setSlugTouched(false);
    setName('');
    setSlug('');
    setImageUrl('');
    setShortDescription('');
    setDisplayOrder(String(categories.length));
    setStatus('ACTIVE');
    setSeoOpen(false);
    setSeoMetaTitle('');
    setSeoMetaDescription('');
    setSeoCanonicalSlug('');
    setIsFormOpen(true);
  };

  const openEditModal = (cat: ShopCategoryRecord) => {
    setEditingCat(cat);
    setSlugTouched(true);
    setName(cat.name);
    setSlug(cat.slug);
    setImageUrl(cat.imageUrl || '');
    setShortDescription(cat.shortDescription || '');
    setDisplayOrder(String(cat.displayOrder ?? 0));
    setStatus(cat.status || 'ACTIVE');
    setSeoOpen(Boolean(cat.seoMetaTitle || cat.seoMetaDescription || cat.seoCanonicalSlug));
    setSeoMetaTitle(cat.seoMetaTitle || '');
    setSeoMetaDescription(cat.seoMetaDescription || '');
    setSeoCanonicalSlug(cat.seoCanonicalSlug || '');
    setIsFormOpen(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingImage(true);
    try {
      const media = await uploadOptimizedShopImage(file, {
        entityType: 'CATEGORY',
        entityId: editingCat?.id || null,
        altText: name || file.name,
      });
      setImageUrl(media.url);
      toast.success('Category image uploaded');
    } catch (err: any) {
      toast.error(err?.message || 'Image upload failed');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Category name is required.');
      return;
    }

    const payload = {
      name: name.trim(),
      slug: (slug.trim() || slugifyShopText(name)).trim(),
      imageUrl: imageUrl.trim() || null,
      shortDescription: shortDescription.trim() || null,
      displayOrder: Number(displayOrder || 0),
      status,
      seoMetaTitle: seoMetaTitle.trim() || null,
      seoMetaDescription: seoMetaDescription.trim() || null,
      seoCanonicalSlug: seoCanonicalSlug.trim() || null,
    };

    setSubmitting(true);
    try {
      if (editingCat) {
        await api.put(`/shop/categories/${editingCat.id}`, payload);
        toast.success('Category updated successfully');
      } else {
        await api.post('/shop/categories', payload);
        toast.success('Category created successfully');
      }
      setIsFormOpen(false);
      await fetchCategories(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save category');
    } finally {
      setSubmitting(false);
    }
  };

  const handleArchiveToggle = async (cat: ShopCategoryRecord) => {
    if (!capabilities.canManageCategories) return;
    try {
      await api.patch(`/shop/categories/${cat.id}/archive`, { archive: !cat.isArchived });
      toast.success(cat.isArchived ? 'Category restored' : 'Category archived');
      await fetchCategories(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update category archival state');
    }
  };

  const handleExecuteDelete = async () => {
    if (!deleteTarget) return;
    const count = deleteTarget.productCount || 0;
    if (count > 0 && !reassignTargetId) {
      toast.error('Select a target category to reassign linked products before deleting.');
      return;
    }

    setDeleting(true);
    try {
      const qs = reassignTargetId ? `?reassignToId=${encodeURIComponent(reassignTargetId)}` : '';
      await api.delete(`/shop/categories/${deleteTarget.id}${qs}`);
      toast.success(`Category "${deleteTarget.name}" deleted`);
      setDeleteTarget(null);
      setReassignTargetId('');
      await fetchCategories(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete category');
    } finally {
      setDeleting(false);
    }
  };

  const filteredCategories = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) =>
      `${c.name} ${c.slug} ${c.shortDescription || ''}`.toLowerCase().includes(q)
    );
  }, [categories, searchTerm]);

  const reassignOptions = useMemo(() => {
    if (!deleteTarget) return [];
    return categories.filter((c) => c.id !== deleteTarget.id && !c.isArchived);
  }, [categories, deleteTarget]);

  const desktopTableClass = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const tabletTableClass = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');

  const renderStatusBadge = (cat: ShopCategoryRecord) => {
    const cls =
      cat.status === 'ACTIVE'
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
        : cat.status === 'INACTIVE'
        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
        : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
    return (
      <Badge variant="outline" className={cn('text-[10px] font-bold rounded-md px-2 py-0.5 whitespace-nowrap', cls)}>
        {SHOP_CATEGORY_STATUS_LABELS[cat.status]}
      </Badge>
    );
  };

  const renderActions = (cat: ShopCategoryRecord) => {
    if (!capabilities.canManageCategories) {
      return <span className="text-[11px] text-[var(--text-muted)]">View only</span>;
    }
    return (
      <div className="flex items-center justify-end gap-1">
        <Tooltip content="Edit Category" side="top">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => openEditModal(cat)}
            aria-label={`Edit ${cat.name}`}
            className="h-8 w-8 rounded-lg cursor-pointer"
          >
            <Edit className="w-3.5 h-3.5" />
          </Button>
        </Tooltip>
        <Tooltip content={cat.isArchived ? 'Restore Category' : 'Archive Category'} side="top">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => handleArchiveToggle(cat)}
            aria-label={cat.isArchived ? `Restore ${cat.name}` : `Archive ${cat.name}`}
            className="h-8 w-8 rounded-lg cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <Archive className="w-3.5 h-3.5" />
          </Button>
        </Tooltip>
        {capabilities.canDeleteCategories && (
          <Tooltip content="Delete Category" side="top">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => {
                setDeleteTarget(cat);
                setReassignTargetId('');
              }}
              aria-label={`Delete ${cat.name}`}
              className="h-8 w-8 rounded-lg cursor-pointer text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </Tooltip>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            Product Categories
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Organize storefront product categories, display order, and Phase 2 SEO metadata ({filteredCategories.length} categories).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchCategories(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          {capabilities.canManageCategories && (
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={openCreateModal}
              className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Category</span>
            </Button>
          )}
        </div>
      </div>

      {/* Filter Toolbar */}
      <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search category name or slug..."
              className="pl-9 h-9 rounded-xl text-xs"
            />
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
              className="rounded border-[var(--border-default)]"
            />
            <span>Show archived categories</span>
          </label>
        </div>
      </Card>

      {loading && categories.length === 0 ? (
        <ShopCategoriesListSkeleton isCollapsed={isCollapsed} />
      ) : error && categories.length === 0 ? (
        <ErrorState
          title="Unable to load categories"
          message={error}
          onRetry={() => fetchCategories()}
        />
      ) : filteredCategories.length === 0 ? (
        <EmptyState
          icon={FolderTree}
          title="No product categories found"
          description={
            searchTerm.trim()
              ? 'No categories matched your search query.'
              : 'Create product categories to structure your Shop storefront.'
          }
          actionLabel={
            searchTerm.trim()
              ? 'Clear Search'
              : capabilities.canManageCategories
              ? 'Create First Category'
              : undefined
          }
          onAction={
            searchTerm.trim()
              ? () => setSearchTerm('')
              : capabilities.canManageCategories
              ? openCreateModal
              : undefined
          }
        />
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden space-y-3" data-testid="shop-categories-mobile-cards">
            {filteredCategories.map((cat) => (
              <div
                key={cat.id}
                className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 space-y-3 shadow-xs"
              >
                <div className="flex items-start gap-3">
                  <div className="w-12 h-12 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] overflow-hidden shrink-0 flex items-center justify-center">
                    <SafeImage
                      src={cat.imageUrl}
                      optimize={{ width: 160 }}
                      alt={cat.name}
                      className="w-full h-full object-cover"
                      fallback={<FolderTree className="w-5 h-5 text-[var(--text-muted)] opacity-60" />}
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-extrabold text-[var(--text-primary)] truncate">{cat.name}</h3>
                      {renderStatusBadge(cat)}
                    </div>
                    <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">/{cat.slug}</p>
                    {cat.shortDescription && (
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2 mt-1">
                        {cat.shortDescription}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-xs">
                  <div className="flex items-center gap-3 text-[var(--text-muted)]">
                    <span><strong className="text-[var(--text-primary)]">{cat.productCount || 0}</strong> products</span>
                    <span>Order: <strong className="text-[var(--text-primary)]">{cat.displayOrder}</strong></span>
                  </div>
                  {renderActions(cat)}
                </div>
              </div>
            ))}
          </div>

          {/* Tablet Compact Table */}
          <div
            className={cn(
              tabletTableClass,
              'mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden shadow-xs'
            )}
            data-testid="shop-categories-tablet-table"
          >
            <table className="w-full table-fixed text-left border-collapse">
              <colgroup>
                <col className="w-[44%]" />
                <col className="w-[18%]" />
                <col className="w-[20%]" />
                <col className="w-[18%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3 px-3">Category &amp; Slug</th>
                  <th className="py-3 px-2">Products</th>
                  <th className="py-3 px-2">Status &amp; Order</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredCategories.map((cat) => (
                  <tr key={cat.id} className="hover:bg-[var(--surface-hover)]/60 transition-colors">
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] overflow-hidden shrink-0 flex items-center justify-center">
                          <SafeImage
                            src={cat.imageUrl}
                            optimize={{ width: 120 }}
                            alt={cat.name}
                            className="w-full h-full object-cover"
                            fallback={<FolderTree className="w-4 h-4 text-[var(--text-muted)] opacity-60" />}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-extrabold text-[var(--text-primary)] truncate">{cat.name}</p>
                          <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">/{cat.slug}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2 text-xs font-bold text-[var(--text-primary)]">
                      {cat.productCount || 0} items
                    </td>
                    <td className="py-3 px-2 space-y-1">
                      {renderStatusBadge(cat)}
                      <p className="text-[11px] text-[var(--text-muted)]">Order #{cat.displayOrder}</p>
                    </td>
                    <td className="py-3 px-3 text-right">{renderActions(cat)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Desktop 7-Column Responsive Table (Exact Column Order, No Horizontal Scroll) */}
          <div
            className={cn(
              desktopTableClass,
              'mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden shadow-xs'
            )}
            data-testid="shop-categories-desktop-table"
          >
            <table className="w-full table-fixed text-left border-collapse">
              <colgroup>
                <col className="w-[8%]" />
                <col className="w-[26%]" />
                <col className="w-[18%]" />
                <col className="w-[13%]" />
                <col className="w-[11%]" />
                <col className="w-[10%]" />
                <col className="w-[14%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3 px-2.5">IMAGE</th>
                  <th className="py-3 px-2.5">CATEGORY</th>
                  <th className="py-3 px-2.5">SLUG</th>
                  <th className="py-3 px-2.5">PRODUCT COUNT</th>
                  <th className="py-3 px-2.5">STATUS</th>
                  <th className="py-3 px-2.5">DISPLAY ORDER</th>
                  <th className="py-3 px-2.5 text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredCategories.map((cat) => (
                  <tr key={cat.id} className="hover:bg-[var(--surface-hover)]/60 transition-colors">
                    <td className="py-2.5 px-2.5 align-middle">
                      <div className="w-10 h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] overflow-hidden flex items-center justify-center">
                        <SafeImage
                          src={cat.imageUrl}
                          optimize={{ width: 120 }}
                          alt={cat.name}
                          className="w-full h-full object-cover"
                          fallback={<FolderTree className="w-4 h-4 text-[var(--text-muted)] opacity-60" />}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 align-middle min-w-0">
                      <p className="text-xs font-extrabold text-[var(--text-primary)] truncate">{cat.name}</p>
                      {cat.shortDescription && (
                        <p className="text-[11px] text-[var(--text-muted)] truncate">{cat.shortDescription}</p>
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 align-middle min-w-0">
                      <span className="text-[11px] font-mono text-[var(--text-secondary)] truncate block">
                        /{cat.slug}
                      </span>
                    </td>
                    <td className="py-2.5 px-2.5 align-middle">
                      <Badge variant="secondary" className="text-[11px] font-bold rounded-md">
                        {cat.productCount || 0} products
                      </Badge>
                    </td>
                    <td className="py-2.5 px-2.5 align-middle">{renderStatusBadge(cat)}</td>
                    <td className="py-2.5 px-2.5 align-middle">
                      <span className="text-xs font-bold text-[var(--text-primary)]">#{cat.displayOrder}</span>
                    </td>
                    <td className="py-2.5 px-2.5 align-middle text-right">{renderActions(cat)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Create / Edit Category Modal */}
      <Dialog open={isFormOpen} onOpenChange={(val) => !submitting && setIsFormOpen(val)}>
        <DialogContent className="w-[calc(100vw-24px)] max-w-xl max-h-[90dvh] flex flex-col p-0 overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[var(--modal-surface)]">
          <DialogHeader className="px-5 py-4 border-b border-[var(--border-default)] bg-[var(--surface-secondary)] shrink-0">
            <DialogTitle className="text-base sm:text-lg font-extrabold text-[var(--text-primary)]">
              {editingCat ? `Edit Category · ${editingCat.name}` : 'Create Product Category'}
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--text-muted)]">
              Configure category identity, display order, visibility, and Phase 2 SEO readiness.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveCategory} className="flex-1 flex flex-col min-h-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={handleImageUpload}
            />

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="cat-name" className="text-xs font-bold">
                    Category Name <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    id="cat-name"
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (!slugTouched && !editingCat) {
                        setSlug(slugifyShopText(e.target.value));
                      }
                    }}
                    placeholder="e.g. Display Assemblies"
                    className="rounded-xl h-10"
                    required
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="cat-slug" className="text-xs font-bold">
                    Unique Category Slug
                  </Label>
                  <div className="flex gap-1.5">
                    <Input
                      id="cat-slug"
                      value={slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setSlug(slugifyShopText(e.target.value));
                      }}
                      placeholder="display-assemblies"
                      className="rounded-xl h-10 font-mono text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      onClick={() => {
                        setSlugTouched(false);
                        setSlug(slugifyShopText(name));
                      }}
                      className="h-10 w-10 rounded-xl shrink-0 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="cat-status" className="text-xs font-bold">
                    Status
                  </Label>
                  <select
                    id="cat-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ShopCategoryStatus)}
                    className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-sm text-[var(--text-primary)]"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="INACTIVE">Inactive</option>
                    <option value="ARCHIVED">Archived</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="cat-order" className="text-xs font-bold">
                    Display Order
                  </Label>
                  <Input
                    id="cat-order"
                    type="number"
                    min="0"
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(e.target.value)}
                    className="rounded-xl h-10"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Category Image</Label>
                <div className="flex items-center gap-3 p-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
                  <div className="w-14 h-14 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden shrink-0 flex items-center justify-center">
                    <SafeImage
                      src={imageUrl}
                      optimize={{ width: 160 }}
                      alt={name || 'Category'}
                      className="w-full h-full object-cover"
                      fallback={<FolderTree className="w-5 h-5 text-[var(--text-muted)] opacity-50" />}
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <Input
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      placeholder="/uploads/... or https://..."
                      className="h-8 text-xs rounded-lg"
                    />
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={uploadingImage}
                        onClick={() => fileInputRef.current?.click()}
                        className="h-7 px-2.5 text-[11px] rounded-lg font-bold gap-1 cursor-pointer"
                      >
                        {uploadingImage ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                        <span>{uploadingImage ? 'Uploading...' : 'Upload Image'}</span>
                      </Button>
                      {imageUrl && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setImageUrl('')}
                          className="h-7 px-2 text-[11px] text-rose-600 rounded-lg cursor-pointer"
                        >
                          Clear
                        </Button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cat-desc" className="text-xs font-bold">
                  Short Description
                </Label>
                <Textarea
                  id="cat-desc"
                  value={shortDescription}
                  onChange={(e) => setShortDescription(e.target.value)}
                  placeholder="Brief overview of products in this category..."
                  rows={2}
                  className="rounded-xl resize-y"
                />
              </div>

              {/* Phase 2 SEO Readiness Section */}
              <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSeoOpen((prev) => !prev)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-[var(--text-primary)] cursor-pointer"
                >
                  <span>SEO Metadata Fields (Phase 2 Ready)</span>
                  <ChevronDown className={cn('w-4 h-4 transition-transform', seoOpen && 'rotate-180')} />
                </button>
                {seoOpen && (
                  <div className="p-3.5 pt-1 space-y-3 border-t border-[var(--border-subtle)]">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold">SEO Meta Title</Label>
                      <Input
                        value={seoMetaTitle}
                        onChange={(e) => setSeoMetaTitle(e.target.value)}
                        placeholder="Custom search title for this category"
                        className="h-9 text-xs rounded-xl"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold">SEO Meta Description</Label>
                      <Textarea
                        value={seoMetaDescription}
                        onChange={(e) => setSeoMetaDescription(e.target.value)}
                        placeholder="Concise search snippet description..."
                        rows={2}
                        className="text-xs rounded-xl"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold">Canonical Slug</Label>
                      <Input
                        value={seoCanonicalSlug}
                        onChange={(e) => setSeoCanonicalSlug(slugifyShopText(e.target.value))}
                        placeholder="canonical-category-slug"
                        className="h-9 text-xs font-mono rounded-xl"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <DialogFooter className="px-5 py-3.5 border-t border-[var(--border-default)] bg-[var(--surface-secondary)] flex gap-2 justify-end shrink-0">
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsFormOpen(false)}
                disabled={submitting}
                className="rounded-xl h-10 text-xs font-bold cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="accent"
                disabled={submitting || uploadingImage}
                className="rounded-xl h-10 px-5 text-xs font-bold gap-2 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{editingCat ? 'Save Category' : 'Create Category'}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Safe Delete / Reassign / Archive Dialog */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(val) => !deleting && !val && setDeleteTarget(null)}>
        <DialogContent className="w-[calc(100vw-24px)] max-w-md p-0 overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[var(--modal-surface)]">
          <DialogHeader className="p-5 bg-[var(--status-danger-bg)] border-b border-[var(--status-danger-border)]">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-[var(--status-danger)] shrink-0 mt-0.5" />
              <div>
                <DialogTitle className="text-base font-extrabold text-[var(--text-primary)]">
                  Delete Category · {deleteTarget?.name}
                </DialogTitle>
                <DialogDescription className="text-xs text-[var(--text-secondary)] mt-1">
                  {(deleteTarget?.productCount || 0) > 0
                    ? `This category currently has ${deleteTarget?.productCount} linked product(s). Reassign them to another category before deletion, or archive this category instead.`
                    : 'This category has no linked products and can be safely deleted.'}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="p-5 space-y-4">
            {(deleteTarget?.productCount || 0) > 0 && (
              <div className="space-y-2">
                <Label htmlFor="reassign-cat" className="text-xs font-bold">
                  Reassign Linked Products To:
                </Label>
                <select
                  id="reassign-cat"
                  value={reassignTargetId}
                  onChange={(e) => setReassignTargetId(e.target.value)}
                  className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs text-[var(--text-primary)]"
                >
                  <option value="">-- Choose replacement category --</option>
                  {reassignOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.name} ({opt.status})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <DialogFooter className="p-4 border-t border-[var(--border-default)] bg-[var(--surface-secondary)] flex flex-wrap gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeleteTarget(null)}
              disabled={deleting}
              className="rounded-xl h-9 text-xs font-bold cursor-pointer"
            >
              Cancel
            </Button>
            {deleteTarget && !deleteTarget.isArchived && (
              <Button
                type="button"
                variant="outline"
                disabled={deleting}
                onClick={async () => {
                  const target = deleteTarget;
                  setDeleteTarget(null);
                  await handleArchiveToggle(target);
                }}
                className="rounded-xl h-9 text-xs font-bold cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5 mr-1" /> Archive Instead
              </Button>
            )}
            <Button
              type="button"
              variant="destructive"
              disabled={deleting || ((deleteTarget?.productCount || 0) > 0 && !reassignTargetId)}
              onClick={handleExecuteDelete}
              className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
            >
              {deleting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              <span>Delete Category</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
