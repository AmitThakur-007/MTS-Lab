import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '@/services/api';
import { useDebounce } from '@/hooks/useDebounce';
import { useOptimisticAction } from '@/hooks/useOptimisticAction';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import { useDashboardSidebar } from '@/context/SidebarContext';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import Pagination from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, clampPage, paginateArray } from '@/lib/pagination';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { DestructiveConfirmDialog } from '@/components/common/DestructiveConfirmDialog';
import { ShopProductsListSkeleton } from '@/components/shop/ShopSkeletons';
import { ShopProductFormDialog } from '@/components/shop/ShopProductFormDialog';
import { ShopProductPreviewDialog } from '@/components/shop/ShopProductPreviewDialog';
import { SafeImage } from '@/components/common/SafeImage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Tooltip } from '@/components/ui/tooltip';
import { formatNPR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { toast } from 'sonner';
import {
  getShopCapabilitiesForRole,
  SHOP_AVAILABILITY_LABELS,
  SHOP_PRODUCT_STATUS_LABELS,
  type ShopAvailabilityStatus,
  type ShopCategoryRecord,
  type ShopProductRecord,
  type ShopProductStatus,
} from '@/types/shop';
import {
  Plus,
  Search,
  Eye,
  Edit,
  Trash2,
  Package,
  Globe,
  EyeOff,
  Archive,
  X,
} from 'lucide-react';

export default function ShopProductsPage() {
  const { user } = useAuthStore();
  const { isCollapsed } = useDashboardSidebar();
  const [searchParams, setSearchParams] = useSearchParams();
  const capabilities = getShopCapabilitiesForRole(user?.role);

  const [products, setProducts] = useState<ShopProductRecord[]>([]);
  const [categories, setCategories] = useState<ShopCategoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  // Filters & Pagination
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearchTerm = useDebounce(searchTerm, 250);
  const effectiveSearchTerm = searchTerm.trim() === '' ? '' : debouncedSearchTerm;
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [availabilityFilter, setAvailabilityFilter] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState(1);

  // Modals
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ShopProductRecord | null>(null);
  const [initialFormTab, setInitialFormTab] = useState<'basic' | 'images' | 'specs' | 'pricing' | 'seo'>('basic');
  const [previewProduct, setPreviewProduct] = useState<ShopProductRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ShopProductRecord | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const fetchSeqRef = useRef(0);
  const optimisticProductAction = useOptimisticAction<
    ShopProductRecord[],
    { product: ShopProductRecord; nextStatus: ShopProductStatus }
  >();

  const activeEditingProduct = useMemo(() => {
    if (!editingProduct) return null;
    return products.find((p) => p.id === editingProduct.id) || editingProduct;
  }, [editingProduct, products]);

  const fetchData = useCallback(async (silent = false) => {
    const seq = ++fetchSeqRef.current;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [prodRes, catRes] = await Promise.all([
        api.get<{ products: ShopProductRecord[] }>('/shop/products', silent ? { forceFresh: true } : undefined),
        api.get<{ categories: ShopCategoryRecord[] }>('/shop/categories?includeArchived=true', silent ? { forceFresh: true } : undefined),
      ]);
      if (seq !== fetchSeqRef.current) return;
      setProducts(prodRes.products || []);
      setCategories(catRes.categories || []);
      setLastUpdated(new Date());
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      setError(err?.message || 'Failed to load shop products.');
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    const editId = searchParams.get('edit');
    if (!editId || products.length === 0) return;
    const target = products.find((p) => p.id === editId || p.slug === editId);
    if (target) {
      const requestedTab = searchParams.get('tab');
      setInitialFormTab(
        requestedTab === 'seo' || requestedTab === 'images' || requestedTab === 'specs' || requestedTab === 'pricing'
          ? requestedTab
          : 'basic'
      );
      setEditingProduct(target);
      setIsFormOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('edit');
      next.delete('tab');
      setSearchParams(next, { replace: true });
    }
  }, [products, searchParams, setSearchParams]);

  useRealtimeSync(['product', 'shopcategory'], () => {
    fetchData(true);
  });

  const filteredProducts = useMemo(() => {
    const q = effectiveSearchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter && p.categoryId !== categoryFilter) {
        return false;
      }
      if (availabilityFilter !== 'ALL' && p.availabilityStatus !== availabilityFilter) return false;
      if (q) {
        const hay = `${p.name} ${p.sku || ''} ${p.slug || ''} ${p.brand || ''} ${p.model || ''} ${p.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, effectiveSearchTerm, statusFilter, categoryFilter, availabilityFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [effectiveSearchTerm, statusFilter, categoryFilter, availabilityFilter]);

  const safePage = clampPage(currentPage, filteredProducts.length, DEFAULT_DASHBOARD_PAGE_SIZE);
  const { data: paginatedProducts } = paginateArray(
    filteredProducts,
    safePage,
    DEFAULT_DASHBOARD_PAGE_SIZE
  );

  const handleStatusChange = async (product: ShopProductRecord, nextStatus: ShopProductStatus) => {
    if (!capabilities.canPublishProducts || updatingStatusId === product.id) return;
    setUpdatingStatusId(product.id);
    try {
      await optimisticProductAction.execute(
        {
          currentState: products,
          updateLocalState: setProducts,
          optimisticTransform: (prev, payload) =>
            prev.map((p) =>
              p.id === payload.product.id ? { ...p, status: payload.nextStatus } : p
            ),
          serverMutation: (payload) =>
            api.patch(`/shop/products/${payload.product.id}/status`, {
              status: payload.nextStatus,
            }),
          successMessage: `Product marked as ${SHOP_PRODUCT_STATUS_LABELS[nextStatus]}`,
          errorMessage: (err) => err?.message || 'Failed to update product status',
          onSuccess: () => {
            fetchData(true);
          },
        },
        { product, nextStatus }
      );
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await api.delete(`/shop/products/${deleteTarget.id}`);
    toast.success(`Deleted product "${deleteTarget.name}"`);
    await fetchData(true);
  };

  const renderStatusBadge = (status: ShopProductStatus) => {
    const cls =
      status === 'PUBLISHED'
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
        : status === 'DRAFT'
        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
        : status === 'UNPUBLISHED'
        ? 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
        : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
    return (
      <Badge variant="outline" className={cn('text-[10px] font-bold rounded-md px-2 py-0.5 whitespace-nowrap', cls)}>
        {SHOP_PRODUCT_STATUS_LABELS[status]}
      </Badge>
    );
  };

  const renderAvailabilityBadge = (avail: ShopAvailabilityStatus) => {
    const cls =
      avail === 'OUT_OF_STOCK'
        ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
        : avail === 'LIMITED_STOCK' || avail === 'ON_ORDER'
        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
        : 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800';
    return (
      <Badge variant="outline" className={cn('text-[10px] font-bold rounded-md px-2 py-0.5 whitespace-nowrap', cls)}>
        {SHOP_AVAILABILITY_LABELS[avail]}
      </Badge>
    );
  };

  const renderPriceText = (p: ShopProductRecord) => {
    if (!p.showPublicPrice) {
      return (
        <span className="text-[11px] font-semibold text-[var(--text-muted)] truncate block">
          {p.priceLabel || 'Enquire'}
        </span>
      );
    }
    const activePrice = p.discountPrice && p.discountPrice > 0 ? p.discountPrice : p.price;
    return (
      <div className="min-w-0">
        <span className="text-xs font-extrabold text-[var(--text-primary)] block truncate">
          {formatNPR(activePrice, { decimals: 0 })}
        </span>
        {p.priceLabel && (
          <span className="text-[10px] text-[var(--text-muted)] block truncate">{p.priceLabel}</span>
        )}
      </div>
    );
  };

  const renderActions = (p: ShopProductRecord, compact = false) => (
    <div className="flex items-center justify-end gap-1 flex-wrap">
      <Tooltip content="Preview Product" side="top">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setPreviewProduct(p)}
          aria-label={`Preview ${p.name}`}
          className="h-8 w-8 rounded-lg cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <Eye className="w-3.5 h-3.5" />
        </Button>
      </Tooltip>
      {capabilities.canEditPermittedProducts && (
        <Tooltip content="Edit Product" side="top">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => {
              setEditingProduct(p);
              setIsFormOpen(true);
            }}
            aria-label={`Edit ${p.name}`}
            className="h-8 w-8 rounded-lg cursor-pointer text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Edit className="w-3.5 h-3.5" />
          </Button>
        </Tooltip>
      )}
      {capabilities.canPublishProducts && (
        <>
          {p.status !== 'PUBLISHED' ? (
            <Tooltip content="Publish Product" side="top">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={updatingStatusId === p.id}
                onClick={() => handleStatusChange(p, 'PUBLISHED')}
                aria-label={`Publish ${p.name}`}
                className="h-8 w-8 rounded-lg cursor-pointer text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
              >
                <Globe className="w-3.5 h-3.5" />
              </Button>
            </Tooltip>
          ) : (
            <Tooltip content="Unpublish Product" side="top">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={updatingStatusId === p.id}
                onClick={() => handleStatusChange(p, 'UNPUBLISHED')}
                aria-label={`Unpublish ${p.name}`}
                className="h-8 w-8 rounded-lg cursor-pointer text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40"
              >
                <EyeOff className="w-3.5 h-3.5" />
              </Button>
            </Tooltip>
          )}
          {!compact && p.status !== 'ARCHIVED' && (
            <Tooltip content="Archive Product" side="top">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={updatingStatusId === p.id}
                onClick={() => handleStatusChange(p, 'ARCHIVED')}
                aria-label={`Archive ${p.name}`}
                className="h-8 w-8 rounded-lg cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                <Archive className="w-3.5 h-3.5" />
              </Button>
            </Tooltip>
          )}
        </>
      )}
      {capabilities.canDeleteProducts && (
        <Tooltip content="Delete Product" side="top">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDeleteTarget(p)}
            aria-label={`Delete ${p.name}`}
            className="h-8 w-8 rounded-lg cursor-pointer text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </Tooltip>
      )}
    </div>
  );

  // Adaptive breakpoints when sidebar is expanded vs collapsed to prevent horizontal sliding
  const desktopTableClass = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const tabletTableClass = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');

  const uniqueCategoryNames = useMemo(() => {
    const names = new Set<string>();
    categories.forEach((c) => names.add(c.name));
    products.forEach((p) => p.category && names.add(p.category));
    return Array.from(names).sort();
  }, [categories, products]);

  const hasActiveFilters =
    Boolean(searchTerm.trim()) ||
    statusFilter !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    availabilityFilter !== 'ALL';

  return (
    <div className="space-y-5 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            Product Management
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Create, organize, preview, and publish storefront catalog items ({filteredProducts.length} shown).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchData(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          {capabilities.canCreateProducts && (
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={() => {
                setEditingProduct(null);
                setIsFormOpen(true);
              }}
              className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Product</span>
            </Button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 shadow-xs">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search title, SKU, brand, model..."
              className="pl-9 h-9 rounded-xl text-xs"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by product status"
            className="h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="ALL">All Statuses</option>
            {(['DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED'] as ShopProductStatus[]).map((st) => (
              <option key={st} value={st}>
                {SHOP_PRODUCT_STATUS_LABELS[st]}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filter by category"
            className="h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="ALL">All Categories</option>
            {uniqueCategoryNames.map((catName) => (
              <option key={catName} value={catName}>
                {catName}
              </option>
            ))}
          </select>

          <div className="flex items-center gap-2">
            <select
              value={availabilityFilter}
              onChange={(e) => setAvailabilityFilter(e.target.value)}
              aria-label="Filter by availability"
              className="flex-1 h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium text-[var(--text-primary)] min-w-0"
            >
              <option value="ALL">All Availability</option>
              {(Object.keys(SHOP_AVAILABILITY_LABELS) as ShopAvailabilityStatus[]).map((av) => (
                <option key={av} value={av}>
                  {SHOP_AVAILABILITY_LABELS[av]}
                </option>
              ))}
            </select>
            {hasActiveFilters && (
              <Tooltip content="Reset Filters" side="top">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => {
                    setSearchTerm('');
                    setStatusFilter('ALL');
                    setCategoryFilter('ALL');
                    setAvailabilityFilter('ALL');
                  }}
                  aria-label="Reset filters"
                  className="h-9 w-9 rounded-xl shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </Button>
              </Tooltip>
            )}
          </div>
        </div>
      </Card>

      {/* Content */}
      {loading && products.length === 0 ? (
        <ShopProductsListSkeleton isCollapsed={isCollapsed} />
      ) : error && products.length === 0 ? (
        <ErrorState
          title="Unable to load Shop Products"
          message={error}
          onRetry={() => fetchData()}
        />
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          icon={Package}
          title={hasActiveFilters ? 'No matching products found' : 'No shop products yet'}
          description={
            hasActiveFilters
              ? 'Adjust your search or filter selections to see matching catalog items.'
              : 'Create your first shop product to start building the storefront catalog.'
          }
          actionLabel={
            hasActiveFilters
              ? 'Clear Filters'
              : capabilities.canCreateProducts
              ? 'Add First Product'
              : undefined
          }
          onAction={
            hasActiveFilters
              ? () => {
                  setSearchTerm('');
                  setStatusFilter('ALL');
                  setCategoryFilter('ALL');
                  setAvailabilityFilter('ALL');
                }
              : capabilities.canCreateProducts
              ? () => {
                  setEditingProduct(null);
                  setIsFormOpen(true);
                }
              : undefined
          }
        />
      ) : (
        <>
          {/* MOBILE (< md): Structured Product Cards (Zero Horizontal Scroll) */}
          <div className="md:hidden space-y-3" data-testid="shop-products-mobile-cards">
            {paginatedProducts.map((p) => (
              <div
                key={p.id}
                className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 space-y-3 shadow-xs"
              >
                <div className="flex items-start gap-3">
                  <div className="w-14 h-14 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] overflow-hidden shrink-0 flex items-center justify-center">
                    <SafeImage
                      src={p.imageUrl}
                      optimize={{ width: 160 }}
                      alt={p.name}
                      className="w-full h-full object-cover"
                      fallback={<Package className="w-6 h-6 text-[var(--text-muted)] opacity-50" />}
                    />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <h3 className="text-sm font-extrabold text-[var(--text-primary)] line-clamp-2 leading-snug">
                      {p.name}
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {p.category}
                      {p.sku ? ` · SKU: ${p.sku}` : ''}
                    </p>
                    {(p.brand || p.model) && (
                      <p className="text-[11px] font-medium text-[var(--text-secondary)] truncate">
                        {[p.brand, p.model].filter(Boolean).join(' / ')}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <div>{renderPriceText(p)}</div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {renderAvailabilityBadge(p.availabilityStatus)}
                    {renderStatusBadge(p.status)}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[10px] text-[var(--text-muted)]">
                    Updated {p.updatedAt ? format(new Date(p.updatedAt), 'dd MMM yyyy') : '—'}
                  </span>
                  {renderActions(p)}
                </div>
              </div>
            ))}
          </div>

          {/* TABLET: Compact Fluid Table Fitting 100% Width Without Horizontal Scroll */}
          <div
            className={cn(
              tabletTableClass,
              'mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden shadow-xs'
            )}
            data-testid="shop-products-tablet-table"
          >
            <table className="w-full table-fixed text-left border-collapse">
              <colgroup>
                <col className="w-[40%]" />
                <col className="w-[22%]" />
                <col className="w-[20%]" />
                <col className="w-[18%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3 px-3">Product &amp; SKU</th>
                  <th className="py-3 px-2">Category / Brand</th>
                  <th className="py-3 px-2">Price &amp; Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {paginatedProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-[var(--surface-hover)]/60 transition-colors">
                    <td className="py-3 px-3 align-top">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] overflow-hidden shrink-0 flex items-center justify-center">
                          <SafeImage
                            src={p.imageUrl}
                            optimize={{ width: 120 }}
                            alt={p.name}
                            className="w-full h-full object-cover"
                            fallback={<Package className="w-4 h-4 text-[var(--text-muted)] opacity-50" />}
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-extrabold text-[var(--text-primary)] truncate">{p.name}</p>
                          <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                            {p.sku || `/${p.slug}`}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-2 align-top min-w-0">
                      <p className="text-xs font-semibold text-[var(--text-primary)] truncate">{p.category}</p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        {[p.brand, p.model].filter(Boolean).join(' / ') || '—'}
                      </p>
                    </td>
                    <td className="py-3 px-2 align-top space-y-1">
                      {renderPriceText(p)}
                      <div className="flex flex-wrap gap-1">
                        {renderStatusBadge(p.status)}
                        {renderAvailabilityBadge(p.availabilityStatus)}
                      </div>
                    </td>
                    <td className="py-3 px-3 align-top text-right">
                      {renderActions(p, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* DESKTOP: Exact 10-Column Responsive Fluid Table Without Horizontal Sliding */}
          <div
            className={cn(
              desktopTableClass,
              'mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden shadow-xs'
            )}
            data-testid="shop-products-desktop-table"
          >
            <table className="w-full table-fixed text-left border-collapse">
              <colgroup>
                <col className="w-[6%]" />
                <col className="w-[17%]" />
                <col className="w-[9%]" />
                <col className="w-[10%]" />
                <col className="w-[11%]" />
                <col className="w-[9%]" />
                <col className="w-[10%]" />
                <col className="w-[9%]" />
                <col className="w-[8%]" />
                <col className="w-[11%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3 px-2">IMAGE</th>
                  <th className="py-3 px-2">PRODUCT TITLE</th>
                  <th className="py-3 px-2">SKU</th>
                  <th className="py-3 px-2">CATEGORY</th>
                  <th className="py-3 px-2">BRAND / MODEL</th>
                  <th className="py-3 px-2">PRICE</th>
                  <th className="py-3 px-2">AVAILABILITY</th>
                  <th className="py-3 px-2">STATUS</th>
                  <th className="py-3 px-2">UPDATED</th>
                  <th className="py-3 px-2 text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {paginatedProducts.map((p) => (
                  <tr key={p.id} className="hover:bg-[var(--surface-hover)]/60 transition-colors">
                    <td className="py-2.5 px-2 align-middle">
                      <div className="w-9 h-9 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] overflow-hidden flex items-center justify-center">
                        <SafeImage
                          src={p.imageUrl}
                          optimize={{ width: 120 }}
                          alt={p.name}
                          className="w-full h-full object-cover"
                          fallback={<Package className="w-4 h-4 text-[var(--text-muted)] opacity-50" />}
                        />
                      </div>
                    </td>
                    <td className="py-2.5 px-2 align-middle min-w-0">
                      <p className="text-xs font-extrabold text-[var(--text-primary)] truncate" title={p.name}>
                        {p.name}
                      </p>
                      <p className="text-[10px] text-[var(--text-muted)] font-mono truncate">
                        /{p.slug}
                      </p>
                    </td>
                    <td className="py-2.5 px-2 align-middle min-w-0">
                      <span className="text-[11px] font-mono text-[var(--text-secondary)] truncate block">
                        {p.sku || '—'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 align-middle min-w-0">
                      <Badge variant="outline" className="text-[10px] font-semibold rounded-md max-w-full truncate">
                        {p.category || 'General'}
                      </Badge>
                    </td>
                    <td className="py-2.5 px-2 align-middle min-w-0">
                      <span className="text-xs text-[var(--text-secondary)] truncate block">
                        {[p.brand, p.model].filter(Boolean).join(' / ') || '—'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 align-middle min-w-0">
                      {renderPriceText(p)}
                    </td>
                    <td className="py-2.5 px-2 align-middle">
                      {renderAvailabilityBadge(p.availabilityStatus)}
                    </td>
                    <td className="py-2.5 px-2 align-middle">
                      {renderStatusBadge(p.status)}
                    </td>
                    <td className="py-2.5 px-2 align-middle">
                      <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                        {p.updatedAt ? format(new Date(p.updatedAt), 'dd MMM yy') : '—'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 align-middle text-right">
                      {renderActions(p)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <Pagination
            currentPage={safePage}
            totalItems={filteredProducts.length}
            pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </>
      )}

      <ShopProductFormDialog
        open={isFormOpen}
        onOpenChange={(open) => {
          setIsFormOpen(open);
          if (!open) {
            setInitialFormTab('basic');
          }
        }}
        product={activeEditingProduct}
        categories={categories}
        capabilities={capabilities}
        initialTab={initialFormTab}
        onSaved={() => fetchData(true)}
      />

      <ShopProductPreviewDialog
        open={Boolean(previewProduct)}
        onOpenChange={(open) => !open && setPreviewProduct(null)}
        product={previewProduct}
        onEdit={(prod) => {
          setInitialFormTab('basic');
          setEditingProduct(prod);
          setIsFormOpen(true);
        }}
      />

      <DestructiveConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Shop Product"
        description="This permanently removes the product record from the Shop catalog. Consider setting status to Unpublished or Archived if you want to retain history."
        itemName={deleteTarget?.name}
        confirmButtonText="Delete Product"
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
