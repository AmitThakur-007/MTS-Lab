import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Package,
  Phone,
  ShieldCheck,
  ArrowLeft,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Layers,
  Tag,
  Cpu,
  HelpCircle,
  RefreshCw,
} from 'lucide-react';
import { api } from '@/services/api';
import { getLocalWebpSource, optimizeImageUrl } from '@/lib/imageOptimization';
import { SafeImage } from '@/components/common/SafeImage';
import { cn } from '@/lib/utils';
import { formatNPR } from '@/lib/format';
import Footer from '@/components/Footer';
import { PageSeo } from '@/components/Seo';
import {
  SITE_URL,
  getOrganizationJsonLd,
  getWebSiteJsonLd,
  getShopProductJsonLd,
  resolveAbsoluteSeoImageUrl,
} from '@/lib/seo';
import {
  ShopProductProfileSkeleton,
  ShopProductGallerySkeleton,
} from '@/components/shop/ShopSkeletons';
import { ShopWhatsAppButton } from '@/components/shop/ShopWhatsAppButton';
import {
  MTS_SHOP_WHATSAPP_NUMBER,
  resolveShopProductAvailability,
  type ShopProductRecord,
  type ShopPublicConfigResponse,
} from '@/types/shop';

interface PublicProductDetailResponse extends ShopProductRecord {
  product?: ShopProductRecord;
  relatedProducts?: ShopProductRecord[];
  redirectTo?: string;
  statusCode?: number;
}

