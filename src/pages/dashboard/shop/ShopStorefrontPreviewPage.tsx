import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '@/services/api';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { ShopStorefrontPreviewSkeleton } from '@/components/shop/ShopSkeletons';
import { SafeImage } from '@/components/common/SafeImage';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { formatNPR } from '@/lib/format';
import {
  isShopBannerCurrentlyEligible,
  isStaticSlotPlacement,
  resolveBannerDeviceConfig,
  resolveBannerImageForDevice,
  SHOP_AVAILABILITY_LABELS,
  SHOP_BANNER_PLACEMENT_LABELS,
  SHOP_PRODUCT_STATUS_LABELS,
  buildShopWhatsAppEnquiryPayload,
  type ShopBannerDeviceViewport,
  type ShopBannerFocalPoint,
  type ShopBannerRecord,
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
  Sun,
  Moon,
  Layers,
} from 'lucide-react';

type PreviewDevicePreset = 'desktop' | 'tablet' | 'android' | 'iphone';

const PREVIEW_DEVICE_OPTIONS: Array<{
  key: PreviewDevicePreset;
  label: string;
  widthNote: string;
  viewport: ShopBannerDeviceViewport;
  icon: typeof Monitor;
}> = [
  { key: 'desktop', label: 'Windows', widthNote: '1366px', viewport: 'desktop', icon: Monitor },
  { key: 'tablet', label: 'Tablet', widthNote: '768px', viewport: 'tablet', icon: Tablet },
  { key: 'android', label: 'Android', widthNote: '360px', viewport: 'mobile', icon: Smartphone },
  { key: 'iphone', label: 'iPhone', widthNote: '390px', viewport: 'mobile', icon: Smartphone },
];

const FOCAL_TO_CSS: Record<ShopBannerFocalPoint, string> = {
  center: 'center center',
  top: 'center top',
  bottom: 'center bottom',
  left: 'left center',
  right: 'right center',
  'top-left': 'left top',
  'top-right': 'right top',
  'bottom-left': 'left bottom',
  'bottom-right': 'right bottom',
};

