import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '@/services/api';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { ShopStorefrontPreviewSkeleton } from '@/components/shop/ShopSkeletons';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { formatNPR } from '@/lib/format';
import {
  isShopBannerCurrentlyEligible,
  SHOP_AVAILABILITY_LABELS,
  SHOP_BANNER_PLACEMENT_LABELS,
  SHOP_PRODUCT_STATUS_LABELS,
  buildShopWhatsAppEnquiryPayload,
  type ShopStorefrontPreviewResponse,
} from '@/types/shop';
import {
  Monitor,
  Tablet,
  Smartphone,
  Eye,
  Package,
  MessageCircle,
  ExternalLink,
  AlertTriangle,
  Store,
} from 'lucide-react';

export default function ShopStorefrontPreviewPage() {
  const [data, setData] = useState<ShopStorefrontPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const [includeDrafts, setIncludeDrafts] = useState(true);
  const [viewport, setViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewMode, setPreviewMode] = useState<'homepage' | 'product'>('homepage');
  const [selectedProductId, setSelectedProductId] = useState<string>('');

  const fetchPreview = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.get<ShopStorefrontPreviewResponse>(
        `/shop/preview?includeDrafts=${includeDrafts ? 'true' : 'false'}`
      );
      setData(res);
      setLastUpdated(new Date());
      if (res.products?.length && (!selectedProductId || !res.products.some((p) => p.id === selectedProductId))) {
        setSelectedProductId(res.products[0].id);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load Storefront Preview.');
    } finally {
      setLoading(false);
    }
  }, [includeDrafts]);

  useEffect(() => {
    fetchPreview();
  }, [fetchPreview]);

  useRealtimeSync(['product', 'shopcategory', 'shopbanner'], () => {
    fetchPreview(true);
  });

  const selectedProduct = useMemo(() => {
    if (!data?.products?.length) return null;
    return data.products.find((p) => p.id === selectedProductId) || data.products[0];
  }, [data, selectedProductId]);

  const heroBanners = useMemo(
    () => (data?.banners || []).filter((b) => b.placement === 'SHOP_HERO' || b.placement === 'SHOP_PROMO'),
    [data]
  );

  const staticSlotBanners = useMemo(
    () =>
      (['SHOP_STATIC_1', 'SHOP_STATIC_2', 'SHOP_STATIC_3'] as const)
        .map((slot) => (data?.banners || []).find((b) => b.placement === slot) || null)
        .filter((b): b is NonNullable<typeof b> => Boolean(b)),
    [data]
  );

  if (loading && !data) {
    return <ShopStorefrontPreviewSkeleton />;
  }

  if (error && !data) {
    return (
      <ErrorState
        title="Unable to load Storefront Preview"
        message={error}
        onRetry={() => fetchPreview()}
      />
    );
  }

  const counts = data?.counts || {
    totalProducts: 0,
    publishedProducts: 0,
    draftProducts: 0,
    activeEligibleBanners: 0,
    totalBanners: 0,
  };

  const frameClass =
    viewport === 'mobile'
      ? 'max-w-[390px] mx-auto'
      : viewport === 'tablet'
      ? 'max-w-[768px] mx-auto'
      : 'w-full';

  return (
    <div className="space-y-5 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            Storefront Preview
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Inspect how products and banners appear across desktop, tablet, and mobile screens before publishing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchPreview(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          <a
            href="/shop"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] hover:bg-[var(--surface-hover)] text-xs font-bold text-[var(--text-primary)]"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Open Live /shop
          </a>
        </div>
      </div>

      {/* Preview Controls Toolbar */}
      <div className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIncludeDrafts(true)}
            className={cn(
              'h-9 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer',
              includeDrafts
                ? 'bg-amber-500/15 border-amber-500/50 text-amber-700 dark:text-amber-300'
                : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
            )}
          >
            Staff Preview (Includes Drafts &amp; Scheduled)
          </button>
          <button
            type="button"
            onClick={() => setIncludeDrafts(false)}
            className={cn(
              'h-9 px-3 rounded-xl text-xs font-bold border transition-colors cursor-pointer',
              !includeDrafts
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-700 dark:text-emerald-300'
                : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--surface-hover)]'
            )}
          >
            Public Published Mode ({counts.publishedProducts} live)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border-default)]">
            <button
              type="button"
              onClick={() => setPreviewMode('homepage')}
              className={cn(
                'px-3 py-1 rounded-lg text-xs font-bold cursor-pointer',
                previewMode === 'homepage' ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xs' : 'text-[var(--text-muted)]'
              )}
            >
              Shop Homepage
            </button>
            <button
              type="button"
              onClick={() => setPreviewMode('product')}
              className={cn(
                'px-3 py-1 rounded-lg text-xs font-bold cursor-pointer',
                previewMode === 'product' ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xs' : 'text-[var(--text-muted)]'
              )}
            >
              Product Profile
            </button>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border-default)]">
            <button
              type="button"
              aria-label="Desktop preview"
              onClick={() => setViewport('desktop')}
              className={cn(
                'p-1.5 rounded-lg cursor-pointer',
                viewport === 'desktop' ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-muted)]'
              )}
            >
              <Monitor className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Tablet preview"
              onClick={() => setViewport('tablet')}
              className={cn(
                'p-1.5 rounded-lg cursor-pointer',
                viewport === 'tablet' ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-muted)]'
              )}
            >
              <Tablet className="w-4 h-4" />
            </button>
            <button
              type="button"
              aria-label="Mobile preview"
              onClick={() => setViewport('mobile')}
              className={cn(
                'p-1.5 rounded-lg cursor-pointer',
                viewport === 'mobile' ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-muted)]'
              )}
            >
              <Smartphone className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Status Notice */}
      <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
          <span>
            Showing <strong>{data?.products?.length || 0}</strong> product(s),{' '}
            <strong>{data?.categories?.length || 0}</strong> active categories, and{' '}
            <strong>{data?.banners?.length || 0}</strong> banner(s) ({counts.activeEligibleBanners} currently schedule-eligible).
          </span>
        </div>
        {previewMode === 'product' && data?.products?.length ? (
          <select
            aria-label="Select product to preview"
            value={selectedProduct?.id || ''}
            onChange={(e) => setSelectedProductId(e.target.value)}
            className="h-8 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-2.5 text-xs font-bold text-[var(--text-primary)] max-w-xs"
          >
            {data.products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({SHOP_PRODUCT_STATUS_LABELS[p.status]})
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {/* Viewport Frame */}
      <div className="rounded-3xl border border-[var(--border-default)] bg-slate-950 p-3 sm:p-5 overflow-hidden">
        <div
          className={cn(
            'rounded-2xl border border-slate-800 bg-slate-950 text-slate-100 overflow-hidden transition-all duration-300',
            frameClass
          )}
        >
          {/* Browser Chrome Simulation */}
          <div className="px-4 py-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-3 text-[11px] text-slate-400">
            <span className="font-mono truncate">
              https://www.mobiletechnologystation.com.np
              {previewMode === 'product' && selectedProduct ? `/shop/${selectedProduct.slug}` : '/shop'}
            </span>
            <span className="uppercase tracking-wider font-bold text-cyan-400 shrink-0">
              {viewport}
            </span>
          </div>

          {previewMode === 'homepage' ? (
            <div className="p-4 sm:p-6 space-y-6">
              {/* 4-Banner Layout Preview */}
              {(heroBanners.length > 0 || staticSlotBanners.length > 0) ? (
                <div className={cn('grid gap-3', viewport === 'desktop' ? 'grid-cols-12' : 'grid-cols-1')}>
                  <div className={cn(viewport === 'desktop' ? 'col-span-8' : 'col-span-1')}>
                    {(heroBanners[0] ? [heroBanners[0]] : []).map((b) => {
                      const isEligible = isShopBannerCurrentlyEligible(b);
                      return (
                        <div key={b.id} className="relative rounded-2xl overflow-hidden border border-slate-800 bg-slate-900">
                          <img
                            src={
                              viewport === 'mobile'
                                ? b.mobileImageUrl || b.tabletImageUrl || b.desktopImageUrl
                                : viewport === 'tablet'
                                ? b.tabletImageUrl || b.desktopImageUrl
                                : b.desktopImageUrl
                            }
                            alt={b.title}
                            referrerPolicy="no-referrer"
                            className={cn(
                              'w-full object-cover opacity-75',
                              viewport === 'mobile' ? 'h-56' : 'h-64'
                            )}
                          />
                          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/95 via-slate-950/70 to-transparent p-5 flex flex-col justify-end">
                            <div className="flex items-center gap-2 mb-1.5">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">
                                {SHOP_BANNER_PLACEMENT_LABELS[b.placement]}
                              </span>
                              {!isEligible && (
                                <Badge className="bg-amber-500/20 text-amber-300 border border-amber-500/40 text-[10px]">
                                  Hidden Publicly ({b.status})
                                </Badge>
                              )}
                            </div>
                            <h3 className="text-lg sm:text-2xl font-black text-white leading-tight">{b.title}</h3>
                            {b.promotionalDescription && (
                              <p className="text-xs text-slate-300 mt-1 line-clamp-2 max-w-xl">
                                {b.promotionalDescription}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div
                    className={cn(
                      viewport === 'desktop'
                        ? 'col-span-4 grid grid-cols-3 gap-2 h-64'
                        : viewport === 'tablet'
                        ? 'grid grid-cols-3 gap-2.5'
                        : 'grid grid-cols-2 gap-2'
                    )}
                  >
                    {staticSlotBanners.map((b, idx) => (
                      <div
                        key={b.id}
                        className={cn(
                          'relative rounded-xl overflow-hidden border border-slate-800 bg-slate-900',
                          viewport === 'mobile' && idx === 2 ? 'col-span-2 h-24' : viewport === 'mobile' ? 'h-28' : 'h-full'
                        )}
                      >
                        <img
                          src={viewport === 'mobile' ? b.mobileImageUrl || b.desktopImageUrl : b.desktopImageUrl}
                          alt={b.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover opacity-80"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/35 to-transparent p-2.5 flex flex-col justify-end">
                          <p className="text-[11px] font-extrabold text-white line-clamp-2 leading-tight">{b.title}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6 flex items-center gap-4">
                  <Store className="w-6 h-6 text-cyan-400 shrink-0" />
                  <div>
                    <p className="text-sm font-bold text-white">Default 4-Banner MTS Lab Layout Active</p>
                    <p className="text-xs text-slate-400">
                      No custom Shop Hero banners match the current mode; public Shop displays the default MTS Lab 4-banner hero.
                    </p>
                  </div>
                </div>
              )}

              {/* Categories Row */}
              {(data?.categories?.length || 0) > 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Categories</p>
                  <div className={cn('grid gap-2.5', viewport === 'mobile' ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4')}>
                    {(data?.categories || []).slice(0, 8).map((cat) => (
                      <div key={cat.id} className="rounded-xl border border-slate-800 bg-slate-900/80 p-3">
                        <p className="text-xs font-bold text-white truncate">{cat.name}</p>
                        <p className="text-[11px] text-slate-400 tabular-nums mt-0.5">
                          {cat.productCount || 0} items
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Products Grid */}
              {(data?.products?.length || 0) === 0 ? (
                <EmptyState
                  icon={Store}
                  title="No products in this preview mode"
                  description="Switch to Staff Preview (Includes Drafts) or publish products in Product Management."
                />
              ) : (
                <div className={cn('grid gap-3', viewport === 'mobile' ? 'grid-cols-2' : viewport === 'tablet' ? 'grid-cols-3' : 'grid-cols-4')}>
                  {(data?.products || []).slice(0, 8).map((product) => (
                    <div
                      key={product.id}
                      className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden flex flex-col"
                    >
                      <div className="relative aspect-[4/3] bg-slate-800">
                        {product.imageUrl ? (
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain p-2"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-slate-500">
                            <Package className="w-8 h-8" />
                          </div>
                        )}
                        {product.status !== 'PUBLISHED' && (
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-amber-500/90 text-slate-950 text-[10px] font-extrabold">
                            {SHOP_PRODUCT_STATUS_LABELS[product.status]}
                          </span>
                        )}
                      </div>
                      <div className="p-3 flex-1 flex flex-col justify-between space-y-2.5">
                        <div className="space-y-1">
                          <p className="text-[11px] text-cyan-400 font-semibold truncate">
                            {[product.brand, product.category].filter(Boolean).join(' · ')}
                          </p>
                          <h4 className="text-xs sm:text-sm font-bold text-white line-clamp-1">{product.name}</h4>
                          <p className="text-[11px] text-slate-400 line-clamp-2">
                            {product.shortDescription || 'Verified hardware component at MTS Lab.'}
                          </p>
                        </div>
                        <div className="pt-2 border-t border-slate-800 space-y-2">
                          <div className="flex items-baseline gap-1.5 flex-wrap">
                            {Number(product.discountPrice || product.price || 0) > 0 ? (
                              <span className="text-sm font-black text-white">
                                {formatNPR(
                                  product.discountPrice &&
                                    product.discountPrice > 0 &&
                                    product.discountPrice < product.price
                                    ? product.discountPrice
                                    : product.price,
                                  { decimals: 0 }
                                )}
                              </span>
                            ) : (
                              <span className="text-xs font-bold text-slate-300">
                                {product.priceLabel || 'Price on Request'}
                              </span>
                            )}
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => {
                              setSelectedProductId(product.id);
                              setPreviewMode('product');
                            }}
                            className="w-full h-8 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-extrabold text-xs cursor-pointer"
                          >
                            View Details
                          </Button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : selectedProduct ? (
            <div className="p-4 sm:p-6 space-y-5">
              {selectedProduct.status !== 'PUBLISHED' && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 flex items-center gap-2 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    Draft/Internal Preview: Status is <strong>{SHOP_PRODUCT_STATUS_LABELS[selectedProduct.status]}</strong>. Public visitors get 404 until published.
                  </span>
                </div>
              )}
              <div className={cn('grid gap-6', viewport === 'mobile' ? 'grid-cols-1' : 'grid-cols-12')}>
                <div className={cn(viewport === 'mobile' ? '' : 'col-span-5')}>
                  <div className="aspect-square rounded-2xl overflow-hidden border border-slate-800 bg-slate-900">
                    {selectedProduct.imageUrl ? (
                      <img
                        src={selectedProduct.imageUrl}
                        alt={selectedProduct.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-500">
                        <Package className="w-12 h-12" />
                      </div>
                    )}
                  </div>
                </div>
                <div className={cn('space-y-4', viewport === 'mobile' ? '' : 'col-span-7')}>
                  <div>
                    <p className="text-xs font-bold text-cyan-400">
                      {[selectedProduct.brand, selectedProduct.model, selectedProduct.category].filter(Boolean).join(' · ')}
                    </p>
                    <h3 className="text-xl sm:text-2xl font-black text-white mt-1">
                      {selectedProduct.name}
                    </h3>
                    {selectedProduct.sku && (
                      <p className="text-xs font-mono text-slate-400 mt-1">SKU: {selectedProduct.sku}</p>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    {selectedProduct.fullDescription || selectedProduct.shortDescription || 'Verified component from MTS Lab Kathmandu.'}
                  </p>
                  <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-lg font-black text-white">
                        {Number(selectedProduct.discountPrice || selectedProduct.price || 0) > 0
                          ? formatNPR(
                              selectedProduct.discountPrice &&
                                selectedProduct.discountPrice > 0 &&
                                selectedProduct.discountPrice < selectedProduct.price
                                ? selectedProduct.discountPrice
                                : selectedProduct.price,
                              { decimals: 0 }
                            )
                          : selectedProduct.priceLabel || 'Price on Request'}
                      </span>
                      <span className="text-xs font-semibold text-emerald-400">
                        {SHOP_AVAILABILITY_LABELS[selectedProduct.availabilityStatus]}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      WhatsApp Payload Preview:{' '}
                      <span className="text-slate-200">
                        {buildShopWhatsAppEnquiryPayload({
                          productName: selectedProduct.name,
                          productSlug: selectedProduct.slug,
                          sku: selectedProduct.sku,
                          customEnquiryMessage: selectedProduct.customEnquiryMessage,
                        }).message}
                      </span>
                    </p>
                    <div className="pt-1">
                      <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">
                        <MessageCircle className="w-4 h-4" />
                        Enquire on WhatsApp (Preview Only)
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-8">
              <EmptyState
                icon={Package}
                title="No product selected"
                description="Create or select a product to preview its individual profile layout."
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
