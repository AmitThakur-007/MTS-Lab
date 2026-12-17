import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { optimizeImageUrl } from '@/lib/imageOptimization';
import {
  resolveBannerDeviceConfig,
  resolveBannerImageForDevice,
  sanitizeShopCtaUrl,
  type ShopBannerDeviceViewport,
  type ShopBannerFocalPoint,
  type ShopBannerRecord,
} from '@/types/shop';
import { ChevronLeft, ChevronRight, ArrowRight, Layers } from 'lucide-react';

interface ShopHeroFourBannerProps {
  heroSlides: ShopBannerRecord[];
  staticBanners?: {
    slot1: ShopBannerRecord | null;
    slot2: ShopBannerRecord | null;
    slot3: ShopBannerRecord | null;
    items?: ShopBannerRecord[];
    configuredSlots?: {
      slot1: boolean;
      slot2: boolean;
      slot3: boolean;
    };
  };
  autoplayEnabled?: boolean;
  slideDurationMs?: number;
  heroSectionRef?: React.RefObject<HTMLElement | null>;
}

const DEFAULT_HERO_SLIDES: ShopBannerRecord[] = [
  {
    id: 'default-shop-hero-1',
    title: 'Precision Mobile & Tablet Repair Lab',
    subtitle: 'MTS LAB · KATHMANDU',
    promotionalDescription:
      'OEM-grade OLED displays, factory OCA glass lamination, certified battery restoration, and chip-level micro-soldering.',
    desktopImageUrl: '',
    tabletImageUrl: null,
    mobileImageUrl: null,
    ctaText: 'Browse Services',
    ctaUrl: '/services',
    secondaryCtaText: 'Track Repair',
    secondaryCtaUrl: '/track',
    placement: 'SHOP_HERO',
    displayOrder: 1,
    status: 'ACTIVE',
    createdAt: '',
    updatedAt: '',
  },
  {
    id: 'default-shop-hero-2',
    title: 'Genuine Parts & Diagnostic Excellence',
    subtitle: 'VERIFIED COMPONENTS',
    promotionalDescription:
      'Discover compatible displays, batteries, cameras, charging ports, and motherboard repair solutions across iPhone, Samsung, and Android.',
    desktopImageUrl: '',
    tabletImageUrl: null,
    mobileImageUrl: null,
    ctaText: 'Explore Devices',
    ctaUrl: '#browse-devices',
    secondaryCtaText: null,
    secondaryCtaUrl: null,
    placement: 'SHOP_HERO',
    displayOrder: 2,
    status: 'ACTIVE',
    createdAt: '',
    updatedAt: '',
  },
];

const DEFAULT_STATIC_SLOTS: {
  slot1: ShopBannerRecord;
  slot2: ShopBannerRecord;
  slot3: ShopBannerRecord;
} = {
  slot1: {
    id: 'default-static-1',
    title: 'iPhone Repair',
    subtitle: 'Apple Specialist',
    badgeText: 'iPhone Lab',
    desktopImageUrl: '',
    mobileImageUrl: null,
    ctaText: 'iPhone Lab',
    ctaUrl: '/shop?device=iphones',
    placement: 'SHOP_STATIC_1',
    displayOrder: 1,
    status: 'ACTIVE',
    createdAt: '',
    updatedAt: '',
  },
  slot2: {
    id: 'default-static-2',
    title: 'Android Repair',
    subtitle: 'Flagship & Series',
    badgeText: 'Android Lab',
    desktopImageUrl: '',
    mobileImageUrl: null,
    ctaText: 'Android Lab',
    ctaUrl: '/shop?device=android',
    placement: 'SHOP_STATIC_2',
    displayOrder: 2,
    status: 'ACTIVE',
    createdAt: '',
    updatedAt: '',
  },
  slot3: {
    id: 'default-static-3',
    title: 'Advanced Repair Lab',
    subtitle: 'IC & Micro-Solder',
    badgeText: 'Board Level',
    desktopImageUrl: '',
    mobileImageUrl: null,
    ctaText: 'Lab Standards',
    ctaUrl: '/services',
    placement: 'SHOP_STATIC_3',
    displayOrder: 3,
    status: 'ACTIVE',
    createdAt: '',
    updatedAt: '',
  },
};

