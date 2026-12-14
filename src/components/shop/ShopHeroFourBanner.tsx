import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { sanitizeShopCtaUrl, type ShopBannerRecord } from '@/types/shop';
import { ChevronLeft, ChevronRight, ArrowRight } from 'lucide-react';

interface ShopHeroFourBannerProps {
  heroSlides: ShopBannerRecord[];
  staticBanners?: {
    slot1: ShopBannerRecord | null;
    slot2: ShopBannerRecord | null;
    slot3: ShopBannerRecord | null;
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
    desktopImageUrl: '/assets/images/shop-hero-showcase.jpg',
    tabletImageUrl: '/assets/images/shop-hero-showcase.jpg',
    mobileImageUrl: '/assets/images/shop-hero-showcase.jpg',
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
    desktopImageUrl: '/assets/images/phone_repair_lab_1786719222650.jpg',
    tabletImageUrl: '/assets/images/phone_repair_lab_1786719222650.jpg',
    mobileImageUrl: '/assets/images/phone_repair_lab_1786719222650.jpg',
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
    desktopImageUrl: '/assets/images/display-replacement.jpg',
    mobileImageUrl: '/assets/images/display-replacement.jpg',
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
    desktopImageUrl: '/assets/images/front-glass-change.jpg',
    mobileImageUrl: '/assets/images/front-glass-change.jpg',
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
    desktopImageUrl: '/assets/images/motherboard-repair.jpg',
    mobileImageUrl: '/assets/images/motherboard-repair.jpg',
    ctaText: 'Lab Standards',
    ctaUrl: '/services',
    placement: 'SHOP_STATIC_3',
    displayOrder: 3,
    status: 'ACTIVE',
    createdAt: '',
    updatedAt: '',
  },
};

function renderCtaLink(
  label: string,
  rawUrl: string | null | undefined,
  variant: 'primary' | 'secondary'
) {
  const safeUrl = sanitizeShopCtaUrl(rawUrl) || (rawUrl?.startsWith('#') ? rawUrl : null);
  const className = cn(
    'inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold transition-all',
    variant === 'primary'
      ? 'bg-cyan-400 hover:bg-cyan-300 text-slate-950 shadow-sm'
      : 'bg-white/15 hover:bg-white/25 text-white border border-white/25 backdrop-blur-xs'
  );

  if (!safeUrl) {
    return <span className={className}>{label}</span>;
  }
  if (safeUrl.startsWith('#')) {
    return (
      <a href={safeUrl} className={className}>
        <span>{label}</span>
        {variant === 'primary' && <ArrowRight className="w-3.5 h-3.5" />}
      </a>
    );
  }
  if (safeUrl.startsWith('/')) {
    return (
      <Link to={safeUrl} className={className}>
        <span>{label}</span>
        {variant === 'primary' && <ArrowRight className="w-3.5 h-3.5" />}
      </Link>
    );
  }
  return (
    <a href={safeUrl} target="_blank" rel="noopener noreferrer" className={className}>
      <span>{label}</span>
      {variant === 'primary' && <ArrowRight className="w-3.5 h-3.5" />}
    </a>
  );
}

