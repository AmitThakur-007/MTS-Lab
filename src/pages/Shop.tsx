import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ShieldCheck,
  Cpu,
  Layers,
  Smartphone,
  Tablet,
  ClipboardCheck,
  Microscope,
  CheckCircle2,
  MapPin,
  Search,
  ArrowRight,
  RefreshCw,
  AlertTriangle,
  Package,
  X,
  Tag,
} from 'lucide-react';
import { api } from '@/services/api';
import { useRealtimeSync } from '@/services/realtime';
import { getLocalWebpSource, optimizeImageUrl } from '@/lib/imageOptimization';
import { cn } from '@/lib/utils';
import { formatNPR } from '@/lib/format';
import {
  validateTrackingFormInputs,
  toCustomerFriendlyTrackingError,
} from '@/lib/trackingHelpers';
import { formatDeviceName } from '@/lib/device';
import Footer from '@/components/Footer';
import { PageSeo } from '@/components/Seo';
import {
  SITE_URL,
  getShopStorefrontJsonLd,
  resolveAbsoluteSeoImageUrl,
} from '@/lib/seo';
import {
  resolveShopProductAvailability,
  type ShopDeviceNavKey,
  type ShopProductRecord,
  type ShopPublicCatalogResponse,
  type ShopPublicConfigResponse,
} from '@/types/shop';
import { ShopHeroFourBanner } from '@/components/shop/ShopHeroFourBanner';
import { ShopDesktopDiscoveryBar } from '@/components/shop/ShopDesktopDiscoveryBar';
import {
  ShopPublicStorefrontSkeleton,
  ShopProductGridSkeleton,
} from '@/components/shop/ShopSkeletons';
import { RecommendedServicesSection } from '@/components/services/RecommendedServicesSection';

const BROWSE_DEVICE_GROUPS: Array<{
  key: string;
  label: string;
  deviceFilter?: ShopDeviceNavKey;
  brandFilter?: string;
  keywords: string[];
  kind: 'iphone' | 'android' | 'ipad' | 'tablet';
}> = [
  { key: 'apple-iphone', label: 'Apple iPhone', deviceFilter: 'iphones', brandFilter: 'Apple', keywords: ['iphone', 'apple'], kind: 'iphone' },
  { key: 'samsung-galaxy', label: 'Samsung Galaxy', deviceFilter: 'android', brandFilter: 'Samsung', keywords: ['samsung', 'galaxy'], kind: 'android' },
  { key: 'oneplus', label: 'OnePlus', deviceFilter: 'android', brandFilter: 'OnePlus', keywords: ['oneplus'], kind: 'android' },
  { key: 'google-pixel', label: 'Google Pixel', deviceFilter: 'android', brandFilter: 'Google', keywords: ['google', 'pixel'], kind: 'android' },
  { key: 'xiaomi', label: 'Xiaomi', deviceFilter: 'android', brandFilter: 'Xiaomi', keywords: ['xiaomi', 'mi '], kind: 'android' },
  { key: 'redmi', label: 'Redmi', deviceFilter: 'android', brandFilter: 'Redmi', keywords: ['redmi', 'poco'], kind: 'android' },
  { key: 'oppo', label: 'Oppo', deviceFilter: 'android', brandFilter: 'Oppo', keywords: ['oppo'], kind: 'android' },
  { key: 'vivo', label: 'Vivo', deviceFilter: 'android', brandFilter: 'Vivo', keywords: ['vivo', 'iqoo'], kind: 'android' },
  { key: 'realme', label: 'Realme', deviceFilter: 'android', brandFilter: 'Realme', keywords: ['realme'], kind: 'android' },
  { key: 'other-android', label: 'Other Android devices', deviceFilter: 'android', keywords: ['nothing', 'honor', 'huawei', 'motorola', 'nokia', 'sony'], kind: 'android' },
  { key: 'apple-ipad', label: 'Apple iPad', deviceFilter: 'ipads', brandFilter: 'Apple', keywords: ['ipad'], kind: 'ipad' },
  { key: 'android-tablets', label: 'Supported Android tablets', deviceFilter: 'tablets', keywords: ['tab', 'tablet', 'pad'], kind: 'tablet' },
];

const MOBILE_DEVICE_CATEGORY_PILLS: Array<{
  key: string;
  label: string;
  deviceFilter?: ShopDeviceNavKey;
  categoryFilter?: string;
}> = [
  { key: 'all', label: 'All Devices', deviceFilter: 'all' },
  { key: 'iphones', label: 'iPhones', deviceFilter: 'iphones' },
  { key: 'smartphones', label: 'Smartphones', deviceFilter: 'smartphones' },
  { key: 'android', label: 'Android Phones', deviceFilter: 'android' },
  { key: 'ipads', label: 'iPads', deviceFilter: 'ipads' },
  { key: 'tablets', label: 'Tablets', deviceFilter: 'tablets' },
  { key: 'accessories', label: 'Accessories', categoryFilter: 'Accessories' },
];

const DEFAULT_POPULAR_DEVICES: Array<{ label: string; query: string }> = [
  { label: 'iPhone 16 Pro Max', query: 'iPhone 16 Pro Max' },
  { label: 'iPhone 15', query: 'iPhone 15' },
  { label: 'Samsung S25 Ultra', query: 'Samsung S25 Ultra' },
  { label: 'iPhone 14 Pro', query: 'iPhone 14 Pro' },
  { label: 'Galaxy S24 Ultra', query: 'Galaxy S24 Ultra' },
  { label: 'iPad Pro', query: 'iPad Pro' },
];

