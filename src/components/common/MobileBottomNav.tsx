import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { Home, Wrench, ShoppingBag, ClipboardCheck, Phone } from 'lucide-react';

export const BOTTOM_NAV_HEIGHT_EVENT = 'mts-bottom-nav-visibility';
export const DEFAULT_BOTTOM_NAV_HEIGHT_PX = 68;

export interface BottomNavVisibilityDetail {
  visible: boolean;
  heightPx: number;
}

export function normalizeBottomNavPath(pathname: string): string {
  if (!pathname) return '/';
  const cleaned = pathname.replace(/\/+$/, '');
  return (cleaned || '/').toLowerCase();
}

export function isBottomNavAllowedRoute(pathname: string): boolean {
  const normalized = normalizeBottomNavPath(pathname);
  return (
    normalized === '/' ||
    normalized === '/shop' ||
    normalized.startsWith('/shop/') ||
    normalized === '/services' ||
    normalized === '/track' ||
    normalized === '/track-repair' ||
    normalized === '/contact'
  );
}

export const MOBILE_BOTTOM_NAV_ITEMS = [
  { label: 'Home', href: '/', icon: Home },
  { label: 'Shop', href: '/shop', icon: ShoppingBag },
  { label: 'Services', href: '/services', icon: Wrench },
  { label: 'Track Repair', href: '/track', icon: ClipboardCheck },
  { label: 'Contact', href: '/contact', icon: Phone },
] as const;