export default function ShopProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();

  const [product, setProduct] = useState<ShopProductRecord | null>(null);
  const [relatedProducts, setRelatedProducts] = useState<ShopProductRecord[]>([]);
  const [shopConfig, setShopConfig] = useState<ShopPublicConfigResponse | null>(null);
  const [redirectTo, setRedirectTo] = useState<string | null>(null);
  const [selectedImageUrl, setSelectedImageUrl] = useState<string>('');
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const galleryTouchStartXRef = useRef<number | null>(null);
  const mainImgRef = useRef<HTMLImageElement | null>(null);

  const loadProduct = useCallback(
    async (signal?: AbortSignal) => {
      if (!slug) {
        setNotFound(true);
        setLoadError(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setNotFound(false);
      setLoadError(null);
      setRedirectTo(null);
      setImageError(false);
      setImageLoaded(false);
      try {
        const [res, cfg] = await Promise.all([
          api.get<PublicProductDetailResponse>(
            `/public/shop/products/${encodeURIComponent(slug)}`,
            signal ? { signal } : undefined
          ),
          api
            .get<ShopPublicConfigResponse>('/public/shop/config', signal ? { signal } : undefined)
            .catch(() => null),
        ]);
        if (signal?.aborted) return;
        if (cfg) setShopConfig(cfg);
        if (res.redirectTo && res.redirectTo.startsWith('/shop/')) {
          setRedirectTo(res.redirectTo);
          return;
        }
        const resolved = (res.product || res) as ShopProductRecord;
        if (!resolved || !resolved.id) {
          setNotFound(true);
          setProduct(null);
          return;
        }
        setProduct(resolved);
        setRelatedProducts(Array.isArray(res.relatedProducts) ? res.relatedProducts : []);
        const mainImg =
          resolved.galleryImages?.find((g) => g.isMain)?.url ||
          resolved.galleryImages?.[0]?.url ||
          resolved.imageUrl ||
          '';
        setSelectedImageUrl(mainImg);
        if (!mainImg) setImageLoaded(true);
        if (resolved.aeoFaqs?.length) {
          setOpenFaqId(resolved.aeoFaqs[0].id);
        }
      } catch (err: any) {
        if (signal?.aborted || err?.name === 'AbortError' || err?.code === 'ERR_CANCELED') {
          return;
        }
        if (err?.status === 404) {
          setNotFound(true);
        } else {
          setLoadError(err?.message || 'Unable to load product details right now.');
        }
        setProduct(null);
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [slug]
  );

  useEffect(() => {
    const controller = new AbortController();
    loadProduct(controller.signal);
    return () => {
      controller.abort();
    };
  }, [loadProduct]);

  const gallery = useMemo(() => {
    if (!product) return [];
    if (product.galleryImages?.length) return product.galleryImages;
    if (product.imageUrl) {
      return [
        {
          id: 'main',
          url: product.imageUrl,
          altText: product.name,
          sortOrder: 0,
          isMain: true,
        },
      ];
    }
    return [];
  }, [product]);

  const activeImage = gallery.find((g) => g.url === selectedImageUrl) || gallery[0] || null;

  useEffect(() => {
    setImageError(false);
    setImageLoaded(false);
    const imgEl = mainImgRef.current;
    if (imgEl && imgEl.complete) {
      if (imgEl.naturalWidth > 0) {
        setImageLoaded(true);
        setImageError(false);
      } else {
        setImageError(true);
        setImageLoaded(true);
      }
    }
  }, [activeImage?.url]);

  const specRows = useMemo(() => {
    if (!product) return [];
    const rows: Array<{ label: string; value: string }> = [];
    const specs = product.specifications || { items: [] };

    if (product.brand) rows.push({ label: 'Brand', value: product.brand });
    if (product.model) rows.push({ label: 'Model', value: product.model });
    if (product.sku) rows.push({ label: 'SKU', value: product.sku });
    if (specs.deviceCompatibility) rows.push({ label: 'Device Compatibility', value: specs.deviceCompatibility });
    if (specs.condition) rows.push({ label: 'Condition', value: specs.condition });
    if (specs.qualityGrade) rows.push({ label: 'Quality Grade', value: specs.qualityGrade });
    if (specs.packageContents) rows.push({ label: 'Package Contents', value: specs.packageContents });
    if (specs.warrantyInfo) rows.push({ label: 'Warranty', value: specs.warrantyInfo });
    if (Array.isArray(specs.items)) {
      specs.items.forEach((item) => {
        if (item?.name && item?.value) {
          rows.push({ label: item.name, value: item.value });
        }
      });
    }
    return rows;
  }, [product]);

  if (redirectTo) {
    return <Navigate to={redirectTo} replace />;
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#090D16] text-slate-900 dark:text-slate-50 flex flex-col">
        <main className="flex-1 pt-[84px] sm:pt-24 lg:pt-28">
          <ShopProductProfileSkeleton />
        </main>
        <Footer />
      </div>
    );
  }

  const fallbackWhatsapp =
    String(shopConfig?.whatsapp?.whatsappNumber || MTS_SHOP_WHATSAPP_NUMBER).replace(/[^\d]/g, '') ||
    MTS_SHOP_WHATSAPP_NUMBER;

  if (loadError && !product) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#090D16] text-[#1E293B] dark:text-[#F8FAFC] flex flex-col">
        <main className="flex-1 flex items-center justify-center px-4 pt-[calc(84px+env(safe-area-inset-top,0px))] sm:pt-24 lg:pt-28 pb-24">
          <div className="max-w-lg w-full rounded-3xl border border-rose-200 dark:border-rose-900/60 bg-white dark:bg-[#111827] p-8 sm:p-10 text-center space-y-5 shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/50 flex items-center justify-center mx-auto text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-8 h-8" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-400 tracking-wide">
                Connection Issue
              </p>
              <h1 className="text-2xl font-semibold tracking-tight text-[#1E293B] dark:text-[#F8FAFC]">
                Unable to Load Product Details
              </h1>
              <p className="text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                {loadError}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => loadProduct()}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#111318] hover:bg-[#1E293B] dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:border dark:border-[#334155] text-white font-semibold text-sm cursor-pointer transition-colors"
              >
                <RefreshCw className="w-4 h-4" aria-hidden="true" />
                Retry
              </button>
              <Link
                to="/shop"
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#334155] font-semibold text-sm transition-colors"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                Back to Shop
              </Link>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  if (notFound || !product) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#090D16] text-[#1E293B] dark:text-[#F8FAFC] flex flex-col">
        <PageSeo
          title="Product Unavailable | MTS Lab Store"
          description="This product is currently unavailable or unpublished."
          canonical={`${SITE_URL}/shop/${slug || ''}`}
          noindex={true}
          nofollow={true}
        />
        <main className="flex-1 flex items-center justify-center px-4 pt-[calc(84px+env(safe-area-inset-top,0px))] sm:pt-24 lg:pt-28 pb-24">
          <div className="max-w-lg w-full rounded-3xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] p-8 sm:p-10 text-center space-y-5 shadow-sm">
            <div className="w-16 h-16 rounded-2xl bg-[#F1F5F9] dark:bg-[#1E293B] border border-[#E2E8F0] dark:border-[#334155] flex items-center justify-center mx-auto text-[#64748B] dark:text-[#94A3B8]">
              <Package className="w-8 h-8" aria-hidden="true" />
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] tracking-wide">
                Product Unavailable
              </p>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#1E293B] dark:text-[#F8FAFC]">
                This Product Is Not Available Publicly
              </h1>
              <p className="text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                It may have been archived, unpublished, or removed from our active storefront catalog. Browse our current parts and accessories or ask our team on WhatsApp.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                to="/shop"
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#111318] hover:bg-[#1E293B] dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:border dark:border-[#334155] text-white font-semibold text-sm transition-colors"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                Back to Shop
              </Link>
              <a
                href={`https://wa.me/${fallbackWhatsapp}?text=Namaste%20MTS%20Lab%2C%20I%20am%20enquiring%20about%20a%20product%20from%20your%20store.`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-[#16a34a] hover:bg-[#15803d] dark:bg-[#25d366] dark:hover:bg-[#1fb958] text-white dark:text-[#081018] font-semibold text-sm"
              >
                Enquire on WhatsApp
              </a>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const availability = resolveShopProductAvailability(product, { includeExactQuantity: true });
  const specs = product.specifications || { items: [] };
  const validFaqs = (product.aeoFaqs || []).filter((f) => f.question?.trim() && f.answer?.trim());
  const seoTitle = product.seoTitle?.trim() || `${product.name} | MTS Lab Store Kathmandu`;
  const seoDesc =
    product.seoMetaDescription?.trim() ||
    product.shortDescription ||
    product.fullDescription ||
    `${product.name} (${product.category}) at MTS Lab Kathmandu. Inspect specifications and enquire directly on WhatsApp.`;
  const canonical = product.seoCanonicalUrl?.trim() || `${SITE_URL}/shop/${product.slug}`;
  const ogImg = resolveAbsoluteSeoImageUrl(product.ogImageUrl || activeImage?.url || product.imageUrl);

  const availabilityToneClass = {
    emerald:
      'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/80',
    amber:
      'bg-[#B45309]/10 text-[#92400E] border-[#B45309]/25 dark:bg-[#B45309]/20 dark:text-[#FCD34D] dark:border-[#B45309]/40',
    sky:
      'bg-[#312E81]/10 text-[#312E81] border-[#312E81]/20 dark:bg-[#312E81]/35 dark:text-[#C7D2FE] dark:border-[#4338CA]/40',
    cyan:
      'bg-[#F1F5F9] text-[#475569] border-[#E2E8F0] dark:bg-[#1E293B] dark:text-[#CBD5E1] dark:border-[#334155]',
    rose:
      'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/80',
  }[availability.tone];

  const AvailabilityIcon =
    availability.status === 'IN_STOCK'
      ? CheckCircle2
      : availability.status === 'LIMITED_STOCK' || availability.status === 'OUT_OF_STOCK'
      ? AlertTriangle
      : availability.status === 'ON_ORDER'
      ? Clock
      : HelpCircle;

  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#090D16] text-[#1E293B] dark:text-[#F8FAFC] flex flex-col transition-colors">
      <PageSeo
        title={seoTitle}
        description={seoDesc}
        canonical={canonical}
        ogType="product"
        ogTitle={product.ogTitle?.trim() || seoTitle}
        ogDescription={product.ogDescription?.trim() || seoDesc}
        ogImage={ogImg}
        twitterCard={shopConfig?.seo?.twitterCardType || 'summary_large_image'}
        jsonLd={[getOrganizationJsonLd(), getWebSiteJsonLd(), ...getShopProductJsonLd(product)]}
        noindex={Boolean(product.noIndex)}
        nofollow={Boolean(product.noIndex)}
      />

      <main className="flex-1 pt-[calc(84px+env(safe-area-inset-top,0px))] sm:pt-24 lg:pt-28 pb-28 md:pb-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10 sm:space-y-12">
          {/* 1. Top Bar: Back Button + Breadcrumb */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav
              aria-label="Breadcrumb"
              className="flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-[#94A3B8] flex-wrap"
            >
              <Link to="/" className="hover:text-[#111318] dark:hover:text-white transition-colors">
                Home
              </Link>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <Link to="/shop" className="hover:text-[#111318] dark:hover:text-white transition-colors">
                Shop
              </Link>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <Link
                to={`/shop?category=${encodeURIComponent(product.category)}`}
                className="hover:text-[#111318] dark:hover:text-white transition-colors"
              >
                {product.category}
              </Link>
              <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="text-[#1E293B] dark:text-[#F8FAFC] font-semibold truncate max-w-[260px]">
                {product.name}
              </span>
            </nav>

            <Link
              to="/shop"
              className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3.5 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#111827] text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#1E293B] dark:hover:border-[#475569] text-xs font-semibold transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Shop</span>
            </Link>
          </div>

          {/* Main 2-Column Hardware Showcase */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            {/* 2. Hardware Gallery (object-contain on clean neutral frame + touch swipe & keyboard) */}
            <div
              className="lg:col-span-6 space-y-3.5"
              tabIndex={gallery.length > 1 ? 0 : undefined}
              onKeyDown={(e) => {
                if (gallery.length <= 1) return;
                const currentIdx = Math.max(0, gallery.findIndex((g) => g.url === activeImage?.url));
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  const next = gallery[(currentIdx - 1 + gallery.length) % gallery.length];
                  setSelectedImageUrl(next.url);
                  setImageError(false);
                  setImageLoaded(false);
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  const next = gallery[(currentIdx + 1) % gallery.length];
                  setSelectedImageUrl(next.url);
                  setImageError(false);
                  setImageLoaded(false);
                }
              }}
              onTouchStart={(e) => {
                if (gallery.length <= 1) return;
                galleryTouchStartXRef.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                if (gallery.length <= 1 || galleryTouchStartXRef.current === null) return;
                const endX = e.changedTouches[0]?.clientX;
                const startX = galleryTouchStartXRef.current;
                galleryTouchStartXRef.current = null;
                if (typeof endX !== 'number' || Math.abs(endX - startX) < 40) return;
                const currentIdx = Math.max(0, gallery.findIndex((g) => g.url === activeImage?.url));
                const next =
                  endX > startX
                    ? gallery[(currentIdx - 1 + gallery.length) % gallery.length]
                    : gallery[(currentIdx + 1) % gallery.length];
                setSelectedImageUrl(next.url);
                setImageError(false);
                setImageLoaded(false);
              }}
            >
              <div className="relative aspect-square rounded-2xl sm:rounded-3xl overflow-hidden border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] p-5 sm:p-8 flex items-center justify-center shadow-2xs">
                {!imageLoaded && activeImage?.url && !imageError && (
                  <div className="absolute inset-0 z-10 pointer-events-none">
                    <ShopProductGallerySkeleton />
                  </div>
                )}
                {activeImage?.url && !imageError ? (
                  <picture className="w-full h-full flex items-center justify-center">
                    {getLocalWebpSource(activeImage.url) && (
                      <source srcSet={getLocalWebpSource(activeImage.url)} type="image/webp" />
                    )}
                    <img
                      ref={mainImgRef}
                      src={optimizeImageUrl(activeImage.url, { width: 960 })}
                      alt={activeImage.altText || product.name}
                      width={900}
                      height={900}
                      loading="eager"
                      decoding="async"
                      fetchPriority="high"
                      referrerPolicy="no-referrer"
                      onLoad={() => setImageLoaded(true)}
                      onError={() => {
                        setImageError(true);
                        setImageLoaded(true);
                      }}
                      className={cn(
                        'w-full h-full object-contain transition-opacity duration-200',
                        imageLoaded ? 'opacity-100' : 'opacity-0'
                      )}
                    />
                  </picture>
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-[#64748B] dark:text-[#94A3B8] bg-[#F8FAFC] dark:bg-slate-800/70 rounded-2xl p-6 text-center">
                    <Package className="w-16 h-16 opacity-45" aria-hidden="true" />
                    <span className="text-xs font-medium mt-3 text-[#475569] dark:text-[#CBD5E1]">
                      Image unavailable for {product.name}
                    </span>
                  </div>
                )}

                {gallery.length > 1 && imageLoaded && (
                  <>
                    <button
                      type="button"
                      aria-label="Previous product image"
                      onClick={() => {
                        const currentIdx = Math.max(0, gallery.findIndex((g) => g.url === activeImage?.url));
                        const prev = gallery[(currentIdx - 1 + gallery.length) % gallery.length];
                        setSelectedImageUrl(prev.url);
                        setImageError(false);
                        setImageLoaded(false);
                      }}
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full border border-[#E2E8F0] dark:border-[#334155] bg-white/95 dark:bg-[#111827]/95 text-[#1E293B] dark:text-[#F8FAFC] flex items-center justify-center shadow-xs hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] cursor-pointer transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Next product image"
                      onClick={() => {
                        const currentIdx = Math.max(0, gallery.findIndex((g) => g.url === activeImage?.url));
                        const next = gallery[(currentIdx + 1) % gallery.length];
                        setSelectedImageUrl(next.url);
                        setImageError(false);
                        setImageLoaded(false);
                      }}
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full border border-[#E2E8F0] dark:border-[#334155] bg-white/95 dark:bg-[#111827]/95 text-[#1E293B] dark:text-[#F8FAFC] flex items-center justify-center shadow-xs hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] cursor-pointer transition-colors"
                    >
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>

              {gallery.length > 1 && (
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2.5">
                  {gallery.map((img, idx) => {
                    const isSelected = activeImage?.url === img.url;
                    return (
                      <button
                        key={img.id || idx}
                        type="button"
                        onClick={() => {
                          setSelectedImageUrl(img.url);
                          setImageError(false);
                          setImageLoaded(false);
                        }}
                        aria-label={`View image ${idx + 1} of ${product.name}`}
                        aria-pressed={isSelected}
                        className={cn(
                          'aspect-square rounded-xl overflow-hidden border-2 p-1.5 transition-all cursor-pointer bg-white dark:bg-[#111827] flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]',
                          isSelected
                            ? 'border-[#111318] dark:border-[#F8FAFC] ring-2 ring-[#1E293B]/20 dark:ring-[#F8FAFC]/25'
                            : 'border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#CBD5E1] dark:hover:border-[#334155]'
                        )}
                      >
                        <SafeImage
                          src={img.url}
                          optimize={{ width: 240 }}
                          useLocalWebp
                          alt={img.altText || `${product.name} view ${idx + 1}`}
                          width={160}
                          height={160}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-contain"
                          fallback={<Package className="w-5 h-5 text-[#64748B] opacity-50" aria-hidden="true" />}
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 3. Details, Compatibility, Pricing & WhatsApp Enquiry Card */}
            <div className="lg:col-span-6 space-y-6">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <span className="text-[#92400E] dark:text-[#F59E0B] tracking-wide">
                    {[product.brand, product.model, product.category].filter(Boolean).join(' · ') || 'MTS Lab Store'}
                  </span>
                  {product.sku && (
                    <span className="text-[#64748B] dark:text-[#94A3B8] font-mono tabular-nums">
                      · SKU: {product.sku}
                    </span>
                  )}
                </div>

                <h1 className="text-2xl sm:text-[34px] font-semibold tracking-tight text-[#1E293B] dark:text-[#F8FAFC] leading-[1.15] text-balance">
                  {product.name}
                </h1>

                {product.shortDescription && (
                  <p className="text-sm sm:text-[15px] text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                    {product.shortDescription}
                  </p>
                )}
              </div>

              {/* Pricing & Enquiry Action Card */}
              <div className="rounded-2xl sm:rounded-3xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] p-5 sm:p-6 space-y-5 shadow-2xs">
                <div className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                  <div>
                    <p className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                      MTS Lab Price (NPR)
                    </p>
                    {(() => {
                      const base = Number(product.price ?? 0);
                      const disc =
                        product.discountPrice !== null && product.discountPrice !== undefined
                          ? Number(product.discountPrice)
                          : null;
                      const hasDisc =
                        disc !== null && Number.isFinite(disc) && disc > 0 && disc < base;
                      const eff = hasDisc ? disc! : base;
                      if (Number.isFinite(eff) && eff > 0) {
                        return (
                          <div className="flex items-baseline gap-2.5 flex-wrap mt-1 tabular-nums">
                            <span className="text-2xl sm:text-3xl font-bold text-[#111318] dark:text-white tracking-tight">
                              {formatNPR(eff, { decimals: 0 })}
                            </span>
                            {hasDisc && (
                              <span className="text-sm font-medium text-[#64748B] dark:text-[#94A3B8] line-through">
                                {formatNPR(base, { decimals: 0 })}
                              </span>
                            )}
                          </div>
                        );
                      }
                      return (
                        <p className="text-lg sm:text-xl font-bold text-[#111318] dark:text-white mt-1">
                          {product.priceLabel || 'Price on Request'}
                        </p>
                      );
                    })()}
                  </div>

                  <div className={cn('inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold', availabilityToneClass)}>
                    <AvailabilityIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{availability.label}</span>
                  </div>
                </div>

                {/* Primary WhatsApp & Call Actions */}
                <div className="flex flex-col sm:flex-row gap-3">
                  <ShopWhatsAppButton
                    product={product}
                    source="PRODUCT_DETAIL"
                    whatsappConfig={shopConfig?.whatsapp}
                    size="lg"
                    className="flex-1"
                  />
                  <a
                    href="tel:9869276668"
                    className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 rounded-2xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#334155] dark:hover:border-[#475569] text-sm font-semibold transition-colors"
                  >
                    <Phone className="w-4 h-4" aria-hidden="true" />
                    Call Lab
                  </a>
                </div>

                <div className="flex items-start gap-2.5 text-xs text-[#64748B] dark:text-[#94A3B8] pt-1 leading-relaxed">
                  <ShieldCheck className="w-4 h-4 text-[#475569] dark:text-[#CBD5E1] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    {shopConfig?.whatsapp?.enquiryIntroText ||
                      'Direct enquiry connects with our New Road Kathmandu lab (+977 9869276668) to confirm stock, compatibility, and branch pickup or installation.'}
                  </span>
                </div>
              </div>

              {/* AEO Quick Answer Summary */}
              {product.aeoDirectAnswer && (
                <div className="rounded-2xl sm:rounded-3xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#111827] p-5 space-y-2">
                  <p className="text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] flex items-center gap-1.5">
                    <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    Quick Answer &amp; Lab Summary
                  </p>
                  <p className="text-sm text-[#1E293B] dark:text-[#CBD5E1] leading-relaxed">
                    {product.aeoDirectAnswer}
                  </p>
                </div>
              )}

              {/* Full Description & Technical Notes */}
              {(product.fullDescription || product.description || specs.technicalDetails) && (
                <div className="rounded-2xl sm:rounded-3xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] p-5 sm:p-6 space-y-3">
                  <h2 className="text-[15px] sm:text-base font-semibold text-[#1E293B] dark:text-[#F8FAFC] flex items-center gap-2">
                    <Layers className="w-4 h-4 text-[#475569] dark:text-[#CBD5E1]" aria-hidden="true" />
                    Product Overview &amp; Technical Details
                  </h2>
                  {(product.fullDescription || product.description) && (
                    <p className="text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed whitespace-pre-line">
                      {product.fullDescription || product.description}
                    </p>
                  )}
                  {specs.technicalDetails && (
                    <p className="text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B] whitespace-pre-line">
                      {specs.technicalDetails}
                    </p>
                  )}
                </div>
              )}

              {/* Specifications & Compatibility Table */}
              {specRows.length > 0 && (
                <div className="rounded-2xl sm:rounded-3xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#1E293B]/60 flex items-center gap-2">
                    <Cpu className="w-4 h-4 text-[#475569] dark:text-[#CBD5E1]" aria-hidden="true" />
                    <h2 className="text-[15px] sm:text-base font-semibold text-[#1E293B] dark:text-[#F8FAFC]">
                      Specifications &amp; Compatibility
                    </h2>
                  </div>
                  <dl className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B] text-sm">
                    {specRows.map((row, idx) => (
                      <div key={`${row.label}-${idx}`} className="px-5 py-3 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                        <dt className="font-medium text-[#64748B] dark:text-[#94A3B8] flex items-center gap-1.5">
                          <Tag className="w-3 h-3 opacity-60 shrink-0 hidden sm:inline" aria-hidden="true" />
                          {row.label}
                        </dt>
                        <dd className="sm:col-span-2 font-semibold text-[#1E293B] dark:text-[#F8FAFC] tabular-nums">
                          {row.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}

              {/* Authored AEO Product FAQs (matching FAQPage JSON-LD) */}
              {validFaqs.length > 0 && (
                <div className="rounded-2xl sm:rounded-3xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden">
                  <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-[#1E293B] bg-[#F8FAFC] dark:bg-[#1E293B]/60 flex items-center gap-2">
                    <HelpCircle className="w-4 h-4 text-[#475569] dark:text-[#CBD5E1]" aria-hidden="true" />
                    <h2 className="text-[15px] sm:text-base font-semibold text-[#1E293B] dark:text-[#F8FAFC]">
                      Frequently Asked Questions
                    </h2>
                  </div>
                  <div className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                    {validFaqs.map((faq) => {
                      const isOpen = openFaqId === faq.id;
                      return (
                        <div key={faq.id} className="px-5 py-2.5">
                          <button
                            type="button"
                            onClick={() => setOpenFaqId(isOpen ? null : faq.id)}
                            aria-expanded={isOpen}
                            className="w-full min-h-[44px] py-1.5 flex items-center justify-between gap-3 text-left text-sm font-semibold text-[#1E293B] dark:text-[#F8FAFC] cursor-pointer"
                          >
                            <span>{faq.question}</span>
                            <ChevronDown
                              className={cn(
                                'w-4 h-4 text-[#64748B] dark:text-[#94A3B8] shrink-0 transition-transform',
                                isOpen && 'rotate-180 text-[#111318] dark:text-[#F8FAFC]'
                              )}
                              aria-hidden="true"
                            />
                          </button>
                          {isOpen && (
                            <p className="pb-2 text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                              {faq.answer}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Related Published Products */}
          {relatedProducts.length > 0 && (
            <section className="pt-8 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-6">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] tracking-wide">
                    Explore Similar Stock
                  </p>
                  <h2 className="text-lg sm:text-[22px] font-semibold tracking-tight text-[#1E293B] dark:text-[#F8FAFC] mt-0.5">
                    Related Products
                  </h2>
                </div>
                <Link
                  to="/shop"
                  className="text-xs font-semibold text-[#111318] dark:text-[#F8FAFC] hover:underline"
                >
                  View Full Storefront
                </Link>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
                {relatedProducts.map((rel) => {
                  return (
                    <div
                      key={rel.id}
                      className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden flex flex-col justify-between"
                    >
                      <Link
                        to={`/shop/${rel.slug}`}
                        className="aspect-[4/3] bg-[#F8FAFC] dark:bg-slate-800/70 border-b border-[#E2E8F0] dark:border-[#1E293B] p-3 flex items-center justify-center overflow-hidden"
                      >
                        <SafeImage
                          src={rel.imageUrl}
                          optimize={{ width: 480 }}
                          useLocalWebp
                          alt={rel.name}
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-contain hover:scale-[1.03] transition-transform duration-300"
                          fallback={
                            <div className="w-full h-full flex flex-col items-center justify-center text-[#64748B] dark:text-[#94A3B8] text-center">
                              <Package className="w-8 h-8 opacity-45" aria-hidden="true" />
                              <span className="text-[11px] font-medium mt-1.5">Image unavailable</span>
                            </div>
                          }
                        />
                      </Link>
                      <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
                            {[rel.brand, rel.category].filter(Boolean).join(' · ') || 'MTS Lab Store'}
                          </p>
                          <Link to={`/shop/${rel.slug}`} className="block">
                            <h3 className="text-[14px] sm:text-[15px] font-semibold text-[#1E293B] dark:text-[#F8FAFC] line-clamp-2 hover:text-[#111318] dark:hover:text-white transition-colors">
                              {rel.name}
                            </h3>
                          </Link>
                        </div>
                        <div className="space-y-2 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                          <div className="flex items-baseline gap-1.5 flex-wrap tabular-nums">
                            {Number(rel.discountPrice || rel.price || 0) > 0 ? (
                              <span className="text-sm sm:text-base font-bold text-[#111318] dark:text-white">
                                {formatNPR(
                                  rel.discountPrice &&
                                    rel.discountPrice > 0 &&
                                    rel.discountPrice < rel.price
                                    ? rel.discountPrice
                                    : rel.price,
                                  { decimals: 0 }
                                )}
                              </span>
                            ) : (
                              <span className="text-xs font-semibold text-[#475569] dark:text-[#CBD5E1]">
                                {rel.priceLabel || 'Price on Request'}
                              </span>
                            )}
                          </div>
                          <Link
                            to={`/shop/${rel.slug}`}
                            className="w-full min-h-[44px] sm:min-h-[40px] rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#334155] dark:hover:border-[#475569] text-xs font-semibold inline-flex items-center justify-center transition-colors"
                          >
                            View Details
                          </Link>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </main>

      {/* Mobile Sticky Bottom Enquiry Bar (Stacked above MobileBottomNav) */}
      <div className="md:hidden fixed bottom-[calc(var(--bottom-nav-height,68px)+env(safe-area-inset-bottom,0px))] inset-x-0 z-30 bg-white/95 dark:bg-[#111827]/95 backdrop-blur-md border-t border-[#E2E8F0] dark:border-[#1E293B] px-4 py-2 flex items-center justify-between gap-3 shadow-lg">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] truncate tabular-nums">
            {Number(product.discountPrice || product.price || 0) > 0
              ? formatNPR(
                  product.discountPrice &&
                    product.discountPrice > 0 &&
                    product.discountPrice < product.price
                    ? product.discountPrice
                    : product.price,
                  { decimals: 0 }
                )
              : product.category || 'MTS Lab'}
          </p>
          <p className="text-xs sm:text-sm font-semibold text-[#1E293B] dark:text-white truncate">
            {product.name}
          </p>
        </div>
        <ShopWhatsAppButton
          product={product}
          source="PRODUCT_DETAIL"
          whatsappConfig={shopConfig?.whatsapp}
          size="md"
          className="shrink-0 min-h-[44px]"
        />
      </div>

      <Footer className="pb-[calc(6.75rem+var(--bottom-nav-reserved,0px))] md:pb-[calc(2.5rem+var(--bottom-nav-reserved,0px))]" />
    </div>
  );
}
