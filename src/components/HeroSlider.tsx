import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Wrench,
  ArrowRight,
  Clock,
  Battery,
  Zap,
  Layers,
  Tv,
  Cpu,
  CheckCircle2,
  Smartphone,
  Activity,
  Award,
  Play,
  Pause,
  ExternalLink,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { motion, AnimatePresence } from 'motion/react';
import { cn } from '@/lib/utils';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useRealtimeSync } from '@/services/realtime';
import { Tooltip } from '@/components/ui/tooltip';
import { getLocalWebpSource, optimizeImageUrl } from '@/lib/imageOptimization';
import {
  buildBannerObjectPositionCss,
  DEFAULT_SLIDESHOW_TIMING_SETTINGS,
  PromotionalBannerRecord,
  sanitizeBannerCtaUrl,
  SlideshowTimingSettings,
} from '@/types/promotionalBanner';

export interface SlideTheme {
  accentColor: string;
  accentGlow: string;
  pillBorder: string;
  glassBg: string;
  headerBorder: string;
  textColor: string;
}

interface PublicPromotionalBannersResponse {
  banners?: PromotionalBannerRecord[];
  settings?: SlideshowTimingSettings;
}

const DEFAULT_HERO_THEME: SlideTheme = {
  accentColor: '#38bdf8',
  accentGlow: 'rgba(56, 189, 248, 0.28)',
  pillBorder: 'rgba(56, 189, 248, 0.35)',
  glassBg: 'rgba(15, 23, 42, 0.45)',
  headerBorder: 'rgba(56, 189, 248, 0.22)',
  textColor: '#f0f9ff',
};