const WHY_CHOOSE_ITEMS = [
  {
    icon: Cpu,
    title: 'Chip-Level IC Micro-Soldering',
    desc: 'Logic board, power IC, display flex bonding, and short-circuit diagnostics performed under stereo microscopes.',
  },
  {
    icon: Layers,
    title: 'Factory-Grade OCA Glass Lamination',
    desc: 'Precision front & back glass refurbishment preserving original OLED color fidelity and touch responsiveness.',
  },
  {
    icon: Microscope,
    title: 'Multi-Point Lab Inspection',
    desc: 'Structured pre-repair and post-repair testing across display, sensors, charging circuitry, cameras, and audio.',
  },
  {
    icon: ShieldCheck,
    title: 'OEM-Standard Tested Components',
    desc: 'Curated replacement assemblies and hardware vetted by MTS LAB technicians prior to stocking.',
  },
  {
    icon: ClipboardCheck,
    title: 'Live Repair Status Tracking',
    desc: 'Every job card updates live from intake and diagnosis through QA testing and collection readiness.',
  },
  {
    icon: MapPin,
    title: 'Pakosadak, New Road Physical Lab',
    desc: "Visit our laboratory opposite People's Plaza back gate, New Road, Kathmandu for direct technical support.",
  },
];

function matchesDeviceClassification(
  product: ShopProductRecord,
  deviceFilter: ShopDeviceNavKey
): boolean {
  if (deviceFilter === 'all') return true;
  const hay = `${product.brand || ''} ${product.model || ''} ${product.name || ''} ${product.category || ''} ${product.specifications?.deviceCompatibility || ''}`.toLowerCase();
  const isIpad = hay.includes('ipad');
  const isTablet = isIpad || hay.includes('tablet') || hay.includes('galaxy tab') || hay.includes('mi pad');
  const isApple = hay.includes('apple') || hay.includes('iphone') || isIpad;

  if (deviceFilter === 'iphones') return hay.includes('iphone') || (isApple && !isIpad);
  if (deviceFilter === 'ipads') return isIpad;
  if (deviceFilter === 'tablets') return isTablet;
  if (deviceFilter === 'smartphones') return !isTablet;
  if (deviceFilter === 'android') {
    if (isApple) return false;
    return true;
  }
  return true;
}

function getRealProductImageUrl(product: ShopProductRecord): string | null {
  const mainGalleryUrl = product.galleryImages?.find((g) => g.isMain)?.url;
  const firstGalleryUrl = product.galleryImages?.[0]?.url;
  const raw = (product.imageUrl || mainGalleryUrl || firstGalleryUrl || '').trim();
  return raw ? raw : null;
}