export default function ShopStorefrontPreviewPage() {
  const [data, setData] = useState<ShopStorefrontPreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const [includeDrafts, setIncludeDrafts] = useState(true);
  const [devicePreset, setDevicePreset] = useState<PreviewDevicePreset>('desktop');
  const [previewTheme, setPreviewTheme] = useState<'dark' | 'light'>('dark');
  const [previewMode, setPreviewMode] = useState<'homepage' | 'product'>('homepage');
  const [selectedProductId, setSelectedProductId] = useState<string>('');

  const viewport: ShopBannerDeviceViewport =
    devicePreset === 'android' || devicePreset === 'iphone' ? 'mobile' : devicePreset;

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

  const staticSlotBanners = useMemo(() => {
    const raw = (data?.banners || []).filter((b) => isStaticSlotPlacement(b.placement));
    return raw
      .filter((banner) => {
        if (includeDrafts) return true;
        return resolveBannerDeviceConfig(banner, viewport).visible;
      })
      .sort((a, b) => {
        const cfgA = resolveBannerDeviceConfig(a, viewport);
        const cfgB = resolveBannerDeviceConfig(b, viewport);
        const orderDiff = (Number(cfgA.order) || 99) - (Number(cfgB.order) || 99);
        if (orderDiff !== 0) return orderDiff;
        return (cfgA.slotPosition ?? 9) - (cfgB.slotPosition ?? 9);
      });
  }, [data, includeDrafts, viewport]);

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
    devicePreset === 'android'
      ? 'max-w-[360px] mx-auto'
      : devicePreset === 'iphone'
      ? 'max-w-[390px] mx-auto'
      : devicePreset === 'tablet'
      ? 'max-w-[768px] mx-auto'
      : 'w-full';

  const isLightPreview = previewTheme === 'light';

  return (
    <div className="space-y-5 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            Storefront Preview
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Inspect how products and banners appear across Windows desktop, Tablet, Android, and iPhone viewports before publishing.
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
                ? 'bg-amber-500/15 border-[var(--warn)]/50 text-[var(--warn)]'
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
                ? 'bg-emerald-500/15 border-[var(--ok)]/50 text-[var(--ok)]'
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
              onClick={() => setPreviewTheme('light')}
              aria-label="Light preview mode"
              className={cn(
                'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer',
                isLightPreview ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xs' : 'text-[var(--text-muted)]'
              )}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => setPreviewTheme('dark')}
              aria-label="Dark preview mode"
              className={cn(
                'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer',
                !isLightPreview ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xs' : 'text-[var(--text-muted)]'
              )}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border-default)]">
            {PREVIEW_DEVICE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = devicePreset === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  aria-label={`${opt.label} preview`}
                  onClick={() => setDevicePreset(opt.key)}
                  className={cn(
                    'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer',
                    active ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-muted)]'
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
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
      <div
        className={cn(
          'rounded-3xl border border-[var(--border-default)] p-3 sm:p-5 overflow-hidden transition-colors',
          isLightPreview ? 'bg-[var(--line)]' : 'bg-slate-950'
        )}
      >
        <div
          className={cn(
            'rounded-2xl border overflow-hidden transition-all duration-300',
            isLightPreview
              ? 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)]'
              : 'border-[var(--line-strong)] bg-slate-950 text-slate-100',
            frameClass
          )}
        >
          {/* Browser Chrome Simulation */}
          <div
            className={cn(
              'px-4 py-2.5 border-b flex items-center justify-between gap-3 text-[11px]',
              isLightPreview
                ? 'bg-[var(--raised)] border-[var(--line)] text-[var(--ink-2)]'
                : 'bg-slate-900 border-[var(--line-strong)] text-[var(--ink-3)]'
            )}
          >
            <span className="font-mono truncate">
              https://www.mobiletechnologystation.com.np
              {previewMode === 'product' && selectedProduct ? `/shop/${selectedProduct.slug}` : '/shop'}
            </span>
            <span className="uppercase tracking-wider font-bold text-[var(--info)] shrink-0">
              {PREVIEW_DEVICE_OPTIONS.find((o) => o.key === devicePreset)?.label} ·{' '}
              {PREVIEW_DEVICE_OPTIONS.find((o) => o.key === devicePreset)?.widthNote} ·{' '}
              {previewTheme}
            </span>
          </div>

          {previewMode === 'homepage' ? (
            <div className="p-4 sm:p-6 space-y-6">
              {/* 4-Banner Layout Preview matching ShopHeroFourBanner */}
              {(heroBanners.length > 0 || staticSlotBanners.length > 0) ? (
                <div
                  className={cn(
                    'grid gap-3',
                    viewport === 'desktop' ? 'grid-cols-12 min-h-[380px] items-stretch' : 'grid-cols-1'
                  )}
                >
                  <div className={cn(viewport === 'desktop' ? 'col-span-8 h-full' : 'col-span-1')}>
                    {(heroBanners[0] ? [heroBanners[0]] : []).map((b) => {
                      const isEligible = isShopBannerCurrentlyEligible(b);
                      const imgUrl = resolveBannerImageForDevice(b, viewport);
                      return (
                        <div
                          key={b.id}
                          className={cn(
                            'relative rounded-2xl overflow-hidden border h-full',
                            isLightPreview ? 'border-[var(--line)] bg-zinc-900' : 'border-[var(--line-strong)] bg-slate-900',
                            viewport === 'desktop' ? 'min-h-[380px]' : viewport === 'tablet' ? 'min-h-[260px]' : 'min-h-[220px]'
                          )}
                        >
                          <SafeImage
                            src={imgUrl}
                            optimize={{ width: viewport === 'mobile' ? 900 : 1400 }}
                            alt={b.title}
                            className="w-full h-full object-cover opacity-80 absolute inset-0"
                            fallback={
                              <div
                                aria-hidden="true"
                                className="absolute inset-0 bg-gradient-to-br from-slate-900 via-zinc-900 to-slate-950"
                              />
                            }
                          />
                          <div className="relative z-10 h-full bg-gradient-to-r from-slate-950/95 via-slate-950/70 to-transparent p-5 flex flex-col justify-end">
                            <div className="flex flex-wrap items-center gap-2 mb-1.5">
                              <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-400">
                                {SHOP_BANNER_PLACEMENT_LABELS[b.placement]}
                              </span>
                              {!isEligible && (
                                <Badge className="bg-amber-500/20 text-amber-300 border border-[var(--warn)]/50 text-[10px]">
                                  Hidden Publicly ({b.status})
                                </Badge>
                              )}
                              {b.hasUnpublishedChanges && (
                                <Badge className="bg-sky-500/20 text-sky-200 border border-[var(--info)]/50 text-[10px]">
                                  Draft Pending
                                </Badge>
                              )}
                            </div>
                            <h3 className="text-lg sm:text-2xl font-black text-white leading-tight">{b.title}</h3>
                            {b.promotionalDescription && (
                              <p className="text-xs text-[var(--ink-3)] mt-1 line-clamp-2 max-w-xl">
                                {b.promotionalDescription}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {staticSlotBanners.length > 0 && (
                    <div
                      className={cn(
                        'grid gap-2.5',
                        viewport === 'desktop'
                          ? 'col-span-4 grid-cols-1 grid-rows-3 h-full'
                          : viewport === 'tablet'
                          ? staticSlotBanners.length === 1
                            ? 'grid-cols-1'
                            : staticSlotBanners.length === 2
                            ? 'grid-cols-2'
                            : 'grid-cols-3'
                          : devicePreset === 'android'
                          ? 'grid-cols-2'
                          : 'grid-cols-2'
                      )}
                    >
                      {staticSlotBanners.map((b: ShopBannerRecord, idx: number) => {
                        const cfg = resolveBannerDeviceConfig(b, viewport);
                        const imgUrl = resolveBannerImageForDevice(b, viewport);
                        const isHiddenOnDevice = !cfg.visible;
                        const spanOddMobile = viewport === 'mobile' && staticSlotBanners.length === 3 && idx === 2;
                        const usesLightSurface = !imgUrl && isLightPreview && !cfg.backgroundColor;

                        return (
                          <div
                            key={b.id}
                            style={{
                              borderRadius: `${cfg.borderRadiusPx}px`,
                              ...(cfg.backgroundColor ? { backgroundColor: cfg.backgroundColor } : {}),
                            }}
                            className={cn(
                              'relative overflow-hidden border flex flex-col justify-end',
                              isLightPreview ? 'border-[var(--line)]' : 'border-[var(--line-strong)]',
                              usesLightSurface
                                ? 'bg-gradient-to-br from-[var(--raised)] via-[var(--raised)] to-[var(--raised)] text-[var(--ink)]'
                                : !cfg.backgroundColor && 'bg-[var(--brand-fill)] text-[var(--on-brand)]',
                              isHiddenOnDevice && 'opacity-45 border-dashed border-[var(--warn)]/50',
                              viewport === 'desktop'
                                ? 'min-h-[118px] h-full'
                                : viewport === 'tablet'
                                ? 'min-h-[144px]'
                                : spanOddMobile
                                ? 'col-span-2 min-h-[116px]'
                                : 'min-h-[126px]'
                            )}
                          >
                            <SafeImage
                              src={imgUrl}
                              optimize={{ width: 640 }}
                              alt={b.title}
                              style={{ objectPosition: FOCAL_TO_CSS[cfg.focalPoint] || 'center center' }}
                              className={cn(
                                'absolute inset-0 w-full h-full opacity-85',
                                cfg.objectFit === 'contain' ? 'object-contain p-2' : 'object-cover'
                              )}
                              fallback={
                                <div className="absolute top-2.5 right-2.5 opacity-25 pointer-events-none">
                                  <Layers className="w-6 h-6" />
                                </div>
                              }
                            />

                            <div
                              style={{ padding: `${Math.min(cfg.paddingPx, 14)}px` }}
                              className={cn(
                                'relative z-10 w-full h-full flex flex-col',
                                cfg.textPlacement === 'top'
                                  ? 'justify-start'
                                  : cfg.textPlacement === 'center'
                                  ? 'justify-center'
                                  : 'justify-end',
                                cfg.textAlign === 'center'
                                  ? 'items-center text-center'
                                  : cfg.textAlign === 'right'
                                  ? 'items-end text-right'
                                  : 'items-start text-left',
                                imgUrl && 'bg-gradient-to-t from-slate-950/90 via-slate-950/35 to-transparent'
                              )}
                            >
                              {(b.hasUnpublishedChanges || isHiddenOnDevice) && (
                                <div className="flex flex-wrap gap-1 mb-1">
                                  {b.hasUnpublishedChanges && (
                                    <span className="px-1.5 py-0.5 rounded bg-sky-500/80 text-white text-[9px] font-bold">
                                      Draft
                                    </span>
                                  )}
                                  {isHiddenOnDevice && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/80 text-[var(--ink)] text-[9px] font-bold">
                                      Hidden on {viewport}
                                    </span>
                                  )}
                                </div>
                              )}
                              {b.subtitle && (
                                <span
                                  className={cn(
                                    'text-[9px] font-bold uppercase tracking-wider line-clamp-1',
                                    imgUrl || !usesLightSurface ? 'text-cyan-300' : 'text-[var(--info)]'
                                  )}
                                >
                                  {b.subtitle}
                                </span>
                              )}
                              <p
                                className={cn(
                                  'text-xs font-extrabold line-clamp-2 leading-tight',
                                  imgUrl || !usesLightSurface ? 'text-white' : 'text-[var(--ink)]'
                                )}
                              >
                                {b.title}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-2xl border border-[var(--line-strong)] bg-slate-900 p-6 flex items-center gap-4">
                  <Store className="w-6 h-6 text-cyan-400 shrink-0" />
                  <div>
                    <p className="text-sm font-bold text-white">Default 4-Banner MTS Lab Layout Active</p>
                    <p className="text-xs text-[var(--ink-3)]">
                      No custom Shop Hero banners match the current mode; public Shop displays the default MTS Lab 4-banner hero.
                    </p>
                  </div>
                </div>
              )}

              {/* Categories Row */}
              {(data?.categories?.length || 0) > 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-bold uppercase tracking-wider text-[var(--ink-3)]">Categories</p>
                  <div className={cn('grid gap-2.5', viewport === 'mobile' ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-4')}>
                    {(data?.categories || []).slice(0, 8).map((cat) => (
                      <div key={cat.id} className="rounded-xl border border-[var(--line-strong)] bg-slate-900/80 p-3">
                        <p className="text-xs font-bold text-white truncate">{cat.name}</p>
                        <p className="text-[11px] text-[var(--ink-3)] tabular-nums mt-0.5">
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
                      className="rounded-2xl border border-[var(--line-strong)] bg-slate-900 overflow-hidden flex flex-col"
                    >
                      <div className="relative aspect-[4/3] bg-slate-800">
                        <SafeImage
                          src={product.imageUrl}
                          optimize={{ width: 480 }}
                          alt={product.name}
                          className="w-full h-full object-contain p-2"
                          fallback={
                            <div className="w-full h-full flex items-center justify-center text-[var(--ink-2)]">
                              <Package className="w-8 h-8" />
                            </div>
                          }
                        />
                        {product.status !== 'PUBLISHED' && (
                          <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-amber-500/90 text-[var(--ink)] text-[10px] font-extrabold">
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
                          <p className="text-[11px] text-[var(--ink-3)] line-clamp-2">
                            {product.shortDescription || 'Verified hardware component at MTS Lab.'}
                          </p>
                        </div>
                        <div className="pt-2 border-t border-[var(--line-strong)] space-y-2">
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
                              <span className="text-xs font-bold text-[var(--ink-3)]">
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
                            className="w-full h-8 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-[var(--ink)] font-extrabold text-xs cursor-pointer"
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
                <div className="rounded-xl border border-[var(--warn)]/50 bg-amber-500/10 px-4 py-2.5 flex items-center gap-2 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>
                    Draft/Internal Preview: Status is <strong>{SHOP_PRODUCT_STATUS_LABELS[selectedProduct.status]}</strong>. Public visitors get 404 until published.
                  </span>
                </div>
              )}
              <div className={cn('grid gap-6', viewport === 'mobile' ? 'grid-cols-1' : 'grid-cols-12')}>
                <div className={cn(viewport === 'mobile' ? '' : 'col-span-5')}>
                  <div className="aspect-square rounded-2xl overflow-hidden border border-[var(--line-strong)] bg-slate-900">
                    <SafeImage
                      src={selectedProduct.imageUrl}
                      optimize={{ width: 800 }}
                      alt={selectedProduct.name}
                      className="w-full h-full object-cover"
                      fallback={
                        <div className="w-full h-full flex items-center justify-center text-[var(--ink-2)]">
                          <Package className="w-12 h-12" />
                        </div>
                      }
                    />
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
                      <p className="text-xs font-mono text-[var(--ink-3)] mt-1">SKU: {selectedProduct.sku}</p>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-[var(--ink-3)] leading-relaxed">
                    {selectedProduct.fullDescription || selectedProduct.shortDescription || 'Verified component from MTS Lab Kathmandu.'}
                  </p>
                  <div className="rounded-2xl border border-[var(--line-strong)] bg-slate-900 p-4 space-y-2">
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
                    <p className="text-[11px] text-[var(--ink-3)]">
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