function useViewportDevice(): ShopBannerDeviceViewport {
  const [viewport, setViewport] = useState<ShopBannerDeviceViewport>(() => {
    if (typeof window === 'undefined') return 'desktop';
    const w = window.innerWidth;
    if (w < 768) return 'mobile';
    if (w < 1280) return 'tablet';
    return 'desktop';
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mqMobile = window.matchMedia('(max-width: 767px)');
    const mqTablet = window.matchMedia('(min-width: 768px) and (max-width: 1279px)');

    const update = () => {
      if (mqMobile.matches) setViewport('mobile');
      else if (mqTablet.matches) setViewport('tablet');
      else setViewport('desktop');
    };

    update();
    mqMobile.addEventListener?.('change', update);
    mqTablet.addEventListener?.('change', update);
    return () => {
      mqMobile.removeEventListener?.('change', update);
      mqTablet.removeEventListener?.('change', update);
    };
  }, []);

  return viewport;
}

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

const ASPECT_RATIO_CLASS: Record<string, string> = {
  auto: '',
  '21/9': 'aspect-[21/9]',
  '16/9': 'aspect-video',
  '16/10': 'aspect-[16/10]',
  '3/2': 'aspect-[3/2]',
  '4/3': 'aspect-[4/3]',
  '1/1': 'aspect-square',
  '4/5': 'aspect-[4/5]',
};

function getOverlayBackground(intensity: 'none' | 'light' | 'medium' | 'dark', placement: string): string {
  if (intensity === 'none') return 'bg-transparent';
  const isTop = placement === 'top';
  const isCenter = placement === 'center';
  const isLeft = placement === 'left';
  const isRight = placement === 'right';

  if (intensity === 'light') {
    if (isTop) return 'bg-gradient-to-b from-slate-950/60 via-slate-950/20 to-transparent';
    if (isLeft) return 'bg-gradient-to-r from-slate-950/65 via-slate-950/25 to-transparent';
    if (isRight) return 'bg-gradient-to-l from-slate-950/65 via-slate-950/25 to-transparent';
    if (isCenter) return 'bg-slate-950/35';
    return 'bg-gradient-to-t from-slate-950/65 via-slate-950/20 to-transparent';
  }
  if (intensity === 'dark') {
    if (isTop) return 'bg-gradient-to-b from-slate-950/95 via-slate-950/70 to-slate-950/25';
    if (isLeft) return 'bg-gradient-to-r from-slate-950/95 via-slate-950/70 to-slate-950/25';
    if (isRight) return 'bg-gradient-to-l from-slate-950/95 via-slate-950/70 to-slate-950/25';
    if (isCenter) return 'bg-slate-950/70';
    return 'bg-gradient-to-t from-slate-950/95 via-slate-950/70 to-slate-950/25';
  }
  // medium
  if (isTop) return 'bg-gradient-to-b from-slate-950/85 via-slate-950/40 to-transparent';
  if (isLeft) return 'bg-gradient-to-r from-slate-950/85 via-slate-950/45 to-transparent';
  if (isRight) return 'bg-gradient-to-l from-slate-950/85 via-slate-950/45 to-transparent';
  if (isCenter) return 'bg-slate-950/50';
  return 'bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent';
}

function getSafeCssUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  return sanitizeShopCtaUrl(trimmed) || (trimmed.startsWith('#') ? trimmed : null);
}

function renderCtaLink(
  label: string,
  rawUrl: string | null | undefined,
  variant: 'primary' | 'secondary',
  compact = false,
  tone: 'dark-backdrop' | 'adaptive' = 'dark-backdrop'
) {
  const safeUrl = getSafeCssUrl(rawUrl);
  const className = cn(
    'inline-flex items-center gap-1 font-semibold transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2',
    tone === 'dark-backdrop'
      ? 'focus-visible:ring-[#FFFFFF] focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950'
      : 'focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]',
    compact
      ? 'px-2.5 py-1.5 rounded-lg text-[11px]'
      : 'px-4 py-2 min-h-[44px] sm:min-h-[38px] rounded-full text-xs gap-1.5',
    variant === 'primary'
      ? tone === 'adaptive'
        ? 'bg-[#111318] hover:bg-[#1E293B] text-white dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:border dark:border-[#334155] dark:text-[#F8FAFC] shadow-xs disabled:opacity-50 disabled:pointer-events-none'
        : 'mts-shop-hero-primary-cta keep-white bg-[#FFFFFF] dark:bg-[#FFFFFF] text-[#0F172A] dark:text-[#0F172A] hover:bg-[#F1F5F9] dark:hover:bg-[#F1F5F9] active:bg-[#E2E8F0] dark:active:bg-[#E2E8F0] active:scale-[0.99] border border-transparent shadow-md disabled:opacity-50 disabled:pointer-events-none'
      : tone === 'adaptive'
        ? 'bg-white hover:bg-[#F1F5F9] text-[#1E293B] border border-[#E2E8F0] dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:text-[#F8FAFC] dark:border-[#334155] disabled:opacity-50 disabled:pointer-events-none'
        : 'bg-white/15 dark:bg-white/15 hover:bg-white/25 dark:hover:bg-white/25 active:bg-white/30 text-[#FFFFFF] dark:text-[#FFFFFF] border border-white/25 dark:border-white/25 backdrop-blur-xs shadow-sm disabled:opacity-50 disabled:pointer-events-none'
  );

  if (!safeUrl) {
    return <span className={className}>{label}</span>;
  }
  if (safeUrl.startsWith('#')) {
    return (
      <a href={safeUrl} className={className}>
        <span>{label}</span>
        {variant === 'primary' && <ArrowRight className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />}
      </a>
    );
  }
  if (safeUrl.startsWith('/')) {
    return (
      <Link to={safeUrl} className={className}>
        <span>{label}</span>
        {variant === 'primary' && <ArrowRight className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />}
      </Link>
    );
  }
  return (
    <a href={safeUrl} target="_blank" rel="noopener noreferrer" className={className}>
      <span>{label}</span>
      {variant === 'primary' && <ArrowRight className={compact ? 'w-3 h-3' : 'w-3.5 h-3.5'} />}
    </a>
  );
}