export default function Shop() {
  const [searchParams, setSearchParams] = useSearchParams();
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const productsSectionRef = useRef<HTMLElement | null>(null);
  const catalogAbortRef = useRef<AbortController | null>(null);

  const [searchQuery, setSearchQuery] = useState(() => searchParams.get('q') || '');
  const [selectedCategory, setSelectedCategory] = useState<string>(
    () => searchParams.get('category') || 'ALL'
  );
  const [activeDeviceFilter, setActiveDeviceFilter] = useState<ShopDeviceNavKey>(
    () => (searchParams.get('device') as ShopDeviceNavKey) || 'all'
  );
  const [selectedDeviceBrandKey, setSelectedDeviceBrandKey] = useState<string>(
    () => searchParams.get('brand') || 'ALL'
  );

  const [catalog, setCatalog] = useState<ShopPublicCatalogResponse | null>(null);
  const [shopConfig, setShopConfig] = useState<ShopPublicConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchingGrid, setFetchingGrid] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [failedImageIds, setFailedImageIds] = useState<Set<string>>(() => new Set());

  // Compact Repair Tracking Widget State
  const [trackRepairNo, setTrackRepairNo] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [trackLoading, setTrackLoading] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackResult, setTrackResult] = useState<any>(null);

  const fetchShopData = useCallback(async (opts?: { silent?: boolean; forceFresh?: boolean }) => {
    catalogAbortRef.current?.abort();
    const controller = new AbortController();
    catalogAbortRef.current = controller;

    if (!catalog && !opts?.silent) {
      setLoading(true);
    } else if (!opts?.silent) {
      setFetchingGrid(true);
    }
    setLoadError(null);

    try {
      const [catalogRes, configRes] = await Promise.all([
        api.get<ShopPublicCatalogResponse>('/public/shop/catalog?limit=48', {
          signal: controller.signal,
          forceFresh: opts?.forceFresh,
        }),
        api
          .get<ShopPublicConfigResponse>('/public/shop/config', {
            signal: controller.signal,
            forceFresh: opts?.forceFresh,
          })
          .catch(() => null),
      ]);

      if (controller.signal.aborted) return;

      setCatalog(catalogRes);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('mts-shop-catalog-loaded', {
            detail: { products: catalogRes?.products || [] },
          })
        );
      }
      if (configRes) setShopConfig(configRes);
    } catch (err: any) {
      if (controller.signal.aborted || err?.name === 'AbortError' || err?.code === 'ERR_CANCELED') {
        return;
      }
      setLoadError(err?.message || 'Unable to load MTS Lab storefront catalog right now.');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
        setFetchingGrid(false);
      }
    }
  }, [catalog]);

  useEffect(() => {
    fetchShopData({ forceFresh: true });
    return () => {
      catalogAbortRef.current?.abort();
    };
  }, []);

  useRealtimeSync(['product', 'shopcategory', 'shopbanner', 'shopsettings'], () => {
    api.invalidate('/public/shop');
    fetchShopData({ silent: true, forceFresh: true });
  });

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        api.invalidate('/public/shop');
        fetchShopData({ silent: true, forceFresh: true });
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [fetchShopData]);

  // Sync incoming URL query parameters (e.g., clicking Smartphones, iPhones, Android Phones, iPads, Tablets in Navbar)
  useEffect(() => {
    const paramQ = searchParams.get('q') || '';
    const paramCat = searchParams.get('category') || 'ALL';
    const paramDev = (searchParams.get('device') as ShopDeviceNavKey) || 'all';
    const paramBrand = searchParams.get('brand') || 'ALL';

    setSearchQuery((prev) => (prev === paramQ ? prev : paramQ));
    setSelectedCategory((prev) => (prev === paramCat ? prev : paramCat));
    setActiveDeviceFilter((prev) => (prev === paramDev ? prev : paramDev));
    setSelectedDeviceBrandKey((prev) => (prev === paramBrand ? prev : paramBrand));
  }, [searchParams]);

  // Sync state changes back to URL query params
  useEffect(() => {
    const next = new URLSearchParams();
    if (searchQuery.trim()) next.set('q', searchQuery.trim());
    if (selectedCategory !== 'ALL') next.set('category', selectedCategory);
    if (activeDeviceFilter !== 'all') next.set('device', activeDeviceFilter);
    if (selectedDeviceBrandKey !== 'ALL') next.set('brand', selectedDeviceBrandKey);
    const nextStr = next.toString();
    const currentWithoutFocus = new URLSearchParams(searchParams);
    currentWithoutFocus.delete('focus');
    if (nextStr !== currentWithoutFocus.toString()) {
      setSearchParams(next, { replace: true });
    }
  }, [searchQuery, selectedCategory, activeDeviceFilter, selectedDeviceBrandKey]);

  const scrollToProducts = useCallback(() => {
    productsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const focusShopSearchBar = useCallback(() => {
    window.dispatchEvent(new CustomEvent('mts-shop-focus-header-search'));
  }, []);

  useEffect(() => {
    const handleFocusEvent = () => focusShopSearchBar();
    const handleScrollToProductsEvent = () => scrollToProducts();
    window.addEventListener('mts-shop-focus-search', handleFocusEvent);
    window.addEventListener('mts-shop-scroll-to-products', handleScrollToProductsEvent);
    return () => {
      window.removeEventListener('mts-shop-focus-search', handleFocusEvent);
      window.removeEventListener('mts-shop-scroll-to-products', handleScrollToProductsEvent);
    };
  }, [focusShopSearchBar, scrollToProducts]);

  useEffect(() => {
    if (searchParams.get('focus') === 'search' && !loading) {
      const timer = window.setTimeout(() => focusShopSearchBar(), 80);
      return () => window.clearTimeout(timer);
    }
  }, [searchParams, loading, focusShopSearchBar]);

  // Strict Shop Products Only — never mix repair-price services into Shop product grid
  const shopProducts = useMemo(() => catalog?.products || [], [catalog]);

  // Shop Categories sourced from real database catalog categories + product categories
  const shopCategories = useMemo(() => {
    const dbCats = catalog?.categories || [];
    const seen = new Set<string>();
    const list: Array<{ key: string; label: string; count: number }> = [];

    for (const cat of dbCats) {
      if (!cat.name || seen.has(cat.name.toLowerCase())) continue;
      seen.add(cat.name.toLowerCase());
      const count = shopProducts.filter(
        (p) =>
          p.categoryId === cat.id ||
          (p.category || '').toLowerCase() === cat.name.toLowerCase()
      ).length;
      list.push({ key: cat.name, label: cat.name, count: count || cat.productCount || 0 });
    }

    for (const p of shopProducts) {
      const name = (p.category || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());
      const count = shopProducts.filter(
        (item) => (item.category || '').toLowerCase() === name.toLowerCase()
      ).length;
      list.push({ key: name, label: name, count });
    }

    return list;
  }, [catalog, shopProducts]);

  // Quick-pick popular device chips for mobile (<768px) suggestions strip
  const popularDevicePicks = useMemo(() => {
    const seen = new Set<string>();
    const picks: Array<{ label: string; query: string }> = [];

    for (const preset of DEFAULT_POPULAR_DEVICES) {
      const norm = preset.query.toLowerCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        picks.push(preset);
      }
    }

    for (const product of shopProducts) {
      const model = (product.model || '').replace(/\s*\([^)]*\)\s*/g, '').trim();
      if (!model || model.length > 26) continue;
      const norm = model.toLowerCase();
      if (!seen.has(norm)) {
        seen.add(norm);
        picks.push({ label: model, query: model });
      }
      if (picks.length >= 8) break;
    }

    return picks;
  }, [shopProducts]);

  // Real DB product counts per Browse Device group
  const deviceGroupCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const grp of BROWSE_DEVICE_GROUPS) {
      counts[grp.key] = shopProducts.filter((p) => {
        const hay = `${p.brand || ''} ${p.model || ''} ${p.specifications?.deviceCompatibility || ''} ${p.name}`.toLowerCase();
        if (grp.key === 'other-android') {
          const isCommonKnown = ['iphone', 'ipad', 'samsung', 'oneplus', 'pixel', 'google', 'xiaomi', 'redmi', 'oppo', 'vivo', 'realme'].some((k) => hay.includes(k));
          return !isCommonKnown && !hay.includes('tablet');
        }
        return grp.keywords.some((kw) => hay.includes(kw));
      }).length;
    }
    return counts;
  }, [shopProducts]);

  // Filtered Shop Products
  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const activeBrandGroup = BROWSE_DEVICE_GROUPS.find(
      (g) => g.key === selectedDeviceBrandKey || g.brandFilter?.toLowerCase() === selectedDeviceBrandKey.toLowerCase()
    );

    return shopProducts.filter((p) => {
      if (!matchesDeviceClassification(p, activeDeviceFilter)) {
        return false;
      }

      if (selectedCategory !== 'ALL') {
        const catTarget = selectedCategory.toLowerCase();
        const prodCat = (p.category || '').toLowerCase();
        if (catTarget === 'accessories') {
          if (!prodCat.includes('accessor')) {
            return false;
          }
        } else if (prodCat !== catTarget && !prodCat.includes(catTarget)) {
          return false;
        }
      }

      if (selectedDeviceBrandKey !== 'ALL') {
        const brandHay = `${p.brand || ''} ${p.model || ''} ${p.specifications?.deviceCompatibility || ''} ${p.name}`.toLowerCase();
        if (activeBrandGroup) {
          if (activeBrandGroup.key === 'other-android') {
            const known = ['iphone', 'ipad', 'samsung', 'oneplus', 'pixel', 'google', 'xiaomi', 'redmi', 'oppo', 'vivo', 'realme'].some((k) => brandHay.includes(k));
            if (known || brandHay.includes('tablet')) return false;
          } else if (!activeBrandGroup.keywords.some((kw) => brandHay.includes(kw))) {
            return false;
          }
        } else if (!brandHay.includes(selectedDeviceBrandKey.toLowerCase())) {
          return false;
        }
      }

      if (q) {
        const specText = (p.specifications?.items || []).map((s) => `${s.name} ${s.value}`).join(' ');
        const searchHay = `${p.name} ${p.sku || ''} ${p.category} ${p.brand || ''} ${p.model || ''} ${p.shortDescription || ''} ${p.description || ''} ${p.specifications?.deviceCompatibility || ''} ${specText}`.toLowerCase();
        const tokens = q.split(/\s+/).filter(Boolean);
        if (!tokens.every((t) => searchHay.includes(t))) {
          return false;
        }
      }

      return true;
    });
  }, [shopProducts, activeDeviceFilter, selectedCategory, selectedDeviceBrandKey, searchQuery]);

  const hasActiveFilter =
    searchQuery.trim().length > 0 ||
    selectedCategory !== 'ALL' ||
    activeDeviceFilter !== 'all' ||
    selectedDeviceBrandKey !== 'ALL';

  const clearAllFilters = () => {
    setSearchQuery('');
    setSelectedCategory('ALL');
    setActiveDeviceFilter('all');
    setSelectedDeviceBrandKey('ALL');
  };

  const handleTrackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateTrackingFormInputs(trackRepairNo, trackPhone);
    if (!validation.valid) {
      setTrackError(validation.errorMessage || 'Enter a valid Repair Number and Phone Number.');
      setTrackResult(null);
      return;
    }

    setTrackLoading(true);
    setTrackError(null);
    try {
      const params = new URLSearchParams();
      params.set('repairNumber', validation.cleanRepairNumber);
      params.set('phone', validation.cleanPhone);
      const res: any = await api.get(`/track?${params.toString()}`, { forceFresh: true });
      const resolved = Array.isArray(res)
        ? res[0]
        : Array.isArray(res?.repairs)
        ? res.repairs[0]
        : res?.repair || res;

      if (!resolved || (!resolved.repairNumber && !resolved.status)) {
        setTrackError('No matching repair ticket found for that Repair Number and phone.');
        setTrackResult(null);
      } else {
        setTrackResult(resolved);
      }
    } catch (err: any) {
      const friendly = toCustomerFriendlyTrackingError(err);
      setTrackError(friendly.message || friendly.title || 'Unable to verify repair ticket right now.');
      setTrackResult(null);
    } finally {
      setTrackLoading(false);
    }
  };

  const seoTitle = shopConfig?.seo?.shopSeoTitle || 'MTS Lab Shop | Devices, Parts & Accessories';
  const seoDescription =
    shopConfig?.seo?.metaDescription ||
    'Shop verified mobile devices, replacement components, and accessories from MTS Lab Kathmandu with transparent NPR pricing.';
  const canonicalUrl = shopConfig?.seo?.canonicalUrl || `${SITE_URL}/shop`;
  const ogImage = resolveAbsoluteSeoImageUrl(shopConfig?.seo?.ogImageUrl);

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#090D16] text-slate-900 dark:text-slate-50 transition-colors">
      <PageSeo
        title={seoTitle}
        description={seoDescription}
        canonical={canonicalUrl}
        ogTitle={shopConfig?.seo?.ogTitle || seoTitle}
        ogDescription={shopConfig?.seo?.ogDescription || seoDescription}
        ogImage={ogImage}
        twitterCard={shopConfig?.seo?.twitterCardType || 'summary_large_image'}
        noindex={shopConfig?.seo ? !shopConfig.seo.allowIndexing : false}
        nofollow={shopConfig?.seo ? !shopConfig.seo.allowFollowing : false}
        jsonLd={getShopStorefrontJsonLd({
          title: seoTitle,
          description: seoDescription,
          canonicalUrl,
        })}
      />

      <main className="flex-1 pt-[calc(70px+env(safe-area-inset-top,0px))] md:pt-[calc(148px+env(safe-area-inset-top,0px))] lg:pt-[calc(82px+env(safe-area-inset-top,0px))] pb-24 md:pb-10">
        {loading && !catalog ? (
          <ShopPublicStorefrontSkeleton />
        ) : loadError && !catalog ? (
          <div className="w-full max-w-2xl mx-auto px-4 py-16">
            <div className="rounded-3xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-[#111827] p-8 text-center space-y-4 shadow-sm">
              <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#1E293B] dark:text-[#F8FAFC]">
                Unable to Load Shop Catalog
              </h1>
              <p className="text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed">{loadError}</p>
              <button
                type="button"
                onClick={() => fetchShopData()}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#111318] hover:bg-[#1E293B] dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:border dark:border-[#334155] text-white text-xs font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
              >
                <RefreshCw className="w-4 h-4" />
                Retry Loading
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-6 lg:gap-7">
            {/* Mobile-Only (<768px) Device Categories & Popular Devices Strip Directly Below Header */}
            <div className="md:hidden w-full px-3.5 pt-1 space-y-2.5">
              {/* Row 1: Horizontal Device Category Pills */}
              <section
                id="mobile-shop-device-filters"
                aria-label="Mobile device category filters"
              >
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 pb-1">
                  {MOBILE_DEVICE_CATEGORY_PILLS.map((pill) => {
                    const isActive = pill.categoryFilter
                      ? selectedCategory.toLowerCase().includes('accessor')
                      : pill.deviceFilter === 'all'
                      ? activeDeviceFilter === 'all' && selectedCategory === 'ALL'
                      : activeDeviceFilter === pill.deviceFilter && selectedCategory === 'ALL';

                    return (
                      <button
                        key={pill.key}
                        type="button"
                        onClick={() => {
                          if (pill.categoryFilter) {
                            setActiveDeviceFilter('all');
                            setSelectedDeviceBrandKey('ALL');
                            setSelectedCategory((prev) =>
                              prev.toLowerCase().includes('accessor') ? 'ALL' : pill.categoryFilter!
                            );
                          } else {
                            setSelectedCategory('ALL');
                            setSelectedDeviceBrandKey('ALL');
                            setActiveDeviceFilter(pill.deviceFilter || 'all');
                          }
                          scrollToProducts();
                        }}
                        className={cn(
                          'px-4 py-2 min-h-[44px] rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]',
                          isActive
                            ? 'bg-[#111318] text-white border-[#111318] dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:text-[#F8FAFC] dark:border-[#334155] shadow-2xs'
                            : 'bg-white dark:bg-[#111827] text-[#475569] dark:text-[#CBD5E1] border-[#E2E8F0] dark:border-[#1E293B] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] hover:text-[#1E293B] dark:hover:text-[#F8FAFC]'
                        )}
                      >
                        {pill.label}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Row 2: Popular Devices Quick-Picks Strip */}
              <section
                id="mobile-shop-popular-devices"
                aria-label="Popular device quick picks"
                className="space-y-1.5"
              >
                <div className="flex items-center gap-1.5 px-0.5">
                  <Smartphone
                    className="w-3.5 h-3.5 text-[#64748B] dark:text-[#94A3B8] shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-[11px] font-semibold tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                    Popular Devices
                  </span>
                </div>
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-3.5 px-3.5 pb-1">
                  {popularDevicePicks.map((pick) => {
                    const isPicked =
                      searchQuery.trim().toLowerCase() === pick.query.toLowerCase();
                    return (
                      <button
                        key={pick.label}
                        type="button"
                        onClick={() => {
                          if (isPicked) {
                            setSearchQuery('');
                          } else {
                            setSelectedCategory('ALL');
                            setActiveDeviceFilter('all');
                            setSelectedDeviceBrandKey('ALL');
                            setSearchQuery(pick.query);
                            scrollToProducts();
                          }
                        }}
                        className={cn(
                          'px-3.5 py-1.5 min-h-[40px] rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer border shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]',
                          isPicked
                            ? 'bg-[#111318] text-white border-[#111318] dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:text-[#F8FAFC] dark:border-[#334155] font-semibold shadow-2xs'
                            : 'bg-white dark:bg-[#111827] text-[#475569] dark:text-[#CBD5E1] border-[#E2E8F0] dark:border-[#1E293B] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] hover:text-[#1E293B] dark:hover:text-[#F8FAFC]'
                        )}
                      >
                        {pick.label}
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* Desktop-Only (>= 1024px) Separated Search, Category Pills & Popular Quick-Suggestion Discovery Bar */}
            <ShopDesktopDiscoveryBar
              products={shopProducts}
              isLoadingCatalog={loading || fetchingGrid}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              selectedCategory={selectedCategory}
              activeDeviceFilter={activeDeviceFilter}
              onSelectCategoryPill={(pill) => {
                if (pill.categoryFilter) {
                  setActiveDeviceFilter('all');
                  setSelectedDeviceBrandKey('ALL');
                  setSelectedCategory((prev) =>
                    prev.toLowerCase().includes('accessor') ? 'ALL' : pill.categoryFilter!
                  );
                } else {
                  setSelectedCategory('ALL');
                  setSelectedDeviceBrandKey('ALL');
                  setActiveDeviceFilter(pill.deviceFilter || 'all');
                }
                scrollToProducts();
              }}
              onSelectPopularTag={(query) => {
                setSelectedCategory('ALL');
                setActiveDeviceFilter('all');
                setSelectedDeviceBrandKey('ALL');
                setSearchQuery(query);
                if (query) {
                  scrollToProducts();
                }
              }}
              onSubmitSearch={scrollToProducts}
            />

            {/* Section 1: Four-Banner Promotional Layout */}
            <ShopHeroFourBanner
              heroSlides={catalog?.banners?.hero || []}
              staticBanners={catalog?.banners?.staticBanners}
              autoplayEnabled={shopConfig?.store?.heroAutoplayEnabled ?? true}
              slideDurationMs={shopConfig?.store?.heroSlideDurationMs ?? 5500}
              heroSectionRef={heroSectionRef}
            />

            {/* Clean Device Category Filter Pills directly above SHOP CATALOG (Tablet 768px-1023px only; Desktop uses top discovery bar) */}
            <section
              id="shop-device-filters"
              aria-label="Filter shop products by device"
              className="hidden md:block lg:hidden w-full max-w-7xl mx-auto px-3.5 sm:px-6"
            >
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
                {(
                  [
                    { key: 'all', label: 'All Devices' },
                    { key: 'smartphones', label: 'Smartphones' },
                    { key: 'iphones', label: 'iPhones' },
                    { key: 'android', label: 'Android Phones' },
                    { key: 'ipads', label: 'iPads' },
                    { key: 'tablets', label: 'Tablets' },
                  ] as Array<{ key: ShopDeviceNavKey; label: string }>
                ).map((tab) => {
                  const active = activeDeviceFilter === tab.key && selectedCategory === 'ALL';
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => {
                        setSelectedCategory('ALL');
                        setActiveDeviceFilter(tab.key);
                        setSelectedDeviceBrandKey('ALL');
                        scrollToProducts();
                      }}
                      className={cn(
                        'px-4 py-2 min-h-[44px] rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]',
                        active
                          ? 'bg-[#111318] text-white border-[#111318] dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:text-[#F8FAFC] dark:border-[#334155] shadow-2xs'
                          : 'bg-white dark:bg-[#111827] text-[#475569] dark:text-[#CBD5E1] border-[#E2E8F0] dark:border-[#1E293B] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] hover:text-[#1E293B] dark:hover:text-[#F8FAFC]'
                      )}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Section 2: Shop Categories Strip (Real Store Categories) */}
            {shopCategories.length > 0 && (
              <section
                id="browse-categories"
                aria-labelledby="heading-browse-categories"
                className="w-full max-w-7xl mx-auto px-3.5 sm:px-6 space-y-4"
              >
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] tracking-wide">
                      Shop Catalog
                    </p>
                    <h2
                      id="heading-browse-categories"
                      className="text-lg sm:text-[22px] font-semibold tracking-tight text-[#1E293B] dark:text-[#F8FAFC] mt-0.5"
                    >
                      Browse Categories
                    </h2>
                  </div>
                  {selectedCategory !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategory('ALL')}
                      className="inline-flex items-center gap-1.5 min-h-[36px] text-xs font-semibold text-[#111318] dark:text-[#F8FAFC] hover:underline cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Show All Categories
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3">
                  {shopCategories.map((cat) => {
                    const isActive = selectedCategory === cat.key;
                    return (
                      <button
                        key={cat.key}
                        type="button"
                        onClick={() => {
                          setSelectedCategory((prev) => (prev === cat.key ? 'ALL' : cat.key));
                          scrollToProducts();
                        }}
                        className={cn(
                          'group min-h-[48px] rounded-2xl border p-3 sm:p-3.5 text-left transition-all cursor-pointer flex items-center justify-between gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]',
                          isActive
                            ? 'border-[#111318] dark:border-[#64748B] bg-[#F1F5F9] dark:bg-[#1E293B] shadow-2xs'
                            : 'border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/75 hover:border-[#CBD5E1] dark:hover:border-[#334155]'
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className={cn(
                              'w-8 h-8 rounded-xl flex items-center justify-center transition-colors shrink-0',
                              isActive
                                ? 'bg-[#111318] dark:bg-[#334155] text-white'
                                : 'bg-[#F1F5F9] dark:bg-[#1E293B] text-[#475569] dark:text-[#CBD5E1]'
                            )}
                          >
                            <Tag className="w-4 h-4" />
                          </div>
                          <span className="text-[13px] font-semibold text-[#1E293B] dark:text-[#F8FAFC] truncate">
                            {cat.label}
                          </span>
                        </div>
                        {cat.count > 0 && (
                          <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] tabular-nums shrink-0">
                            {cat.count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Section 3: Shop Products Grid (Strictly Purchasable Products with NPR Prices & Real Images) */}
            <section
              ref={productsSectionRef}
              id="shop-products-grid"
              aria-labelledby="heading-shop-products"
              className="w-full max-w-7xl mx-auto px-3.5 sm:px-6 space-y-5 scroll-mt-36 lg:scroll-mt-24"
            >
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-3 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                <div>
                  <p className="text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] tracking-wide">
                    Devices, Parts &amp; Accessories
                  </p>
                  <h2
                    id="heading-shop-products"
                    className="text-lg sm:text-[22px] font-semibold tracking-tight text-[#1E293B] dark:text-[#F8FAFC] mt-0.5"
                  >
                    Shop Products
                  </h2>
                  <p className="text-sm text-[#475569] dark:text-[#CBD5E1] mt-1 tabular-nums leading-relaxed">
                    {hasActiveFilter
                      ? `Showing ${filteredProducts.length} matching shop product${filteredProducts.length === 1 ? '' : 's'}`
                      : `Explore ${shopProducts.length} verified shop product${shopProducts.length === 1 ? '' : 's'} with transparent NPR pricing`}
                  </p>
                </div>

                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#111827] text-xs font-semibold text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#1E293B] dark:hover:border-[#475569] transition-colors cursor-pointer self-start sm:self-auto"
                  >
                    <X className="w-3.5 h-3.5" />
                    Clear Filters
                  </button>
                )}
              </div>

              {fetchingGrid ? (
                <ShopProductGridSkeleton count={8} />
              ) : filteredProducts.length === 0 ? (
                <div className="rounded-2xl sm:rounded-3xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] p-8 sm:p-12 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-[#F1F5F9] dark:bg-[#1E293B] text-[#64748B] dark:text-[#94A3B8] flex items-center justify-center mx-auto">
                    <Package className="w-7 h-7" />
                  </div>
                  <div className="space-y-1.5 max-w-md mx-auto">
                    <h3 className="text-lg font-semibold text-[#1E293B] dark:text-[#F8FAFC]">
                      {shopProducts.length === 0
                        ? 'No shop products published yet'
                        : 'No matching shop products found'}
                    </h3>
                    <p className="text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                      {shopProducts.length === 0
                        ? 'New devices, components, and accessories will appear here once published from Shop Management.'
                        : 'Try clearing a category or device filter, or search for another product.'}
                    </p>
                  </div>
                  {hasActiveFilter && (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#111318] hover:bg-[#1E293B] dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:border dark:border-[#334155] text-white text-xs font-semibold cursor-pointer transition-colors"
                    >
                      Reset Shop Filters
                    </button>
                  )}
                </div>
              ) : (
                <div
                  data-testid="shop-products-card-grid"
                  className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-4"
                >
                  {filteredProducts.map((product) => {
                    const realImageUrl = getRealProductImageUrl(product);
                    const imageErrorKey = `${product.id}:${realImageUrl || ''}`;
                    const hasValidImage = Boolean(realImageUrl) && !failedImageIds.has(imageErrorKey);
                    const basePrice = Number(product.price ?? 0);
                    const discountVal =
                      product.discountPrice !== null && product.discountPrice !== undefined
                        ? Number(product.discountPrice)
                        : null;
                    const hasDiscount =
                      discountVal !== null &&
                      Number.isFinite(discountVal) &&
                      discountVal > 0 &&
                      discountVal < basePrice;
                    const effectivePrice = hasDiscount ? discountVal! : basePrice;
                    const compatibilityText =
                      product.specifications?.deviceCompatibility ||
                      [product.brand, product.model].filter(Boolean).join(' · ') ||
                      product.category ||
                      'MTS Lab Stock';
                    const availability = resolveShopProductAvailability(product);
                    const stockBadgeClass = {
                      emerald:
                        'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
                      amber:
                        'bg-[#B45309]/10 text-[#92400E] border-[#B45309]/25 dark:bg-[#B45309]/20 dark:text-[#FCD34D] dark:border-[#B45309]/40',
                      sky:
                        'bg-[#312E81]/10 text-[#312E81] border-[#312E81]/20 dark:bg-[#312E81]/35 dark:text-[#C7D2FE] dark:border-[#4338CA]/40',
                      cyan:
                        'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0] dark:bg-[#1E293B] dark:text-[#CBD5E1] dark:border-[#334155]',
                      rose:
                        'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
                    }[availability.tone];

                    return (
                      <article
                        key={product.id}
                        className="group rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden flex flex-col justify-between shadow-2xs hover:shadow-sm dark:hover:shadow-none hover:border-[#CBD5E1] dark:hover:border-[#334155] transition-all"
                      >
                        <div>
                          <Link
                            to={`/shop/${product.slug || product.id}`}
                            className="aspect-[4/3] bg-[#F8FAFC] dark:bg-slate-800/70 border-b border-[#E2E8F0] dark:border-[#1E293B] p-2.5 flex items-center justify-center overflow-hidden"
                          >
                            {hasValidImage && realImageUrl ? (
                              <picture className="w-full h-full flex items-center justify-center">
                                {getLocalWebpSource(realImageUrl) && (
                                  <source srcSet={getLocalWebpSource(realImageUrl)} type="image/webp" />
                                )}
                                <img
                                  src={optimizeImageUrl(realImageUrl, { width: 480 })}
                                  alt={product.name}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  onError={() => {
                                    setFailedImageIds((prev) => {
                                      const next = new Set(prev);
                                      next.add(imageErrorKey);
                                      return next;
                                    });
                                  }}
                                  className="w-full h-full object-contain group-hover:scale-[1.03] transition-transform duration-300"
                                />
                              </picture>
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center text-[#64748B] dark:text-[#94A3B8] text-center px-2">
                                <Package className="w-8 h-8 opacity-45" aria-hidden="true" />
                                <span className="text-[11px] font-medium mt-1.5">
                                  No image available
                                </span>
                              </div>
                            )}
                          </Link>

                          <div className="p-2.5 sm:p-3.5 space-y-1.5">
                            <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
                              {compatibilityText}
                            </p>
                            <Link to={`/shop/${product.slug || product.id}`} className="block">
                              <h3 className="text-[14px] sm:text-[15px] font-semibold text-[#1E293B] dark:text-[#F8FAFC] leading-snug line-clamp-2 min-h-[2.4rem] group-hover:text-[#111318] dark:group-hover:text-white transition-colors">
                                {product.name}
                              </h3>
                            </Link>
                            <span
                              className={cn(
                                'inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-medium max-w-full truncate',
                                stockBadgeClass
                              )}
                            >
                              {availability.label}
                            </span>
                          </div>
                        </div>

                        <div className="px-2.5 pb-2.5 sm:px-3.5 sm:pb-3.5 pt-2.5 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-2.5">
                          {/* Visible NPR Price above Action Button */}
                          <div className="flex items-baseline gap-1.5 flex-wrap tabular-nums">
                            {Number.isFinite(effectivePrice) && effectivePrice > 0 ? (
                              <>
                                <span className="text-sm sm:text-base font-bold text-[#111318] dark:text-white tracking-tight">
                                  {formatNPR(effectivePrice, { decimals: 0 })}
                                </span>
                                {hasDiscount && (
                                  <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] line-through">
                                    {formatNPR(basePrice, { decimals: 0 })}
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="text-xs font-semibold text-[#475569] dark:text-[#CBD5E1]">
                                {product.priceLabel || 'Price on Request'}
                              </span>
                            )}
                          </div>

                          <Link
                            to={`/shop/${product.slug || product.id}`}
                            className="w-full min-h-[44px] sm:min-h-[40px] rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#334155] dark:hover:border-[#475569] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
                          >
                            <span>View Details</span>
                            <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                          </Link>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Section 4: Recommended Services (Separate Section, Exact Services Page Card Style, NO Images) */}
            <div className="w-full max-w-7xl mx-auto px-3.5 sm:px-6">
              <RecommendedServicesSection maxItems={4} />
            </div>

            {/* Section 5: Browse Devices */}
            <section
              id="browse-devices"
              aria-labelledby="heading-browse-devices"
              className="w-full max-w-7xl mx-auto px-3.5 sm:px-6 space-y-5 scroll-mt-36 lg:scroll-mt-24"
            >
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] tracking-wide">
                    Multi-Brand Store Coverage
                  </p>
                  <h2
                    id="heading-browse-devices"
                    className="text-lg sm:text-[22px] font-semibold tracking-tight text-[#1E293B] dark:text-[#F8FAFC] mt-0.5"
                  >
                    Browse Devices
                  </h2>
                </div>
                {selectedDeviceBrandKey !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDeviceBrandKey('ALL');
                      setActiveDeviceFilter('all');
                    }}
                    className="min-h-[36px] text-xs font-semibold text-[#111318] dark:text-[#F8FAFC] hover:underline cursor-pointer"
                  >
                    All Supported Devices
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5 sm:gap-3">
                {BROWSE_DEVICE_GROUPS.map((grp) => {
                  const isSelected = selectedDeviceBrandKey === grp.key;
                  const count = deviceGroupCounts[grp.key] || 0;
                  const DeviceIcon =
                    grp.kind === 'ipad' || grp.kind === 'tablet' ? Tablet : Smartphone;

                  return (
                    <button
                      key={grp.key}
                      type="button"
                      onClick={() => {
                        setSelectedDeviceBrandKey((prev) => (prev === grp.key ? 'ALL' : grp.key));
                        if (grp.deviceFilter) {
                          setActiveDeviceFilter(isSelected ? 'all' : grp.deviceFilter);
                        }
                        scrollToProducts();
                      }}
                      className={cn(
                        'min-h-[56px] rounded-2xl border p-3 sm:p-3.5 text-left transition-all cursor-pointer flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]',
                        isSelected
                          ? 'border-[#111318] dark:border-[#64748B] bg-[#F1F5F9] dark:bg-[#1E293B] shadow-2xs'
                          : 'border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/75 hover:border-[#CBD5E1] dark:hover:border-[#334155]'
                      )}
                    >
                      <div
                        className={cn(
                          'w-9 h-9 rounded-xl flex items-center justify-center shrink-0',
                          isSelected
                            ? 'bg-[#111318] dark:bg-[#334155] text-white'
                            : 'bg-[#F1F5F9] dark:bg-[#1E293B] text-[#475569] dark:text-[#CBD5E1]'
                        )}
                      >
                        <DeviceIcon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13px] font-semibold text-[#1E293B] dark:text-[#F8FAFC] truncate">
                          {grp.label}
                        </p>
                        <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                          {count > 0 ? `${count} item${count === 1 ? '' : 's'}` : 'Filter'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Section 6: Why Choose MTS LAB? */}
            <section
              aria-labelledby="heading-why-mts"
              className="w-full max-w-7xl mx-auto px-3.5 sm:px-6 space-y-5"
            >
              <div>
                <p className="text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] tracking-wide">
                  Engineered Standards
                </p>
                <h2
                  id="heading-why-mts"
                  className="text-lg sm:text-[22px] font-semibold tracking-tight text-[#1E293B] dark:text-[#F8FAFC] mt-0.5"
                >
                  Why Choose MTS LAB?
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
                {WHY_CHOOSE_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] p-4 sm:p-5 space-y-2.5"
                    >
                      <div className="w-9 h-9 rounded-xl bg-[#F1F5F9] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] text-[#1E293B] dark:text-[#CBD5E1] flex items-center justify-center">
                        <Icon className="w-4 h-4" />
                      </div>
                      <h3 className="text-[15px] font-semibold text-[#1E293B] dark:text-[#F8FAFC]">
                        {item.title}
                      </h3>
                      <p className="text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                        {item.desc}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Section 7: Compact Repair Tracking */}
            <section
              aria-labelledby="heading-compact-tracking"
              className="w-full max-w-7xl mx-auto px-3.5 sm:px-6"
            >
              <div className="rounded-2xl sm:rounded-3xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] p-5 sm:p-7 shadow-2xs">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                  <div className="lg:col-span-5 space-y-2">
                    <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] tracking-wide">
                      <ClipboardCheck className="w-3.5 h-3.5" />
                      <span>Live Status Lookup</span>
                    </div>
                    <h2
                      id="heading-compact-tracking"
                      className="text-lg sm:text-[22px] font-semibold tracking-tight text-[#1E293B] dark:text-[#F8FAFC]"
                    >
                      Track Your Repair Progress
                    </h2>
                    <p className="text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                      Enter your MTS LAB repair ticket number and registered phone number to view real-time bench status.
                    </p>
                    <Link
                      to="/track"
                      className="inline-flex items-center gap-1.5 min-h-[36px] text-xs font-semibold text-[#111318] dark:text-[#F8FAFC] hover:underline pt-1"
                    >
                      Open Full Repair Tracker
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  <div className="lg:col-span-7 space-y-3">
                    <form
                      onSubmit={handleTrackSubmit}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2.5"
                    >
                      <input
                        type="text"
                        value={trackRepairNo}
                        onChange={(e) => setTrackRepairNo(e.target.value)}
                        placeholder="Repair No. (e.g. MTS-1024)"
                        aria-label="Repair Number"
                        className="sm:col-span-5 h-11 px-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#1E293B] text-sm text-[#1E293B] dark:text-[#F8FAFC] placeholder:text-[#64748B] dark:placeholder:text-[#94A3B8] focus:outline-none focus:border-[#111318] dark:focus:border-[#94A3B8] focus:ring-2 focus:ring-[#1E293B]/15 tabular-nums"
                      />
                      <input
                        type="tel"
                        value={trackPhone}
                        onChange={(e) => setTrackPhone(e.target.value)}
                        placeholder="Phone Number (10 digits)"
                        aria-label="Phone Number"
                        className="sm:col-span-4 h-11 px-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-[#F8FAFC] dark:bg-[#1E293B] text-sm text-[#1E293B] dark:text-[#F8FAFC] placeholder:text-[#64748B] dark:placeholder:text-[#94A3B8] focus:outline-none focus:border-[#111318] dark:focus:border-[#94A3B8] focus:ring-2 focus:ring-[#1E293B]/15 tabular-nums"
                      />
                      <button
                        type="submit"
                        disabled={trackLoading}
                        className="sm:col-span-3 h-11 px-4 rounded-xl bg-[#111318] hover:bg-[#1E293B] dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:border dark:border-[#334155] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
                      >
                        <Search className="w-3.5 h-3.5" />
                        <span>{trackLoading ? 'Checking...' : 'Track'}</span>
                      </button>
                    </form>

                    {trackError && (
                      <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                        {trackError}
                      </p>
                    )}

                    {trackResult && (
                      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/35 p-3.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <div className="flex items-center gap-2">
                            <CheckCircle2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                            <span className="text-xs font-semibold text-[#1E293B] dark:text-[#F8FAFC] tabular-nums">
                              {trackResult.repairNumber || trackRepairNo}
                            </span>
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-white dark:bg-[#111827] border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300">
                              {String(trackResult.status || 'IN_PROGRESS').replace(/_/g, ' ')}
                            </span>
                          </div>
                          <p className="text-xs text-[#475569] dark:text-[#CBD5E1] truncate">
                            {formatDeviceName(trackResult) || trackResult.deviceModel || 'Registered Device'}
                          </p>
                        </div>
                        <Link
                          to={`/track?repairNumber=${encodeURIComponent(trackResult.repairNumber || trackRepairNo)}&phone=${encodeURIComponent(trackPhone)}`}
                          className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline inline-flex items-center gap-1 shrink-0"
                        >
                          View Full Timeline
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Footer */}
      <Footer />
    </div>
  );
}
