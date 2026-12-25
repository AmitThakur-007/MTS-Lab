import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  buildBannerObjectPositionCss,
  DEFAULT_SLIDESHOW_TIMING_SETTINGS,
  PromotionalBannerRecord,
  sanitizeBannerCtaUrl,
  SlideshowTimingSettings,
} from '@/types/promotionalBanner';
import { cn } from '@/lib/utils';
import { getLocalWebpSource, optimizeImageUrl } from '@/lib/imageOptimization';
import { Skeleton } from '@/components/ui/skeleton';
import { SkeletonRegion } from '@/components/common/SkeletonShapes';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Pause,
  Play,
} from 'lucide-react';

export interface PromotionalBannerSlideshowProps {
  /** Preloaded banners for CMS Live Preview or parent-controlled rendering */
  banners?: PromotionalBannerRecord[];
  /** Optional timing override; otherwise fetched with public banners */
  settings?: SlideshowTimingSettings;
  /** Optional category filter when mounted on a public category section */
  categoryId?: string;
  /** Preview simulation mode */
  forcedViewport?: 'auto' | 'desktop' | 'tablet' | 'mobile';
  /** Preview light/dark override */
  forcedTheme?: 'inherit' | 'light' | 'dark';
  className?: string;
  /** Empty state callback or compact fallback */
  emptyMessage?: string;
}

const OVERLAY_GRADIENT_CLASS: Record<string, string> = {
  none: 'bg-transparent',
  subtle:
    'bg-gradient-to-r from-slate-950/60 via-slate-950/25 to-transparent',
  medium:
    'bg-gradient-to-r from-slate-950/80 via-slate-950/45 to-slate-950/15',
  strong:
    'bg-gradient-to-r from-slate-950/92 via-slate-950/72 to-slate-950/35',
};