function hexToRgba(hex: string, alpha: number): string | null {
  const clean = (hex || '').trim().replace('#', '');
  if (!/^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(clean)) return null;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function getSlideTheme(banner?: PromotionalBannerRecord | null): SlideTheme {
  if (!banner) return DEFAULT_HERO_THEME;

  const norm = `${banner.categoryName || ''} ${banner.eyebrowLabel || ''} ${banner.title || ''}`.toLowerCase();

  if (banner.themeColor && /^#[0-9a-f]{3,6}$/i.test(banner.themeColor)) {
    const glow = hexToRgba(banner.themeColor, 0.28);
    const pillBorder = hexToRgba(banner.themeColor, 0.38);
    const headerBorder = hexToRgba(banner.themeColor, 0.24);
    if (glow && pillBorder && headerBorder) {
      return {
        accentColor: banner.themeColor,
        accentGlow: glow,
        pillBorder,
        glassBg: 'rgba(15, 23, 42, 0.45)',
        headerBorder,
        textColor: '#f8fafc',
      };
    }
  }

  if (norm.includes('battery') || norm.includes('charging') || norm.includes('port')) {
    return {
      accentColor: '#10b981',
      accentGlow: 'rgba(16, 185, 129, 0.28)',
      pillBorder: 'rgba(16, 185, 129, 0.35)',
      glassBg: 'rgba(6, 78, 59, 0.35)',
      headerBorder: 'rgba(16, 185, 129, 0.25)',
      textColor: '#ecfdf5',
    };
  }

  if (norm.includes('display') || norm.includes('amoled') || norm.includes('120hz') || norm.includes('screen')) {
    return {
      accentColor: '#e4e4e7',
      accentGlow: 'rgba(228, 228, 231, 0.22)',
      pillBorder: 'rgba(228, 228, 231, 0.35)',
      glassBg: 'rgba(24, 24, 27, 0.58)',
      headerBorder: 'rgba(228, 228, 231, 0.25)',
      textColor: '#f4f4f5',
    };
  }

  if (norm.includes('laser') || norm.includes('housing') || norm.includes('back')) {
    return {
      accentColor: '#ec4899',
      accentGlow: 'rgba(236, 72, 153, 0.28)',
      pillBorder: 'rgba(236, 72, 153, 0.35)',
      glassBg: 'rgba(80, 7, 36, 0.35)',
      headerBorder: 'rgba(236, 72, 153, 0.25)',
      textColor: '#fdf2f8',
    };
  }

  if (norm.includes('ic') || norm.includes('motherboard') || norm.includes('soldering') || norm.includes('chip')) {
    return {
      accentColor: '#f59e0b',
      accentGlow: 'rgba(245, 158, 11, 0.28)',
      pillBorder: 'rgba(245, 158, 11, 0.35)',
      glassBg: 'rgba(69, 26, 3, 0.35)',
      headerBorder: 'rgba(245, 158, 11, 0.25)',
      textColor: '#fffbeb',
    };
  }

  return DEFAULT_HERO_THEME;
}

function getBadgeIcon(categoryName?: string | null, title?: string) {
  const norm = `${categoryName || ''} ${title || ''}`.toLowerCase();
  if (norm.includes('battery')) return Battery;
  if (norm.includes('charging') || norm.includes('zap') || norm.includes('port')) return Zap;
  if (norm.includes('screen') || norm.includes('display')) return Smartphone;
  if (norm.includes('laser') || norm.includes('layer') || norm.includes('back')) return Layers;
  if (norm.includes('tv')) return Tv;
  if (norm.includes('cpu') || norm.includes('motherboard') || norm.includes('ic')) return Cpu;
  if (norm.includes('shield')) return ShieldCheck;
  if (norm.includes('clock') || norm.includes('express')) return Clock;
  return Wrench;
}

function getFeatureIcon(featureText: string): React.ElementType {
  const norm = (featureText || '').toLowerCase();
  if (norm.includes('health') || norm.includes('pulse') || norm.includes('restored')) return Activity;
  if (norm.includes('warrant') || norm.includes('guarantee') || norm.includes('shield')) return ShieldCheck;
  if (norm.includes('charge') || norm.includes('fast') || norm.includes('zap') || norm.includes('speed') || norm.includes('power')) return Zap;
  if (norm.includes('min') || norm.includes('express') || norm.includes('clock') || norm.includes('time') || norm.includes('hour')) return Clock;
  if (norm.includes('certif') || norm.includes('tech') || norm.includes('award') || norm.includes('pro') || norm.includes('expert')) return Award;
  if (norm.includes('tone') || norm.includes('oled') || norm.includes('pixel') || norm.includes('120hz') || norm.includes('screen')) return Smartphone;
  if (norm.includes('battery')) return Battery;
  return CheckCircle2;
}

export default function HeroSlider() {
  const [slides, setSlides] = useState<PromotionalBannerRecord[]>([]);
  const [settings, setSettings] = useState<SlideshowTimingSettings>(DEFAULT_SLIDESHOW_TIMING_SETTINGS);
  const [current, setCurrent] = useState(0);
  const [progressKey, setProgressKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [erroredImageKeys, setErroredImageKeys] = useState<Record<string, boolean>>({});
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  // Interaction & Autoplay Pause State
  const [isHovered, setIsHovered] = useState(false);
  const [isTouching, setIsTouching] = useState(false);
  const [isFocusWithin, setIsFocusWithin] = useState(false);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [isManuallyPaused, setIsManuallyPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const navigate = useNavigate();

  // Unified Pointer Swipe Tracking & focus fetch cooldown
  const pointerStartX = useRef<number | null>(null);
  const pointerStartY = useRef<number | null>(null);
  const isDragging = useRef(false);
  const lastFetchAtRef = useRef<number>(0);

  // Authoritative data fetch directly from Slideshow CMS public API
  const loadSlides = useCallback(async (opts?: { silent?: boolean; force?: boolean }) => {
    const isSilent = Boolean(opts?.silent);
    const shouldForce = opts?.force !== false;
    try {
      if (!isSilent) {
        setLoading(true);
      }
      lastFetchAtRef.current = Date.now();
      const data = await api.get<PublicPromotionalBannersResponse>(
        '/public/promotional-banners',
        shouldForce ? { forceFresh: true } : { ttl: 30000 }
      );
      const cmsBanners = Array.isArray(data?.banners)
        ? data.banners.filter((b) => Boolean(b?.desktopImageUrl || b?.mobileImageUrl))
        : [];
      setSlides(cmsBanners);
      if (data?.settings) {
        setSettings(data.settings);
      }
    } catch (err) {
      console.warn('[HERO SLIDER] Could not fetch Slideshow CMS banners:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSlides({ force: false });
  }, [loadSlides]);

  // Live Multi-device Real-Time Synchronization via Supabase & SSE Broadcast
  useRealtimeSync(
    ['promotionalbanner', 'promotionalbanners', 'promotional_banner', 'bannercategory', 'slideshowsettings'],
    () => {
      loadSlides({ silent: true, force: true });
    }
  );

  useEffect(() => {
    const handleFocus = () => {
      if (Date.now() - lastFetchAtRef.current < 30000) return;
      loadSlides({ silent: true, force: true });
    };
    const handleRealtimeEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ entity?: string }>).detail;
      const entity = String(detail?.entity || '').toLowerCase().replace(/[-_\s]/g, '');
      if (
        !entity ||
        entity.startsWith('promotionalbanner') ||
        entity.startsWith('bannercategory') ||
        entity.startsWith('slideshowsettings')
      ) {
        loadSlides({ silent: true, force: true });
      }
    };
    window.addEventListener('focus', handleFocus);
    window.addEventListener('mts-realtime-update', handleRealtimeEvent);
    return () => {
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('mts-realtime-update', handleRealtimeEvent);
    };
  }, [loadSlides]);

  // Responsive viewport listener for desktop vs smartphone image variants via matchMedia
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const syncViewport = () => setIsMobileViewport(mq.matches);
    syncViewport();
    mq.addEventListener('change', syncViewport);
    return () => mq.removeEventListener('change', syncViewport);
  }, []);

  // Detect prefers-reduced-motion
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mediaQuery.matches);
    const listener = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mediaQuery.addEventListener('change', listener);
    return () => mediaQuery.removeEventListener('change', listener);
  }, []);

  // Detect Tab Visibility
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const handleVisibility = () => {
      setIsTabHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Clamp active index safely whenever slides change
  useEffect(() => {
    if (slides.length > 0 && current >= slides.length) {
      setCurrent(0);
    }
  }, [slides.length, current]);

  const total = slides.length;
  const activeIndex = total > 0 ? Math.min(current, total - 1) : 0;
  const currentSlide = total > 0 ? slides[activeIndex] : null;

  // Broadcast current slide theme to Navbar so it smoothly blends with active hero
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const theme = getSlideTheme(currentSlide);
    window.dispatchEvent(
      new CustomEvent('mts-hero-slide-change', {
        detail: {
          slideId: currentSlide?.id || 'empty',
          title: currentSlide?.title || 'MTS LAB',
          theme,
          index: activeIndex,
        },
      })
    );
  }, [currentSlide, activeIndex]);

  const next = useCallback(() => {
    if (total <= 1) return;
    setCurrent((prev) => {
      if (prev >= total - 1) {
        return settings.loop ? 0 : prev;
      }
      return prev + 1;
    });
    setProgressKey((prev) => prev + 1);
  }, [total, settings.loop]);

  const prev = useCallback(() => {
    if (total <= 1) return;
    setCurrent((prev) => {
      if (prev <= 0) {
        return settings.loop ? total - 1 : 0;
      }
      return prev - 1;
    });
    setProgressKey((prev) => prev + 1);
  }, [total, settings.loop]);

  const goToSlide = (index: number) => {
    if (total <= 0) return;
    const clamped = Math.max(0, Math.min(total - 1, index));
    setCurrent(clamped);
    setProgressKey((prev) => prev + 1);
  };

  const handleToggleManualPause = () => {
    setIsManuallyPaused((wasPaused) => {
      const nextPaused = !wasPaused;
      if (!nextPaused) {
        // Explicit Play command resumes full countdown cleanly even while cursor/focus is on the hero control
        setIsHovered(false);
        setIsFocusWithin(false);
        setProgressKey((prev) => prev + 1);
      }
      return nextPaused;
    });
  };

  const autoplayDurationMs = Math.max(1000, (Number(settings.slideDurationSeconds) || 5) * 1000);

  // Determine effective paused state honoring Slideshow CMS timing configuration
  const isEffectivelyPaused =
    !settings.autoplayEnabled ||
    (settings.pauseOnHover && isHovered) ||
    isTouching ||
    (settings.pauseOnFocus && isFocusWithin) ||
    isTabHidden ||
    isManuallyPaused ||
    prefersReducedMotion;

  // Single authoritative timer reset cleanly on manual navigation, resume, or settings change
  useEffect(() => {
    if (isEffectivelyPaused || total <= 1) return;
    const timer = window.setTimeout(() => {
      next();
    }, autoplayDurationMs);
    return () => window.clearTimeout(timer);
  }, [next, isEffectivelyPaused, total, activeIndex, progressKey, autoplayDurationMs]);

  // Keyboard navigation
  useEffect(() => {
    if (total <= 1) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') prev();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [next, prev, total]);

  // Unified Pointer Swipe Handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (total <= 1) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerStartX.current = e.clientX;
    pointerStartY.current = e.clientY;
    isDragging.current = true;
    setIsTouching(true);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    setIsTouching(false);
    if (!isDragging.current || pointerStartX.current === null) return;
    const diffX = e.clientX - pointerStartX.current;
    const diffY = pointerStartY.current !== null ? Math.abs(e.clientY - pointerStartY.current) : 0;

    if (Math.abs(diffX) > 45 && Math.abs(diffX) > diffY) {
      if (diffX < 0) next();
      else prev();
    }

    pointerStartX.current = null;
    pointerStartY.current = null;
    isDragging.current = false;
  };

  const handlePointerCancel = () => {
    setIsTouching(false);
    pointerStartX.current = null;
    pointerStartY.current = null;
    isDragging.current = false;
  };

  // Initial Loading State (neutral dark skeleton preserving exact hero dimensions without hardcoded AI images)
  if (loading && !currentSlide) {
    return (
      <div
        className="mts-home-hero-shell relative w-full h-[100dvh] min-h-[580px] sm:min-h-[640px] max-h-[1050px] lg:h-[100svh] lg:min-h-[600px] lg:max-h-none overflow-hidden bg-slate-950 isolate"
        aria-label="Loading featured slideshow"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(56,189,248,0.12),_transparent_55%),radial-gradient(ellipse_at_bottom_left,_rgba(99,102,241,0.12),_transparent_55%)]" />
        <div className="mts-home-hero-content max-w-7xl 2xl:max-w-[1600px] mx-auto px-4 sm:px-8 lg:px-12 2xl:px-16 w-full h-full flex flex-col justify-center pt-24 sm:pt-32 lg:pt-28 pb-10 lg:pb-24 relative z-10">
          <div className="max-w-2xl space-y-4 animate-pulse">
            <div className="h-7 w-56 rounded-full bg-slate-800/80" />
            <div className="h-12 sm:h-16 w-full max-w-xl rounded-2xl bg-slate-800/70" />
            <div className="h-6 w-3/4 rounded-xl bg-slate-800/60" />
            <div className="h-5 w-2/3 rounded-xl bg-slate-800/50" />
          </div>
        </div>
      </div>
    );
  }

  // Clean Neutral Empty State when no eligible Slideshow CMS banners exist
  if (!currentSlide) {
    return (
      <div
        className="mts-home-hero-shell relative w-full h-[100dvh] min-h-[580px] sm:min-h-[640px] max-h-[1050px] lg:h-[100svh] lg:min-h-[600px] lg:max-h-none overflow-hidden bg-slate-950 isolate select-none"
        role="region"
        aria-label="MTS Lab Hero Section"
      >
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(56,189,248,0.16),_transparent_55%),radial-gradient(ellipse_at_bottom_left,_rgba(99,102,241,0.14),_transparent_55%)] pointer-events-none" />
        <div className="mts-home-hero-content max-w-7xl 2xl:max-w-[1600px] mx-auto px-4 sm:px-8 lg:px-12 2xl:px-16 w-full h-full flex flex-col justify-center pt-24 sm:pt-32 lg:pt-28 pb-10 lg:pb-24 relative z-10">
          <div className="mts-home-hero-stack max-w-2xl lg:max-w-3xl space-y-4 sm:space-y-5">
            <div
              className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900/75 backdrop-blur-md border text-slate-200 text-[11px] sm:text-xs font-bold uppercase tracking-wider shadow-sm"
              style={{ borderColor: DEFAULT_HERO_THEME.pillBorder }}
            >
              <Wrench className="w-3.5 h-3.5 shrink-0" style={{ color: DEFAULT_HERO_THEME.accentColor }} />
              <span>MTS LAB — SMARTPHONE REPAIR LAB</span>
            </div>

            <h1 className="mts-home-hero-title text-3xl sm:text-5xl md:text-6xl lg:text-6xl xl:text-7xl font-black text-white tracking-tight leading-[1.06] text-balance drop-shadow-md">
              Precision Smartphone Repair &amp; Refurbishment
            </h1>

            <p className="text-sm sm:text-base lg:text-lg text-slate-300 font-normal leading-relaxed max-w-xl text-balance">
              Certified display replacement, front glass lamination, laser back glass restoration, and battery calibration in New Road, Kathmandu.
            </p>

            <div className="mts-home-hero-cta-row flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4 pt-3">
              <Button
                onClick={() => navigate('/services?focus=search')}
                className="check-repair-price-button h-12 sm:h-13 px-7 sm:px-8 rounded-full shadow-xl flex items-center justify-center gap-2 group transition-all active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)] text-sm sm:text-base font-extrabold whitespace-nowrap"
              >
                <span>Check Repair Price</span>
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" />
              </Button>

              <Button
                onClick={() => navigate('/track')}
                className="track-repair-status-button h-12 sm:h-13 px-7 sm:px-8 rounded-full flex items-center justify-center gap-2 transition-all active:scale-95 cursor-pointer shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)] text-sm sm:text-base font-bold whitespace-nowrap"
              >
                <span>Track Repair Status</span>
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const BadgeIcon = getBadgeIcon(currentSlide.categoryName, currentSlide.title);
  const featuresList = Array.isArray(currentSlide.featureTags)
    ? currentSlide.featureTags.filter(Boolean)
    : [];
  const badgeText = currentSlide.eyebrowLabel || currentSlide.categoryName;
  const currentTheme = getSlideTheme(currentSlide);

  const desktopImage = currentSlide.desktopImageUrl;
  const mobileImage = currentSlide.mobileImageUrl || desktopImage;
  const activeImageSrc = isMobileViewport && currentSlide.mobileImageUrl ? mobileImage : desktopImage;
  const optimizedActiveSrc = optimizeImageUrl(activeImageSrc, {
    width: isMobileViewport ? 960 : 1920,
  });
  const optimizedMobileSrc = optimizeImageUrl(mobileImage, { width: 960 });
  const localWebpSrc = getLocalWebpSource(activeImageSrc);
  const localMobileWebpSrc = getLocalWebpSource(mobileImage);
  const activeViewportConfig = isMobileViewport ? currentSlide.mobileConfig : currentSlide.desktopConfig;
  const objectPositionCss = buildBannerObjectPositionCss(activeViewportConfig);
  const objectFitCss = activeViewportConfig?.objectFit || 'cover';
  const imageErrorKey = `${currentSlide.id}:${activeImageSrc}`;
  const isImageBroken = Boolean(erroredImageKeys[imageErrorKey]);

  const safeCtaUrl = sanitizeBannerCtaUrl(currentSlide.ctaUrl);
  const hasCta = Boolean(currentSlide.ctaText && safeCtaUrl);

  const effectiveTransitionStyle = prefersReducedMotion ? 'none' : settings.transitionStyle;
  const transitionDurationSec =
    effectiveTransitionStyle === 'none'
      ? 0
      : Math.max(0.15, (Number(settings.transitionDurationMs) || 500) / 1000);

  const alignmentClass =
    currentSlide.textAlign === 'center'
      ? 'items-center text-center'
      : currentSlide.textAlign === 'right'
      ? 'items-end text-right'
      : 'items-start text-left';

  const contentPositionClass =
    currentSlide.contentPosition === 'center'
      ? 'mx-auto'
      : currentSlide.contentPosition === 'right'
      ? 'ml-auto'
      : '';

  const overlayIntensity = currentSlide.overlayStrength || 'medium';

  return (
    <div
      className="mts-home-hero-shell relative w-full h-[100dvh] min-h-[580px] sm:min-h-[640px] max-h-[1050px] lg:h-[100svh] lg:min-h-[600px] lg:max-h-none overflow-hidden bg-slate-950 isolate select-none touch-pan-y"
      style={{ touchAction: 'pan-y' }}
      onMouseEnter={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('[data-hero-controls="true"]')) return;
        setIsHovered(true);
      }}
      onMouseLeave={() => setIsHovered(false)}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onFocus={(e) => {
        const target = e.target as HTMLElement | null;
        if (target?.closest('[data-hero-controls="true"]')) return;
        setIsFocusWithin(true);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsFocusWithin(false);
        }
      }}
      role="region"
      aria-roledescription="carousel"
      aria-label="MTS Lab Promotional Hero Slideshow"
      aria-live={isEffectivelyPaused ? 'polite' : 'off'}
    >
      <style>{`
        @keyframes heroSlideProgressAnim {
          0% { width: 0%; }
          100% { width: 100%; }
        }
      `}</style>

      <AnimatePresence initial={false}>
        <motion.div
          key={currentSlide.id || activeIndex}
          initial={
            effectiveTransitionStyle === 'none'
              ? false
              : effectiveTransitionStyle === 'slide'
              ? { opacity: 0.4, x: 40 }
              : { opacity: 0 }
          }
          animate={{ opacity: 1, x: 0 }}
          exit={
            effectiveTransitionStyle === 'none'
              ? undefined
              : effectiveTransitionStyle === 'slide'
              ? { opacity: 0.4, x: -40 }
              : { opacity: 0 }
          }
          transition={{ duration: transitionDurationSec, ease: 'easeInOut' }}
          className="absolute inset-0"
        >
          {!isImageBroken && activeImageSrc ? (
            <motion.div
              initial={prefersReducedMotion ? false : { scale: 1.04 }}
              animate={{ scale: 1 }}
              transition={{ duration: 7, ease: 'easeOut' }}
              className="absolute inset-0"
            >
              <picture className="w-full h-full block">
                {localMobileWebpSrc && (
                  <source media="(max-width: 767px)" srcSet={localMobileWebpSrc} type="image/webp" />
                )}
                {currentSlide.mobileImageUrl && (
                  <source media="(max-width: 767px)" srcSet={optimizedMobileSrc} />
                )}
                {localWebpSrc && (
                  <source srcSet={localWebpSrc} type="image/webp" />
                )}
                <img
                  src={optimizedActiveSrc}
                  alt={
                    (isMobileViewport
                      ? currentSlide.mobileImageMeta?.altText
                      : currentSlide.desktopImageMeta?.altText) || currentSlide.title
                  }
                  width={1376}
                  height={768}
                  className={cn(
                    'w-full h-full block',
                    objectFitCss === 'contain' ? 'object-contain' : 'object-cover'
                  )}
                  style={{
                    objectPosition: objectPositionCss,
                    objectFit: objectFitCss,
                  }}
                  referrerPolicy="no-referrer"
                  loading={activeIndex === 0 ? 'eager' : 'lazy'}
                  decoding={activeIndex === 0 ? 'sync' : 'async'}
                  fetchPriority={activeIndex === 0 ? 'high' : 'auto'}
                  onError={() =>
                    setErroredImageKeys((prevState) => ({
                      ...prevState,
                      [imageErrorKey]: true,
                    }))
                  }
                />
              </picture>
            </motion.div>
          ) : (
            <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(56,189,248,0.18),_transparent_55%),radial-gradient(ellipse_at_bottom_left,_rgba(99,102,241,0.16),_transparent_55%)] bg-slate-950" />
          )}

          {/* Top Vignette Overlay for Header Contrast */}
          <div className="absolute inset-x-0 top-0 h-44 bg-gradient-to-b from-slate-950/85 via-slate-950/40 to-transparent pointer-events-none z-1" />

          {/* Responsive Contrast Overlay matching CMS overlayStrength */}
          {overlayIntensity !== 'none' && (
            <>
              <div
                className={cn(
                  'hidden md:block absolute inset-0 bg-gradient-to-r to-transparent pointer-events-none z-1',
                  overlayIntensity === 'strong'
                    ? 'from-slate-950 via-slate-950/85'
                    : overlayIntensity === 'subtle'
                    ? 'from-slate-950/70 via-slate-950/35'
                    : 'from-slate-950/90 via-slate-950/65'
                )}
              />
              <div
                className={cn(
                  'md:hidden absolute inset-0 bg-gradient-to-t pointer-events-none z-1',
                  overlayIntensity === 'strong'
                    ? 'from-slate-950 via-slate-950/90 to-slate-950/40'
                    : overlayIntensity === 'subtle'
                    ? 'from-slate-950/80 via-slate-950/45 to-slate-950/15'
                    : 'from-slate-950/95 via-slate-950/75 to-slate-950/25'
                )}
              />
            </>
          )}

          {/* Bottom Vignette Overlay */}
          <div className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-slate-950/90 via-slate-950/50 to-transparent pointer-events-none z-1" />
        </motion.div>
      </AnimatePresence>

      {/* Hero Content Container */}
      <div className="mts-home-hero-content max-w-7xl 2xl:max-w-[1600px] mx-auto px-4 sm:px-8 lg:px-12 2xl:px-16 w-full h-full flex flex-col justify-between pt-24 sm:pt-32 lg:pt-28 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:pb-10 lg:pb-24 relative z-10">
        {/* Main Slide Content */}
        <div
          className={cn(
            'flex-1 min-h-0 flex flex-col justify-center max-w-2xl lg:max-w-3xl my-auto',
            contentPositionClass,
            alignmentClass
          )}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={currentSlide.id || activeIndex}
              initial={prefersReducedMotion ? false : { y: 14, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={prefersReducedMotion ? undefined : { y: -10, opacity: 0 }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: 'easeOut' }}
              className={cn('mts-home-hero-stack space-y-3.5 sm:space-y-4 flex flex-col', alignmentClass)}
            >
              {/* Eyebrow / Category Badge */}
              {badgeText && (
                <div
                  className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-slate-900/75 backdrop-blur-md border text-slate-200 text-[11px] sm:text-xs font-bold uppercase tracking-wider shadow-sm transition-all duration-500"
                  style={{ borderColor: currentTheme.pillBorder }}
                >
                  <BadgeIcon
                    className="w-3.5 h-3.5 shrink-0 transition-colors duration-500"
                    style={{ color: currentTheme.accentColor }}
                  />
                  <span>{badgeText}</span>
                </div>
              )}

              {/* Title */}
              <h1 className="mts-home-hero-title text-3xl sm:text-5xl md:text-6xl lg:text-6xl xl:text-7xl font-black text-white tracking-tight leading-[1.06] text-balance drop-shadow-md">
                {currentSlide.title}
              </h1>

              {/* Subtitle */}
              {currentSlide.subtitle && (
                <p className="text-base sm:text-xl md:text-2xl font-bold text-slate-100/95 tracking-tight text-balance drop-shadow-xs">
                  {currentSlide.subtitle}
                </p>
              )}

              {/* Promotional Description */}
              {currentSlide.promotionalDescription && (
                <p className="text-sm sm:text-base lg:text-lg text-slate-200/90 font-normal leading-relaxed max-w-xl text-balance drop-shadow-xs">
                  {currentSlide.promotionalDescription}
                </p>
              )}

              {/* Feature Tags (only rendered when configured in Slideshow CMS) */}
              {featuresList.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {featuresList.map((feat, idx) => {
                    const FeatIcon = getFeatureIcon(feat);
                    return (
                      <span
                        key={`${feat}-${idx}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-900/75 backdrop-blur-md border border-slate-700/60 text-xs font-semibold text-slate-200 shadow-2xs transition-all duration-300"
                      >
                        <FeatIcon
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: currentTheme.accentColor }}
                        />
                        <span>{feat}</span>
                      </span>
                    );
                  })}
                </div>
              )}

              {/* CTA Action (rendered when CTA text and safe destination URL are configured) */}
              {hasCta && safeCtaUrl && (
                <div className="mts-home-hero-cta-row flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4 pt-3">
                  {safeCtaUrl.startsWith('/') ? (
                    <Button
                      onClick={() => navigate(safeCtaUrl)}
                      className="check-repair-price-button h-12 sm:h-13 px-7 sm:px-8 rounded-full shadow-xl flex items-center justify-center gap-2 group transition-all active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)] text-sm sm:text-base font-extrabold whitespace-nowrap"
                      style={{
                        boxShadow: `0 10px 30px -5px ${currentTheme.accentGlow}`,
                      }}
                    >
                      <span>{currentSlide.ctaText}</span>
                      <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" />
                    </Button>
                  ) : (
                    <a
                      href={safeCtaUrl}
                      target={currentSlide.ctaOpenInNewTab ? '_blank' : '_self'}
                      rel={currentSlide.ctaOpenInNewTab ? 'noopener noreferrer' : undefined}
                      className="check-repair-price-button h-12 sm:h-13 px-7 sm:px-8 rounded-full shadow-xl inline-flex items-center justify-center gap-2 group transition-all active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)] text-sm sm:text-base font-extrabold whitespace-nowrap"
                      style={{
                        boxShadow: `0 10px 30px -5px ${currentTheme.accentGlow}`,
                      }}
                    >
                      <span>{currentSlide.ctaText}</span>
                      {currentSlide.ctaOpenInNewTab ? (
                        <ExternalLink className="w-4 h-4 shrink-0" />
                      ) : (
                        <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0" />
                      )}
                    </a>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Bottom-Left Unified Slideshow Controls: Counter -> Progress Bar -> Pause/Play -> Previous -> Next */}
        {total > 1 && (
          <div className="mts-home-hero-controls flex items-center justify-start w-full min-w-0 pt-4 pr-16 sm:pr-0 lg:pt-0 lg:pr-0 lg:absolute lg:bottom-8 lg:left-0 lg:right-0 lg:px-12 2xl:px-16 lg:z-20 lg:pointer-events-none">
            <div
              data-hero-controls="true"
              className="flex items-center w-full min-w-0 max-w-full gap-1.5 min-[375px]:gap-2.5 sm:gap-3.5 lg:inline-flex lg:w-auto lg:pointer-events-auto"
              role="group"
              aria-label="Slideshow playback and navigation controls"
            >
              {/* 1. Slide Counter (e.g. 01 / 02) */}
              <div className="flex items-baseline gap-1 font-mono select-none shrink-0 whitespace-nowrap tabular-nums">
                <span className="font-black text-white text-sm min-[375px]:text-base sm:text-lg tracking-tight">
                  {String(activeIndex + 1).padStart(2, '0')}
                </span>
                <span className="text-slate-300 font-bold text-xs sm:text-sm">
                  / {String(total).padStart(2, '0')}
                </span>
              </div>

              {/* 2. Progress Indicator Bar */}
              {settings.showIndicators && (
                <div
                  data-hero-indicators="true"
                  className={cn(
                    'flex-1 min-w-0 overflow-hidden flex items-center justify-center lg:flex-initial lg:justify-start lg:max-w-full',
                    total > 12
                      ? 'gap-[1px] min-[430px]:gap-0.5 sm:gap-1.5 lg:gap-2'
                      : total > 6
                        ? 'gap-0.5 min-[375px]:gap-1 sm:gap-1.5 lg:gap-2'
                        : 'gap-1 min-[375px]:gap-1.5 sm:gap-2'
                  )}
                >
                  {slides.map((slideItem, i) => {
                    const isActive = activeIndex === i;
                    return (
                      <button
                        key={slideItem.id || i}
                        type="button"
                        onClick={() => goToSlide(i)}
                        aria-label={`Go to slide ${i + 1}: ${slideItem.title}`}
                        aria-current={isActive ? 'true' : undefined}
                        className={cn(
                          'h-1.5 sm:h-2 rounded-full transition-all duration-300 cursor-pointer overflow-hidden relative min-w-0',
                          isActive
                            ? total > 3
                              ? 'flex-[4_1_0%] min-w-[4px] max-w-5 min-[375px]:max-w-7 sm:max-w-11 lg:flex-[0_1_2.75rem] lg:w-11 bg-white/30'
                              : 'flex-[2_1_0%] min-w-[4px] max-w-7 min-[375px]:max-w-8 sm:max-w-11 lg:flex-[0_1_2.75rem] lg:w-11 bg-white/30'
                            : total > 3
                              ? 'flex-1 max-w-2 min-[375px]:max-w-3 sm:max-w-6 lg:flex-[0_1_1.5rem] lg:w-6 bg-white/25 hover:bg-white/45'
                              : 'flex-1 max-w-3 min-[375px]:max-w-4 sm:max-w-6 lg:flex-[0_1_1.5rem] lg:w-6 bg-white/25 hover:bg-white/45'
                        )}
                      >
                        {isActive && (
                          <div
                            key={`progress-${activeIndex}-${progressKey}`}
                            className="h-full bg-white rounded-full"
                            style={{
                              animationName:
                                prefersReducedMotion || !settings.autoplayEnabled
                                  ? 'none'
                                  : 'heroSlideProgressAnim',
                              animationDuration: `${autoplayDurationMs}ms`,
                              animationTimingFunction: 'linear',
                              animationFillMode: 'forwards',
                              animationPlayState: isEffectivelyPaused ? 'paused' : 'running',
                              width: prefersReducedMotion || !settings.autoplayEnabled ? '100%' : undefined,
                            }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* 3, 4, 5. Unified Action Controls: Pause/Play -> Previous (<) -> Next (>) */}
              {(settings.autoplayEnabled || settings.showControls) && (
                <div className="flex items-center gap-1 min-[375px]:gap-1.5 sm:gap-2 shrink-0">
                  {/* 3. Pause / Play Autoplay Toggle */}
                  {settings.autoplayEnabled && (
                    <Tooltip content={isManuallyPaused ? 'Resume slideshow' : 'Pause slideshow'} side="top">
                      <button
                        type="button"
                        onClick={handleToggleManualPause}
                        aria-pressed={isManuallyPaused}
                        aria-label={isManuallyPaused ? 'Resume automatic slideshow' : 'Pause automatic slideshow'}
                        className="w-8 h-8 min-[375px]:w-9 min-[375px]:h-9 sm:w-10 sm:h-10 rounded-full bg-slate-900/80 hover:bg-slate-800/95 border border-white/15 hover:border-white/30 text-slate-200 hover:text-white flex items-center justify-center transition-all shadow-md active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white shrink-0"
                      >
                        {isManuallyPaused ? (
                          <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-current" />
                        ) : (
                          <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                        )}
                      </button>
                    </Tooltip>
                  )}

                  {/* 4 & 5. Previous (<) and Next (>) Navigation Buttons */}
                  {settings.showControls && (
                    <>
                      <button
                        type="button"
                        onClick={prev}
                        aria-label="Previous Slide"
                        className="w-8 h-8 min-[375px]:w-9 min-[375px]:h-9 sm:w-10 sm:h-10 rounded-full bg-slate-900/80 hover:bg-slate-800/95 border border-white/15 hover:border-white/30 text-white flex items-center justify-center transition-all shadow-md active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white shrink-0"
                      >
                        <ChevronLeft className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                      </button>
                      <button
                        type="button"
                        onClick={next}
                        aria-label="Next Slide"
                        className="w-8 h-8 min-[375px]:w-9 min-[375px]:h-9 sm:w-10 sm:h-10 rounded-full bg-slate-900/80 hover:bg-slate-800/95 border border-white/15 hover:border-white/30 text-white flex items-center justify-center transition-all shadow-md active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white shrink-0"
                      >
                        <ChevronRight className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