function isLightHexColor(color?: string | null): boolean {
  if (!color || !color.startsWith('#')) return false;
  const hex = color.slice(1);
  if (hex.length !== 3 && hex.length !== 6) return false;
  const full =
    hex.length === 3
      ? hex
          .split('')
          .map((c) => c + c)
          .join('')
      : hex;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return false;
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.62;
}

function StaticBannerCard({
  banner,
  viewport,
  className,
}: {
  banner: ShopBannerRecord;
  viewport: ShopBannerDeviceViewport;
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const resolvedImageUrl = useMemo(
    () => resolveBannerImageForDevice(banner, viewport),
    [banner, viewport]
  );

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedImageUrl]);

  const cfg = useMemo(() => resolveBannerDeviceConfig(banner, viewport), [banner, viewport]);

  const mobileSrc = banner.mobileImageUrl
    ? optimizeImageUrl(banner.mobileImageUrl, { width: 800, quality: 'auto:good' })
    : null;
  const tabletSrc = banner.tabletImageUrl
    ? optimizeImageUrl(banner.tabletImageUrl, { width: 1000, quality: 'auto:good' })
    : null;
  const fallbackSrc = resolvedImageUrl
    ? optimizeImageUrl(resolvedImageUrl, { width: 1200, quality: 'auto:good' })
    : '';

  const showImage = Boolean(fallbackSrc) && !imgFailed;
  const hasCustomLightBg = !showImage && isLightHexColor(cfg.backgroundColor);
  const usesNeutralSurface = !showImage && !cfg.backgroundColor;

  const safePrimaryUrl = getSafeCssUrl(banner.ctaUrl);
  const safeSecondaryUrl = getSafeCssUrl(banner.secondaryCtaUrl);
  const hasInteractiveCtas = Boolean(
    (banner.ctaText && safePrimaryUrl) || (banner.secondaryCtaText && safeSecondaryUrl)
  );

  const useDarkContentPalette = showImage || (!usesNeutralSurface && !hasCustomLightBg);
  const ctaTone: 'dark-backdrop' | 'adaptive' = useDarkContentPalette ? 'dark-backdrop' : 'adaptive';

  const borderClass =
    cfg.borderStyle === 'none'
      ? 'border-transparent'
      : cfg.borderStyle === 'solid'
      ? 'border-[#CBD5E1] dark:border-[#334155]'
      : 'border-[#E2E8F0] dark:border-[#1E293B]';

  const containerStyle: React.CSSProperties = {
    borderRadius: `${cfg.borderRadiusPx}px`,
    ...(cfg.backgroundColor ? { backgroundColor: cfg.backgroundColor } : {}),
    ...(cfg.minHeightPx ? { minHeight: `${cfg.minHeightPx}px` } : {}),
    ...(cfg.maxHeightPx ? { maxHeight: `${cfg.maxHeightPx}px` } : {}),
    ...(cfg.maxWidthPx ? { maxWidth: `${cfg.maxWidthPx}px` } : {}),
  };

  const alignmentWrapperClass = cn(
    'w-full h-full flex',
    cfg.horizontalAlign === 'center'
      ? 'justify-center'
      : cfg.horizontalAlign === 'right'
      ? 'justify-end'
      : 'justify-start'
  );

  const contentPlacementClass = cn(
    'relative z-10 w-full h-full flex flex-col',
    cfg.textPlacement === 'top'
      ? 'justify-start'
      : cfg.textPlacement === 'center'
      ? 'justify-center'
      : 'justify-end',
    cfg.textPlacement === 'right' || cfg.textAlign === 'right'
      ? 'items-end text-right'
      : cfg.textAlign === 'center'
      ? 'items-center text-center'
      : 'items-start text-left'
  );

  const innerContent = (
    <div
      data-testid={`static-banner-card-${banner.placement}`}
      style={containerStyle}
      className={cn(
        'group relative w-full h-full overflow-hidden border shadow-xs transition-shadow hover:shadow-md',
        borderClass,
        usesNeutralSurface
          ? 'bg-[#FFFFFF] dark:bg-[#111827]'
          : !cfg.backgroundColor && 'bg-white dark:bg-[#111827]',
        ASPECT_RATIO_CLASS[cfg.aspectRatio] || '',
        className
      )}
    >
      {showImage ? (
        <picture className="absolute inset-0 block w-full h-full">
          {mobileSrc && <source media="(max-width: 767px)" srcSet={mobileSrc} />}
          {tabletSrc && (
            <source media="(min-width: 768px) and (max-width: 1279px)" srcSet={tabletSrc} />
          )}
          <img
            src={fallbackSrc}
            alt={banner.title}
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            style={{ objectPosition: FOCAL_TO_CSS[cfg.focalPoint] || 'center center' }}
            className={cn(
              'w-full h-full transition-transform duration-500',
              cfg.objectFit === 'contain'
                ? 'object-contain p-2'
                : 'object-cover group-hover:scale-[1.03]'
            )}
          />
        </picture>
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none flex items-start justify-end p-3 opacity-25"
        >
          <Layers
            className={cn(
              'w-8 h-8',
              hasCustomLightBg || usesNeutralSurface
                ? 'text-slate-500 dark:text-slate-400'
                : 'text-white/50'
            )}
          />
        </div>
      )}

      <div
        style={{ padding: `${cfg.paddingPx}px` }}
        className={cn(
          contentPlacementClass,
          'overflow-hidden',
          useDarkContentPalette && 'mts-shop-hero-isolated',
          showImage ? getOverlayBackground(cfg.overlayIntensity, cfg.textPlacement) : ''
        )}
      >
        {banner.badgeText && (
          <span
            className={cn(
              'inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold tracking-wide mb-1',
              useDarkContentPalette
                ? 'bg-[#1E293B]/90 text-[#F8FAFC] border border-[#334155] backdrop-blur-xs'
                : 'bg-[#F1F5F9] text-[#1E293B] dark:bg-[#1E293B] dark:text-[#CBD5E1] border border-[#E2E8F0] dark:border-[#334155]'
            )}
          >
            {banner.badgeText}
          </span>
        )}

        {banner.subtitle && (
          <span
            className={cn(
              'text-[11px] font-semibold leading-tight line-clamp-1',
              useDarkContentPalette
                ? 'uppercase tracking-wider text-[#FBBF24] dark:text-[#FBBF24]'
                : 'tracking-wide text-[#92400E] dark:text-[#F59E0B]'
            )}
          >
            {banner.subtitle}
          </span>
        )}

        {banner.title && (
          <p
            className={cn(
              'text-[15px] font-semibold leading-snug line-clamp-2 mt-0.5',
              useDarkContentPalette
                ? 'text-[#FFFFFF] dark:text-[#FFFFFF] drop-shadow-[0_1px_2px_rgba(2,6,23,0.75)]'
                : 'text-[#1E293B] dark:text-[#F8FAFC]'
            )}
          >
            {banner.title}
          </p>
        )}

        {banner.promotionalDescription && (
          <p
            className={cn(
              'text-xs leading-snug line-clamp-2 lg:line-clamp-1 xl:line-clamp-2 mt-0.5',
              useDarkContentPalette
                ? 'text-[#CBD5E1] dark:text-[#CBD5E1]'
                : 'text-[#475569] dark:text-[#CBD5E1]'
            )}
          >
            {banner.promotionalDescription}
          </p>
        )}

        {(banner.ctaText || banner.secondaryCtaText) && (
          <div
            className={cn(
              'pt-1.5 flex flex-wrap items-center gap-1.5',
              cfg.textAlign === 'center'
                ? 'justify-center'
                : cfg.textAlign === 'right'
                ? 'justify-end'
                : 'justify-start'
            )}
          >
            {banner.ctaText &&
              (hasInteractiveCtas ? (
                renderCtaLink(banner.ctaText, banner.ctaUrl, 'primary', true, ctaTone)
              ) : (
                <span
                  className={cn(
                    'inline-flex items-center gap-1 text-[11px] font-semibold',
                    useDarkContentPalette
                      ? 'text-white'
                      : 'text-[#111318] dark:text-[#F8FAFC]'
                  )}
                >
                  {banner.ctaText}
                  <ArrowRight className="w-3 h-3" />
                </span>
              ))}
            {banner.secondaryCtaText &&
              (hasInteractiveCtas ? (
                renderCtaLink(banner.secondaryCtaText, banner.secondaryCtaUrl, 'secondary', true, ctaTone)
              ) : (
                <span
                  className={cn(
                    'inline-flex items-center text-[11px] font-medium',
                    useDarkContentPalette
                      ? 'text-slate-200'
                      : 'text-[#475569] dark:text-[#CBD5E1]'
                  )}
                >
                  {banner.secondaryCtaText}
                </span>
              ))}
          </div>
        )}
      </div>
    </div>
  );

  // Avoid nesting interactive <a>/<Link> inside outer <Link>
  if (!safePrimaryUrl || hasInteractiveCtas) {
    return <div className={alignmentWrapperClass}>{innerContent}</div>;
  }
  if (safePrimaryUrl.startsWith('#')) {
    return (
      <a
        href={safePrimaryUrl}
        className={cn(
          alignmentWrapperClass,
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1] rounded-2xl'
        )}
      >
        {innerContent}
      </a>
    );
  }
  if (safePrimaryUrl.startsWith('/')) {
    return (
      <Link
        to={safePrimaryUrl}
        className={cn(
          alignmentWrapperClass,
          'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1] rounded-2xl'
        )}
      >
        {innerContent}
      </Link>
    );
  }
  return (
    <a
      href={safePrimaryUrl}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        alignmentWrapperClass,
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1] rounded-2xl'
      )}
    >
      {innerContent}
    </a>
  );
}

