import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation, matchPath } from 'react-router-dom';
import { 
  Menu, 
  X, 
  Search, 
  Smartphone, 
  ShoppingBag, 
  History,
  Phone,
  Info,
  Home as HomeIcon,
  ChevronRight,
  LogIn
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence } from 'motion/react';
import type { SlideTheme } from './HeroSlider';

import ThemeToggle from '@/components/common/ThemeToggle';
import { useAppTheme } from '@/context/ThemeContext';
import { Tooltip } from '@/components/ui/tooltip';

export default function Navbar() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [activeHeroTheme, setActiveHeroTheme] = useState<SlideTheme | null>(null);
  const { token } = useAuthStore();
  const { effectiveTheme } = useAppTheme();
  const isDark = effectiveTheme === 'dark' || effectiveTheme === 'night' || effectiveTheme === 'tihar';
  const isAuthenticated = !!token;
  const location = useLocation();
  const navigate = useNavigate();

  const isHomeRoute = Boolean(matchPath({ path: '/', end: true }, location.pathname));
  const isServicesIndexRoute = Boolean(matchPath({ path: '/services', end: true }, location.pathname));
  const isShopIndexRoute = Boolean(matchPath({ path: '/shop', end: true }, location.pathname));
  const isShopDetailRoute = Boolean(matchPath({ path: '/shop/:slug', end: true }, location.pathname));
  const isShopContext = isShopIndexRoute || isShopDetailRoute;

  // Listen to dynamic hero slide changes to blend header seamlessly
  useEffect(() => {
    const handleHeroSlideChange = (e: Event) => {
      const custom = e as CustomEvent<{ theme: SlideTheme }>;
      if (custom.detail?.theme) {
        setActiveHeroTheme(custom.detail.theme);
      }
    };
    window.addEventListener('mts-hero-slide-change', handleHeroSlideChange);
    return () => window.removeEventListener('mts-hero-slide-change', handleHeroSlideChange);
  }, []);

  useEffect(() => {
    let rafId: number | null = null;
    const syncScroll = () => {
      rafId = null;
      const next = window.scrollY > 20;
      setIsScrolled((prev) => (prev === next ? prev : next));
    };
    const handleScroll = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(syncScroll);
    };
    syncScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Close mobile menu on route path change
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    if (isMobileMenuOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [isMobileMenuOpen]);

  // Support closing mobile menu via Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isMobileMenuOpen) {
        setIsMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileMenuOpen]);

  const navLinks = [
    { name: 'Home', path: '/', icon: HomeIcon },
    { name: 'Services', path: '/services', icon: Smartphone },
    { name: 'Shop', path: '/shop', icon: ShoppingBag },
    { name: 'Track Repair', path: '/track', icon: History },
    { name: 'About', path: '/about', icon: Info },
    { name: 'Contact', path: '/contact', icon: Phone },
    ...(!isAuthenticated ? [{ name: 'Sign In', path: '/login', icon: LogIn }] : []),
  ];

  const socialLinks = [
    {
      name: 'Facebook',
      url: 'https://www.facebook.com/MTSmobilescreenrefurblab/',
      label: 'Visit MTS Lab on Facebook',
      hoverColor: 'hover:bg-[#1877F2] hover:border-[#1877F2] hover:text-white',
      icon: (
        <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
        </svg>
      ),
    },
    {
      name: 'Instagram',
      url: 'https://www.instagram.com/mtsmobilescreenrefurblab/?hl=en',
      label: 'Visit MTS Lab on Instagram',
      hoverColor: 'hover:bg-gradient-to-tr hover:from-amber-500 hover:via-pink-600 hover:to-purple-600 hover:border-pink-500 hover:text-white',
      icon: (
        <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
        </svg>
      ),
    },
    {
      name: 'TikTok',
      url: 'https://www.tiktok.com/@mtslab',
      label: 'Visit MTS Lab on TikTok',
      hoverColor: 'hover:bg-slate-950 hover:border-slate-950 hover:text-white',
      icon: (
        <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.77 1.52V6.76c-.4 0-.8-.03-1.2-.07z" />
        </svg>
      ),
    },
    {
      name: 'YouTube',
      url: 'https://www.youtube.com/channel/UCmE9DPhJeyhy3UVNL_Iz_1Q',
      label: 'Visit MTS Lab on YouTube',
      hoverColor: 'hover:bg-[#FF0000] hover:border-[#FF0000] hover:text-white',
      icon: (
        <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
        </svg>
      ),
    },
    {
      name: 'WhatsApp',
      url: 'https://wa.me/9779869276668',
      label: 'Contact MTS Lab on WhatsApp',
      hoverColor: 'hover:bg-[#25D366] hover:border-[#25D366] hover:text-white',
      icon: (
        <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
        </svg>
      ),
    },
  ];

  const isHomePage = isHomeRoute;
  const isHeroOverlay = isHomePage && !isScrolled;

  const handleNavbarSearchClick = () => {
    setIsMobileMenuOpen(false);

    // 1. Home page -> navigate directly to existing Services page
    if (isHomeRoute) {
      navigate('/services?focus=search');
      return;
    }

    // 2. Public Shop page -> scroll cleanly to integrated Shop search bar below promotional banner
    if (isShopIndexRoute) {
      window.dispatchEvent(new CustomEvent('mts-shop-focus-search'));
      return;
    }

    // 3. Individual Shop product page -> return to Shop storefront search
    if (isShopDetailRoute) {
      navigate('/shop?focus=search');
      return;
    }

    // 4. Services page -> smoothly scroll to & focus existing Services repair search bar
    if (isServicesIndexRoute) {
      const servicesSearchInput = document.querySelector<HTMLInputElement>(
        'input[aria-label="Search repair catalog"]'
      );
      if (servicesSearchInput) {
        const prefersReducedMotion =
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const isCoarseTouch =
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(hover: none) and (pointer: coarse)').matches;
        const navEl = document.querySelector('nav');
        const navHeight = navEl ? Math.ceil(navEl.getBoundingClientRect().height) : 80;
        const targetBox = servicesSearchInput.closest('form') || servicesSearchInput;
        const targetTop = Math.max(
          0,
          targetBox.getBoundingClientRect().top + window.scrollY - navHeight - 20
        );
        window.scrollTo({
          top: targetTop,
          behavior: prefersReducedMotion ? 'auto' : 'smooth',
        });
        if (!isCoarseTouch) {
          window.setTimeout(
            () => {
              servicesSearchInput.focus({ preventScroll: true });
            },
            prefersReducedMotion ? 20 : 280
          );
        }
        return;
      }
    }

    // 5. Other public pages preserve navigation to existing Services search experience
    navigate('/services?focus=search');
  };

  const glassStyle = isScrolled 
    ? "bg-white/95 dark:bg-[#0a0f1d]/95 backdrop-blur-xl border-b border-slate-200/80 dark:border-slate-800 shadow-xs py-2.5 sm:py-3" 
    : isHeroOverlay
      ? "bg-transparent border-b-0 py-3.5 sm:py-5 transition-all duration-500 ease-in-out"
      : "bg-white/90 dark:bg-[#0a0f1d]/90 backdrop-blur-md border-b border-slate-200/50 dark:border-slate-800/60 shadow-2xs py-3 sm:py-4";

  return (
    <>
      <nav 
        className={cn(
          "fixed top-0 left-0 right-0 w-full z-50 transition-all duration-500 ease-in-out px-4 sm:px-8 lg:px-12",
          glassStyle
        )}
      >
        <div className="max-w-7xl 2xl:max-w-[1600px] mx-auto flex items-center justify-between gap-2 sm:gap-4">
          
          {/* Brand Logo & Wordmark - Official MTS LAB Emblem and Typography */}
          <Link 
            to="/" 
            className="site-logo flex items-center gap-2.5 sm:gap-3 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 rounded-xl py-1 transition-opacity hover:opacity-95 cursor-pointer group"
            aria-label="MTS LAB — Mobile Technology Station"
          >
            <picture className="shrink-0">
              <source srcSet="/images/mts-lab-logo.webp" type="image/webp" />
              <img 
                src="/images/mts-lab-logo.png"
                alt="MTS LAB — Mobile Technology Station"
                width={36}
                height={36}
                decoding="async"
                fetchPriority="high"
                className="site-logo-image w-8 h-8 sm:w-9 sm:h-9 max-h-12 object-contain shrink-0 drop-shadow-md select-none transition-transform group-hover:scale-105"
                loading="eager"
              />
            </picture>
            <div className="flex items-baseline tracking-tight select-none">
              <span className={cn(
                "font-black text-lg sm:text-2xl tracking-tight transition-colors duration-500",
                isHeroOverlay ? "text-white drop-shadow-sm" : "text-slate-900 dark:text-white"
              )}>
                MTS
              </span>
              <span className={cn(
                "font-normal text-lg sm:text-2xl tracking-tight ml-1.5 transition-colors duration-500",
                isHeroOverlay ? "text-slate-300 drop-shadow-sm" : "text-slate-500 dark:text-slate-300"
              )}>
                LAB
              </span>
            </div>
          </Link>

          {/* Desktop Nav - Floating Translucent Capsule with subtle blue-to-purple border glow */}
          <div 
            className={cn(
              "hidden lg:flex items-center gap-1 p-1 rounded-full border backdrop-blur-xl transition-all duration-700 shadow-lg",
              isHeroOverlay
                ? "bg-[#0b101b]/80 border-blue-500/25 shadow-[0_4px_24px_-4px_rgba(59,130,246,0.25),0_0_16px_-4px_rgba(147,51,234,0.18)]"
                : "bg-slate-100/90 dark:bg-[#0b101b]/85 border-slate-200/80 dark:border-blue-500/20 dark:shadow-[0_4px_20px_-4px_rgba(59,130,246,0.2)]"
            )}
            style={isHeroOverlay && activeHeroTheme ? {
              borderColor: activeHeroTheme.pillBorder,
              boxShadow: `0 4px 24px -4px ${activeHeroTheme.accentGlow}, 0 0 16px -4px rgba(147, 51, 234, 0.18)`
            } : undefined}
          >
            {navLinks.map((link) => {
              const isActive =
                location.pathname === link.path ||
                (link.path === '/shop' && location.pathname.startsWith('/shop/')) ||
                (link.path === '/services' && location.pathname.startsWith('/services/'));
              return (
                <Link 
                  key={link.name} 
                  to={link.path}
                  className={cn(
                    "text-xs sm:text-sm font-semibold px-4 sm:px-4.5 py-1.5 rounded-full whitespace-nowrap transition-all duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-offset-2",
                    isActive 
                      ? isDark
                        ? "bg-slate-800 text-white font-bold border border-slate-700/80 shadow-sm"
                        : isHeroOverlay
                          ? "bg-white text-slate-950 dark:bg-slate-800 dark:text-white dark:border dark:border-slate-700/80 font-bold shadow-md" 
                          : "bg-slate-950 text-white dark:bg-slate-800 dark:text-white dark:border dark:border-slate-700/80 font-bold shadow-md"
                      : isDark
                        ? "text-slate-300 hover:text-white hover:bg-slate-800/80"
                        : isHeroOverlay
                          ? "text-slate-200 hover:text-white hover:bg-white/10 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800/80"
                          : "text-slate-700 hover:text-slate-950 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800/80"
                  )}
                >
                  {link.name}
                </Link>
              );
            })}
          </div>

          {/* Right Action Utility Group: Theme Toggle, Compact Search Icon Button, Dashboard & Mobile Menu Toggle */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Theme Toggle Button (Light / Dark / Auto) */}
            <ThemeToggle size="sm" isHeroOverlay={isHeroOverlay} className="lg:hidden" />
            <ThemeToggle isHeroOverlay={isHeroOverlay} className="hidden lg:inline-block" />

            {/* Compact Circular Search Button — Redirects non-shop users directly to /services search */}
            <Tooltip
              content={isShopContext ? 'Search shop products' : 'Search repair services'}
              side="bottom"
              sideOffset={8}
            >
              <button
                id="navbar-search-repair-button"
                type="button"
                onClick={handleNavbarSearchClick}
                aria-label={isShopContext ? 'Search shop products' : 'Search repair services'}
                className={cn(
                  "flex w-9 h-9 sm:w-10 sm:h-10 lg:min-w-[44px] lg:min-h-[44px] lg:w-10 lg:h-10 rounded-full transition-colors duration-200 cursor-pointer shrink-0 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 dark:focus-visible:ring-sky-400 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-950",
                  isHeroOverlay
                    ? "bg-[#0b101b]/80 hover:bg-slate-800 text-white border border-slate-700/80 backdrop-blur-xl"
                    : "text-slate-700 dark:text-slate-100 hover:text-slate-950 dark:hover:text-white bg-slate-100/90 dark:bg-slate-800/90 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 shadow-2xs"
                )}
              >
                <Search className="h-4 w-4 sm:h-4.5 sm:w-4.5" aria-hidden="true" />
              </button>
            </Tooltip>
            
            {/* Authenticated Dashboard Shortcut (Desktop; mobile uses drawer button) */}
            {isAuthenticated && (
              <div className="hidden lg:flex gap-2 shrink-0">
                <Button 
                  onClick={() => navigate('/dashboard')}
                  variant="outline"
                  className={cn(
                    "rounded-full font-bold text-xs sm:text-sm h-10 px-5 sm:px-6 shadow-sm cursor-pointer transition-all duration-300 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400",
                    isHeroOverlay
                      ? "border-blue-500/30 text-white bg-[#0b101b]/80 hover:bg-slate-800 backdrop-blur-xl"
                      : "border-slate-300 dark:border-slate-600 text-slate-800 dark:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                  )}
                >
                  Dashboard
                </Button>
              </div>
            )}

            {/* Mobile Menu Hamburger Button */}
            <Tooltip content={isMobileMenuOpen ? "Close navigation menu" : "Open navigation menu"} side="bottom" sideOffset={8}>
              <button 
                id="mobile-nav-toggle-button"
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className={cn(
                  "lg:hidden w-9 h-9 sm:w-10 sm:h-10 rounded-full cursor-pointer relative z-[70] shrink-0 transition-all duration-300 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 shadow-xs",
                  isHeroOverlay
                    ? "bg-[#0b101b]/90 text-white border border-blue-500/30 backdrop-blur-xl hover:bg-slate-800"
                    : "bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white border border-slate-200 dark:border-slate-700"
                )}
                style={isHeroOverlay && activeHeroTheme ? {
                  borderColor: activeHeroTheme.pillBorder,
                  boxShadow: `0 2px 10px -2px ${activeHeroTheme.accentGlow}`
                } : undefined}
                aria-label={isMobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
                aria-expanded={isMobileMenuOpen}
                aria-controls="mobile-nav-drawer"
              >
                {isMobileMenuOpen ? <X className="h-4.5 w-4.5 sm:h-5 sm:w-5" /> : <Menu className="h-4.5 w-4.5 sm:h-5 sm:w-5" />}
              </button>
            </Tooltip>
          </div>

        </div>
      </nav>

      {/* Mobile Menu Drawer */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <>
            {/* Backdrop */}
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setIsMobileMenuOpen(false)}
              className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-[55] lg:hidden cursor-pointer"
              aria-hidden="true"
            />

            <motion.div 
              id="mobile-nav-drawer"
              role="dialog"
              aria-modal="true"
              aria-label="Site Navigation"
              initial={{ opacity: 0, x: '100%' }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: '100%' }}
              transition={{ type: 'spring', damping: 26, stiffness: 220 }}
              className="fixed inset-y-0 right-0 w-full max-w-sm sm:max-w-md bg-white dark:bg-[#0a0f1d] backdrop-blur-2xl z-[60] shadow-2xl lg:hidden flex flex-col justify-between overflow-y-auto overscroll-contain border-l border-slate-200/80 dark:border-slate-800 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
            >
              {/* Drawer Top Header with Brand and Close Button */}
              <div className="flex items-center justify-between p-5 sm:p-6 border-b border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/50 shrink-0">
                <Link
                  to="/"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="flex items-center gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg py-0.5"
                  aria-label="MTS LAB Home"
                >
                  <picture className="shrink-0">
                    <source srcSet="/images/mts-lab-logo.webp" type="image/webp" />
                    <img
                      src="/images/mts-lab-logo.png"
                      alt="MTS LAB"
                      width={32}
                      height={32}
                      loading="lazy"
                      decoding="async"
                      className="w-8 h-8 object-contain shrink-0 drop-shadow-xs"
                    />
                  </picture>
                  <div className="flex items-baseline tracking-tight select-none">
                    <span className="font-black text-xl text-slate-950 dark:text-white">MTS</span>
                    <span className="font-normal text-xl text-slate-500 dark:text-slate-400 ml-1.5">LAB</span>
                  </div>
                </Link>

                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer border border-slate-200 dark:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                  aria-label="Close navigation menu"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Navigation Links */}
              <div className="flex flex-col gap-1.5 p-5 sm:p-6 flex-1">
                {navLinks.map((link) => {
                  const isActive =
                    location.pathname === link.path ||
                    (link.path === '/shop' && location.pathname.startsWith('/shop/')) ||
                    (link.path === '/services' && location.pathname.startsWith('/services/'));
                  return (
                    <Link 
                      key={link.name} 
                      to={link.path}
                      onClick={() => setIsMobileMenuOpen(false)}
                      className={cn(
                        "flex items-center justify-between p-3.5 rounded-2xl transition-all group min-h-[48px] border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400",
                        isActive 
                          ? "bg-slate-950 dark:bg-blue-600 text-white font-bold border-slate-950 dark:border-blue-600 shadow-md" 
                          : "border-transparent hover:bg-slate-100 dark:hover:bg-slate-800/90 text-slate-800 dark:text-slate-100 hover:text-slate-950 dark:hover:text-white"
                      )}
                    >
                      <div className="flex items-center gap-3.5">
                        <div className={cn(
                          "p-2.5 rounded-xl transition-colors",
                          isActive 
                            ? "bg-white/20 text-white" 
                            : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 group-hover:bg-slate-950 dark:group-hover:bg-slate-700 group-hover:text-white"
                        )}>
                          <link.icon className="h-4.5 w-4.5" />
                        </div>
                        <span className="font-bold text-base tracking-tight">{link.name}</span>
                      </div>
                      <ChevronRight className={cn(
                        "h-4 w-4 transition-transform group-hover:translate-x-0.5",
                        isActive ? "text-white/80" : "text-slate-400 dark:text-slate-500"
                      )} />
                    </Link>
                  );
                })}
              </div>

              {/* Bottom Actions & Socials */}
              <div className="p-5 sm:p-6 border-t border-slate-200/80 dark:border-slate-800 space-y-4 shrink-0 bg-slate-50/50 dark:bg-slate-900/30">
                {isAuthenticated && (
                  <Button 
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      navigate('/dashboard');
                    }}
                    className="w-full min-h-[48px] h-12 rounded-xl bg-slate-950 dark:bg-slate-100 hover:bg-slate-850 dark:hover:bg-white text-white dark:text-slate-950 font-black text-base shadow-md cursor-pointer transition-all active:scale-[0.99]"
                  >
                    Go to Dashboard
                  </Button>
                )}

                {/* Connect With MTS Lab */}
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-center gap-2">
                    <span className="h-px w-8 bg-slate-200 dark:bg-slate-800" />
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 text-center">
                      Connect With MTS Lab
                    </p>
                    <span className="h-px w-8 bg-slate-200 dark:bg-slate-800" />
                  </div>

                  <div className="flex items-center justify-center gap-2 sm:gap-2.5">
                    {socialLinks.map((social) => (
                      <a
                        key={social.name}
                        href={social.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={social.label}
                        className={cn(
                          "min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center transition-all duration-200 shadow-2xs group active:scale-95 cursor-pointer",
                          social.hoverColor
                        )}
                      >
                        <span className="group-hover:scale-110 transition-transform duration-200">
                          {social.icon}
                        </span>
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