export default function MobileBottomNav() {
  const location = useLocation();
  const normalizedPath = normalizeBottomNavPath(location.pathname);
  const isAllowedRoute = isBottomNavAllowedRoute(normalizedPath);
  const isHomeRoute = normalizedPath === '/';

  const [isVisible, setIsVisible] = useState<boolean>(
    () => isAllowedRoute && !isHomeRoute
  );
  const [isMobileOrTablet, setIsMobileOrTablet] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(max-width: 1023px)').matches;
  });

  const navRef = useRef<HTMLElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);

  const syncDocumentMetrics = useCallback(
    (visible: boolean, heightPx: number) => {
      if (typeof document === 'undefined') return;
      const root = document.documentElement;
      const effectiveHeight = visible ? Math.max(60, Math.round(heightPx)) : 0;

      root.dataset.mobileBottomNavVisible = visible ? 'true' : 'false';
      root.style.setProperty(
        '--bottom-nav-height',
        visible ? `${effectiveHeight}px` : '0px'
      );
      root.style.setProperty(
        '--bottom-nav-reserved',
        visible
          ? `calc(${effectiveHeight}px + 16px + env(safe-area-inset-bottom, 0px))`
          : '0px'
      );

      window.dispatchEvent(
        new CustomEvent<BottomNavVisibilityDetail>(BOTTOM_NAV_HEIGHT_EVENT, {
          detail: {
            visible,
            heightPx: effectiveHeight,
          },
        })
      );
    },
    []
  );

  // Track < 1024px breakpoint so desktop viewports never offset WhatsApp or Footer
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia('(max-width: 1023px)');
    const updateBreakpoint = () => setIsMobileOrTablet(mq.matches);
    updateBreakpoint();

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', updateBreakpoint);
      return () => mq.removeEventListener('change', updateBreakpoint);
    }
    mq.addListener(updateBreakpoint);
    return () => mq.removeListener(updateBreakpoint);
  }, []);

  // Route & Home hero banner scroll visibility logic
  useEffect(() => {
    if (!isAllowedRoute) {
      setIsVisible(false);
      return;
    }

    if (!isHomeRoute) {
      setIsVisible(true);
      return;
    }

    const evaluateHomeVisibility = () => {
      const heroEl = document.getElementById('home-hero-banner');
      if (!heroEl) {
        const threshold = Math.max(420, Math.round((window.innerHeight || 720) * 0.72));
        setIsVisible(window.scrollY >= threshold);
        return;
      }
      const rect = heroEl.getBoundingClientRect();
      // Keep hidden at top/within hero banner; reveal smoothly once scrolled downward past hero banner
      const scrolledPastHero = rect.bottom <= 80 && window.scrollY > 80;
      setIsVisible(scrolledPastHero);
    };

    evaluateHomeVisibility();

    let heroObserver: IntersectionObserver | null = null;
    const attachHeroObserver = () => {
      const heroEl = document.getElementById('home-hero-banner');
      if (heroEl && typeof IntersectionObserver !== 'undefined') {
        heroObserver?.disconnect();
        heroObserver = new IntersectionObserver(
          () => evaluateHomeVisibility(),
          { threshold: [0, 0.05, 0.15] }
        );
        heroObserver.observe(heroEl);
        return true;
      }
      return false;
    };

    const attached = attachHeroObserver();
    let mutationObserver: MutationObserver | null = null;
    if (!attached && typeof MutationObserver !== 'undefined') {
      mutationObserver = new MutationObserver(() => {
        if (attachHeroObserver()) {
          evaluateHomeVisibility();
          mutationObserver?.disconnect();
          mutationObserver = null;
        }
      });
      mutationObserver.observe(document.body, { childList: true, subtree: true });
    }

    window.addEventListener('scroll', evaluateHomeVisibility, { passive: true });
    window.addEventListener('resize', evaluateHomeVisibility, { passive: true });

    return () => {
      heroObserver?.disconnect();
      mutationObserver?.disconnect();
      window.removeEventListener('scroll', evaluateHomeVisibility);
      window.removeEventListener('resize', evaluateHomeVisibility);
    };
  }, [isAllowedRoute, isHomeRoute]);

  // Measure rendered content height (excluding safe-area-inset-bottom) & sync global CSS variables
  useEffect(() => {
    const active = isAllowedRoute && isVisible && isMobileOrTablet;
    if (!active) {
      syncDocumentMetrics(false, 0);
      return;
    }

    const measureAndSync = () => {
      const innerHeight = innerRef.current?.getBoundingClientRect().height || 0;
      // Add top padding (6px) + top border (1px) + bottom baseline spacing (6px) without double-counting safe-area
      const measured =
        innerHeight > 0 ? Math.ceil(innerHeight + 13) : DEFAULT_BOTTOM_NAV_HEIGHT_PX;
      syncDocumentMetrics(true, measured);
    };

    measureAndSync();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && innerRef.current) {
      resizeObserver = new ResizeObserver(() => measureAndSync());
      resizeObserver.observe(innerRef.current);
    }

    window.addEventListener('resize', measureAndSync, { passive: true });
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener('resize', measureAndSync);
    };
  }, [isAllowedRoute, isVisible, isMobileOrTablet, syncDocumentMetrics]);

  // Reset metrics cleanly on unmount
  useEffect(() => {
    return () => {
      syncDocumentMetrics(false, 0);
    };
  }, [syncDocumentMetrics]);

  if (!isAllowedRoute) {
    return null;
  }

  return (
    <nav
      ref={navRef}
      aria-label="Primary mobile bottom navigation"
      aria-hidden={!isVisible}
      data-testid="mobile-bottom-nav"
      className={cn(
        'lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-[#0a0f1d]/95 backdrop-blur-xl shadow-[0_-8px_28px_-6px_rgba(15,23,42,0.10)] dark:shadow-[0_-8px_28px_-6px_rgba(2,6,23,0.55)] transition-all duration-300 ease-out pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] px-1 sm:px-4',
        isVisible
          ? 'translate-y-0 opacity-100 pointer-events-auto'
          : 'translate-y-full opacity-0 pointer-events-none'
      )}
    >
      <div
        ref={innerRef}
        className="grid grid-cols-5 gap-0.5 sm:gap-2 max-w-2xl mx-auto"
      >
        {MOBILE_BOTTOM_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === '/shop'
              ? normalizedPath === '/shop' || normalizedPath.startsWith('/shop/')
              : item.href === '/track'
                ? normalizedPath === '/track' || normalizedPath === '/track-repair'
                : normalizedPath === item.href;

          return (
            <Link
              key={item.label}
              to={item.href}
              tabIndex={isVisible ? 0 : -1}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'group relative min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1 px-0.5 sm:px-2 rounded-xl transition-all duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:focus-visible:ring-cyan-400',
                isActive
                  ? 'text-blue-700 dark:text-cyan-300'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-slate-100'
              )}
            >
              <span
                className={cn(
                  'flex items-center justify-center rounded-full px-3 py-0.5 transition-colors duration-200',
                  isActive
                    ? 'bg-blue-600/12 dark:bg-cyan-400/15 text-blue-700 dark:text-cyan-300'
                    : 'group-hover:bg-slate-100 dark:group-hover:bg-slate-800/70'
                )}
              >
                <Icon
                  className="w-[18px] h-[18px] sm:w-5 sm:h-5 shrink-0"
                  strokeWidth={isActive ? 2.25 : 1.75}
                  aria-hidden="true"
                />
              </span>
              <span
                className={cn(
                  'max-w-full whitespace-nowrap tracking-tight leading-tight text-[10.5px] min-[375px]:text-[11px] sm:text-xs',
                  isActive ? 'font-bold' : 'font-semibold'
                )}
              >
                {item.label}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