export function ShopHeroFourBanner({
  heroSlides,
  staticBanners,
  autoplayEnabled = true,
  slideDurationMs = 5500,
  heroSectionRef,
}: ShopHeroFourBannerProps) {
  const viewport = useViewportDevice();
  const [failedHeroIds, setFailedHeroIds] = useState<Set<string>>(() => new Set());

  const slides = useMemo(
    () => (heroSlides.length > 0 ? heroSlides : DEFAULT_HERO_SLIDES),
    [heroSlides]
  );

  // Respect explicit admin deactivation, displayOrder sorting, and per-device visibility
  const resolvedStaticBanners = useMemo(() => {
    const configured = staticBanners?.configuredSlots;
    const rawItems =
      Array.isArray(staticBanners?.items) && staticBanners.items.length > 0
        ? [...staticBanners.items]
        : null;

    let candidates: ShopBannerRecord[] = [];
    if (rawItems) {
      candidates = rawItems;
    } else {
      if (staticBanners?.slot1) {
        candidates.push(staticBanners.slot1);
      } else if (!configured?.slot1) {
        candidates.push(DEFAULT_STATIC_SLOTS.slot1);
      }

      if (staticBanners?.slot2) {
        candidates.push(staticBanners.slot2);
      } else if (!configured?.slot2) {
        candidates.push(DEFAULT_STATIC_SLOTS.slot2);
      }

      if (staticBanners?.slot3) {
        candidates.push(staticBanners.slot3);
      } else if (!configured?.slot3) {
        candidates.push(DEFAULT_STATIC_SLOTS.slot3);
      }
    }

    return candidates
      .filter((banner) => resolveBannerDeviceConfig(banner, viewport).visible)
      .sort((a, b) => {
        const cfgA = resolveBannerDeviceConfig(a, viewport);
        const cfgB = resolveBannerDeviceConfig(b, viewport);
        const orderDiff = (Number(cfgA.order) || 99) - (Number(cfgB.order) || 99);
        if (orderDiff !== 0) return orderDiff;
        const slotA = cfgA.slotPosition ?? 9;
        const slotB = cfgB.slotPosition ?? 9;
        if (slotA !== slotB) return slotA - slotB;
        return a.placement.localeCompare(b.placement);
      });
  }, [staticBanners, viewport]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isTabVisible, setIsTabVisible] = useState(
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    if (activeIndex >= slides.length) {
      setActiveIndex(0);
    }
  }, [slides.length, activeIndex]);

  useEffect(() => {
    const handleVisibility = () => {
      setIsTabVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Autoplay main slider ONLY (NEVER rotates static banners)
  useEffect(() => {
    if (!autoplayEnabled || slides.length <= 1 || isHovered || !isTabVisible) {
      return;
    }
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, Math.max(2500, slideDurationMs));

    return () => window.clearInterval(timer);
  }, [autoplayEnabled, slideDurationMs, slides.length, isHovered, isTabVisible]);

  const goPrev = () => setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % slides.length);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || slides.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const diff = touchStartX.current - endX;
    if (Math.abs(diff) > 40) {
      if (diff > 0) goNext();
      else goPrev();
    }
    touchStartX.current = null;
  };

  const markHeroImgFailed = (id: string) => {
    setFailedHeroIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  };

  return (
    <section
      ref={heroSectionRef as React.RefObject<HTMLElement>}
      aria-label="Featured repair laboratory showcase banners"
      data-testid="shop-four-banner-hero"
      className="relative z-10 w-full max-w-7xl mx-auto px-3.5 sm:px-6 pt-3.5 sm:pt-5 lg:pt-0 lg:pb-0"
    >
      {/* Responsive 4-Banner Grid:
          - Mobile (<768px): Main slider on top + clean 2-col/1-col static slots underneath
          - Tablet (768px-1023px): Main slider full-width + 3 static cards side-by-side in 3 cols
          - Desktop (>=1024px): Balanced 2-track split (wide 21:9-proportioned hero + 16:9-proportioned 3-row static column) */}
      <div
        className={cn(
          'grid grid-cols-1 gap-3 lg:gap-3.5 min-[1440px]:gap-4 items-stretch',
          resolvedStaticBanners.length === 1
            ? 'lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_320px]'
            : resolvedStaticBanners.length > 1
            ? 'lg:grid-cols-[minmax(0,1fr)_240px] xl:grid-cols-[minmax(0,1fr)_256px] min-[1440px]:grid-cols-[minmax(0,1fr)_264px]'
            : 'lg:grid-cols-1',
          'lg:min-h-[340px] xl:min-h-[372px] min-[1440px]:min-h-[396px]'
        )}
      >
        {/* Position 1: Main Sliding Banner */}
        <div
          className={cn(
            'relative rounded-2xl overflow-hidden border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] shadow-sm min-w-0',
            'min-h-[248px] sm:min-h-[272px] md:min-h-[296px] lg:min-h-0 lg:h-full'
          )}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {slides.map((slide, idx) => {
            const isCurrent = idx === activeIndex;
            const slideCtaSafe = sanitizeShopCtaUrl(slide.ctaUrl);
            const fallbackHeroUrl = resolveBannerImageForDevice(slide, viewport);
            const heroErrorKey = `${slide.id}:${fallbackHeroUrl || ''}`;
            const showHeroImage = Boolean(fallbackHeroUrl) && !failedHeroIds.has(heroErrorKey);
            const slideCfg = resolveBannerDeviceConfig(slide, viewport);

            return (
              <div
                key={slide.id}
                aria-hidden={!isCurrent}
                className={cn(
                  'absolute inset-0 transition-opacity duration-500 ease-out',
                  showHeroImage && 'mts-shop-hero-isolated',
                  isCurrent ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
                )}
              >
                {showHeroImage ? (
                  <picture className="absolute inset-0 block w-full h-full bg-[#090D16]">
                    {slide.mobileImageUrl && (
                      <source
                        media="(max-width: 767px)"
                        srcSet={optimizeImageUrl(slide.mobileImageUrl, { width: 900, quality: 'auto:good' })}
                      />
                    )}
                    {slide.tabletImageUrl && (
                      <source
                        media="(min-width: 768px) and (max-width: 1279px)"
                        srcSet={optimizeImageUrl(slide.tabletImageUrl, { width: 1200, quality: 'auto:good' })}
                      />
                    )}
                    <img
                      src={optimizeImageUrl(fallbackHeroUrl!, { width: 1600, quality: 'auto:good' })}
                      alt={slide.title}
                      referrerPolicy="no-referrer"
                      onError={() => markHeroImgFailed(heroErrorKey)}
                      style={{ objectPosition: FOCAL_TO_CSS[slideCfg.focalPoint] || 'center center' }}
                      className={cn(
                        'w-full h-full',
                        slideCfg.objectFit === 'contain' ? 'object-contain' : 'object-cover'
                      )}
                    />
                  </picture>
                ) : (
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-[#FFFFFF] dark:bg-[#111827]"
                  />
                )}

                {showHeroImage && (
                  <>
                    <div
                      aria-hidden="true"
                      className="sm:hidden absolute inset-x-0 bottom-0 h-[78%] bg-gradient-to-t from-slate-950/90 via-slate-950/60 to-transparent pointer-events-none"
                    />
                    <div
                      aria-hidden="true"
                      className="hidden sm:block absolute inset-y-0 left-0 w-[82%] md:w-[72%] lg:w-[64%] bg-gradient-to-r from-slate-950/90 via-slate-950/60 to-transparent pointer-events-none"
                    />
                  </>
                )}

                <div
                  className={cn(
                    'absolute inset-0 z-10 p-4 pb-11 sm:px-14 sm:py-6 sm:pb-11 md:px-14 md:py-6 md:pb-12 lg:px-14 lg:py-6 lg:pb-12 flex flex-col justify-end md:justify-center overflow-hidden bg-transparent'
                  )}
                >
                  <div className="max-w-xl space-y-1.5 sm:space-y-2">
                    {slide.subtitle && (
                      <p
                        className={cn(
                          'text-[11px] sm:text-xs font-semibold',
                          showHeroImage
                            ? 'uppercase tracking-wider text-[#FBBF24] dark:text-[#FBBF24]'
                            : 'tracking-wide text-[#92400E] dark:text-[#F59E0B]'
                        )}
                      >
                        {slide.subtitle}
                      </p>
                    )}
                    <h1
                      className={cn(
                        'text-2xl sm:text-[28px] lg:text-[34px] font-semibold tracking-tight leading-[1.15] line-clamp-2',
                        showHeroImage
                          ? 'text-[#FFFFFF] dark:text-[#FFFFFF] drop-shadow-[0_1px_2px_rgba(2,6,23,0.75)]'
                          : 'text-[#1E293B] dark:text-[#F8FAFC]'
                      )}
                    >
                      {slide.title}
                    </h1>
                    {slide.promotionalDescription && (
                      <p
                        className={cn(
                          'text-sm max-w-md line-clamp-2 leading-relaxed',
                          showHeroImage
                            ? 'text-[#CBD5E1] dark:text-[#CBD5E1]'
                            : 'text-[#475569] dark:text-[#CBD5E1]'
                        )}
                      >
                        {slide.promotionalDescription}
                      </p>
                    )}
                    {(slide.ctaText || slide.secondaryCtaText) && (
                      <div className="pt-1.5 flex flex-wrap items-center gap-2.5">
                        {slide.ctaText &&
                          renderCtaLink(
                            slide.ctaText,
                            slideCtaSafe || slide.ctaUrl,
                            'primary',
                            false,
                            showHeroImage ? 'dark-backdrop' : 'adaptive'
                          )}
                        {slide.secondaryCtaText &&
                          renderCtaLink(
                            slide.secondaryCtaText,
                            slide.secondaryCtaUrl,
                            'secondary',
                            false,
                            showHeroImage ? 'dark-backdrop' : 'adaptive'
                          )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {slides.length > 1 && (() => {
            const currentSlide = slides[activeIndex] || slides[0];
            const currentUrl = currentSlide ? resolveBannerImageForDevice(currentSlide, viewport) : null;
            const currentErrorKey = currentSlide ? `${currentSlide.id}:${currentUrl || ''}` : '';
            const currentHasImage = Boolean(currentUrl) && Boolean(currentSlide) && !failedHeroIds.has(currentErrorKey);

            return (
              <>
                <button
                  type="button"
                  aria-label="Previous hero banner"
                  onClick={goPrev}
                  className={cn(
                    'hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 h-9 w-9 rounded-full items-center justify-center backdrop-blur-xs transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2',
                    currentHasImage
                      ? 'mts-shop-hero-isolated bg-[#1E293B]/90 dark:bg-[#1E293B]/90 hover:bg-[#334155] dark:hover:bg-[#334155] active:scale-95 border border-[#334155] dark:border-[#334155] text-[#F8FAFC] dark:text-[#F8FAFC] shadow-md focus-visible:ring-[#F8FAFC]'
                      : 'bg-white/95 hover:bg-white dark:bg-[#1E293B]/90 dark:hover:bg-[#334155] border border-[#E2E8F0] dark:border-[#334155] text-[#1E293B] dark:text-[#F8FAFC] focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]'
                  )}
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Next hero banner"
                  onClick={goNext}
                  className={cn(
                    'hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 h-9 w-9 rounded-full items-center justify-center backdrop-blur-xs transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2',
                    currentHasImage
                      ? 'mts-shop-hero-isolated bg-[#1E293B]/90 dark:bg-[#1E293B]/90 hover:bg-[#334155] dark:hover:bg-[#334155] active:scale-95 border border-[#334155] dark:border-[#334155] text-[#F8FAFC] dark:text-[#F8FAFC] shadow-md focus-visible:ring-[#F8FAFC]'
                      : 'bg-white/95 hover:bg-white dark:bg-[#1E293B]/90 dark:hover:bg-[#334155] border border-[#E2E8F0] dark:border-[#334155] text-[#1E293B] dark:text-[#F8FAFC] focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]'
                  )}
                >
                  <ChevronRight className="w-4 h-4" />
                </button>

                <div
                  className={cn(
                    'absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full backdrop-blur-xs border',
                    currentHasImage
                      ? 'mts-shop-hero-isolated bg-[#1E293B]/90 dark:bg-[#1E293B]/90 border-[#334155] dark:border-[#334155] shadow-sm'
                      : 'bg-white/95 dark:bg-[#1E293B]/90 border-[#E2E8F0] dark:border-[#334155]'
                  )}
                >
                  {slides.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-label={`Show banner slide ${idx + 1}`}
                      aria-current={idx === activeIndex ? 'true' : undefined}
                      onClick={() => setActiveIndex(idx)}
                      className={cn(
                        'h-1.5 rounded-full transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#FFFFFF]',
                        idx === activeIndex
                          ? currentHasImage
                            ? 'w-6 bg-[#FFFFFF] dark:bg-[#FFFFFF]'
                            : 'w-6 bg-[#111318] dark:bg-[#F8FAFC]'
                          : currentHasImage
                            ? 'w-2 bg-[#94A3B8]/70 hover:bg-[#CBD5E1] dark:bg-[#94A3B8]/70 dark:hover:bg-[#CBD5E1]'
                            : 'w-2 bg-[#CBD5E1] hover:bg-[#94A3B8] dark:bg-[#475569] dark:hover:bg-[#94A3B8]'
                      )}
                    />
                  ))}
                </div>
              </>
            );
          })()}
        </div>

        {/* Positions 2, 3, 4: Independent Static Slot Banners (NEVER auto-slide) */}
        {resolvedStaticBanners.length > 0 && (() => {
          const count = resolvedStaticBanners.length;
          return (
            <div
              data-testid="shop-static-banners-group"
              className={cn(
                'grid min-h-0 min-w-0 lg:h-full',
                'grid-cols-1 min-[360px]:grid-cols-2',
                count === 1
                  ? 'md:grid-cols-1 lg:grid-cols-1 lg:grid-rows-1'
                  : count === 2
                  ? 'md:grid-cols-2 lg:grid-cols-1 lg:grid-rows-2'
                  : 'md:grid-cols-3 lg:grid-cols-1 lg:grid-rows-3',
                'gap-2.5 sm:gap-3 lg:gap-2.5 min-[1440px]:gap-3'
              )}
            >
              {resolvedStaticBanners.map((banner, idx) => {
                const cfg = resolveBannerDeviceConfig(banner, viewport);
                const spanFullOnPairedOddMobile =
                  count === 3 && idx === 2 && !cfg.gridColSpan;

                const customColSpanClass =
                  cfg.gridColSpan === 2
                    ? 'min-[360px]:col-span-2 md:col-span-2 lg:col-span-1'
                    : cfg.gridColSpan === 3
                    ? 'min-[360px]:col-span-2 md:col-span-3 lg:col-span-1'
                    : spanFullOnPairedOddMobile
                    ? 'min-[360px]:col-span-2 md:col-span-1'
                    : '';

                const customRowSpanClass =
                  cfg.gridRowSpan === 2 ? 'lg:row-span-2' : '';

                const defaultMinHeightClass =
                  cfg.minHeightPx || cfg.aspectRatio !== 'auto'
                    ? ''
                    : spanFullOnPairedOddMobile
                    ? 'min-h-[116px] sm:min-h-[128px] md:min-h-[146px] lg:min-h-0'
                    : 'min-h-[126px] min-[390px]:min-h-[136px] md:min-h-[146px] lg:min-h-0';

                return (
                  <div
                    key={banner.id}
                    className={cn(
                      'relative min-h-0 min-w-0 lg:h-full',
                      customColSpanClass,
                      customRowSpanClass,
                      defaultMinHeightClass
                    )}
                  >
                    <StaticBannerCard banner={banner} viewport={viewport} />
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>
    </section>
  );
}
