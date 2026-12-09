import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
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
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { cn } from '@/lib/utils';
import {
  MTS_SHOP_WHATSAPP_NUMBER,
  MTS_SHOP_WHATSAPP_DISPLAY,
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
  title: 'Lab-Tested Parts, Batteries & Precision Accessories',
  subtitle: 'MTS LAB OFFICIAL SHOWCASE · NEW ROAD, KATHMANDU',
  promotionalDescription:
    'Explore genuine replacement displays, high-capacity batteries, micro-soldering tools, and protective gear—verified by our Kathmandu repair laboratory.',
  desktopImageUrl: '/assets/images/shop-hero-showcase.jpg',
  mobileImageUrl: '/assets/images/shop-hero-showcase.jpg',
  ctaText: 'Browse Full Catalog',
  ctaUrl: '#shop-catalog-section',
  placement: 'SHOP_HERO',
  displayOrder: 0,
  status: 'ACTIVE',
  createdAt: '',
  updatedAt: '',
};

const HERO_AUTO_ROTATE_MS = 6500;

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
          'w-full h-full flex flex-col items-center justify-center rounded-xl bg-slate-100/90 dark:bg-[#081018] text-slate-500 dark:text-slate-400 p-4 text-center',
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

  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setErrored(true)}
      className={cn('w-full h-full object-contain', className)}
    />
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
  const metaText = metaParts.join(' · ') || 'MTS Lab Store';
  const effectivePrice = getPublicShopProductEffectivePrice(product);
  const specSummary =
    product.specifications?.deviceCompatibility ||
    product.model ||
    (product.sku ? `SKU: ${product.sku}` : null);

  return (
    <article className="group rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xs hover:shadow-xl hover:border-cyan-500/50 dark:hover:border-[#38bdf8]/50 transition-all duration-300 flex flex-col min-w-0">
      <Link
        to={`/shop/${product.slug}`}
        className="relative aspect-[4/3] bg-slate-50 dark:bg-[#081018] border-b border-slate-100 dark:border-slate-800/80 p-4 overflow-hidden flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]"
      >
        <ProductImageWithFallback
          src={product.imageUrl}
          alt={product.galleryImages?.[0]?.altText || product.name}
          className="transition-transform duration-300 group-hover:scale-[1.03]"
        />
        {product.isFeatured && (
          <span className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-[#081018]/90 text-[#56ccf2] border border-[#38bdf8]/35 text-[10px] font-extrabold uppercase tracking-wider">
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
            <h3 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white group-hover:text-cyan-700 dark:group-hover:text-[#56ccf2] transition-colors line-clamp-2 leading-snug">
              {product.name}
            </h3>
          </Link>
          {product.shortDescription ? (
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
              {product.shortDescription}
            </p>
          ) : product.fullDescription ? (
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
              {product.fullDescription}
            </p>
          ) : null}

          {specSummary && (
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate pt-0.5">
              {specSummary}
            </p>
          )}
        </div>

        <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="min-w-0">
              {product.showPublicPrice && effectivePrice !== null ? (
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span className="text-lg font-black text-slate-900 dark:text-white tabular-nums">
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

          <div className="flex items-center gap-2">
            <ShopWhatsAppButton
              product={product}
              source="PRODUCT_CARD"
              label={whatsappConfig?.ctaButtonLabel || 'Enquire on WhatsApp'}
              whatsappConfig={whatsappConfig}
              size="sm"
              className="flex-1 min-w-0"
            />
            <Link
              to={`/shop/${product.slug}`}
              className="inline-flex items-center justify-center h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/90 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-bold text-slate-800 dark:text-slate-100 transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]"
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
  { key: 'HERO_BANNER', title: 'Featured Hero Showcase', subtitle: 'MTS LAB OFFICIAL SHOWCASE', enabled: true, displayOrder: 1 },
  {
    key: 'CATEGORIES_STRIP',
    title: 'Hardware & Repair Departments',
    subtitle: 'Direct lab-verified hardware in New Road, Kathmandu. Browse by department and enquire on WhatsApp.',
    enabled: true,
    displayOrder: 2,
  },
  { key: 'PROMO_BANNER', title: 'Workshop Promotional Strip', subtitle: 'CALIBRATED HARDWARE & WORKSHOP INSTALLATION', enabled: true, displayOrder: 3 },
  { key: 'FEATURED_PRODUCTS', title: 'Featured Hardware', subtitle: 'Technician Picks', enabled: true, displayOrder: 4 },
  { key: 'CATALOG_GRID', title: 'MTS-Lab Verified Product Showcase', subtitle: 'Search & filter genuine smartphone components, tools, and accessories', enabled: true, displayOrder: 5 },
  { key: 'LAB_GUARANTEE', title: 'MTS Lab Kathmandu Verification', subtitle: 'Lab-tested parts and workshop installation options', enabled: true, displayOrder: 6 },
];

export default function Shop() {
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [catalog, setCatalog] = useState<ShopPublicCatalogResponse | null>(null);
  const [shopConfig, setShopConfig] = useState<ShopPublicConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [fetchingGrid, setFetchingGrid] = useState(false);

  const [searchInput, setSearchInput] = useState(searchParams.get('search') || '');
  const debouncedSearch = useDebounce(searchInput, 250);
  const [activeCategory, setActiveCategory] = useState(searchParams.get('category') || 'All');
  const [activeBrand, setActiveBrand] = useState(searchParams.get('brand') || 'All');
  const [activeAvailability, setActiveAvailability] = useState(searchParams.get('availability') || 'ALL');
  const [sortBy, setSortBy] = useState(searchParams.get('sort') || 'featured');
  const [page, setPage] = useState<number>(Math.max(1, Number(searchParams.get('page')) || 1));

  // Hero Carousel accessibility & pause states
  const [heroIdx, setHeroIdx] = useState(0);
  const [heroManuallyPaused, setHeroManuallyPaused] = useState(false);
  const [heroHovered, setHeroHovered] = useState(false);
  const [heroFocused, setHeroFocused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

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

  useEffect(() => {
    if (searchParams.get('focus') === 'search' && !loading) {
      window.setTimeout(() => {
        searchInputRef.current?.focus();
      }, 120);
    }
  }, [searchParams, loading]);

  const fetchShopConfig = useCallback(async () => {
    try {
      const cfg = await api.get<ShopPublicConfigResponse>('/public/shop/config');
      setShopConfig(cfg);
    } catch {
      // Non-blocking fallback to baseline storefront defaults
    }
  }, []);

  const fetchCatalog = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    else setFetchingGrid(true);

    try {
      const params = new URLSearchParams();
      if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
      if (activeCategory && activeCategory !== 'All') params.set('category', activeCategory);
      if (activeBrand && activeBrand !== 'All') params.set('brand', activeBrand);
      if (activeAvailability && activeAvailability !== 'ALL') params.set('availability', activeAvailability);
      if (sortBy) params.set('sort', sortBy);
      params.set('page', String(page));

      const data = await api.get<ShopPublicCatalogResponse>(`/public/shop/catalog?${params.toString()}`);
      setCatalog(data);
    } catch (err) {
      console.error('Failed to fetch public shop catalog:', err);
    } finally {
      setLoading(false);
      setFetchingGrid(false);
    }
  }, [debouncedSearch, activeCategory, activeBrand, activeAvailability, sortBy, page]);

  useEffect(() => {
    fetchShopConfig();
  }, [fetchShopConfig]);

  useEffect(() => {
    fetchCatalog(!catalog);
  }, [fetchCatalog]);

  useRealtimeSync(['product', 'shopcategory', 'shopbanner', 'shopsettings'], () => {
    fetchShopConfig();
    fetchCatalog(false);
  });

  // Sync filter query params cleanly
  useEffect(() => {
    const next = new URLSearchParams();
    if (debouncedSearch.trim()) next.set('search', debouncedSearch.trim());
    if (activeCategory !== 'All') next.set('category', activeCategory);
    if (activeBrand !== 'All') next.set('brand', activeBrand);
    if (activeAvailability !== 'ALL') next.set('availability', activeAvailability);
    if (sortBy !== 'featured') next.set('sort', sortBy);
    if (page > 1) next.set('page', String(page));
    setSearchParams(next, { replace: true });
  }, [debouncedSearch, activeCategory, activeBrand, activeAvailability, sortBy, page, setSearchParams]);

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

  const handleSelectCategory = (slugOrAll: string, scrollToCatalog = true) => {
    setActiveCategory(slugOrAll);
    setPage(1);
    if (scrollToCatalog) {
      const el = document.getElementById('shop-catalog-section');
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  };

  const handleTopSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    const el = document.getElementById('shop-catalog-section');
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const resetFilters = () => {
    setSearchInput('');
    setActiveCategory('All');
    setActiveBrand('All');
    setActiveAvailability('ALL');
    setSortBy('featured');
    setPage(1);
  };

  const hasActiveFilters =
    Boolean(searchInput.trim()) ||
    activeCategory !== 'All' ||
    activeBrand !== 'All' ||
    activeAvailability !== 'ALL' ||
    sortBy !== 'featured';

  const shopSeo = STATIC_PAGES_SEO['/shop'];
  const configuredSeo = shopConfig?.seo;
  const resolvedSeoTitle = configuredSeo?.shopSeoTitle || shopSeo?.title;
  const resolvedSeoDesc = configuredSeo?.metaDescription || shopSeo?.description;
  const resolvedSeoCanonical = configuredSeo?.canonicalUrl || shopSeo?.canonical;

  const whatsappNum =
    String(shopConfig?.whatsapp?.whatsappNumber || MTS_SHOP_WHATSAPP_NUMBER).replace(/[^\d]/g, '') ||
    MTS_SHOP_WHATSAPP_NUMBER;
  const whatsappDisplay = shopConfig?.whatsapp?.displayPhone || MTS_SHOP_WHATSAPP_DISPLAY;

  const orderedSections = useMemo(() => {
    const raw = shopConfig?.homepageSections?.length ? shopConfig.homepageSections : DEFAULT_SECTIONS;
    return [...raw]
      .filter((s) => s.enabled)
      .sort((a, b) => a.displayOrder - b.displayOrder);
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

  const renderBannerAction = (banner: ShopBannerRecord) => {
    const safeUrl = sanitizeShopCtaUrl(banner.ctaUrl);
    const label = banner.ctaText || 'Explore Products';
    if (!safeUrl && !banner.ctaUrl?.startsWith('#')) return null;

    if (banner.ctaUrl?.startsWith('#')) {
      return (
        <a
          href={banner.ctaUrl}
          className="inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-[#56ccf2] hover:bg-[#38bdf8] text-[#081018] font-extrabold text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span>{label}</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </a>
      );
    }

    if (safeUrl && safeUrl.startsWith('/')) {
      return (
        <Link
          to={safeUrl}
          className="inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-[#56ccf2] hover:bg-[#38bdf8] text-[#081018] font-extrabold text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span>{label}</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </Link>
      );
    }

    if (safeUrl) {
      return (
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 h-11 px-6 rounded-xl bg-[#56ccf2] hover:bg-[#38bdf8] text-[#081018] font-extrabold text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <span>{label}</span>
          <ArrowRight className="w-4 h-4" aria-hidden="true" />
        </a>
      );
    }

    return null;
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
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
          {/* Integrated Shop Search Bar directly under header */}
          <section
            aria-label="Shop Hardware Search"
            className="bg-white dark:bg-[#0b121c] border-b border-slate-200 dark:border-slate-800/90 pt-20 sm:pt-24 pb-4"
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <form
                onSubmit={handleTopSearchSubmit}
                className="flex flex-col md:flex-row items-stretch gap-2 p-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#081018] shadow-2xs"
              >
                <div className="md:w-52 shrink-0">
                  <label htmlFor="shop-top-category-select" className="sr-only">
                    Filter by hardware category
                  </label>
                  <select
                    id="shop-top-category-select"
                    aria-label="Filter by hardware category"
                    value={activeCategory}
                    onChange={(e) => handleSelectCategory(e.target.value, false)}
                    className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-[#0b121c] px-3 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#38bdf8]"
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
                    Search smartphone hardware and repair parts
                  </label>
                  <Input
                    ref={searchInputRef}
                    id="shop-catalog-search-input"
                    type="search"
                    value={searchInput}
                    onChange={(e) => {
                      setSearchInput(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search iPhone OLED displays, batteries, micro-soldering stations, flex cables, SKU..."
                    className="pl-10 pr-9 h-11 rounded-xl bg-white dark:bg-[#0b121c] border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-white text-xs sm:text-sm placeholder:text-slate-400 dark:placeholder:text-slate-500"
                  />
                  {searchInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput('');
                        setPage(1);
                      }}
                      aria-label="Clear search query"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <Button
                  type="submit"
                  className="h-11 px-6 rounded-xl bg-[#081018] hover:bg-[#111c2d] dark:bg-[#56ccf2] dark:hover:bg-[#38bdf8] text-white dark:text-[#081018] font-bold text-xs sm:text-sm gap-2 shrink-0 cursor-pointer"
                >
                  <Search className="w-4 h-4" aria-hidden="true" />
                  <span>Search</span>
                </Button>
              </form>
            </div>
          </section>

          {orderedSections.map((section) => {
            if (section.key === 'HERO_BANNER') {
              return (
                <section
                  key={section.key}
                  aria-label="Featured Hardware Showcase"
                  className="relative bg-[#081018] text-white py-8 sm:py-12 overflow-hidden border-b border-slate-800/80"
                >
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
                    <div
                      onMouseEnter={() => setHeroHovered(true)}
                      onMouseLeave={() => setHeroHovered(false)}
                      onFocusCapture={() => setHeroFocused(true)}
                      onBlurCapture={(e) => {
                        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                          setHeroFocused(false);
                        }
                      }}
                      className="relative rounded-3xl overflow-hidden border border-slate-800 bg-[#0b121c] shadow-2xl"
                    >
                      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                        <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 flex flex-col justify-center space-y-4">
                          <p className="text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.18em] text-[#56ccf2]">
                            {activeHero.subtitle || 'MTS LAB OFFICIAL SHOWCASE · KATHMANDU'}
                          </p>
                          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-white leading-[1.08] text-balance">
                            {activeHero.title}
                          </h1>
                          {activeHero.promotionalDescription && (
                            <p className="text-sm sm:text-base text-slate-300 max-w-2xl leading-relaxed">
                              {activeHero.promotionalDescription}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-3 pt-2">
                            {renderBannerAction(activeHero)}
                            <a
                              href={`https://wa.me/${whatsappNum}?text=Namaste%20MTS%20Lab%2C%20I%20would%20like%20assistance%20finding%20hardware%20or%20repair%20parts%20from%20your%20Shop.`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 h-11 px-5 rounded-xl border border-slate-700 bg-[#081018] hover:bg-slate-800 text-slate-100 font-bold text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]"
                            >
                              WhatsApp Desk · {whatsappDisplay}
                            </a>
                          </div>
                        </div>

                        <div className="lg:col-span-5 relative min-h-[220px] sm:min-h-[280px] lg:min-h-[360px] bg-[#081018]">
                          <picture className="w-full h-full block">
                            {activeHero.mobileImageUrl && (
                              <source media="(max-width: 640px)" srcSet={activeHero.mobileImageUrl} />
                            )}
                            <img
                              src={activeHero.desktopImageUrl}
                              alt={activeHero.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </picture>
                          <div className="hidden lg:block absolute inset-y-0 left-0 w-20 bg-gradient-to-r from-[#0b121c] to-transparent pointer-events-none" />
                        </div>
                      </div>

                      {heroBanners.length > 1 && (
                        <div className="px-4 sm:px-6 py-3 bg-[#081018] border-t border-slate-800 flex items-center justify-between gap-3 flex-wrap">
                          <div className="flex items-center gap-2" role="tablist" aria-label="Hero showcase slides">
                            {heroBanners.map((b, idx) => (
                              <button
                                key={b.id}
                                type="button"
                                aria-label={`Show banner ${idx + 1}: ${b.title}`}
                                aria-current={idx === heroIdx ? 'true' : undefined}
                                onClick={() => setHeroIdx(idx)}
                                className={cn(
                                  'h-2 rounded-full transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]',
                                  idx === heroIdx ? 'w-8 bg-[#56ccf2]' : 'w-3 bg-slate-700 hover:bg-slate-500'
                                )}
                              />
                            ))}
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className="text-[11px] font-semibold text-slate-400 px-2 py-1 rounded-md border border-slate-800 bg-[#0b121c]"
                              aria-live="polite"
                            >
                              {isCarouselPaused ? 'Paused' : 'Auto ON'}
                            </span>
                            <button
                              type="button"
                              aria-label={heroManuallyPaused ? 'Resume banner rotation' : 'Pause banner rotation'}
                              aria-pressed={heroManuallyPaused}
                              onClick={() => setHeroManuallyPaused((p) => !p)}
                              className="w-8 h-8 rounded-lg border border-slate-800 bg-[#0b121c] hover:bg-slate-800 text-slate-300 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]"
                            >
                              {heroManuallyPaused ? (
                                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                            </button>
                            <button
                              type="button"
                              aria-label="Previous hero banner"
                              onClick={() => setHeroIdx((p) => (p === 0 ? heroBanners.length - 1 : p - 1))}
                              className="w-8 h-8 rounded-lg border border-slate-800 bg-[#0b121c] hover:bg-slate-800 text-slate-200 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]"
                            >
                              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              aria-label="Next hero banner"
                              onClick={() => setHeroIdx((p) => (p + 1) % heroBanners.length)}
                              className="w-8 h-8 rounded-lg border border-slate-800 bg-[#0b121c] hover:bg-slate-800 text-slate-200 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]"
                            >
                              <ChevronRight className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              );
            }

            if (section.key === 'CATEGORIES_STRIP') {
              return (
                <section
                  key={section.key}
                  aria-label="Hardware and Repair Departments"
                  className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 sm:pt-12 space-y-6"
                >
                  <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
                    <div className="space-y-1 max-w-2xl">
                      <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-cyan-700 dark:text-[#56ccf2]">
                        BROWSE BY CATEGORY
                      </p>
                      <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                        Hardware &amp; Repair Departments
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-300">
                        {section.subtitle ||
                          'Direct lab-verified inventory in New Road, Kathmandu. Inspect specifications and enquire directly on WhatsApp.'}
                      </p>
                    </div>
                    <a
                      href="#shop-catalog-section"
                      onClick={() => {
                        if (activeCategory !== 'All') {
                          handleSelectCategory('All', true);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-extrabold text-cyan-700 dark:text-[#56ccf2] hover:underline self-start sm:self-auto shrink-0"
                    >
                      <span>View All Products</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </a>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3 min-w-0">
                    {/* All Hardware Card */}
                    <button
                      type="button"
                      onClick={() => handleSelectCategory('All')}
                      aria-pressed={activeCategory === 'All'}
                      className={cn(
                        'rounded-2xl border p-3.5 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]',
                        activeCategory === 'All'
                          ? 'bg-[#081018] text-white border-[#38bdf8] ring-1 ring-[#38bdf8]/40 shadow-md'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white hover:border-cyan-500/60 dark:hover:border-[#38bdf8]/50'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={cn(
                            'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border',
                            activeCategory === 'All'
                              ? 'bg-[#56ccf2]/15 border-[#38bdf8]/40 text-[#56ccf2]'
                              : 'bg-slate-100 dark:bg-[#081018] border-slate-200 dark:border-slate-800 text-cyan-700 dark:text-[#56ccf2]'
                          )}
                        >
                          <Layers className="w-4.5 h-4.5" aria-hidden="true" />
                        </div>
                        <span
                          className={cn(
                            'text-xs font-extrabold tabular-nums',
                            activeCategory === 'All' ? 'text-[#56ccf2]' : 'text-slate-500 dark:text-slate-400'
                          )}
                        >
                          {totalPublishedCount}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-extrabold truncate">All Hardware</p>
                        <p
                          className={cn(
                            'text-[11px] truncate',
                            activeCategory === 'All' ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                          )}
                        >
                          {totalPublishedCount} published item{totalPublishedCount === 1 ? '' : 's'}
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
                            'rounded-2xl border p-3.5 text-left transition-all cursor-pointer flex flex-col justify-between gap-3 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8]',
                            isSelected
                              ? 'bg-[#081018] text-white border-[#38bdf8] ring-1 ring-[#38bdf8]/40 shadow-md'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white hover:border-cyan-500/60 dark:hover:border-[#38bdf8]/50'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div
                              className={cn(
                                'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border overflow-hidden',
                                isSelected
                                  ? 'bg-[#56ccf2]/15 border-[#38bdf8]/40 text-[#56ccf2]'
                                  : 'bg-slate-100 dark:bg-[#081018] border-slate-200 dark:border-slate-800 text-cyan-700 dark:text-[#56ccf2]'
                              )}
                            >
                              {cat.imageUrl ? (
                                <img
                                  src={cat.imageUrl}
                                  alt={cat.name}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-contain p-1"
                                />
                              ) : (
                                <DeptIcon className="w-4.5 h-4.5" aria-hidden="true" />
                              )}
                            </div>
                            <span
                              className={cn(
                                'text-xs font-extrabold tabular-nums',
                                isSelected ? 'text-[#56ccf2]' : 'text-slate-500 dark:text-slate-400'
                              )}
                            >
                              {count}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-extrabold truncate">{cat.name}</p>
                            <p
                              className={cn(
                                'text-[11px] truncate',
                                isSelected ? 'text-slate-300' : 'text-slate-500 dark:text-slate-400'
                              )}
                            >
                              {count} item{count === 1 ? '' : 's'}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            }

            if (section.key === 'PROMO_BANNER') {
              return (
                <section key={section.key} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10">
                  {promoBanner ? (
                    <div className="relative rounded-3xl overflow-hidden border border-slate-800 bg-[#081018] text-white">
                      <div className="grid grid-cols-1 md:grid-cols-12 items-center">
                        <div className="md:col-span-7 p-6 sm:p-8 space-y-2.5">
                          {promoBanner.subtitle && (
                            <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#56ccf2]">
                              {promoBanner.subtitle}
                            </p>
                          )}
                          <h3 className="text-xl sm:text-2xl font-black text-white">
                            {promoBanner.title}
                          </h3>
                          {promoBanner.promotionalDescription && (
                            <p className="text-xs sm:text-sm text-slate-300 max-w-xl leading-relaxed">
                              {promoBanner.promotionalDescription}
                            </p>
                          )}
                          {promoBanner.ctaUrl && <div className="pt-1">{renderBannerAction(promoBanner)}</div>}
                        </div>
                        <div className="md:col-span-5 h-44 sm:h-52 bg-[#0b121c]">
                          <picture className="w-full h-full block">
                            {promoBanner.mobileImageUrl && (
                              <source media="(max-width: 640px)" srcSet={promoBanner.mobileImageUrl} />
                            )}
                            <img
                              src={promoBanner.desktopImageUrl}
                              alt={promoBanner.title}
                              loading="lazy"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </picture>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="relative rounded-3xl overflow-hidden border border-slate-800 bg-[#081018] text-white">
                      <div className="grid grid-cols-1 md:grid-cols-12 items-center">
                        <div className="md:col-span-7 p-6 sm:p-8 space-y-2">
                          <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#56ccf2]">
                            CALIBRATED HARDWARE &amp; WORKSHOP INSTALLATION
                          </p>
                          <h3 className="text-xl sm:text-2xl font-black text-white">
                            Need In-Lab Fitment or Compatibility Confirmation?
                          </h3>
                          <p className="text-xs sm:text-sm text-slate-300 max-w-xl leading-relaxed">
                            Every screen, battery, and accessory can be checked for exact device model compatibility by our technicians in New Road before pickup.
                          </p>
                        </div>
                        <div className="md:col-span-5 h-44 sm:h-52 bg-[#0b121c]">
                          <img
                            src="/assets/images/shop-accessories-banner.jpg"
                            alt="MTS Lab precision smartphone parts and accessories"
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </section>
              );
            }

            if (section.key === 'FEATURED_PRODUCTS') {
              if (hasActiveFilters || page !== 1 || (catalog?.featuredProducts?.length || 0) === 0) {
                return null;
              }
              return (
                <section key={section.key} className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 space-y-6">
                  <div className="flex items-end justify-between gap-4">
                    <div>
                      <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-cyan-700 dark:text-[#56ccf2]">
                        {section.subtitle || 'Technician Picks'}
                      </p>
                      <h2 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
                        {section.title || 'Featured Hardware'}
                      </h2>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {catalog!.featuredProducts.slice(0, 3).map((product) => (
                      <ProductCard
                        key={`featured-${product.id}`}
                        product={product}
                        whatsappConfig={shopConfig?.whatsapp}
                      />
                    ))}
                  </div>
                </section>
              );
            }

            if (section.key === 'CATALOG_GRID') {
              return (
                <section
                  key={section.key}
                  id="shop-catalog-section"
                  className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6 scroll-mt-24"
                >
                  <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                    <div className="space-y-1">
                      <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-cyan-700 dark:text-[#56ccf2]">
                        {shopConfig?.store?.enquiryOnlyNotice ||
                          'Direct WhatsApp Enquiry Only • No Cart or Online Payment'}
                      </p>
                      <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-slate-900 dark:text-white">
                        {activeDepartmentTitle
                          ? `${activeDepartmentTitle} — MTS-Lab Verified Product Showcase`
                          : 'MTS-Lab Verified Product Showcase'}
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-300 tabular-nums">
                        {matchedCount !== totalPublishedCount
                          ? `Showing ${shownCount} (${matchedCount} matching) of ${totalPublishedCount} verified MTS-Lab hardware items — enquiry-only showcase via WhatsApp.`
                          : `Showing ${shownCount} of ${totalPublishedCount} verified MTS-Lab hardware items — enquiry-only showcase via WhatsApp.`}
                      </p>
                    </div>
                    {hasActiveFilters && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={resetFilters}
                        className="rounded-xl h-9 text-xs font-bold gap-1.5 self-start lg:self-auto cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        Reset Filters
                      </Button>
                    )}
                  </div>

                  {/* Multi-Filter & Sort Toolbar */}
                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center gap-3">
                    <div className="relative flex-1 min-w-0">
                      <Search
                        className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <Input
                        aria-label="Filter showcase by keyword, model, or SKU"
                        value={searchInput}
                        onChange={(e) => {
                          setSearchInput(e.target.value);
                          setPage(1);
                        }}
                        placeholder="Filter by keyword, device model, brand, or SKU..."
                        className="pl-10 pr-8 h-11 rounded-xl bg-slate-50 dark:bg-[#081018] border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-sm"
                      />
                      {searchInput && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchInput('');
                            setPage(1);
                          }}
                          aria-label="Clear filter text"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex items-center gap-2.5">
                      <div className="relative flex items-center">
                        <SlidersHorizontal
                          className="w-3.5 h-3.5 text-slate-400 mr-1.5 hidden xl:block shrink-0"
                          aria-hidden="true"
                        />
                        <select
                          aria-label="Filter by brand"
                          value={activeBrand}
                          onChange={(e) => {
                            setActiveBrand(e.target.value);
                            setPage(1);
                          }}
                          className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#081018] px-3 text-xs font-semibold text-slate-900 dark:text-slate-100"
                        >
                          <option value="All">All Brands</option>
                          {(catalog?.availableBrands || []).map((b) => (
                            <option key={b} value={b}>
                              {b}
                            </option>
                          ))}
                        </select>
                      </div>

                      <select
                        aria-label="Filter by availability"
                        value={activeAvailability}
                        onChange={(e) => {
                          setActiveAvailability(e.target.value);
                          setPage(1);
                        }}
                        className="h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#081018] px-3 text-xs font-semibold text-slate-900 dark:text-slate-100"
                      >
                        <option value="ALL">Any Availability</option>
                        <option value="IN_STOCK">In Stock</option>
                        <option value="LIMITED_STOCK">Limited Stock</option>
                        <option value="ON_ORDER">Available on Order</option>
                        <option value="ENQUIRE">Enquire for Availability</option>
                        <option value="OUT_OF_STOCK">Out of Stock</option>
                      </select>

                      <div className="relative flex items-center">
                        <ArrowUpDown
                          className="w-3.5 h-3.5 text-slate-400 mr-1.5 hidden xl:block shrink-0"
                          aria-hidden="true"
                        />
                        <select
                          aria-label="Sort products"
                          value={sortBy}
                          onChange={(e) => {
                            setSortBy(e.target.value);
                            setPage(1);
                          }}
                          className="w-full h-11 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#081018] px-3 text-xs font-semibold text-slate-900 dark:text-slate-100"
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
                  </div>

                  {/* Catalog Results Grid */}
                  {fetchingGrid ? (
                    debouncedSearch.trim() ? (
                      <ShopSearchResultsSkeleton count={6} />
                    ) : (
                      <ShopProductGridSkeleton count={6} />
                    )
                  ) : shownCount === 0 ? (
                    <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 py-16 sm:py-20 px-6 text-center space-y-4">
                      <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-[#081018] border border-slate-200 dark:border-slate-800 flex items-center justify-center mx-auto text-slate-400">
                        <Package className="w-8 h-8" aria-hidden="true" />
                      </div>
                      <div className="space-y-1.5 max-w-md mx-auto">
                        <h3 className="text-xl font-black text-slate-900 dark:text-white">
                          No Matching Hardware Found
                        </h3>
                        <p className="text-sm text-slate-600 dark:text-slate-300">
                          Try clearing your search or category filter, or message our New Road lab team directly on WhatsApp for part sourcing.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                        {hasActiveFilters && (
                          <Button
                            type="button"
                            variant="outline"
                            onClick={resetFilters}
                            className="rounded-xl h-10 px-5 text-xs font-bold cursor-pointer"
                          >
                            Reset Filters
                          </Button>
                        )}
                        <a
                          href={`https://wa.me/${whatsappNum}?text=Namaste%20MTS%20Lab%2C%20I%20am%20looking%20for%20a%20specific%20part%20or%20hardware%20item.`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 h-10 px-5 rounded-xl bg-[#16a34a] hover:bg-[#15803d] dark:bg-[#25d366] dark:hover:bg-[#1fb958] text-white dark:text-[#081018] text-xs font-bold"
                        >
                          Enquire on WhatsApp
                        </a>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {catalog!.products.map((product) => (
                          <ProductCard
                            key={product.id}
                            product={product}
                            whatsappConfig={shopConfig?.whatsapp}
                          />
                        ))}
                      </div>

                      {/* Pagination */}
                      {(catalog?.pagination?.totalPages || 1) > 1 && (
                        <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-200 dark:border-slate-800">
                          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                            Page {catalog!.pagination.page} of {catalog!.pagination.totalPages} · {catalog!.pagination.total} matching items
                          </p>
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={page <= 1}
                              onClick={() => setPage((p) => Math.max(1, p - 1))}
                              className="rounded-xl h-9 px-3.5 text-xs font-bold cursor-pointer"
                            >
                              <ChevronLeft className="w-4 h-4 mr-1" aria-hidden="true" />
                              Previous
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={page >= catalog!.pagination.totalPages}
                              onClick={() => setPage((p) => p + 1)}
                              className="rounded-xl h-9 px-3.5 text-xs font-bold cursor-pointer"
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
              );
            }

            if (section.key === 'LAB_GUARANTEE') {
              return (
                <section
                  key={section.key}
                  className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 py-14"
                >
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 md:grid-cols-3 gap-8">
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
                          </a>
                          .
                        </p>
                      </div>
                    </div>
                  </div>
                </section>
              );
            }

            return null;
          })}
        </main>
      )}

      <Footer />
    </div>
  );
}