export function PromotionalBannerSlideshow({
  banners: propBanners,
  settings: propSettings,
  categoryId,
  forcedViewport = 'auto',
  forcedTheme = 'inherit',
  className,
  emptyMessage = 'No active promotional banners scheduled right now.',
}: PromotionalBannerSlideshowProps) {
  const [fetchedBanners, setFetchedBanners] = useState<PromotionalBannerRecord[]>([]);
  const [fetchedSettings, setFetchedSettings] = useState<SlideshowTimingSettings>(
    DEFAULT_SLIDESHOW_TIMING_SETTINGS
  );
  const [loading, setLoading] = useState<boolean>(!propBanners);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPausedManually, setIsPausedManually] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [windowIsMobile, setWindowIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  const timerRef = useRef<number | null>(null);

  // Detect user reduced-motion preference & viewport width
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotion = () => setPrefersReducedMotion(mq.matches);
    syncMotion();
    mq.addEventListener?.('change', syncMotion);

    const handleResize = () => {
      setWindowIsMobile(window.innerWidth < 768);
    };
    window.addEventListener('resize', handleResize);

    const handleVisibility = () => {
      setIsTabHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      mq.removeEventListener?.('change', syncMotion);
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Fetch public banners + timing settings if rendered standalone
  useEffect(() => {
    if (propBanners) {
      setLoading(false);
      return;
    }
    let active = true;
    const qs = categoryId ? `?categoryId=${encodeURIComponent(categoryId)}` : '';
    fetch(`/api/public/promotional-banners${qs}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setFetchedBanners(Array.isArray(data.banners) ? data.banners : []);
        if (data.settings) setFetchedSettings(data.settings);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [propBanners, categoryId]);

  const activeBanners = useMemo(
    () => (propBanners ?? fetchedBanners).filter((b) => Boolean(b.desktopImageUrl || b.mobileImageUrl)),
    [propBanners, fetchedBanners]
  );

  const settings = propSettings ?? fetchedSettings;
  const totalSlides = activeBanners.length;

  useEffect(() => {
    if (currentIndex >= totalSlides && totalSlides > 0) {
      setCurrentIndex(0);
    }
  }, [currentIndex, totalSlides]);

  const goNext = useCallback(() => {
    if (totalSlides <= 1) return;
    setCurrentIndex((prev) => {
      if (prev + 1 >= totalSlides) {
        return settings.loop ? 0 : prev;
      }
      return prev + 1;
    });
  }, [totalSlides, settings.loop]);

  const goPrev = useCallback(() => {
    if (totalSlides <= 1) return;
    setCurrentIndex((prev) => {
      if (prev - 1 < 0) {
        return settings.loop ? totalSlides - 1 : 0;
      }
      return prev - 1;
    });
  }, [totalSlides, settings.loop]);

  const isAutoplayBlocked =
    !settings.autoplayEnabled ||
    totalSlides <= 1 ||
    isPausedManually ||
    isTabHidden ||
    (settings.pauseOnHover && isHovered) ||
    (settings.pauseOnFocus && isFocused);

  // Authoritative autoplay timer with guaranteed cleanup
  useEffect(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (isAutoplayBlocked) {
      return;
    }

    const delayMs = Math.max(1000, (Number(settings.slideDurationSeconds) || 5) * 1000);
    timerRef.current = window.setTimeout(() => {
      goNext();
    }, delayMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [isAutoplayBlocked, currentIndex, settings.slideDurationSeconds, goNext]);

  const effectiveMobileMode =
    forcedViewport === 'mobile'
      ? true
      : forcedViewport === 'desktop' || forcedViewport === 'tablet'
      ? false
      : windowIsMobile;

  const effectiveTransitionStyle = prefersReducedMotion ? 'none' : settings.transitionStyle;
  const transitionMs = effectiveTransitionStyle === 'none' ? 0 : settings.transitionDurationMs;

  if (loading) {
    return (
      <SkeletonRegion
        label="Loading promotional banners..."
        ariaLabel="Loading promotional banners"
        className="w-full motion-reduce:animate-none"
      >
        <Skeleton
          className={cn(
            'w-full rounded-2xl border border-[var(--border-default)] h-[320px] sm:h-[380px]',
            className
          )}
        />
      </SkeletonRegion>
    );
  }

  if (totalSlides === 0) {
    return (
      <div
        className={cn(
          'w-full rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--surface-secondary)] px-6 py-12 text-center text-sm text-[var(--text-muted)]',
          className
        )}
      >
        {emptyMessage}
      </div>
    );
  }

  const activeBanner = activeBanners[currentIndex] || activeBanners[0];
  const activeConfig = effectiveMobileMode ? activeBanner.mobileConfig : activeBanner.desktopConfig;

  const containerStyle: React.CSSProperties = {
    width: activeConfig.width || '100%',
    maxWidth: activeConfig.maxWidth || '100%',
    maxHeight: activeConfig.maxHeight || undefined,
    aspectRatio:
      activeConfig.aspectRatio && activeConfig.aspectRatio !== 'auto'
        ? activeConfig.aspectRatio
        : undefined,
    height:
      !activeConfig.aspectRatio || activeConfig.aspectRatio === 'auto'
        ? activeConfig.height || '420px'
        : undefined,
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Promotional Banners"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocusCapture={() => setIsFocused(true)}
      onBlurCapture={() => setIsFocused(false)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          goNext();
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          goPrev();
        }
      }}
      tabIndex={0}
      className={cn(
        'relative mx-auto overflow-hidden rounded-2xl border border-[var(--line)] shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] select-none',
        forcedTheme === 'light' && 'bg-[var(--surface)] text-[var(--ink)]',
        forcedTheme === 'dark' && 'bg-[var(--brand-fill)] text-[var(--on-brand)]',
        forcedTheme === 'inherit' && 'bg-[var(--brand-fill)] text-[var(--on-brand)]',
        className
      )}
      style={containerStyle}
    >
      {/* Slides Track */}
      {effectiveTransitionStyle === 'slide' ? (
        <div
          className="flex h-full w-full"
          style={{
            transform: `translate3d(-${currentIndex * 100}%, 0, 0)`,
            transition: `transform ${transitionMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
          }}
        >
          {activeBanners.map((banner, idx) => (
            <PromotionalSlideItem
              key={banner.id}
              banner={banner}
              isActive={idx === currentIndex}
              slideIndex={idx}
              effectiveMobileMode={effectiveMobileMode}
              forcedViewport={forcedViewport}
            />
          ))}
        </div>
      ) : (
        <div className="relative h-full w-full">
          {activeBanners.map((banner, idx) => {
            const isActive = idx === currentIndex;
            return (
              <div
                key={banner.id}
                aria-hidden={!isActive}
                className={cn(
                  'absolute inset-0 h-full w-full',
                  isActive ? 'opacity-100 z-10 pointer-events-auto' : 'opacity-0 z-0 pointer-events-none'
                )}
                style={{
                  transition:
                    effectiveTransitionStyle === 'fade'
                      ? `opacity ${transitionMs}ms ease-in-out`
                      : 'none',
                }}
              >
                <PromotionalSlideItem
                  banner={banner}
                  isActive={isActive}
                  slideIndex={idx}
                  effectiveMobileMode={effectiveMobileMode}
                  forcedViewport={forcedViewport}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* Playback Controls & Prev/Next */}
      {totalSlides > 1 && settings.showControls && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous promotional banner"
            className="absolute left-3 top-1/2 -translate-y-1/2 z-20 flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-slate-950/65 text-white border border-white/15 backdrop-blur-sm hover:bg-slate-900/90 transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next promotional banner"
            className="absolute right-3 top-1/2 -translate-y-1/2 z-20 flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-slate-950/65 text-white border border-white/15 backdrop-blur-sm hover:bg-slate-900/90 transition-colors cursor-pointer"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </>
      )}

      {/* Bottom Indicator Bar & Autoplay Pause/Resume */}
      {(totalSlides > 1 || settings.autoplayEnabled) && (
        <div className="absolute bottom-3 left-4 right-4 z-20 flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            {totalSlides > 1 &&
              settings.showIndicators &&
              activeBanners.map((b, idx) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setCurrentIndex(idx)}
                  aria-label={`Go to banner ${idx + 1}: ${b.title}`}
                  aria-current={idx === currentIndex ? 'true' : undefined}
                  className={cn(
                    'h-2 rounded-full transition-all cursor-pointer',
                    idx === currentIndex
                      ? 'w-7 bg-[var(--surface)] shadow-sm'
                      : 'w-2 bg-white/45 hover:bg-[var(--surface)]/75'
                  )}
                />
              ))}
          </div>

          {totalSlides > 1 && settings.autoplayEnabled && (
            <button
              type="button"
              onClick={() => setIsPausedManually((p) => !p)}
              aria-label={isPausedManually ? 'Resume slideshow autoplay' : 'Pause slideshow autoplay'}
              className="inline-flex items-center gap-1.5 rounded-full bg-slate-950/70 px-2.5 py-1 text-[11px] font-semibold text-white border border-white/15 backdrop-blur-sm hover:bg-[var(--brand-fill-hover)] cursor-pointer"
            >
              {isPausedManually ? (
                <>
                  <Play className="h-3 w-3" />
                  <span>Play</span>
                </>
              ) : (
                <>
                  <Pause className="h-3 w-3" />
                  <span>{settings.slideDurationSeconds}s</span>
                </>
              )}
            </button>
          )}
        </div>
      )}
    </section>
  );
}

interface PromotionalSlideItemProps {
  banner: PromotionalBannerRecord;
  isActive: boolean;
  slideIndex: number;
  effectiveMobileMode: boolean;
  forcedViewport: 'auto' | 'desktop' | 'tablet' | 'mobile';
}

function PromotionalSlideItem({
  banner,
  slideIndex,
  effectiveMobileMode,
  forcedViewport,
}: PromotionalSlideItemProps) {
  const config = effectiveMobileMode ? banner.mobileConfig : banner.desktopConfig;
  const objectPos = buildBannerObjectPositionCss(config);
  const safeCtaUrl = sanitizeBannerCtaUrl(banner.ctaUrl);
  const hasCta = Boolean(banner.ctaText && safeCtaUrl);

  const selectedForcedSrc = effectiveMobileMode
    ? banner.mobileImageUrl || banner.desktopImageUrl
    : banner.desktopImageUrl || banner.mobileImageUrl || '';

  const [imageFailed, setImageFailed] = useState(false);

  const optimizedDesktopSrc = optimizeImageUrl(
    banner.desktopImageUrl || banner.mobileImageUrl,
    { width: 1600 }
  );
  const optimizedMobileSrc = optimizeImageUrl(
    banner.mobileImageUrl || banner.desktopImageUrl,
    { width: 900 }
  );
  const optimizedForcedSrc = optimizeImageUrl(selectedForcedSrc, {
    width: effectiveMobileMode ? 900 : 1600,
  });

  useEffect(() => {
    setImageFailed(false);
  }, [optimizedDesktopSrc, optimizedMobileSrc, optimizedForcedSrc]);

  const imgStyle: React.CSSProperties = {
    objectFit: config.objectFit || 'cover',
    objectPosition: objectPos,
  };

  const alignmentClasses =
    banner.textAlign === 'center'
      ? 'items-center text-center'
      : banner.textAlign === 'right'
      ? 'items-end text-right'
      : 'items-start text-left';

  const contentPosClasses =
    banner.contentPosition === 'center'
      ? 'justify-center'
      : banner.contentPosition === 'right'
      ? 'justify-end'
      : 'justify-start';

  const overlayClass =
    OVERLAY_GRADIENT_CLASS[banner.overlayStrength] || OVERLAY_GRADIENT_CLASS.medium;

  const altText =
    (effectiveMobileMode ? banner.mobileImageMeta?.altText : banner.desktopImageMeta?.altText) ||
    banner.title;

  return (
    <div className="relative h-full w-full shrink-0 overflow-hidden bg-slate-950">
      {/* Single-variant responsive image loading via <picture> in live mode or exact asset in forced preview */}
      {imageFailed || (!optimizedDesktopSrc && !optimizedForcedSrc) ? (
        <div
          aria-hidden="true"
          className="h-full w-full bg-gradient-to-br from-slate-900 via-slate-950 to-indigo-950/80"
        />
      ) : forcedViewport === 'auto' && banner.mobileImageUrl ? (
        <picture className="block h-full w-full">
          <source media="(max-width: 767px)" srcSet={optimizedMobileSrc} />
          {getLocalWebpSource(banner.desktopImageUrl || banner.mobileImageUrl) && (
            <source
              srcSet={getLocalWebpSource(banner.desktopImageUrl || banner.mobileImageUrl)}
              type="image/webp"
            />
          )}
          <img
            src={optimizedDesktopSrc}
            alt={altText}
            loading={slideIndex === 0 ? 'eager' : 'lazy'}
            decoding={slideIndex === 0 ? 'sync' : 'async'}
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
            className="h-full w-full block"
            style={imgStyle}
          />
        </picture>
      ) : (
        <picture className="block h-full w-full">
          {getLocalWebpSource(selectedForcedSrc) && (
            <source srcSet={getLocalWebpSource(selectedForcedSrc)} type="image/webp" />
          )}
          <img
            src={optimizedForcedSrc}
            alt={altText}
            loading={slideIndex === 0 ? 'eager' : 'lazy'}
            decoding={slideIndex === 0 ? 'sync' : 'async'}
            referrerPolicy="no-referrer"
            onError={() => setImageFailed(true)}
            className="h-full w-full block"
            style={imgStyle}
          />
        </picture>
      )}

      {/* Contrast Protection Overlay */}
      <div aria-hidden="true" className={cn('absolute inset-0 pointer-events-none', overlayClass)} />

      {/* Promotional Text & CTA Overlay */}
      <div
        className={cn(
          'absolute inset-0 flex items-center px-5 py-8 sm:px-10 md:px-14',
          contentPosClasses
        )}
      >
        <div className={cn('flex flex-col max-w-2xl space-y-2.5 sm:space-y-3', alignmentClasses)}>
          {banner.eyebrowLabel && (
            <span
              className="inline-flex items-center rounded-full px-3 py-1 text-[10px] sm:text-xs font-extrabold uppercase tracking-[0.14em] text-white shadow-sm backdrop-blur-md border border-white/20"
              style={{ backgroundColor: `${banner.themeColor || '#6366F1'}CC` }}
            >
              {banner.eyebrowLabel}
            </span>
          )}

          <h2 className="text-xl sm:text-3xl md:text-4xl font-black tracking-tight text-white drop-shadow-sm leading-[1.15]">
            {banner.title}
          </h2>

          {banner.subtitle && (
            <p className="text-sm sm:text-lg font-bold text-indigo-100 drop-shadow-sm">
              {banner.subtitle}
            </p>
          )}

          {banner.promotionalDescription && (
            <p className="text-xs sm:text-sm text-slate-100/90 leading-relaxed max-w-xl line-clamp-3">
              {banner.promotionalDescription}
            </p>
          )}

          {banner.featureTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {banner.featureTags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-md bg-white/15 px-2 py-0.5 text-[10px] sm:text-[11px] font-semibold text-white backdrop-blur-sm border border-white/15"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}

          {hasCta && safeCtaUrl && (
            <div className="pt-1.5">
              {safeCtaUrl.startsWith('/') ? (
                <Link
                  to={safeCtaUrl}
                  className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 sm:px-5 sm:py-3 text-xs sm:text-sm font-bold text-white shadow-lg transition-transform hover:scale-[1.02] active:scale-[0.98]"
                  style={{ backgroundColor: banner.themeColor || '#6366F1' }}
                >
                  <span>{banner.ctaText}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : (
                <a
                  href={safeCtaUrl}
                  target={banner.ctaOpenInNewTab ? '_blank' : '_self'}
                  rel={banner.ctaOpenInNewTab ? 'noopener noreferrer' : undefined}
                  className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 sm:px-5 sm:py-3 text-xs sm:text-sm font-bold text-white shadow-lg transition-transform hover:scale-[1.02] active:scale-[0.98]"
                  style={{ backgroundColor: banner.themeColor || '#6366F1' }}
                >
                  <span>{banner.ctaText}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
