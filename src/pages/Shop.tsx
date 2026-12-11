import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Package,
  Wrench,
  ShieldCheck,
  Phone,
  ArrowRight,
  SlidersHorizontal,
  ArrowUpDown,
  X,
  Pause,
  Play,
  Layers,
  Smartphone,
  BatteryCharging,
  Cpu,
  CheckCircle2,
  Clock,
  AlertTriangle,
  HelpCircle,
  RotateCcw,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { api } from '@/services/api';
import { formatNPR } from '@/lib/format';
import { useDebounce } from '@/hooks/useDebounce';
import { useRealtimeSync } from '@/services/realtime';
import Navbar from '@/components/Navbar';
import Footer from '@/components/Footer';
import { PageSeo } from '@/components/Seo';
import { STATIC_PAGES_SEO, getShopStorefrontJsonLd, resolveAbsoluteSeoImageUrl } from '@/lib/seo';
import {
  ShopPublicStorefrontSkeleton,
  ShopProductGridSkeleton,
  ShopSearchResultsSkeleton,
} from '@/components/shop/ShopSkeletons';
import { ShopWhatsAppButton } from '@/components/shop/ShopWhatsAppButton';
import { getLocalWebpSource, optimizeImageUrl } from '@/lib/imageOptimization';
import { cn } from '@/lib/utils';
import {
  MTS_SHOP_WHATSAPP_NUMBER,
  sanitizeShopCtaUrl,
  getPublicShopProductEffectivePrice,
  hasAnyPublicPricedProducts,
  resolveShopProductAvailability,
  type ShopBannerRecord,
  type ShopCategoryRecord,
  type ShopHomepageSectionConfig,
  type ShopProductRecord,
  type ShopPublicCatalogResponse,
  type ShopPublicConfigResponse,
  type ShopWhatsappSettingsConfig,
} from '@/types/shop';

const DEFAULT_HERO_BANNER: ShopBannerRecord = {
  id: 'default-shop-hero',
  title: 'Genuine Smartphone Parts & Lab Hardware',
  subtitle: 'MTS LAB · NEW ROAD, KATHMANDU',
  promotionalDescription:
    'Displays, high-capacity batteries, flex assemblies, and precision repair instruments inspected for reliable fitment.',
  desktopImageUrl: '/assets/images/shop-hero-showcase.jpg',
  mobileImageUrl: '/assets/images/shop-hero-showcase.jpg',
  ctaText: 'Browse Products',
  ctaUrl: '#shop-catalog-section',
  placement: 'SHOP_HERO',
  displayOrder: 0,
  status: 'ACTIVE',
  createdAt: '',
  updatedAt: '',
};

const HERO_AUTO_ROTATE_MS = 6500;

const AVAILABILITY_LABELS: Record<string, string> = {
  IN_STOCK: 'In Stock',
  LIMITED_STOCK: 'Limited Stock',
  ON_ORDER: 'Available on Order',
  ENQUIRE: 'Enquire for Availability',
  OUT_OF_STOCK: 'Out of Stock',
};

function getDepartmentIcon(categoryName: string) {
  const lower = categoryName.toLowerCase();
  if (lower.includes('display') || lower.includes('screen') || lower.includes('oled') || lower.includes('lcd')) {
    return Smartphone;
  }
  if (lower.includes('battery') || lower.includes('power') || lower.includes('cell')) {
    return BatteryCharging;
  }
  if (lower.includes('tool') || lower.includes('solder') || lower.includes('equipment') || lower.includes('station')) {
    return Wrench;
  }
  if (lower.includes('flex') || lower.includes('ic') || lower.includes('board') || lower.includes('chip') || lower.includes('part')) {
    return Cpu;
  }
  return Package;
}

function AvailabilityStatusLabel({ product }: { product: ShopProductRecord }) {
  const resolved = resolveShopProductAvailability(product);

  const toneClasses = {
    emerald: 'text-emerald-700 dark:text-emerald-400',
    amber: 'text-amber-700 dark:text-amber-400',
    sky: 'text-sky-700 dark:text-sky-400',
    cyan: 'text-cyan-700 dark:text-[#56ccf2]',
    rose: 'text-rose-700 dark:text-rose-400',
  }[resolved.tone];

  const Icon =
    resolved.status === 'IN_STOCK'
      ? CheckCircle2
      : resolved.status === 'LIMITED_STOCK' || resolved.status === 'OUT_OF_STOCK'
      ? AlertTriangle
      : resolved.status === 'ON_ORDER'
      ? Clock
      : HelpCircle;

  return (
    <span className={cn('inline-flex items-center gap-1.5 text-[11px] font-bold shrink-0', toneClasses)}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{resolved.label}</span>
    </span>
  );
}

function ProductImageWithFallback({
  src,
  alt,
  className,
}: {
  src?: string | null;
  alt: string;
  className?: string;
}) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [src]);

  if (!src || errored) {
    return (
      <div
        className={cn(
          'w-full h-full flex flex-col items-center justify-center rounded-xl bg-slate-100/90 dark:bg-slate-950 text-slate-500 dark:text-slate-400 p-4 text-center',
          className
        )}
      >
        <Package className="w-10 h-10 opacity-45" aria-hidden="true" />
        <span className="text-[11px] font-semibold mt-2 text-slate-500 dark:text-slate-400 line-clamp-1">
          Image unavailable
        </span>
      </div>
    );
  }

  const webpSrc = getLocalWebpSource(src);
  const optimizedSrc = optimizeImageUrl(src, { width: 640 });

  return (
    <picture className="w-full h-full flex items-center justify-center">
      {webpSrc && <source srcSet={webpSrc} type="image/webp" />}
      <img
        src={optimizedSrc}
        alt={alt}
        width={640}
        height={480}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setErrored(true)}
        className={cn('w-full h-full object-contain', className)}
      />
    </picture>
  );
}

function BannerPictureWithFallback({
  desktopUrl,
  mobileUrl,
  alt,
  eager = false,
  className,
}: {
  desktopUrl?: string | null;
  mobileUrl?: string | null;
  alt: string;
  eager?: boolean;
  className?: string;
}) {
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setErrored(false);
  }, [desktopUrl, mobileUrl]);

  if (!desktopUrl || errored) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-[#1b1d1f] dark:bg-[#0d1118] text-slate-300 dark:text-slate-400 p-6 text-center">
        <Package className="w-10 h-10 opacity-45" aria-hidden="true" />
        <span className="text-xs font-semibold mt-2 max-w-[220px] line-clamp-2">{alt}</span>
      </div>
    );
  }

  const desktopWebp = getLocalWebpSource(desktopUrl);
  const mobileWebp = getLocalWebpSource(mobileUrl);
  const optimizedDesktop = optimizeImageUrl(desktopUrl, { width: 1600 });
  const optimizedMobile = mobileUrl ? optimizeImageUrl(mobileUrl, { width: 900 }) : undefined;

  return (
    <picture className="w-full h-full block">
      {mobileWebp && <source media="(max-width: 767px)" srcSet={mobileWebp} type="image/webp" />}
      {optimizedMobile && <source media="(max-width: 767px)" srcSet={optimizedMobile} />}
      {desktopWebp && <source srcSet={desktopWebp} type="image/webp" />}
      <img
        src={optimizedDesktop}
        alt={alt}
        width={1376}
        height={768}
        loading={eager ? 'eager' : 'lazy'}
        decoding="async"
        fetchPriority={eager ? 'high' : 'auto'}
        referrerPolicy="no-referrer"
        onError={() => setErrored(true)}
        className={cn('w-full h-full object-cover', className)}
      />
    </picture>
  );
}

