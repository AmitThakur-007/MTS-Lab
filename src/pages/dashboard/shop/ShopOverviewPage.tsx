import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { ShopOverviewSkeleton } from '@/components/shop/ShopSkeletons';
import { ShopProductPreviewDialog } from '@/components/shop/ShopProductPreviewDialog';
import { ShopProductFormDialog } from '@/components/shop/ShopProductFormDialog';
import { SafeImage } from '@/components/common/SafeImage';
import { formatNPR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import {
  getShopCapabilitiesForRole,
  SHOP_AVAILABILITY_LABELS,
  SHOP_PRODUCT_STATUS_LABELS,
  type ShopCategoryRecord,
  type ShopOverviewMetrics,
  type ShopProductRecord,
} from '@/types/shop';
import {
  ShoppingBag,
  CheckCircle2,
  FileEdit,
  EyeOff,
  FolderTree,
  AlertTriangle,
  Images,
  Archive,
  Plus,
  ArrowRight,
  Clock,
  Package,
  Eye,
  Image as ImageIcon,
  MessageCircleQuestion,
} from 'lucide-react';

export default function ShopOverviewPage() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const capabilities = getShopCapabilitiesForRole(user?.role);

  const [overview, setOverview] = useState<ShopOverviewMetrics | null>(null);
  const [categories, setCategories] = useState<ShopCategoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const [previewProduct, setPreviewProduct] = useState<ShopProductRecord | null>(null);
  const [editProduct, setEditProduct] = useState<ShopProductRecord | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const activeEditProduct = React.useMemo(() => {
    if (!editProduct) return null;
    const allKnown = [...(overview?.recentlyUpdated || []), ...(overview?.recentlyAdded || [])];
    return allKnown.find((p) => p.id === editProduct.id) || editProduct;
  }, [editProduct, overview]);

  const fetchOverview = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [overviewRes, categoriesRes] = await Promise.all([
        api.get<ShopOverviewMetrics>('/shop/overview'),
        api.get<{ categories: ShopCategoryRecord[] }>('/shop/categories').catch(() => ({ categories: [] })),
      ]);
      setOverview(overviewRes);
      setCategories(categoriesRes.categories || []);
      setLastUpdated(new Date());
    } catch (err: any) {
      setError(err?.message || 'Failed to load Shop Overview metrics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useRealtimeSync(['product', 'shopcategory', 'shopmedia', 'shopbanner', 'shopenquiry'], () => {
    fetchOverview(true);
  });

  if (loading && !overview) {
    return <ShopOverviewSkeleton />;
  }

  if (error && !overview) {
    return (
      <ErrorState
        title="Unable to load Shop Overview"
        message={error}
        onRetry={() => fetchOverview()}
      />
    );
  }

  const metrics = overview || {
    totalProducts: 0,
    publishedProducts: 0,
    draftProducts: 0,
    unpublishedProducts: 0,
    archivedProducts: 0,
    activeCategories: 0,
    totalCategories: 0,
    outOfStockProducts: 0,
    totalMediaAssets: 0,
    recentlyAdded: [],
    recentlyUpdated: [],
  };

  const kpiCards = [
    {
      label: 'Total Products',
      value: metrics.totalProducts,
      sub: `${metrics.archivedProducts} archived`,
      icon: ShoppingBag,
      tone: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
    },
    {
      label: 'Published Products',
      value: metrics.publishedProducts,
      sub: 'Live on public shop',
      icon: CheckCircle2,
      tone: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
    },
    {
      label: 'Draft Products',
      value: metrics.draftProducts,
      sub: 'Pending review/publish',
      icon: FileEdit,
      tone: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400',
    },
    {
      label: 'Unpublished Products',
      value: metrics.unpublishedProducts,
      sub: 'Hidden from storefront',
      icon: EyeOff,
      tone: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    },
    {
      label: 'Active Categories',
      value: metrics.activeCategories,
      sub: `${metrics.totalCategories} total categories`,
      icon: FolderTree,
      tone: 'bg-sky-50 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400',
    },
    {
      label: 'Out-of-Stock Products',
      value: metrics.outOfStockProducts,
      sub: 'Marked unavailable/0 units',
      icon: AlertTriangle,
      tone: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400',
    },
    {
      label: 'Media Assets',
      value: metrics.totalMediaAssets,
      sub: 'Optimized shop images',
      icon: Images,
      tone: 'bg-violet-50 text-violet-600 dark:bg-violet-950/60 dark:text-violet-400',
    },
    {
      label: 'Archived Products',
      value: metrics.archivedProducts,
      sub: 'Retained catalog records',
      icon: Archive,
      tone: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    },
  ];

  const renderStatusBadge = (status: ShopProductRecord['status']) => {
    const cls =
      status === 'PUBLISHED'
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
        : status === 'DRAFT'
        ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
        : status === 'UNPUBLISHED'
        ? 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
        : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
    return (
      <Badge variant="outline" className={cn('text-[10px] font-bold rounded-md px-2 py-0.5 shrink-0', cls)}>
        {SHOP_PRODUCT_STATUS_LABELS[status]}
      </Badge>
    );
  };

  const renderProductActivityList = (items: ShopProductRecord[], emptyTitle: string, emptyDesc: string, timestampKey: 'createdAt' | 'updatedAt') => {
    if (!items || items.length === 0) {
      return (
        <div className="p-6">
          <EmptyState
            compact
            icon={Package}
            title={emptyTitle}
            description={emptyDesc}
            actionLabel={capabilities.canCreateProducts ? 'Add First Product' : undefined}
            onAction={
              capabilities.canCreateProducts
                ? () => {
                    setEditProduct(null);
                    setIsFormOpen(true);
                  }
                : undefined
            }
          />
        </div>
      );
    }

    return (
      <div className="divide-y divide-[var(--border-subtle)]">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setPreviewProduct(item)}
            className="w-full text-left p-3.5 hover:bg-[var(--surface-hover)] transition-colors flex items-center gap-3 min-w-0 cursor-pointer"
          >
            <div className="w-11 h-11 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] overflow-hidden shrink-0 flex items-center justify-center">
              <SafeImage
                src={item.imageUrl}
                optimize={{ width: 120 }}
                alt={item.name}
                className="w-full h-full object-cover"
                fallback={<Package className="w-5 h-5 text-[var(--text-muted)] opacity-50" />}
              />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <p className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                  {item.name}
                </p>
              </div>
              <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                {item.category}
                {item.sku ? ` · SKU: ${item.sku}` : ''}
                {item.showPublicPrice ? ` · ${formatNPR(item.discountPrice || item.price)}` : item.priceLabel ? ` · ${item.priceLabel}` : ''}
              </p>
            </div>
            <div className="flex flex-col items-end gap-1 shrink-0">
              {renderStatusBadge(item.status)}
              <span className="text-[10px] text-[var(--text-muted)] font-medium">
                {item[timestampKey] ? format(new Date(item[timestampKey]), 'dd MMM, HH:mm') : '—'}
              </span>
            </div>
          </button>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            Shop Overview
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Live database metrics for products, categories, availability, and media assets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchOverview(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate('/dashboard/shop/preview')}
            className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Storefront Preview</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate('/dashboard/shop/products')}
            className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <span>Manage Products</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Button>
          {capabilities.canCreateProducts && (
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={() => {
                setEditProduct(null);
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

      {/* Storefront & Enquiry Quick Links Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
        {capabilities.canManageBanners && (
          <button
            type="button"
            onClick={() => navigate('/dashboard/shop/banners')}
            className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] hover:bg-[var(--surface-hover)] p-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-cyan-50 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400 flex items-center justify-center shrink-0">
                <ImageIcon className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold text-[var(--text-primary)] truncate">Banner Management</p>
                <p className="text-[11px] text-[var(--text-muted)] truncate">
                  {metrics.activeBanners ?? 0} live of {metrics.totalBanners ?? 0} banner(s)
                </p>
              </div>
            </div>
            <ArrowRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          </button>
        )}

        <button
          type="button"
          onClick={() => navigate('/dashboard/shop/enquiries')}
          className={cn(
            'mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] hover:bg-[var(--surface-hover)] p-3.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer',
            !capabilities.canManageBanners && 'sm:col-span-2'
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <MessageCircleQuestion className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-[var(--text-primary)] truncate">Product Enquiries</p>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {metrics.newEnquiries ?? 0} new / {metrics.totalEnquiries ?? 0} total WhatsApp initiations
              </p>
            </div>
          </div>
          <ArrowRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
        </button>
      </div>

      {/* Real Database Metrics Grid */}
      <div className="grid grid-cols-1 min-[400px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 min-w-0">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <Card
              key={card.label}
              className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] shadow-xs"
            >
              <CardContent className="p-4 flex items-center justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] truncate">
                    {card.label}
                  </p>
                  <p className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] tracking-tight">
                    {card.value}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">{card.sub}</p>
                </div>
                <div className={cn('w-11 h-11 rounded-2xl flex items-center justify-center shrink-0', card.tone)}>
                  <Icon className="w-5 h-5" />
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Recently Added & Recently Updated Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 min-w-0">
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] shadow-xs overflow-hidden min-w-0">
          <div className="px-4 py-3.5 border-b border-[var(--border-default)] bg-[var(--surface-secondary)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Package className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <h3 className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)] truncate">
                Recently Added Products
              </h3>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => navigate('/dashboard/shop/products')}
              className="h-7 px-2 text-[11px] font-bold cursor-pointer"
            >
              View All
            </Button>
          </div>
          {renderProductActivityList(
            metrics.recentlyAdded,
            'No products recorded yet',
            'Added products will appear here once stored in the database.',
            'createdAt'
          )}
        </Card>

        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] shadow-xs overflow-hidden min-w-0">
          <div className="px-4 py-3.5 border-b border-[var(--border-default)] bg-[var(--surface-secondary)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Clock className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
              <h3 className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)] truncate">
                Recently Updated Products
              </h3>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => navigate('/dashboard/shop/categories')}
              className="h-7 px-2 text-[11px] font-bold cursor-pointer"
            >
              Categories ({metrics.activeCategories})
            </Button>
          </div>
          {renderProductActivityList(
            metrics.recentlyUpdated,
            'No recent product updates',
            'Product edits, stock updates, and status transitions appear here.',
            'updatedAt'
          )}
        </Card>
      </div>

      {/* Quick Preview & Add/Edit Dialogs */}
      <ShopProductPreviewDialog
        open={Boolean(previewProduct)}
        onOpenChange={(open) => !open && setPreviewProduct(null)}
        product={previewProduct}
        onEdit={(prod) => {
          setEditProduct(prod);
          setIsFormOpen(true);
        }}
      />

      <ShopProductFormDialog
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        product={activeEditProduct}
        categories={categories}
        capabilities={capabilities}
        onSaved={() => fetchOverview(true)}
      />
    </div>
  );
}