function StaticBannerCard({
  banner,
  className,
}: {
  banner: ShopBannerRecord;
  className?: string;
}) {
  const safeUrl = sanitizeShopCtaUrl(banner.ctaUrl);
  const content = (
    <div
      className={cn(
        'group relative w-full h-full rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950 shadow-xs',
        className
      )}
    >
      <picture className="absolute inset-0 block w-full h-full">
        {banner.mobileImageUrl && (
          <source media="(max-width: 767px)" srcSet={banner.mobileImageUrl} />
        )}
        {banner.tabletImageUrl && (
          <source media="(max-width: 1023px)" srcSet={banner.tabletImageUrl} />
        )}
        <img
          src={banner.desktopImageUrl}
          alt={banner.title}
          referrerPolicy="no-referrer"
          onError={(e) => {
            const img = e.currentTarget;
            if (!img.dataset.fallbackApplied) {
              img.dataset.fallbackApplied = '1';
              img.src = '/assets/images/shop-accessories-banner.jpg';
            }
          }}
          className="w-full h-full object-cover object-center opacity-85 group-hover:scale-105 transition-transform duration-500"
        />
      </picture>
      <div className="relative z-10 w-full h-full bg-gradient-to-t from-black/80 via-black/30 to-transparent p-3.5 md:p-2.5 lg:p-3.5 flex flex-col justify-end">
        {banner.subtitle && (
          <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-cyan-300 leading-none truncate">
            {banner.subtitle}
          </span>
        )}
        {banner.title && (
          <p className="text-sm md:text-xs lg:text-sm font-bold text-white leading-tight line-clamp-2 lg:line-clamp-1 mt-0.5">
            {banner.title}
          </p>
        )}
      </div>
    </div>
  );

  if (!safeUrl) {
    return <div className="block w-full h-full">{content}</div>;
  }
  if (safeUrl.startsWith('/')) {
    return (
      <Link to={safeUrl} className="block w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-2xl">
        {content}
      </Link>
    );
  }
  return (
    <a
      href={safeUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="block w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-2xl"
    >
      {content}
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
  const slides = useMemo(
    () => (heroSlides.length > 0 ? heroSlides : DEFAULT_HERO_SLIDES),
    [heroSlides]
  );

  // Respect explicit admin deactivation (when slot is configured in DB and inactive, keep null)
  const resolvedStaticBanners = useMemo(() => {
    const list: ShopBannerRecord[] = [];
    const configured = staticBanners?.configuredSlots;

    if (staticBanners?.slot1) {
      list.push(staticBanners.slot1);
    } else if (!configured?.slot1) {
      list.push(DEFAULT_STATIC_SLOTS.slot1);
    }

    if (staticBanners?.slot2) {
      list.push(staticBanners.slot2);
    } else if (!configured?.slot2) {
      list.push(DEFAULT_STATIC_SLOTS.slot2);
    }

    if (staticBanners?.slot3) {
      list.push(staticBanners.slot3);
    } else if (!configured?.slot3) {
      list.push(DEFAULT_STATIC_SLOTS.slot3);
    }

    return list;
  }, [staticBanners]);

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

  // Pause autoplay when tab is inactive
  useEffect(() => {
    const handleVisibility = () => {
      setIsTabVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Autoplay main slider (NEVER rotates static banners)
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

  return (
    <section
      ref={heroSectionRef as React.RefObject<HTMLElement>}
      aria-label="Featured repair laboratory showcase banners"
      data-testid="shop-four-banner-hero"
      className="relative z-10 w-full max-w-7xl lg:max-w-6xl mx-auto px-3.5 sm:px-6 pt-3.5 sm:pt-5 lg:pt-0 lg:pb-0"
    >
      {/* 4-Banner Layout: Single-column stack on Mobile (<640px), Proportional 12-col Grid on Tablet (md) & Desktop (lg) */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-3 md:gap-4 items-stretch md:h-[260px] lg:h-[310px]">
        {/* Position 1: Main Sliding Banner */}
        <div
          className={cn(
            'relative rounded-2xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950 shadow-sm',
            resolvedStaticBanners.length > 0 ? 'md:col-span-8' : 'md:col-span-12',
            'min-h-[210px] sm:min-h-[240px] md:min-h-0 md:h-full'
          )}
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          {slides.map((slide, idx) => {
            const isCurrent = idx === activeIndex;
            const slideCtaSafe = sanitizeShopCtaUrl(slide.ctaUrl);
            return (
              <div
                key={slide.id}
                aria-hidden={!isCurrent}
                className={cn(
                  'absolute inset-0 transition-opacity duration-500 ease-out',
                  isCurrent ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
                )}
              >
                <picture className="absolute inset-0 block w-full h-full">
                  {slide.mobileImageUrl && (
                    <source media="(max-width: 639px)" srcSet={slide.mobileImageUrl} />
                  )}
                  {slide.tabletImageUrl && (
                    <source media="(max-width: 1023px)" srcSet={slide.tabletImageUrl} />
                  )}
                  <img
                    src={slide.desktopImageUrl}
                    alt={slide.title}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      const img = e.currentTarget;
                      if (!img.dataset.fallbackApplied) {
                        img.dataset.fallbackApplied = '1';
                        img.src = '/assets/images/shop-hero-showcase.jpg';
                      }
                    }}
                    className="w-full h-full object-cover object-center opacity-85"
                  />
                </picture>

                <div className="absolute inset-0 bg-gradient-to-t sm:bg-gradient-to-r from-zinc-950/92 via-zinc-950/55 to-transparent p-4 pb-10 sm:px-12 sm:py-6 sm:pb-10 md:px-12 md:py-5 md:pb-10 lg:px-14 lg:py-7 lg:pb-11 flex flex-col justify-end md:justify-center">
                  <div className="max-w-lg space-y-1.5 sm:space-y-2">
                    {slide.subtitle && (
                      <p className="text-[10px] sm:text-xs font-bold uppercase tracking-[0.16em] text-cyan-400">
                        {slide.subtitle}
                      </p>
                    )}
                    <h1 className="text-lg sm:text-2xl lg:text-[26px] font-bold text-white leading-snug lg:leading-tight line-clamp-2">
                      {slide.title}
                    </h1>
                    {slide.promotionalDescription && (
                      <p className="text-xs sm:text-sm max-w-md text-zinc-200 line-clamp-2 leading-relaxed">
                        {slide.promotionalDescription}
                      </p>
                    )}
                    {(slide.ctaText || slide.secondaryCtaText) && (
                      <div className="pt-1 flex flex-wrap items-center gap-2.5">
                        {slide.ctaText &&
                          renderCtaLink(slide.ctaText, slideCtaSafe || slide.ctaUrl, 'primary')}
                        {slide.secondaryCtaText &&
                          renderCtaLink(slide.secondaryCtaText, slide.secondaryCtaUrl, 'secondary')}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Slider Arrows & Pagination Indicators */}
          {slides.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous hero banner"
                onClick={goPrev}
                className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 z-20 h-8 w-8 rounded-full bg-zinc-950/65 hover:bg-zinc-950/90 border border-white/15 text-white items-center justify-center backdrop-blur-xs transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="Next hero banner"
                onClick={goNext}
                className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 z-20 h-8 w-8 rounded-full bg-zinc-950/65 hover:bg-zinc-950/90 border border-white/15 text-white items-center justify-center backdrop-blur-xs transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-zinc-950/60 backdrop-blur-xs border border-white/10">
                {slides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Show banner slide ${idx + 1}`}
                    onClick={() => setActiveIndex(idx)}
                    className={cn(
                      'h-1.5 rounded-full transition-all cursor-pointer',
                      idx === activeIndex
                        ? 'w-6 bg-cyan-400'
                        : 'w-1.5 bg-white/45 hover:bg-white/75'
                    )}
                  />
                ))}
              </div>
            </>
          )}
        </div>

        {/* Positions 2, 3, 4: Independent Static Banners (NEVER auto-slide) */}
        {resolvedStaticBanners.length > 0 && (() => {
          const hasPairedSquareRow =
            resolvedStaticBanners.some((b) => b.placement === 'SHOP_STATIC_1') &&
            resolvedStaticBanners.some((b) => b.placement === 'SHOP_STATIC_2');

          return (
            <div
              data-testid="shop-static-banners-group"
              className={cn(
                'md:col-span-4 grid grid-cols-2 md:grid-cols-1 md:h-full min-h-0',
                resolvedStaticBanners.length === 1
                  ? 'gap-3 md:gap-4 md:grid-rows-1'
                  : resolvedStaticBanners.length === 2
                  ? 'gap-3 md:gap-3.5 md:grid-rows-2'
                  : 'gap-3 md:gap-2.5 lg:gap-3 md:grid-rows-3'
              )}
            >
              {resolvedStaticBanners.map((banner) => {
                const isPairedSquareCard =
                  hasPairedSquareRow &&
                  (banner.placement === 'SHOP_STATIC_1' || banner.placement === 'SHOP_STATIC_2');

                return (
                  <div
                    key={banner.id}
                    className={cn(
                      'rounded-2xl overflow-hidden relative md:min-h-0 md:h-full',
                      isPairedSquareCard
                        ? 'aspect-square md:aspect-auto'
                        : 'col-span-2 md:col-span-1 min-h-[112px] sm:min-h-[120px]'
                    )}
                  >
                    <StaticBannerCard banner={banner} />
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