function ProductCard({
  product,
  whatsappConfig,
}: {
  product: ShopProductRecord;
  whatsappConfig?: Partial<ShopWhatsappSettingsConfig> | null;
}) {
  const metaParts = [product.brand, product.category].filter(Boolean);
  const metaText = metaParts.join(' · ') || 'MTS Lab';
  const effectivePrice = getPublicShopProductEffectivePrice(product);
  const compatText =
    product.specifications?.deviceCompatibility ||
    product.model ||
    (product.sku ? `Part / SKU: ${product.sku}` : null);

  return (
    <article className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs hover:shadow-md hover:-translate-y-0.5 hover:border-cyan-500/60 dark:hover:border-[#38bdf8]/50 transition-all duration-200 flex flex-col min-w-0">
      <Link
        to={`/shop/${product.slug}`}
        className="relative aspect-[4/3] bg-slate-50 dark:bg-slate-950 border-b border-slate-100 dark:border-slate-800/80 p-4 overflow-hidden flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]"
      >
        <ProductImageWithFallback
          src={product.imageUrl}
          alt={product.galleryImages?.[0]?.altText || product.name}
          className="transition-transform duration-300 group-hover:scale-[1.03]"
        />
        {product.isFeatured && (
          <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-white/95 dark:bg-slate-900/95 text-cyan-800 dark:text-[#56ccf2] border border-slate-200 dark:border-slate-700 text-[10px] font-extrabold uppercase tracking-wider shadow-2xs">
            Featured
          </span>
        )}
      </Link>

      <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4 min-w-0">
        <div className="space-y-1.5 min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-cyan-700 dark:text-[#56ccf2] truncate">
            {metaText}
          </p>
          <Link
            to={`/shop/${product.slug}`}
            className="block focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8] rounded"
          >
            <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white group-hover:text-cyan-700 dark:group-hover:text-[#56ccf2] transition-colors line-clamp-2 leading-snug">
              {product.name}
            </h3>
          </Link>
          {product.shortDescription ? (
            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
              {product.shortDescription}
            </p>
          ) : product.fullDescription ? (
            <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
              {product.fullDescription}
            </p>
          ) : null}

          {compatText && (
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate pt-0.5">
              {compatText}
            </p>
          )}
        </div>

        <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="min-w-0">
              {product.showPublicPrice && effectivePrice !== null ? (
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-base sm:text-lg font-black text-slate-900 dark:text-white tabular-nums">
                    {formatNPR(effectivePrice)}
                  </span>
                  {product.discountPrice && product.discountPrice < product.price && (
                    <span className="text-xs text-slate-400 dark:text-slate-500 line-through tabular-nums">
                      {formatNPR(product.price)}
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-sm font-extrabold text-cyan-700 dark:text-[#56ccf2]">
                  {product.priceLabel || 'Enquire for Price'}
                </span>
              )}
            </div>

            <AvailabilityStatusLabel product={product} />
          </div>

          <div className="flex flex-col min-[380px]:flex-row items-stretch min-[380px]:items-center gap-2">
            <ShopWhatsAppButton
              product={product}
              source="PRODUCT_CARD"
              label={whatsappConfig?.ctaButtonLabel || 'Enquire on WhatsApp'}
              whatsappConfig={whatsappConfig}
              size="sm"
              className="flex-1 min-w-0 min-h-[44px] sm:min-h-[38px]"
            />
            <Link
              to={`/shop/${product.slug}`}
              className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]"
            >
              View Details
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}

const DEFAULT_SECTIONS: ShopHomepageSectionConfig[] = [
  { key: 'HERO_BANNER', title: 'Featured Hero Showcase', subtitle: '', enabled: true, displayOrder: 1 },
  { key: 'CATEGORIES_STRIP', title: 'Product Categories', subtitle: '', enabled: true, displayOrder: 2 },
  { key: 'CATALOG_GRID', title: 'Product Catalog', subtitle: '', enabled: true, displayOrder: 3 },
  { key: 'FEATURED_PRODUCTS', title: 'Featured Hardware', subtitle: '', enabled: true, displayOrder: 4 },
  { key: 'PROMO_BANNER', title: 'Workshop Promotional Strip', subtitle: '', enabled: true, displayOrder: 5 },
  { key: 'LAB_GUARANTEE', title: 'MTS Lab Kathmandu Verification', subtitle: '', enabled: true, displayOrder: 6 },
];

export default function Shop() {
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchSectionRef = useRef<HTMLElement | null>(null);
  const pendingFocusSearchRef = useRef(searchParams.get('focus') === 'search');
  const highlightTimerRef = useRef<number | null>(null);
  const focusTimerRef = useRef<number | null>(null);
  const catalogAbortRef = useRef<AbortController | null>(null);
  const catalogRequestSeqRef = useRef(0);
  const hasLoadedCatalogOnceRef = useRef(false);
  const lastRealtimeSyncAtRef = useRef(0);
  const heroTouchStartXRef = useRef<number | null>(null);
  const [searchHighlighted, setSearchHighlighted] = useState(false);

  const initialQuery = searchParams.get('search') || '';
  const [catalog, setCatalog] = useState<ShopPublicCatalogResponse | null>(null);
  const [shopConfig, setShopConfig] = useState<ShopPublicConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchingGrid, setFetchingGrid] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState(initialQuery);
  const debouncedSearch = useDebounce(searchInput, 280);
  const [committedSearch, setCommittedSearch] = useState(initialQuery.trim());

  const [activeCategory, setActiveCategory] = useState(searchParams.get('category') || 'All');
  const [activeBrand, setActiveBrand] = useState(searchParams.get('brand') || 'All');
  const [activeModel, setActiveModel] = useState(searchParams.get('model') || 'All');
  const [activeAvailability, setActiveAvailability] = useState(searchParams.get('availability') || 'ALL');
  const [minPriceInput, setMinPriceInput] = useState(searchParams.get('minPrice') || '');
  const [maxPriceInput, setMaxPriceInput] = useState(searchParams.get('maxPrice') || '');
  const debouncedMinPrice = useDebounce(minPriceInput, 350);
  const debouncedMaxPrice = useDebounce(maxPriceInput, 350);
  const [sortBy, setSortBy] = useState(searchParams.get('sort') || 'featured');
  const [page, setPage] = useState<number>(Math.max(1, Number(searchParams.get('page')) || 1));
  const [mobileFilterDrawerOpen, setMobileFilterDrawerOpen] = useState(false);

  // Hero Carousel accessibility & pause states
  const [heroIdx, setHeroIdx] = useState(0);
  const [heroManuallyPaused, setHeroManuallyPaused] = useState(false);
  const [heroHovered, setHeroHovered] = useState(false);
  const [heroFocused, setHeroFocused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  // Keep committedSearch synced after typing debounce stops
  useEffect(() => {
    const trimmed = debouncedSearch.trim();
    setCommittedSearch((prev) => (prev === trimmed ? prev : trimmed));
  }, [debouncedSearch]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReducedMotion(mq.matches);
    sync();
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', sync);
      return () => mq.removeEventListener('change', sync);
    }
    return undefined;
  }, []);

  const activateShopSearch = useCallback(() => {
    if (highlightTimerRef.current !== null) {
      window.clearTimeout(highlightTimerRef.current);
    }
    if (focusTimerRef.current !== null) {
      window.clearTimeout(focusTimerRef.current);
    }

    const sectionEl = searchSectionRef.current || document.getElementById('shop-search-section');
    if (sectionEl) {
      const navEl = document.querySelector('nav');
      const navHeight = navEl ? Math.ceil(navEl.getBoundingClientRect().height) : 80;
      const rect = sectionEl.getBoundingClientRect();
      const targetTop = Math.max(0, rect.top + window.scrollY - navHeight - 16);
      window.scrollTo({
        top: targetTop,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      });
    }

    setSearchHighlighted(true);
    highlightTimerRef.current = window.setTimeout(() => {
      setSearchHighlighted(false);
      highlightTimerRef.current = null;
    }, 2000);

    const isCoarseTouch =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(hover: none) and (pointer: coarse)').matches;

    if (!isCoarseTouch) {
      focusTimerRef.current = window.setTimeout(
        () => {
          searchInputRef.current?.focus({ preventScroll: true });
          focusTimerRef.current = null;
        },
        prefersReducedMotion ? 30 : 340
      );
    }
  }, [prefersReducedMotion]);

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current !== null) {
        window.clearTimeout(highlightTimerRef.current);
      }
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (searchParams.get('focus') === 'search') {
      pendingFocusSearchRef.current = true;
    }
  }, [searchParams]);

  useEffect(() => {
    if (!loading && catalog !== null && pendingFocusSearchRef.current) {
      pendingFocusSearchRef.current = false;
      const timer = window.setTimeout(() => {
        activateShopSearch();
      }, 60);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [loading, catalog, activateShopSearch]);

  const scrollToCatalog = useCallback(() => {
    const el = document.getElementById('shop-catalog-section');
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  }, [prefersReducedMotion]);

  // Smoothly scroll to and activate integrated Shop search when global Navbar Search icon is clicked on /shop
  useEffect(() => {
    const onFocusShopSearch = () => {
      if (loading && !catalog) {
        pendingFocusSearchRef.current = true;
        return;
      }
      activateShopSearch();
    };
    window.addEventListener('mts-shop-focus-search', onFocusShopSearch);
    return () => window.removeEventListener('mts-shop-focus-search', onFocusShopSearch);
  }, [loading, catalog, activateShopSearch]);

  const fetchShopConfig = useCallback(async () => {
    try {
      const cfg = await api.get<ShopPublicConfigResponse>('/public/shop/config');
      setShopConfig(cfg);
    } catch {
      // Non-blocking fallback to baseline storefront defaults
    }
  }, []);

  const fetchCatalog = useCallback(
    async (isInitial = false, searchOverride?: string) => {
      if (catalogAbortRef.current) {
        catalogAbortRef.current.abort();
      }
      const controller = new AbortController();
      catalogAbortRef.current = controller;
      const seqId = ++catalogRequestSeqRef.current;

      if (isInitial) setLoading(true);
      else setFetchingGrid(true);
      setCatalogError(null);

      try {
        const effectiveSearch = (searchOverride !== undefined ? searchOverride : committedSearch).trim();
        const params = new URLSearchParams();
        if (effectiveSearch) params.set('search', effectiveSearch);
        if (activeCategory && activeCategory !== 'All') params.set('category', activeCategory);
        if (activeBrand && activeBrand !== 'All') params.set('brand', activeBrand);
        if (activeModel && activeModel !== 'All') params.set('model', activeModel);
        if (activeAvailability && activeAvailability !== 'ALL') params.set('availability', activeAvailability);
        if (debouncedMinPrice.trim() && Number(debouncedMinPrice) > 0) {
          params.set('minPrice', String(Math.floor(Number(debouncedMinPrice))));
        }
        if (debouncedMaxPrice.trim() && Number(debouncedMaxPrice) > 0) {
          params.set('maxPrice', String(Math.floor(Number(debouncedMaxPrice))));
        }
        if (sortBy) params.set('sort', sortBy);
        params.set('page', String(page));

        const data = await api.get<ShopPublicCatalogResponse>(
          `/public/shop/catalog?${params.toString()}`,
          { signal: controller.signal }
        );
        if (seqId !== catalogRequestSeqRef.current) return;
        hasLoadedCatalogOnceRef.current = true;
        setCatalog(data);
        setCatalogError(null);
      } catch (err: any) {
        if (err?.name === 'AbortError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        if (seqId !== catalogRequestSeqRef.current) return;
        setCatalogError(err?.message || 'Unable to load product catalog right now. Please try again.');
      } finally {
        if (seqId === catalogRequestSeqRef.current) {
          setLoading(false);
          setFetchingGrid(false);
        }
      }
    },
    [
      committedSearch,
      activeCategory,
      activeBrand,
      activeModel,
      activeAvailability,
      debouncedMinPrice,
      debouncedMaxPrice,
      sortBy,
      page,
    ]
  );

  useEffect(() => {
    fetchShopConfig();
  }, [fetchShopConfig]);

  useEffect(() => {
    fetchCatalog(!hasLoadedCatalogOnceRef.current);
  }, [fetchCatalog]);

  useEffect(() => {
    return () => {
      if (catalogAbortRef.current) {
        catalogAbortRef.current.abort();
      }
    };
  }, []);

  useRealtimeSync(['product', 'shopcategory', 'shopbanner', 'shopsettings'], () => {
    const now = Date.now();
    if (now - lastRealtimeSyncAtRef.current < 800) return;
    lastRealtimeSyncAtRef.current = now;
    fetchShopConfig();
    fetchCatalog(false);
  });

  // Sync filter query params cleanly
  useEffect(() => {
    const next = new URLSearchParams();
    if (committedSearch.trim()) next.set('search', committedSearch.trim());
    if (activeCategory !== 'All') next.set('category', activeCategory);
    if (activeBrand !== 'All') next.set('brand', activeBrand);
    if (activeModel !== 'All') next.set('model', activeModel);
    if (activeAvailability !== 'ALL') next.set('availability', activeAvailability);
    if (debouncedMinPrice.trim() && Number(debouncedMinPrice) > 0) {
      next.set('minPrice', String(Math.floor(Number(debouncedMinPrice))));
    }
    if (debouncedMaxPrice.trim() && Number(debouncedMaxPrice) > 0) {
      next.set('maxPrice', String(Math.floor(Number(debouncedMaxPrice))));
    }
    if (sortBy !== 'featured') next.set('sort', sortBy);
    if (page > 1) next.set('page', String(page));
    setSearchParams(next, { replace: true });
  }, [
    committedSearch,
    activeCategory,
    activeBrand,
    activeModel,
    activeAvailability,
    debouncedMinPrice,
    debouncedMaxPrice,
    sortBy,
    page,
    setSearchParams,
  ]);

  const heroBanners = useMemo(() => {
    const dynamic = catalog?.banners?.hero || [];
    return dynamic.length > 0 ? dynamic : [DEFAULT_HERO_BANNER];
  }, [catalog?.banners?.hero]);

  useEffect(() => {
    if (heroIdx >= heroBanners.length) {
      setHeroIdx(0);
    }
  }, [heroBanners.length, heroIdx]);

  const isCarouselPaused =
    heroManuallyPaused || heroHovered || heroFocused || prefersReducedMotion;

  useEffect(() => {
    if (isCarouselPaused || heroBanners.length <= 1) return;
    const timer = window.setTimeout(() => {
      setHeroIdx((prev) => (prev + 1) % heroBanners.length);
    }, HERO_AUTO_ROTATE_MS);
    return () => window.clearTimeout(timer);
  }, [isCarouselPaused, heroBanners.length, heroIdx]);

  const activeHero = heroBanners[heroIdx] || DEFAULT_HERO_BANNER;

  const promoBanner = useMemo(() => {
    const catBanners = catalog?.banners?.categoryPromo || [];
    const shopPromos = catalog?.banners?.promo || [];
    if (activeCategory !== 'All') {
      const matchedCat = catalog?.categories?.find(
        (c) => c.slug === activeCategory || c.name.toLowerCase() === activeCategory.toLowerCase()
      );
      if (matchedCat) {
        const specific = catBanners.find((b) => b.categoryId === matchedCat.id);
        if (specific) return specific;
      }
    }
    return shopPromos[0] || catBanners[0] || null;
  }, [catalog?.banners, catalog?.categories, activeCategory]);

  const showPriceSortOptions = useMemo(() => {
    if (typeof catalog?.hasPublicPricedProducts === 'boolean') {
      return catalog.hasPublicPricedProducts;
    }
    return hasAnyPublicPricedProducts([
      ...(catalog?.products || []),
      ...(catalog?.featuredProducts || []),
    ]);
  }, [catalog?.hasPublicPricedProducts, catalog?.products, catalog?.featuredProducts]);

  useEffect(() => {
    if (!showPriceSortOptions && (sortBy === 'price_asc' || sortBy === 'price_desc')) {
      setSortBy('featured');
    }
  }, [showPriceSortOptions, sortBy]);

  const availableModels = useMemo(() => catalog?.availableModels || [], [catalog?.availableModels]);

  const handleSelectCategory = (slugOrAll: string, shouldScroll = true) => {
    setActiveCategory(slugOrAll);
    setPage(1);
    if (shouldScroll) {
      scrollToCatalog();
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextSearch = searchInput.trim();
    const needsManualTrigger = nextSearch === committedSearch && page === 1;
    setCommittedSearch(nextSearch);
    setPage(1);
    if (needsManualTrigger) {
      fetchCatalog(false, nextSearch);
    }
    scrollToCatalog();
  };

  const handleClearSearch = () => {
    setSearchInput('');
    setCommittedSearch('');
    setPage(1);
    searchInputRef.current?.focus();
  };

  const handleHeroKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (heroBanners.length <= 1) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setHeroIdx((p) => (p === 0 ? heroBanners.length - 1 : p - 1));
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      setHeroIdx((p) => (p + 1) % heroBanners.length);
    }
  };

  const handleHeroTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (heroBanners.length <= 1) return;
    heroTouchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleHeroTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (heroBanners.length <= 1 || heroTouchStartXRef.current === null) return;
    const endX = e.changedTouches[0]?.clientX;
    if (typeof endX !== 'number') {
      heroTouchStartXRef.current = null;
      return;
    }
    const deltaX = endX - heroTouchStartXRef.current;
    heroTouchStartXRef.current = null;
    if (Math.abs(deltaX) < 40) return;
    if (deltaX > 0) {
      setHeroIdx((p) => (p === 0 ? heroBanners.length - 1 : p - 1));
    } else {
      setHeroIdx((p) => (p + 1) % heroBanners.length);
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setCommittedSearch('');
    setActiveCategory('All');
    setActiveBrand('All');
    setActiveModel('All');
    setActiveAvailability('ALL');
    setMinPriceInput('');
    setMaxPriceInput('');
    setSortBy('featured');
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(committedSearch.trim() || searchInput.trim()) ||
    activeCategory !== 'All' ||
    activeBrand !== 'All' ||
    activeModel !== 'All' ||
    activeAvailability !== 'ALL' ||
    Boolean(minPriceInput.trim()) ||
    Boolean(maxPriceInput.trim()) ||
    sortBy !== 'featured';

  const activeToolbarFilterCount =
    (activeCategory !== 'All' ? 1 : 0) +
    (activeBrand !== 'All' ? 1 : 0) +
    (activeModel !== 'All' ? 1 : 0) +
    (activeAvailability !== 'ALL' ? 1 : 0) +
    (minPriceInput.trim() || maxPriceInput.trim() ? 1 : 0);

  const shopSeo = STATIC_PAGES_SEO['/shop'];
  const configuredSeo = shopConfig?.seo;
  const resolvedSeoTitle = configuredSeo?.shopSeoTitle || shopSeo?.title;
  const resolvedSeoDesc = configuredSeo?.metaDescription || shopSeo?.description;
  const resolvedSeoCanonical = configuredSeo?.canonicalUrl || shopSeo?.canonical;

  const whatsappNum =
    String(shopConfig?.whatsapp?.whatsappNumber || MTS_SHOP_WHATSAPP_NUMBER).replace(/[^\d]/g, '') ||
    MTS_SHOP_WHATSAPP_NUMBER;

  const sectionEnabled = useMemo(() => {
    const raw = shopConfig?.homepageSections?.length ? shopConfig.homepageSections : DEFAULT_SECTIONS;
    const map = new Map<string, ShopHomepageSectionConfig>();
    for (const s of raw) {
      map.set(s.key, s);
    }
    return {
      hero: map.get('HERO_BANNER')?.enabled !== false,
      categories: map.get('CATEGORIES_STRIP')?.enabled !== false,
      catalog: map.get('CATALOG_GRID')?.enabled !== false,
      featured: map.get('FEATURED_PRODUCTS')?.enabled !== false,
      promo: map.get('PROMO_BANNER')?.enabled !== false,
      guarantee: map.get('LAB_GUARANTEE')?.enabled !== false,
    };
  }, [shopConfig?.homepageSections]);

  const totalPublishedCount = useMemo(() => {
    if (typeof catalog?.totalPublishedCount === 'number') {
      return catalog.totalPublishedCount;
    }
    return catalog?.pagination?.total || 0;
  }, [catalog?.totalPublishedCount, catalog?.pagination?.total]);

  const shownCount = catalog?.products?.length || 0;
  const matchedCount = catalog?.pagination?.total ?? shownCount;

  const activeDepartmentTitle = useMemo(() => {
    if (activeCategory === 'All') return null;
    const matched = catalog?.categories?.find(
      (c) => c.slug === activeCategory || c.name.toLowerCase() === activeCategory.toLowerCase()
    );
    return matched?.name || activeCategory;
  }, [activeCategory, catalog?.categories]);

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onClear: () => void }> = [];
    if (activeCategory !== 'All') {
      chips.push({
        key: 'category',
        label: `Category: ${activeDepartmentTitle || activeCategory}`,
        onClear: () => {
          setActiveCategory('All');
          setPage(1);
        },
      });
    }
    if (committedSearch.trim()) {
      chips.push({
        key: 'search',
        label: `Search: "${committedSearch.trim()}"`,
        onClear: () => {
          setSearchInput('');
          setCommittedSearch('');
          setPage(1);
        },
      });
    }
    if (activeBrand !== 'All') {
      chips.push({
        key: 'brand',
        label: `Brand: ${activeBrand}`,
        onClear: () => {
          setActiveBrand('All');
          setPage(1);
        },
      });
    }
    if (activeModel !== 'All') {
      chips.push({
        key: 'model',
        label: `Model: ${activeModel}`,
        onClear: () => {
          setActiveModel('All');
          setPage(1);
        },
      });
    }
    if (activeAvailability !== 'ALL') {
      chips.push({
        key: 'availability',
        label: `Stock: ${AVAILABILITY_LABELS[activeAvailability] || activeAvailability}`,
        onClear: () => {
          setActiveAvailability('ALL');
          setPage(1);
        },
      });
    }
    if (debouncedMinPrice.trim() || debouncedMaxPrice.trim()) {
      const minStr = debouncedMinPrice.trim() ? `NPR ${debouncedMinPrice.trim()}` : 'Any';
      const maxStr = debouncedMaxPrice.trim() ? `NPR ${debouncedMaxPrice.trim()}` : 'Any';
      chips.push({
        key: 'price',
        label: `Price: ${minStr} – ${maxStr}`,
        onClear: () => {
          setMinPriceInput('');
          setMaxPriceInput('');
          setPage(1);
        },
      });
    }
    return chips;
  }, [
    activeCategory,
    activeDepartmentTitle,
    committedSearch,
    activeBrand,
    activeModel,
    activeAvailability,
    debouncedMinPrice,
    debouncedMaxPrice,
  ]);

  const paginationPages = useMemo(() => {
    const totalPages = catalog?.pagination?.totalPages || 1;
    const current = catalog?.pagination?.page || page;
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const pages: Array<number | 'ellipsis'> = [1];
    if (current > 3) pages.push('ellipsis');
    const start = Math.max(2, current - 1);
    const end = Math.min(totalPages - 1, current + 1);
    for (let i = start; i <= end; i++) pages.push(i);
    if (current < totalPages - 2) pages.push('ellipsis');
    pages.push(totalPages);
    return pages;
  }, [catalog?.pagination?.totalPages, catalog?.pagination?.page, page]);

  const handlePageChange = (nextPage: number) => {
    setPage(nextPage);
    scrollToCatalog();
  };

  const renderBannerAction = (banner: ShopBannerRecord) => {
    const safeUrl = sanitizeShopCtaUrl(banner.ctaUrl);
    const label = banner.ctaText?.trim() || 'Explore Products';
    if (!safeUrl && !banner.ctaUrl?.startsWith('#')) return null;

    const btnClass =
      'inline-flex items-center justify-center gap-2 min-h-[44px] px-5 sm:px-6 rounded-xl bg-white hover:bg-slate-100 dark:bg-[#56ccf2] dark:hover:bg-[#38bdf8] text-slate-950 dark:text-[#081018] font-bold text-sm transition-colors shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]';

    if (banner.ctaUrl?.startsWith('#') || safeUrl === '/shop') {
      return (
        <a
          href="#shop-catalog-section"
          onClick={(e) => {
            e.preventDefault();
            scrollToCatalog();
          }}
          className={btnClass}
        >
          <span>{label}</span>
          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </a>
      );
    }

    if (safeUrl && safeUrl.startsWith('/')) {
      return (
        <Link to={safeUrl} className={btnClass}>
          <span>{label}</span>
          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </Link>
      );
    }

    if (safeUrl) {
      return (
        <a href={safeUrl} target="_blank" rel="noopener noreferrer" className={btnClass}>
          <span>{label}</span>
          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </a>
      );
    }

    return null;
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col overflow-x-clip">
      <PageSeo
        title={resolvedSeoTitle}
        description={resolvedSeoDesc}
        canonical={resolvedSeoCanonical}
        ogTitle={configuredSeo?.ogTitle || resolvedSeoTitle}
        ogDescription={configuredSeo?.ogDescription || resolvedSeoDesc}
        ogImage={resolveAbsoluteSeoImageUrl(configuredSeo?.ogImageUrl)}
        twitterCard={configuredSeo?.twitterCardType || 'summary_large_image'}
        noindex={configuredSeo ? !configuredSeo.allowIndexing : false}
        nofollow={configuredSeo ? !configuredSeo.allowFollowing : false}
        jsonLd={getShopStorefrontJsonLd({
          title: resolvedSeoTitle,
          description: resolvedSeoDesc,
          canonicalUrl: resolvedSeoCanonical,
        })}
      />
      <Navbar />

      {loading && !catalog ? (
        <main className="flex-1">
          <ShopPublicStorefrontSkeleton />
        </main>
      ) : (
        <main className="flex-1">
          {/* 1. PROMOTIONAL BANNER — First section immediately below the website header */}
          {sectionEnabled.hero && (
            <section
              aria-label="Shop Promotional Banner"
              className="pt-[72px] sm:pt-[80px] lg:pt-[88px] pb-4 sm:pb-6"
            >
              <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8">
                <div
                  tabIndex={heroBanners.length > 1 ? 0 : undefined}
                  onKeyDown={handleHeroKeyDown}
                  onTouchStart={handleHeroTouchStart}
                  onTouchEnd={handleHeroTouchEnd}
                  onMouseEnter={() => setHeroHovered(true)}
                  onMouseLeave={() => setHeroHovered(false)}
                  onFocusCapture={() => setHeroFocused(true)}
                  onBlurCapture={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                      setHeroFocused(false);
                    }
                  }}
                  className="relative rounded-2xl sm:rounded-3xl overflow-hidden border border-slate-200/90 dark:border-slate-800 bg-slate-100 dark:bg-[#0d1118] shadow-xs dark:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]"
                >
                  {/* Unified Art-Directed Composition */}
                  <div className="relative bg-[#1b1d1f] dark:bg-[#0d1118] lg:min-h-[390px] xl:min-h-[440px] 2xl:min-h-[480px] lg:flex lg:items-center">
                    {/* Mobile & Tablet (<1024px) Top Visual Frame with Clean Studio Blend */}
                    <div className="relative aspect-[4/3] sm:aspect-[16/10] md:aspect-[21/9] lg:hidden bg-[#1b1d1f] dark:bg-[#0d1118] overflow-hidden">
                      <BannerPictureWithFallback
                        desktopUrl={activeHero.desktopImageUrl}
                        mobileUrl={activeHero.mobileImageUrl}
                        alt={activeHero.title}
                        eager={heroIdx === 0}
                        className="object-center"
                      />
                      <div
                        className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#1b1d1f] via-[#1b1d1f]/65 to-transparent dark:from-[#0d1118] dark:via-[#0d1118]/75 pointer-events-none"
                        aria-hidden="true"
                      />
                    </div>

                    {/* Desktop (>=1024px) Full-Bleed Studio Composition */}
                    <div className="hidden lg:block absolute inset-0 bg-[#1b1d1f] dark:bg-[#0d1118]" aria-hidden="true">
                      <BannerPictureWithFallback
                        desktopUrl={activeHero.desktopImageUrl}
                        mobileUrl={activeHero.mobileImageUrl}
                        alt={activeHero.title}
                        eager={heroIdx === 0}
                        className="object-center"
                      />
                      {/* Light Mode: subtle charcoal scrim strictly behind left text zone (0-36%); zero wash on devices or right side */}
                      <div className="dark:hidden absolute inset-0 pointer-events-none bg-[linear-gradient(90deg,rgba(22,24,26,0.88)_0%,rgba(22,24,26,0.72)_22%,rgba(22,24,26,0.28)_33%,rgba(22,24,26,0)_42%)]" />
                      {/* Dark Mode: tight Obsidian scrim strictly behind left text zone (0-35%); zero veil over devices or right side */}
                      <div className="hidden dark:block absolute inset-0 pointer-events-none bg-[linear-gradient(90deg,rgba(11,15,23,0.9)_0%,rgba(11,15,23,0.72)_22%,rgba(11,15,23,0.26)_33%,rgba(11,15,23,0)_41%)]" />
                    </div>

                    {/* Banner Typography & CTA Inside Unified Design (kept clear of center-right product zone) */}
                    <div className="relative z-10 w-full px-4 pb-5 pt-2 sm:px-6 sm:pb-6 md:px-8 md:pb-7 lg:px-10 lg:py-10 xl:px-12 xl:py-12 lg:max-w-[335px] xl:max-w-[435px] 2xl:max-w-[485px] space-y-2.5 sm:space-y-3">
                      {activeHero.subtitle && (
                        <p className="text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.16em] text-cyan-300 dark:text-[#56ccf2]">
                          {activeHero.subtitle}
                        </p>
                      )}
                      <h1 className="text-xl sm:text-2xl lg:text-[26px] xl:text-[32px] font-black tracking-tight text-white leading-[1.14] text-balance">
                        {activeHero.title}
                      </h1>
                      {activeHero.promotionalDescription && (
                        <p className="text-xs sm:text-sm xl:text-[15px] text-slate-200 leading-relaxed">
                          {activeHero.promotionalDescription}
                        </p>
                      )}
                      <div className="pt-1.5 flex flex-wrap items-center gap-3">
                        {renderBannerAction(activeHero)}
                      </div>
                    </div>
                  </div>

                  {/* Clean Integrated Multi-Slide Controls */}
                  {heroBanners.length > 1 && (
                    <div className="relative z-20 px-4 sm:px-6 py-2.5 bg-slate-100/95 dark:bg-[#0b0f17]/95 border-t border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-3 flex-wrap">
                      <div className="flex items-center gap-2" role="tablist" aria-label="Promotional banners">
                        {heroBanners.map((b, idx) => (
                          <button
                            key={b.id}
                            type="button"
                            aria-label={`Show banner ${idx + 1}: ${b.title}`}
                            aria-current={idx === heroIdx ? 'true' : undefined}
                            onClick={() => setHeroIdx(idx)}
                            className={cn(
                              'h-2 rounded-full transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]',
                              idx === heroIdx
                                ? 'w-7 bg-slate-900 dark:bg-[#56ccf2]'
                                : 'w-2.5 bg-slate-300 dark:bg-slate-700 hover:bg-slate-400 dark:hover:bg-slate-500'
                            )}
                          />
                        ))}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span
                          className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 px-2 py-1 tabular-nums"
                          aria-live="polite"
                        >
                          {isCarouselPaused ? 'Paused' : 'Auto ON'} · {heroIdx + 1}/{heroBanners.length}
                        </span>
                        <button
                          type="button"
                          aria-label={heroManuallyPaused ? 'Resume banner rotation' : 'Pause banner rotation'}
                          aria-pressed={heroManuallyPaused}
                          onClick={() => setHeroManuallyPaused((p) => !p)}
                          className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]"
                        >
                          {heroManuallyPaused ? (
                            <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                        <button
                          type="button"
                          aria-label="Previous promotional banner"
                          onClick={() => setHeroIdx((p) => (p === 0 ? heroBanners.length - 1 : p - 1))}
                          className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]"
                        >
                          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Next promotional banner"
                          onClick={() => setHeroIdx((p) => (p + 1) % heroBanners.length)}
                          className="w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]"
                        >
                          <ChevronRight className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}

          {/* 2. PRODUCT SEARCH SECTION — Directly below the promotional banner */}
          <section
            id="shop-search-section"
            ref={searchSectionRef}
            aria-label="Product Search"
            className={cn(
              'bg-white/95 dark:bg-slate-900/80 border-y border-slate-200/80 dark:border-slate-800/80 py-4 sm:py-5 scroll-mt-24 sm:scroll-mt-28',
              !sectionEnabled.hero && 'pt-[84px] sm:pt-[96px]'
            )}
          >
            <div className="max-w-5xl mx-auto px-3 sm:px-6 lg:px-8 space-y-2">
              <form
                onSubmit={handleSearchSubmit}
                role="search"
                aria-label="Search shop catalog"
                className={cn(
                  'flex flex-col sm:flex-row items-stretch gap-2 p-2 rounded-2xl border bg-slate-50 dark:bg-slate-950 shadow-2xs transition-all duration-200',
                  searchHighlighted
                    ? 'border-cyan-600 dark:border-[#38bdf8] ring-2 ring-cyan-600/35 dark:ring-[#38bdf8]/45 shadow-sm'
                    : 'border-slate-200 dark:border-slate-800'
                )}
              >
                <div className="sm:w-44 md:w-48 shrink-0">
                  <label htmlFor="shop-top-category-select" className="sr-only">
                    Filter by category
                  </label>
                  <select
                    id="shop-top-category-select"
                    aria-label="Filter by category"
                    value={activeCategory}
                    onChange={(e) => handleSelectCategory(e.target.value, false)}
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#38bdf8]"
                  >
                    <option value="All">All Categories</option>
                    {(catalog?.categories || []).map((cat) => (
                      <option key={cat.id} value={cat.slug}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="relative flex-1 min-w-0 flex items-center">
                  <Search
                    className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <label htmlFor="shop-catalog-search-input" className="sr-only">
                    Search products, brands, models, or part numbers
                  </label>
                  <Input
                    ref={searchInputRef}
                    id="shop-catalog-search-input"
                    type="search"
                    value={searchInput}
                    onChange={(e) => {
                      if (searchHighlighted) setSearchHighlighted(false);
                      setSearchInput(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search products, brands, models, or part numbers..."
                    className="pl-10 pr-10 h-11 rounded-xl bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      aria-label="Clear search"
                      className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <Button
                  type="submit"
                  className="h-11 px-6 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-[#56ccf2] dark:hover:bg-[#38bdf8] text-white dark:text-[#081018] font-bold text-xs sm:text-sm gap-2 shrink-0 cursor-pointer"
                >
                  {fetchingGrid ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Search className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>Search</span>
                </Button>
              </form>

              {(fetchingGrid || committedSearch) && (
                <div className="flex items-center justify-between gap-2 px-1 text-xs text-slate-600 dark:text-slate-300" aria-live="polite">
                  <span>
                    {fetchingGrid
                      ? 'Searching catalog...'
                      : `${matchedCount} matching product${matchedCount === 1 ? '' : 's'} for "${committedSearch}"`}
                  </span>
                  {committedSearch && (
                    <button
                      type="button"
                      onClick={handleClearSearch}
                      className="font-bold text-cyan-700 dark:text-[#56ccf2] hover:underline cursor-pointer shrink-0"
                    >
                      Clear search
                    </button>
                  )}
                </div>
              )}
            </div>
          </section>

          {/* 3. PRODUCT CATEGORIES */}
          {sectionEnabled.categories && (
            <section
              aria-label="Product Categories"
              className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pt-8 sm:pt-10 space-y-4"
            >
              <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-3.5">
                <h2 className="text-lg sm:text-xl font-black tracking-tight text-slate-900 dark:text-white">
                  Product Categories
                </h2>
                <a
                  href="#shop-catalog-section"
                  onClick={(e) => {
                    e.preventDefault();
                    if (activeCategory !== 'All') {
                      handleSelectCategory('All', true);
                    } else {
                      scrollToCatalog();
                    }
                  }}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-cyan-700 dark:text-[#56ccf2] hover:underline shrink-0"
                >
                  <span>View All</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>

              {(catalog?.categories?.length || 0) > 0 ? (
                <div className="grid grid-flow-col auto-cols-[minmax(148px,45%)] sm:grid-flow-row sm:auto-cols-auto sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 overflow-x-auto sm:overflow-visible pb-2 sm:pb-0 snap-x snap-mandatory sm:snap-none gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => handleSelectCategory('All')}
                    aria-pressed={activeCategory === 'All'}
                    className={cn(
                      'snap-start rounded-2xl border p-3.5 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]',
                      activeCategory === 'All'
                        ? 'bg-cyan-50 dark:bg-slate-800 text-slate-900 dark:text-white border-cyan-600 dark:border-[#38bdf8] ring-1 ring-cyan-600/30 dark:ring-[#38bdf8]/40 shadow-2xs'
                        : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white hover:border-cyan-500/60 dark:hover:border-[#38bdf8]/50'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className={cn(
                          'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border',
                          activeCategory === 'All'
                            ? 'bg-white dark:bg-slate-900 border-cyan-500/40 dark:border-[#38bdf8]/40 text-cyan-700 dark:text-[#56ccf2]'
                            : 'bg-slate-100 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-cyan-700 dark:text-[#56ccf2]'
                        )}
                      >
                        <Layers className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <span
                        className={cn(
                          'text-xs font-extrabold tabular-nums',
                          activeCategory === 'All'
                            ? 'text-cyan-800 dark:text-[#56ccf2]'
                            : 'text-slate-500 dark:text-slate-400'
                        )}
                      >
                        {totalPublishedCount}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-extrabold truncate">All Products</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                        {totalPublishedCount} item{totalPublishedCount === 1 ? '' : 's'}
                      </p>
                    </div>
                  </button>

                  {(catalog?.categories || []).map((cat: ShopCategoryRecord) => {
                    const isSelected =
                      activeCategory === cat.slug ||
                      activeCategory.toLowerCase() === cat.name.toLowerCase();
                    const DeptIcon = getDepartmentIcon(cat.name);
                    const count = cat.productCount ?? 0;

                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => handleSelectCategory(isSelected ? 'All' : cat.slug)}
                        aria-pressed={isSelected}
                        className={cn(
                          'snap-start rounded-2xl border p-3.5 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]',
                          isSelected
                            ? 'bg-cyan-50 dark:bg-slate-800 text-slate-900 dark:text-white border-cyan-600 dark:border-[#38bdf8] ring-1 ring-cyan-600/30 dark:ring-[#38bdf8]/40 shadow-2xs'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white hover:border-cyan-500/60 dark:hover:border-[#38bdf8]/50'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div
                            className={cn(
                              'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border overflow-hidden',
                              isSelected
                                ? 'bg-white dark:bg-slate-900 border-cyan-500/40 dark:border-[#38bdf8]/40 text-cyan-700 dark:text-[#56ccf2]'
                                : 'bg-slate-100 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-cyan-700 dark:text-[#56ccf2]'
                            )}
                          >
                            {cat.imageUrl ? (
                              <img
                                src={cat.imageUrl}
                                alt={cat.name}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-contain p-1"
                              />
                            ) : (
                              <DeptIcon className="w-4 h-4" aria-hidden="true" />
                            )}
                          </div>
                          <span
                            className={cn(
                              'text-xs font-extrabold tabular-nums',
                              isSelected
                                ? 'text-cyan-800 dark:text-[#56ccf2]'
                                : 'text-slate-500 dark:text-slate-400'
                            )}
                          >
                            {count}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-extrabold truncate">{cat.name}</p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                            {count} item{count === 1 ? '' : 's'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectCategory('All')}
                    aria-pressed={activeCategory === 'All'}
                    className="inline-flex items-center gap-2.5 min-h-[42px] px-4 rounded-xl border border-cyan-600 dark:border-[#38bdf8] bg-cyan-50 dark:bg-slate-800 text-xs sm:text-sm font-bold text-slate-900 dark:text-white cursor-pointer"
                  >
                    <Layers className="w-4 h-4 text-cyan-700 dark:text-[#56ccf2]" aria-hidden="true" />
                    <span>All Products</span>
                    <span className="text-xs font-extrabold text-cyan-800 dark:text-[#56ccf2] tabular-nums">
                      {totalPublishedCount}
                    </span>
                  </button>
                </div>
              )}
            </section>
          )}

          {/* 4. PRODUCT FILTERS & SORTING + 5. PRODUCT SHOWCASE / GRID */}
          {sectionEnabled.catalog && (
            <section
              id="shop-catalog-section"
              aria-label="Product Filters and Showcase"
              className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6 scroll-mt-24"
            >
              {/* 4. Product Filters and Sorting Toolbar */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 shadow-2xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  {/* Mobile / Tablet Filter Drawer Trigger */}
                  <div className="flex items-center gap-2 lg:hidden">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setMobileFilterDrawerOpen(true)}
                      className="min-h-[44px] px-4 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-bold gap-2 cursor-pointer"
                    >
                      <SlidersHorizontal className="w-4 h-4 text-cyan-700 dark:text-[#56ccf2]" aria-hidden="true" />
                      <span>Filters</span>
                      {activeToolbarFilterCount > 0 && (
                        <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-md bg-cyan-700 dark:bg-[#56ccf2] text-white dark:text-[#081018] text-[11px] font-black tabular-nums">
                          {activeToolbarFilterCount}
                        </span>
                      )}
                    </Button>
                  </div>

                  {/* Desktop Inline Filters */}
                  <div className="hidden lg:flex flex-wrap items-center gap-2.5 flex-1">
                    <div className="flex items-center gap-1.5">
                      <SlidersHorizontal
                        className="w-3.5 h-3.5 text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                      <select
                        aria-label="Filter by brand"
                        value={activeBrand}
                        onChange={(e) => {
                          setActiveBrand(e.target.value);
                          setPage(1);
                        }}
                        className="h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-semibold text-slate-900 dark:text-slate-100"
                      >
                        <option value="All">All Brands</option>
                        {(catalog?.availableBrands || []).map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                    </div>

                    {availableModels.length > 1 && (
                      <select
                        aria-label="Filter by device model"
                        value={activeModel}
                        onChange={(e) => {
                          setActiveModel(e.target.value);
                          setPage(1);
                        }}
                        className="h-11 max-w-[190px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-semibold text-slate-900 dark:text-slate-100"
                      >
                        <option value="All">All Device Models</option>
                        {availableModels.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    )}

                    <select
                      aria-label="Filter by availability"
                      value={activeAvailability}
                      onChange={(e) => {
                        setActiveAvailability(e.target.value);
                        setPage(1);
                      }}
                      className="h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-semibold text-slate-900 dark:text-slate-100"
                    >
                      <option value="ALL">Any Availability</option>
                      <option value="IN_STOCK">In Stock</option>
                      <option value="LIMITED_STOCK">Limited Stock</option>
                      <option value="ON_ORDER">Available on Order</option>
                      <option value="ENQUIRE">Enquire for Availability</option>
                      <option value="OUT_OF_STOCK">Out of Stock</option>
                    </select>

                    {showPriceSortOptions && (
                      <div className="flex items-center gap-1.5" aria-label="Price range filter">
                        <Input
                          type="number"
                          min={0}
                          inputMode="numeric"
                          aria-label="Minimum price NPR"
                          placeholder="Min NPR"
                          value={minPriceInput}
                          onChange={(e) => {
                            setMinPriceInput(e.target.value);
                            setPage(1);
                          }}
                          className="w-24 h-11 rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-xs font-semibold tabular-nums"
                        />
                        <span className="text-xs text-slate-400" aria-hidden="true">
                          –
                        </span>
                        <Input
                          type="number"
                          min={0}
                          inputMode="numeric"
                          aria-label="Maximum price NPR"
                          placeholder="Max NPR"
                          value={maxPriceInput}
                          onChange={(e) => {
                            setMaxPriceInput(e.target.value);
                            setPage(1);
                          }}
                          className="w-24 h-11 rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-xs font-semibold tabular-nums"
                        />
                      </div>
                    )}
                  </div>

                  {/* Sort Selector (Mobile & Desktop) */}
                  <div className="flex items-center gap-2 flex-1 sm:flex-none justify-end min-w-0">
                    <ArrowUpDown
                      className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden sm:block"
                      aria-hidden="true"
                    />
                    <select
                      aria-label="Sort products"
                      value={sortBy}
                      onChange={(e) => {
                        setSortBy(e.target.value);
                        setPage(1);
                      }}
                      className="min-h-[44px] h-11 w-full sm:w-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-semibold text-slate-900 dark:text-slate-100"
                    >
                      <option value="featured">Featured First</option>
                      <option value="latest">Latest Arrivals</option>
                      <option value="name_asc">Name (A - Z)</option>
                      <option value="name_desc">Name (Z - A)</option>
                      {showPriceSortOptions && (
                        <>
                          <option value="price_asc">Price Low to High</option>
                          <option value="price_desc">Price High to Low</option>
                        </>
                      )}
                    </select>
                  </div>
                </div>

                {/* Active Filter Chips */}
                {activeFilterChips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 mr-1">
                      Active:
                    </span>
                    {activeFilterChips.map((chip) => (
                      <button
                        key={chip.key}
                        type="button"
                        onClick={chip.onClear}
                        className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer transition-colors"
                      >
                        <span>{chip.label}</span>
                        <X className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 5. Product Showcase Header & Result Count */}
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="space-y-1">
                  <h2 className="text-xl sm:text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                    {activeDepartmentTitle || 'Product Showcase'}
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 tabular-nums">
                    {matchedCount !== totalPublishedCount
                      ? `Showing ${shownCount} (${matchedCount} matching) of ${totalPublishedCount} products`
                      : `Showing ${shownCount} of ${totalPublishedCount} products`}
                  </p>
                </div>
                {hasActiveFilters && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={resetFilters}
                    className="rounded-xl min-h-[40px] sm:h-9 text-xs font-bold gap-1.5 self-start sm:self-auto cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    Reset Filters
                  </Button>
                )}
              </div>

              {/* Featured Strip (only on clean page 1 when configured & present) */}
              {sectionEnabled.featured &&
                !hasActiveFilters &&
                page === 1 &&
                (catalog?.featuredProducts?.length || 0) > 0 && (
                  <div className="space-y-4 pb-4 border-b border-slate-200 dark:border-slate-800">
                    <h3 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                      Featured Picks
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6">
                      {catalog!.featuredProducts.slice(0, 3).map((product) => (
                        <ProductCard
                          key={`featured-${product.id}`}
                          product={product}
                          whatsappConfig={shopConfig?.whatsapp}
                        />
                      ))}
                    </div>
                  </div>
                )}

              {/* Catalog Error Banner with Retry */}
              {catalogError && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/90 dark:bg-rose-950/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-0.5">
                      <h3 className="text-sm font-extrabold text-rose-900 dark:text-rose-200">
                        Unable to Load Catalog
                      </h3>
                      <p className="text-xs text-rose-800 dark:text-rose-300">
                        {catalogError}
                      </p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => fetchCatalog(false)}
                    className="min-h-[40px] rounded-xl border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-rose-800 dark:text-rose-200 text-xs font-bold gap-1.5 shrink-0 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    Retry
                  </Button>
                </div>
              )}

              {/* Catalog Results Grid */}
              {fetchingGrid ? (
                committedSearch.trim() ? (
                  <ShopSearchResultsSkeleton count={8} />
                ) : (
                  <ShopProductGridSkeleton count={8} />
                )
              ) : shownCount === 0 ? (
                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-14 sm:py-16 px-6 text-center space-y-4">
                  <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex items-center justify-center mx-auto text-slate-400">
                    <Package className="w-7 h-7" aria-hidden="true" />
                  </div>
                  <div className="space-y-1.5 max-w-md mx-auto">
                    <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                      {totalPublishedCount === 0 && !hasActiveFilters
                        ? 'Catalog Inventory Is Being Updated'
                        : 'No Matching Products Found'}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      {totalPublishedCount === 0 && !hasActiveFilters
                        ? 'Published products will appear here once added to inventory. You can enquire directly with our New Road team on WhatsApp.'
                        : 'Try clearing your search or adjusting filters, or enquire with our New Road team on WhatsApp for part sourcing.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    {hasActiveFilters && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={resetFilters}
                        className="rounded-xl min-h-[44px] sm:h-10 px-5 text-xs font-bold cursor-pointer"
                      >
                        Reset Filters
                      </Button>
                    )}
                    <a
                      href={`https://wa.me/${whatsappNum}?text=Namaste%20MTS%20Lab%2C%20I%20am%20looking%20for%20a%20specific%20part%20or%20hardware%20item.`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 min-h-[44px] sm:h-10 px-5 rounded-xl bg-[#16a34a] hover:bg-[#15803d] dark:bg-[#25d366] dark:hover:bg-[#1fb958] text-white dark:text-[#081018] text-xs font-bold"
                    >
                      Enquire on WhatsApp
                    </a>
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 sm:gap-6">
                    {catalog!.products.map((product) => (
                      <ProductCard
                        key={product.id}
                        product={product}
                        whatsappConfig={shopConfig?.whatsapp}
                      />
                    ))}
                  </div>

                  {/* Numbered Pagination */}
                  {(catalog?.pagination?.totalPages || 1) > 1 && (
                    <div className="pt-5 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800">
                      <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                        Page {catalog!.pagination.page} of {catalog!.pagination.totalPages} · {catalog!.pagination.total} items
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={page <= 1}
                          onClick={() => handlePageChange(Math.max(1, page - 1))}
                          className="rounded-xl min-h-[44px] sm:h-9 px-3 text-xs font-bold cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4 mr-1" aria-hidden="true" />
                          Previous
                        </Button>

                        {paginationPages.map((pItem, idx) =>
                          pItem === 'ellipsis' ? (
                            <span
                              key={`ellipsis-${idx}`}
                              className="px-2 text-xs font-bold text-slate-400"
                              aria-hidden="true"
                            >
                              …
                            </span>
                          ) : (
                            <button
                              key={`page-${pItem}`}
                              type="button"
                              aria-label={`Page ${pItem}`}
                              aria-current={pItem === catalog!.pagination.page ? 'page' : undefined}
                              onClick={() => handlePageChange(pItem)}
                              className={cn(
                                'min-w-[40px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] px-2.5 rounded-xl text-xs font-extrabold tabular-nums transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]',
                                pItem === catalog!.pagination.page
                                  ? 'bg-slate-900 dark:bg-[#56ccf2] text-white dark:text-[#081018]'
                                  : 'border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                              )}
                            >
                              {pItem}
                            </button>
                          )
                        )}

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={page >= catalog!.pagination.totalPages}
                          onClick={() => handlePageChange(page + 1)}
                          className="rounded-xl min-h-[44px] sm:h-9 px-3 text-xs font-bold cursor-pointer"
                        >
                          Next
                          <ChevronRight className="w-4 h-4 ml-1" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {/* 6. ADDITIONAL SHOP SECTIONS (Active Promo Banner if configured + Lab Guarantee) */}
          {sectionEnabled.promo && promoBanner && (
            <section
              aria-label="Category Promotional Campaign"
              className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 pb-10"
            >
              <div className="relative rounded-2xl sm:rounded-3xl overflow-hidden border border-slate-200/90 dark:border-slate-800 bg-slate-100 dark:bg-[#0d1118] shadow-xs">
                <div className="relative bg-[#1b1d1f] dark:bg-[#0d1118] lg:min-h-[250px] xl:min-h-[270px] lg:flex lg:items-center">
                  <div className="relative aspect-[16/9] md:aspect-[21/9] lg:hidden bg-[#1b1d1f] dark:bg-[#0d1118] overflow-hidden">
                    <BannerPictureWithFallback
                      desktopUrl={promoBanner.desktopImageUrl}
                      mobileUrl={promoBanner.mobileImageUrl}
                      alt={promoBanner.title}
                    />
                    <div
                      className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#1b1d1f] via-[#1b1d1f]/65 to-transparent dark:from-[#0d1118] dark:via-[#0d1118]/75 pointer-events-none"
                      aria-hidden="true"
                    />
                  </div>
                  <div className="hidden lg:block absolute inset-0 bg-[#1b1d1f] dark:bg-[#0d1118]" aria-hidden="true">
                    <BannerPictureWithFallback
                      desktopUrl={promoBanner.desktopImageUrl}
                      mobileUrl={promoBanner.mobileImageUrl}
                      alt={promoBanner.title}
                    />
                    <div className="dark:hidden absolute inset-0 pointer-events-none bg-[linear-gradient(90deg,rgba(22,24,26,0.88)_0%,rgba(22,24,26,0.72)_22%,rgba(22,24,26,0.28)_33%,rgba(22,24,26,0)_42%)]" />
                    <div className="hidden dark:block absolute inset-0 pointer-events-none bg-[linear-gradient(90deg,rgba(11,15,23,0.9)_0%,rgba(11,15,23,0.72)_22%,rgba(11,15,23,0.26)_33%,rgba(11,15,23,0)_41%)]" />
                  </div>
                  <div className="relative z-10 w-full px-4 pb-5 pt-2 sm:px-6 sm:pb-6 md:px-8 md:pb-7 lg:px-10 lg:py-8 xl:px-12 lg:max-w-[335px] xl:max-w-[435px] 2xl:max-w-[485px] space-y-2">
                    {promoBanner.subtitle && (
                      <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-cyan-300 dark:text-[#56ccf2]">
                        {promoBanner.subtitle}
                      </p>
                    )}
                    <h3 className="text-lg sm:text-xl md:text-2xl font-black text-white leading-tight">
                      {promoBanner.title}
                    </h3>
                    {promoBanner.promotionalDescription && (
                      <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                        {promoBanner.promotionalDescription}
                      </p>
                    )}
                    {promoBanner.ctaUrl && <div className="pt-1.5">{renderBannerAction(promoBanner)}</div>}
                  </div>
                </div>
              </div>
            </section>
          )}

          {sectionEnabled.guarantee && (
            <section className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-12 sm:py-14">
              <div className="max-w-7xl 2xl:max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-3 gap-8">
                <div className="flex items-start gap-4">
                  <div className="w-11 h-11 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5 text-cyan-700 dark:text-[#56ccf2]" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Lab-Tested Hardware
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      Every display, battery, and accessory listed is inspected by MTS Lab technicians for genuine specifications and reliability.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="w-11 h-11 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0">
                    <Wrench className="w-5 h-5 text-cyan-700 dark:text-[#56ccf2]" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Optional Lab Installation
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      Need cleanroom installation or calibration? Ask our team via WhatsApp or explore repair pricing in{' '}
                      <Link
                        to="/services"
                        className="text-cyan-700 dark:text-[#56ccf2] font-semibold underline underline-offset-2"
                      >
                        Repair Services
                      </Link>
                      .
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-4">
                  <div className="w-11 h-11 rounded-2xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0">
                    <Phone className="w-5 h-5 text-cyan-700 dark:text-[#56ccf2]" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                      Kathmandu Branch Desk
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      {shopConfig?.store?.labAddressLine || 'Pakosadak, New Road, Kathmandu'}. Direct hotline:{' '}
                      <a
                        href="tel:9869276668"
                        className="font-bold text-slate-900 dark:text-white hover:text-cyan-600 dark:hover:text-[#56ccf2]"
                      >
                        9869276668
                      </a>{' '}
                      ·{' '}
                      <a
                        href="tel:015364307"
                        className="font-bold text-slate-900 dark:text-white hover:text-cyan-600 dark:hover:text-[#56ccf2]"
                      >
                        01-5364307
                      </a>
                      .
                    </p>
                  </div>
                </div>
              </div>
            </section>
          )}
        </main>
      )}

      {/* Mobile / Tablet Filter Drawer Dialog */}
      <Dialog open={mobileFilterDrawerOpen} onOpenChange={setMobileFilterDrawerOpen}>
        <DialogContent className="sm:max-w-md bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-slate-900 dark:text-white">
              Filter Products
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-slate-400">
              Narrow down genuine spare parts, batteries, and workshop equipment.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <label htmlFor="mobile-filter-category" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Category
              </label>
              <select
                id="mobile-filter-category"
                value={activeCategory}
                onChange={(e) => {
                  setActiveCategory(e.target.value);
                  setPage(1);
                }}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                <option value="All">All Categories</option>
                {(catalog?.categories || []).map((cat) => (
                  <option key={cat.id} value={cat.slug}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="mobile-filter-brand" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Brand
              </label>
              <select
                id="mobile-filter-brand"
                value={activeBrand}
                onChange={(e) => {
                  setActiveBrand(e.target.value);
                  setPage(1);
                }}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                <option value="All">All Brands</option>
                {(catalog?.availableBrands || []).map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            {availableModels.length > 1 && (
              <div className="space-y-1.5">
                <label htmlFor="mobile-filter-model" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Device Model
                </label>
                <select
                  id="mobile-filter-model"
                  value={activeModel}
                  onChange={(e) => {
                    setActiveModel(e.target.value);
                    setPage(1);
                  }}
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
                >
                  <option value="All">All Device Models</option>
                  {availableModels.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="mobile-filter-availability" className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Availability
              </label>
              <select
                id="mobile-filter-availability"
                value={activeAvailability}
                onChange={(e) => {
                  setActiveAvailability(e.target.value);
                  setPage(1);
                }}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                <option value="ALL">Any Availability</option>
                <option value="IN_STOCK">In Stock</option>
                <option value="LIMITED_STOCK">Limited Stock</option>
                <option value="ON_ORDER">Available on Order</option>
                <option value="ENQUIRE">Enquire for Availability</option>
                <option value="OUT_OF_STOCK">Out of Stock</option>
              </select>
            </div>

            {showPriceSortOptions && (
              <div className="space-y-1.5">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-300 block">
                  Price Range (NPR)
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <Input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    aria-label="Minimum price NPR"
                    placeholder="Min NPR"
                    value={minPriceInput}
                    onChange={(e) => {
                      setMinPriceInput(e.target.value);
                      setPage(1);
                    }}
                    className="min-h-[44px] rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-sm tabular-nums"
                  />
                  <Input
                    type="number"
                    min={0}
                    inputMode="numeric"
                    aria-label="Maximum price NPR"
                    placeholder="Max NPR"
                    value={maxPriceInput}
                    onChange={(e) => {
                      setMaxPriceInput(e.target.value);
                      setPage(1);
                    }}
                    className="min-h-[44px] rounded-xl bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-sm tabular-nums"
                  />
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            {hasActiveFilters && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  resetFilters();
                  setMobileFilterDrawerOpen(false);
                }}
                className="min-h-[44px] rounded-xl text-xs font-bold cursor-pointer"
              >
                Reset All
              </Button>
            )}
            <Button
              type="button"
              onClick={() => setMobileFilterDrawerOpen(false)}
              className="min-h-[44px] rounded-xl bg-slate-900 dark:bg-[#56ccf2] text-white dark:text-[#081018] text-xs font-extrabold cursor-pointer"
            >
              Show Results
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Footer />
    </div>
  );
}
