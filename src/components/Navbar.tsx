import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { Link, useNavigate, useLocation, matchPath } from 'react-router-dom';
import {
  Menu,
  X,
  Search,
  Smartphone,
  ShoppingBag,
  Wrench,
  History,
  Phone,
  Info,
  Home as HomeIcon,
  ChevronRight,
  ChevronDown,
  LogIn,
  Tablet,
  MonitorSmartphone,
  TabletSmartphone,
  Cpu,
  LayoutDashboard,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import type { SlideTheme } from './HeroSlider';
import type {
  ShopDeviceNavKey,
  ShopProductRecord,
  ShopPublicCatalogResponse,
} from '@/types/shop';
import ThemeToggle from '@/components/common/ThemeToggle';
import { useAppTheme } from '@/context/ThemeContext';
import { Tooltip } from '@/components/ui/tooltip';
import { api } from '@/services/api';
import { useRealtimeSync } from '@/services/realtime';
import { filterAndRankShopSuggestions } from '@/lib/shopSearchSuggestions';
import { ShopSearchAutocompleteDropdown } from '@/components/shop/ShopSearchAutocompleteDropdown';

interface ShopSubNavItem {
  label: string;
  deviceKey: ShopDeviceNavKey;
  path: string;
  icon: typeof Smartphone;
}

const SHOP_DEVICE_SUB_ITEMS: ShopSubNavItem[] = [
  { label: 'Smartphones', deviceKey: 'smartphones', path: '/shop?device=smartphones', icon: Smartphone },
  { label: 'iPhones', deviceKey: 'iphones', path: '/shop?device=iphones', icon: TabletSmartphone },
  { label: 'Android Phones', deviceKey: 'android', path: '/shop?device=android', icon: Cpu },
  { label: 'iPads', deviceKey: 'ipads', path: '/shop?device=ipads', icon: Tablet },
  { label: 'Tablets', deviceKey: 'tablets', path: '/shop?device=tablets', icon: MonitorSmartphone },
];

const SOCIAL_LINKS = [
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
    hoverColor:
      'hover:bg-gradient-to-tr hover:from-amber-500 hover:via-pink-600 hover:to-purple-600 hover:border-pink-500 hover:text-white',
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
    hoverColor: 'hover:bg-[var(--ink)] hover:border-[var(--ink)] hover:text-[var(--surface)]',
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

/**
 * Shared Brand Mark rendered identically in both the top header and the mobile drawer header
 * so logo mark, wordmark typography, weight, casing ("MTS LAB"), and spacing are 100% consistent.
 */
function MtsLabBrandMark({
  heroOverlay = false,
  onClick,
}: {
  heroOverlay?: boolean;
  onClick?: () => void;
}) {
  return (
    <Link
      to="/"
      onClick={onClick}
      className="site-logo flex items-center gap-1.5 sm:gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 rounded-xl py-1 transition-opacity hover:opacity-95 cursor-pointer group"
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
          loading="eager"
          className="site-logo-image w-7 h-7 sm:w-9 sm:h-9 max-h-12 object-contain shrink-0 drop-shadow-sm select-none transition-transform group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
        />
      </picture>
      <div className="flex items-baseline tracking-tight select-none uppercase whitespace-nowrap">
        <span
          className={cn(
            'font-bold text-[15px] sm:text-xl tracking-tight leading-none transition-colors duration-300',
            heroOverlay ? 'text-white drop-shadow-sm' : 'text-[var(--ink)]'
          )}
        >
          MTS
        </span>
        <span
          className={cn(
            'font-normal text-[15px] sm:text-xl tracking-tight leading-none ml-1 sm:ml-1.5 transition-colors duration-300',
            heroOverlay ? 'text-slate-300 drop-shadow-sm' : 'text-[var(--ink-2)]'
          )}
        >
          LAB
        </span>
      </div>
    </Link>
  );
}

export default function Navbar() {
  const [isScrolled, setIsScrolled] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isShopSubmenuOpen, setIsShopSubmenuOpen] = useState(true);
  const [isDesktopShopOpen, setIsDesktopShopOpen] = useState(false);
  const [activeHeroTheme, setActiveHeroTheme] = useState<SlideTheme | null>(null);
  const [shopCatalogProducts, setShopCatalogProducts] = useState<ShopProductRecord[]>([]);
  const [shopCatalogLoading, setShopCatalogLoading] = useState(false);
  const [isSuggestionsOpen, setIsSuggestionsOpen] = useState(false);
  const [highlightedSuggestionIdx, setHighlightedSuggestionIdx] = useState(-1);
  const [mobileDropdownLayout, setMobileDropdownLayout] = useState<{
    top: number;
    maxHeightPx: number;
  }>({ top: 68, maxHeightPx: 320 });
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false
  );
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mobileMq = window.matchMedia('(max-width: 767px)');
    const desktopMq = window.matchMedia('(min-width: 1024px)');
    const syncViewport = () => {
      setIsMobileViewport(mobileMq.matches);
      setIsDesktopViewport(desktopMq.matches);
    };
    syncViewport();
    if (typeof mobileMq.addEventListener === 'function') {
      mobileMq.addEventListener('change', syncViewport);
      desktopMq.addEventListener('change', syncViewport);
      return () => {
        mobileMq.removeEventListener('change', syncViewport);
        desktopMq.removeEventListener('change', syncViewport);
      };
    }
    mobileMq.addListener(syncViewport);
    desktopMq.addListener(syncViewport);
    return () => {
      mobileMq.removeListener(syncViewport);
      desktopMq.removeListener(syncViewport);
    };
  }, []);

  const navBarRef = useRef<HTMLElement | null>(null);
  const shopSearchContainerRef = useRef<HTMLDivElement | null>(null);
  const desktopShopRef = useRef<HTMLDivElement | null>(null);
  const desktopShopCloseTimerRef = useRef<number | null>(null);
  const shopPillSearchInputRef = useRef<HTMLInputElement | null>(null);
  const menuToggleButtonRef = useRef<HTMLButtonElement | null>(null);
  const drawerRef = useRef<HTMLElement | null>(null);
  const drawerCloseButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasMobileMenuOpenRef = useRef(false);

  const prefersReducedMotion = useReducedMotion();
  const { token } = useAuthStore();
  const { isDarkMode: isDark } = useAppTheme();
  const isAuthenticated = !!token;
  const location = useLocation();
  const navigate = useNavigate();

  const isHomeRoute = Boolean(matchPath({ path: '/', end: true }, location.pathname));
  const isServicesIndexRoute = Boolean(matchPath({ path: '/services', end: true }, location.pathname));
  const isShopIndexRoute = Boolean(matchPath({ path: '/shop', end: true }, location.pathname));
  const isShopDetailRoute = Boolean(matchPath({ path: '/shop/:slug', end: true }, location.pathname));
  const isShopContext = isShopIndexRoute || isShopDetailRoute;

  const [shopSearchText, setShopSearchText] = useState(() =>
    isShopIndexRoute ? new URLSearchParams(location.search).get('q') || '' : ''
  );

  const activeShopDeviceParam = (
    new URLSearchParams(location.search).get('device') || 'all'
  ).toLowerCase() as ShopDeviceNavKey;

  const fetchShopSearchCatalog = useCallback(async () => {
    if (!isShopIndexRoute) return;
    setShopCatalogLoading(true);
    try {
      const res = await api.get<ShopPublicCatalogResponse>('/public/shop/catalog?limit=100');
      if (res && Array.isArray(res.products)) {
        setShopCatalogProducts(res.products);
      }
    } catch {
      // Non-blocking fallback — Shop page also dispatches mts-shop-catalog-loaded
    } finally {
      setShopCatalogLoading(false);
    }
  }, [isShopIndexRoute]);

  useEffect(() => {
    const handleCatalogLoaded = (e: Event) => {
      const custom = e as CustomEvent<{ products?: ShopProductRecord[] }>;
      if (Array.isArray(custom.detail?.products)) {
        setShopCatalogProducts(custom.detail.products);
      }
    };
    window.addEventListener('mts-shop-catalog-loaded', handleCatalogLoaded);
    return () => window.removeEventListener('mts-shop-catalog-loaded', handleCatalogLoaded);
  }, []);

  useEffect(() => {
    if (isShopIndexRoute && !isDesktopViewport && shopCatalogProducts.length === 0) {
      fetchShopSearchCatalog();
    }
  }, [isShopIndexRoute, isDesktopViewport, shopCatalogProducts.length, fetchShopSearchCatalog]);

  useRealtimeSync(
    ['product', 'shopcategory'],
    () => {
      if (isShopIndexRoute && !isDesktopViewport) {
        fetchShopSearchCatalog();
      }
    },
    { enabled: isShopIndexRoute && !isDesktopViewport }
  );

  const suggestionResults = useMemo(
    () => filterAndRankShopSuggestions(shopCatalogProducts, shopSearchText, 8),
    [shopCatalogProducts, shopSearchText]
  );

  // Keep inline header Shop search synced when URL ?q= changes (e.g., Clear Filters or Shop bar input)
  useEffect(() => {
    if (!isShopIndexRoute) {
      setShopSearchText('');
      setIsSuggestionsOpen(false);
      setHighlightedSuggestionIdx(-1);
      return;
    }
    const urlQuery = new URLSearchParams(location.search).get('q') || '';
    setShopSearchText((prev) => (prev.trim() === urlQuery ? prev : urlQuery));
  }, [isShopIndexRoute, location.search]);

  // Listen to focus request on /shop for mobile/tablet (< 1024px) header pill search
  useEffect(() => {
    if (!isShopIndexRoute || isDesktopViewport) return;
    const handleFocusHeaderSearch = () => {
      shopPillSearchInputRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('mts-shop-focus-header-search', handleFocusHeaderSearch);
    window.addEventListener('mts-shop-focus-search', handleFocusHeaderSearch);
    return () => {
      window.removeEventListener('mts-shop-focus-header-search', handleFocusHeaderSearch);
      window.removeEventListener('mts-shop-focus-search', handleFocusHeaderSearch);
    };
  }, [isShopIndexRoute, isDesktopViewport]);

  // Keep live suggestions dropdown clear of the mobile virtual keyboard while anchored directly below the pill input
  useEffect(() => {
    if (!isShopIndexRoute || !isSuggestionsOpen || typeof window === 'undefined') return;

    const updateMobileDropdownMetrics = () => {
      const containerRect = shopSearchContainerRef.current?.getBoundingClientRect();
      const navRect = navBarRef.current?.getBoundingClientRect();
      const dropdownTop = Math.round((containerRect?.bottom ?? navRect?.bottom ?? 108) + 8);
      const vv = window.visualViewport;
      const viewportBottom = vv ? vv.height + vv.offsetTop : window.innerHeight;
      const availableHeight = Math.floor(viewportBottom - dropdownTop - 16);
      const maxHeightPx = Math.min(320, Math.max(148, availableHeight));
      setMobileDropdownLayout({ top: dropdownTop, maxHeightPx });
    };

    updateMobileDropdownMetrics();
    const vv = window.visualViewport;
    vv?.addEventListener('resize', updateMobileDropdownMetrics);
    vv?.addEventListener('scroll', updateMobileDropdownMetrics);
    window.addEventListener('resize', updateMobileDropdownMetrics);
    window.addEventListener('scroll', updateMobileDropdownMetrics, { passive: true });
    return () => {
      vv?.removeEventListener('resize', updateMobileDropdownMetrics);
      vv?.removeEventListener('scroll', updateMobileDropdownMetrics);
      window.removeEventListener('resize', updateMobileDropdownMetrics);
      window.removeEventListener('scroll', updateMobileDropdownMetrics);
    };
  }, [isShopIndexRoute, isSuggestionsOpen]);

  // Close live search dropdown on outside pointer interaction
  useEffect(() => {
    if (!isSuggestionsOpen) return;
    const handlePointerDownOutside = (e: PointerEvent) => {
      if (
        shopSearchContainerRef.current &&
        !shopSearchContainerRef.current.contains(e.target as Node)
      ) {
        setIsSuggestionsOpen(false);
        setHighlightedSuggestionIdx(-1);
      }
    };
    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => document.removeEventListener('pointerdown', handlePointerDownOutside);
  }, [isSuggestionsOpen]);

  const handleShopPillSearchChange = (value: string) => {
    setShopSearchText(value);
    setHighlightedSuggestionIdx(-1);
    setIsSuggestionsOpen(value.trim().length > 0);
    const nextParams = new URLSearchParams(location.search);
    if (value.trim()) {
      nextParams.set('q', value.trim());
    } else {
      nextParams.delete('q');
    }
    nextParams.delete('focus');
    const searchStr = nextParams.toString();
    navigate(
      {
        pathname: '/shop',
        search: searchStr ? `?${searchStr}` : '',
      },
      { replace: true }
    );
  };

  const handleShopPillClear = () => {
    setShopSearchText('');
    setHighlightedSuggestionIdx(-1);
    setIsSuggestionsOpen(false);
    const nextParams = new URLSearchParams(location.search);
    nextParams.delete('q');
    nextParams.delete('focus');
    const searchStr = nextParams.toString();
    navigate(
      {
        pathname: '/shop',
        search: searchStr ? `?${searchStr}` : '',
      },
      { replace: true }
    );
    shopPillSearchInputRef.current?.focus({ preventScroll: true });
  };

  const handleSelectShopSuggestion = (product: ShopProductRecord) => {
    setIsSuggestionsOpen(false);
    setHighlightedSuggestionIdx(-1);
    navigate(`/shop/${product.slug || product.id}`);
  };

  const handleShopPillSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (isSuggestionsOpen) {
        e.preventDefault();
        setIsSuggestionsOpen(false);
        setHighlightedSuggestionIdx(-1);
      }
      return;
    }

    const suggestions = suggestionResults.suggestions;
    if (!isSuggestionsOpen || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedSuggestionIdx((prev) => (prev + 1 >= suggestions.length ? 0 : prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedSuggestionIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && highlightedSuggestionIdx >= 0) {
      const selected = suggestions[highlightedSuggestionIdx];
      if (selected) {
        e.preventDefault();
        handleSelectShopSuggestion(selected);
      }
    }
  };

  const handleShopPillSearchSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    setIsSuggestionsOpen(false);
    setHighlightedSuggestionIdx(-1);
    const nextParams = new URLSearchParams(location.search);
    if (shopSearchText.trim()) {
      nextParams.set('q', shopSearchText.trim());
    } else {
      nextParams.delete('q');
    }
    nextParams.delete('focus');
    const searchStr = nextParams.toString();
    navigate(
      {
        pathname: '/shop',
        search: searchStr ? `?${searchStr}` : '',
      },
      { replace: true }
    );
    window.dispatchEvent(new CustomEvent('mts-shop-scroll-to-products'));
  };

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

  // Close mobile menu and desktop dropdown on route/search change
  useEffect(() => {
    setIsMobileMenuOpen(false);
    setIsDesktopShopOpen(false);
  }, [location.pathname, location.search]);

  // Close mobile drawer automatically when resizing into desktop layout (>= 1024px)
  useEffect(() => {
    if (isDesktopViewport && isMobileMenuOpen) {
      setIsMobileMenuOpen(false);
    }
  }, [isDesktopViewport, isMobileMenuOpen]);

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

  // Move focus into drawer on open and return it to menu toggle button on close
  useEffect(() => {
    if (isMobileMenuOpen) {
      wasMobileMenuOpenRef.current = true;
      const rafId = window.requestAnimationFrame(() => {
        drawerCloseButtonRef.current?.focus({ preventScroll: true });
      });
      return () => window.cancelAnimationFrame(rafId);
    }

    if (wasMobileMenuOpenRef.current) {
      wasMobileMenuOpenRef.current = false;
      const rafId = window.requestAnimationFrame(() => {
        const toggleBtn = menuToggleButtonRef.current;
        if (toggleBtn && toggleBtn.getClientRects().length > 0) {
          toggleBtn.focus({ preventScroll: true });
        }
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [isMobileMenuOpen]);

  // Keep keyboard Tab focus trapped strictly inside the open drawer
  useEffect(() => {
    if (!isMobileMenuOpen) return;

    const getFocusableElements = () => {
      const container = drawerRef.current;
      if (!container) return [];
      const nodes = Array.from(
        container.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      return nodes.filter(
        (el) => el.getClientRects().length > 0 && el.getAttribute('aria-hidden') !== 'true'
      );
    };

    const handleDrawerKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const container = drawerRef.current;
      if (!container) return;

      const focusables = getFocusableElements();
      if (focusables.length === 0) {
        e.preventDefault();
        container.focus({ preventScroll: true });
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (!active || !container.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus({ preventScroll: true });
        return;
      }

      if (e.shiftKey) {
        if (active === first || active === container) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (active === last) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
    };

    const handleFocusIn = (e: FocusEvent) => {
      const container = drawerRef.current;
      if (!container) return;
      const target = e.target as HTMLElement | null;
      if (target && !container.contains(target)) {
        const focusables = getFocusableElements();
        (focusables[0] || container).focus({ preventScroll: true });
      }
    };

    document.addEventListener('keydown', handleDrawerKeyDown);
    document.addEventListener('focusin', handleFocusIn);
    return () => {
      document.removeEventListener('keydown', handleDrawerKeyDown);
      document.removeEventListener('focusin', handleFocusIn);
    };
  }, [isMobileMenuOpen]);

  // Close desktop shop dropdown on outside click
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (desktopShopRef.current && !desktopShopRef.current.contains(e.target as Node)) {
        setIsDesktopShopOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  // Support closing menus and live suggestions via Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isSuggestionsOpen) {
          setIsSuggestionsOpen(false);
          setHighlightedSuggestionIdx(-1);
        }
        if (isMobileMenuOpen) setIsMobileMenuOpen(false);
        if (isDesktopShopOpen) setIsDesktopShopOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileMenuOpen, isDesktopShopOpen, isSuggestionsOpen]);

  const navLinks = [
    { name: 'Home', path: '/', icon: HomeIcon },
    { name: 'Services', path: '/services', icon: Wrench },
    { name: 'Shop', path: '/shop', icon: ShoppingBag },
    { name: 'Track Repair', path: '/track', icon: History },
    { name: 'About', path: '/about', icon: Info },
    { name: 'Contact', path: '/contact', icon: Phone },
    ...(!isAuthenticated ? [{ name: 'Sign In', path: '/login', icon: LogIn }] : []),
  ];

  const isNavLinkActive = (path: string) => {
    if (path === '/shop') return isShopContext;
    if (path === '/services') {
      return location.pathname === '/services' || location.pathname.startsWith('/services/');
    }
    if (path === '/track') {
      return location.pathname === '/track' || location.pathname === '/track-repair';
    }
    if (path === '/login') {
      return location.pathname === '/login' || location.pathname === '/signin';
    }
    return location.pathname === path;
  };

  const isHomePage = isHomeRoute;
  const isHeroOverlay = isHomePage && !isScrolled;

  const handleNavbarSearchClick = () => {
    setIsMobileMenuOpen(false);

    // If already on Services index page, smoothly scroll to & focus the Services repair catalog search input
    if (isServicesIndexRoute) {
      const servicesSearchInput = document.querySelector<HTMLInputElement>(
        'input[aria-label="Search repair catalog"]'
      );
      if (servicesSearchInput) {
        const prefersReducedMotion =
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches;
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
        window.setTimeout(
          () => {
            servicesSearchInput.focus({ preventScroll: true });
          },
          prefersReducedMotion ? 20 : 280
        );
        return;
      }
    }

    // All non-shop pages redirect directly to /services and focus the services search input
    navigate('/services?focus=search');
  };

  const glassStyle = isScrolled
    ? 'backdrop-blur-xl border-b shadow-xs pb-2.5 sm:pb-3 pt-[max(0.625rem,env(safe-area-inset-top))] sm:pt-[max(0.75rem,env(safe-area-inset-top))] bg-[var(--surface)]/95 border-[var(--line)]'
    : isHeroOverlay
      ? 'bg-transparent border-b-0 pb-3.5 sm:pb-5 pt-[max(0.875rem,env(safe-area-inset-top))] sm:pt-[max(1.25rem,env(safe-area-inset-top))] transition-all duration-500 ease-in-out'
      : 'backdrop-blur-md border-b shadow-2xs pb-3 sm:pb-3.5 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-[max(0.875rem,env(safe-area-inset-top))] bg-[var(--surface)]/95 border-[var(--line)]';

  const openDesktopShopMenu = () => {
    if (desktopShopCloseTimerRef.current !== null) {
      window.clearTimeout(desktopShopCloseTimerRef.current);
      desktopShopCloseTimerRef.current = null;
    }
    setIsDesktopShopOpen(true);
  };

  const scheduleCloseDesktopShopMenu = () => {
    if (desktopShopCloseTimerRef.current !== null) {
      window.clearTimeout(desktopShopCloseTimerRef.current);
    }
    desktopShopCloseTimerRef.current = window.setTimeout(() => {
      setIsDesktopShopOpen(false);
    }, 140);
  };

  const hasSpecificShopDeviceActive =
    isShopIndexRoute &&
    SHOP_DEVICE_SUB_ITEMS.some((item) => item.deviceKey === activeShopDeviceParam);

  const desktopNavCapsule = (
    <div
      className={cn(
        'hidden lg:flex items-center gap-0.5 xl:gap-1 p-1 rounded-full border backdrop-blur-xl transition-all duration-500 shadow-sm shrink-0',
        isHeroOverlay
          ? 'bg-[#111318]/85 border-white/15 shadow-md'
          : 'bg-[var(--raised)]/95 border-[var(--line)]'
      )}
    >
      {navLinks.map((link) => {
        const isActive = isNavLinkActive(link.path);

        const pillClasses = cn(
          'text-xs xl:text-sm font-semibold px-2.5 xl:px-4 py-1.5 rounded-full whitespace-nowrap transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 inline-flex items-center gap-1',
          isActive
            ? isHeroOverlay && !isDark
              ? 'bg-white text-[#111318] font-semibold shadow-sm'
              : 'bg-[var(--brand-fill)] text-[var(--on-brand)] font-semibold border border-transparent shadow-2xs'
            : isHeroOverlay
              ? 'text-slate-200 hover:text-white hover:bg-white/10'
              : 'text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--surface)]/90'
        );

        if (link.path === '/shop') {
          return (
            <div
              key={link.name}
              ref={desktopShopRef}
              className="relative"
              onMouseEnter={openDesktopShopMenu}
              onMouseLeave={scheduleCloseDesktopShopMenu}
            >
              <Link
                to={link.path}
                onFocus={openDesktopShopMenu}
                aria-current={isActive ? 'page' : undefined}
                className={pillClasses}
              >
                <span>{link.name}</span>
                <ChevronDown
                  className={cn(
                    'w-3.5 h-3.5 transition-transform duration-200 opacity-75',
                    isDesktopShopOpen && 'rotate-180'
                  )}
                  aria-hidden="true"
                />
              </Link>

              {isDesktopShopOpen && (
                <div
                  role="menu"
                  aria-label="Shop device categories"
                  onMouseEnter={openDesktopShopMenu}
                  onMouseLeave={scheduleCloseDesktopShopMenu}
                  className="absolute left-0 top-[calc(100%+10px)] w-56 rounded-2xl border border-[var(--line)] bg-[var(--modal-surface)] shadow-xl p-1.5 z-50"
                >
                  <Link
                    to="/shop"
                    role="menuitem"
                    onClick={() => setIsDesktopShopOpen(false)}
                    className={cn(
                      'flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors',
                      isShopIndexRoute && !hasSpecificShopDeviceActive
                        ? 'bg-[var(--brand-fill)] text-[var(--on-brand)]'
                        : 'text-[var(--ink-2)] hover:bg-[var(--raised)] hover:text-[var(--ink)]'
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>All Shop Products</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                  </Link>
                  <div className="my-1 border-t border-[var(--line)]" />
                  {SHOP_DEVICE_SUB_ITEMS.map((sub) => {
                    const SubIcon = sub.icon;
                    const isSubActive =
                      isShopIndexRoute && activeShopDeviceParam === sub.deviceKey;
                    return (
                      <Link
                        key={sub.deviceKey}
                        to={sub.path}
                        role="menuitem"
                        onClick={() => setIsDesktopShopOpen(false)}
                        className={cn(
                          'flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors',
                          isSubActive
                            ? 'bg-[var(--brand-fill)] text-[var(--on-brand)] font-semibold'
                            : 'text-[var(--ink-2)] hover:bg-[var(--raised)] hover:text-[var(--ink)]'
                        )}
                      >
                        <SubIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{sub.label}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        }

        return (
          <Link
            key={link.name}
            to={link.path}
            aria-current={isActive ? 'page' : undefined}
            className={pillClasses}
          >
            {link.name}
          </Link>
        );
      })}
    </div>
  );

  const shouldShowShopSuggestions =
    isShopIndexRoute && isSuggestionsOpen && shopSearchText.trim().length > 0;

  const renderShopSearchControl = (variant: 'mobile-inline' | 'desktop-row') => {
    const isInlineMobile = variant === 'mobile-inline';
    return (
      <div
        ref={shopSearchContainerRef}
        className={
          isInlineMobile
            ? 'flex-1 min-w-0 mx-2 relative'
            : 'w-full max-w-2xl mx-auto mt-3 mb-2 relative'
        }
      >
        <form
          onSubmit={handleShopPillSearchSubmit}
          role="search"
          aria-label="Search shop catalog"
          data-testid="navbar-shop-pill-search-form"
          className={cn(
            'w-full rounded-full border border-[var(--line-strong)] bg-[var(--surface)] flex items-center shadow-2xs transition-all focus-within:border-[var(--brand)] focus-within:ring-2 focus-within:ring-[var(--brand)]/20',
            isInlineMobile ? 'h-10 pl-2.5 pr-1.5 gap-1.5' : 'h-10 sm:h-11 pl-4 pr-2 gap-2'
          )}
        >
          <button
            type="submit"
            aria-label="Submit shop search"
            className="shrink-0 text-[var(--ink-2)] hover:text-[var(--ink)] transition-colors cursor-pointer"
          >
            <Search
              className={isInlineMobile ? 'w-3.5 h-3.5' : 'w-4 h-4'}
              aria-hidden="true"
            />
          </button>
          <input
            ref={shopPillSearchInputRef}
            id="navbar-shop-pill-search-input"
            data-composite-input
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={shouldShowShopSuggestions}
            aria-controls={
              shouldShowShopSuggestions ? 'navbar-shop-search-suggestions' : undefined
            }
            value={shopSearchText}
            onChange={(e) => handleShopPillSearchChange(e.target.value)}
            onFocus={() => {
              if (shopSearchText.trim().length > 0) {
                setIsSuggestionsOpen(true);
              }
            }}
            onKeyDown={handleShopPillSearchKeyDown}
            placeholder={
              isInlineMobile
                ? 'Search...'
                : 'Search smartphones, iPhones, accessories...'
            }
            aria-label="Search shop products"
            enterKeyHint="search"
            autoComplete="off"
            className="w-full min-w-0 bg-transparent border-0 border-none outline-none focus:outline-none focus:ring-0 py-1 text-[16px] md:text-sm font-medium text-[var(--ink)] placeholder:text-[var(--ink-3)] [&::-webkit-search-cancel-button]:hidden"
          />
          {shopSearchText && (
            <button
              id="navbar-shop-pill-search-clear"
              type="button"
              onClick={handleShopPillClear}
              aria-label="Clear shop search"
              className={cn(
                'shrink-0 rounded-full flex items-center justify-center text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] transition-colors cursor-pointer',
                isInlineMobile ? 'w-7 h-7' : 'w-7 h-7'
              )}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </form>

        {shouldShowShopSuggestions && (
          <ShopSearchAutocompleteDropdown
            id="navbar-shop-search-suggestions"
            query={shopSearchText}
            suggestions={suggestionResults.suggestions}
            totalMatches={suggestionResults.totalMatches}
            isLoading={shopCatalogLoading}
            highlightedIndex={highlightedSuggestionIdx}
            onHighlightIndex={setHighlightedSuggestionIdx}
            onSelectProduct={handleSelectShopSuggestion}
            onSubmitSearch={() => handleShopPillSearchSubmit()}
            isInlineMobile={isInlineMobile}
            mobileLayout={mobileDropdownLayout}
          />
        )}
      </div>
    );
  };

  return (
    <>
      <nav
        ref={navBarRef}
        aria-label="Primary Navigation"
        data-testid="unified-site-header"
        className={cn(
          'fixed top-0 left-0 right-0 w-full z-50 transition-all duration-500 ease-in-out px-3 sm:px-8 lg:px-10',
          glassStyle
        )}
      >
        {/* Row 1: Brand Logo + (Mobile /shop inline search OR Desktop Nav Capsule) + Right Action Controls */}
        <div className="max-w-7xl 2xl:max-w-[1600px] mx-auto flex items-center justify-between gap-1 sm:gap-3 lg:gap-4 min-w-0">
          {/* Brand Logo & Wordmark - Official MTS LAB Emblem and Typography */}
          <MtsLabBrandMark heroOverlay={isHeroOverlay} />

          {/* Mobile (<768px) /shop ONLY: Compact inline search pill directly between Logo and Theme/Menu controls */}
          {isShopIndexRoute && isMobileViewport && renderShopSearchControl('mobile-inline')}

          {/* Centered Desktop Horizontal Pill Navigation Bar across ALL pages (including /shop) */}
          {desktopNavCapsule}

          {/* Right Action Utility Group */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {!isShopIndexRoute && (
              <Tooltip content="Search repair services" side="bottom" sideOffset={8}>
                <button
                  id="navbar-search-repair-button"
                  type="button"
                  onClick={handleNavbarSearchClick}
                  aria-label="Search repair services"
                  className={cn(
                    'flex w-9 h-9 sm:w-10 sm:h-10 rounded-full transition-colors duration-200 cursor-pointer shrink-0 items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)]',
                    isHeroOverlay
                      ? 'bg-[#111318]/85 hover:bg-[#1E293B] text-white border border-white/20 backdrop-blur-xl'
                      : 'text-[var(--ink)] bg-[var(--raised)] hover:bg-[var(--surface)] border border-[var(--line)] shadow-2xs'
                  )}
                >
                  <Search className="h-4 w-4" aria-hidden="true" />
                </button>
              </Tooltip>
            )}

            <ThemeToggle size="sm" isHeroOverlay={isHeroOverlay} className="lg:hidden" />
            <ThemeToggle isHeroOverlay={isHeroOverlay} className="hidden lg:inline-block" />

            {isAuthenticated && (
              <div className="hidden lg:flex gap-2 shrink-0">
                <Button
                  onClick={() => navigate('/dashboard')}
                  variant="outline"
                  className={cn(
                    'rounded-full font-semibold text-xs xl:text-sm h-10 px-4 xl:px-5 shadow-2xs cursor-pointer transition-all duration-200 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]',
                    isHeroOverlay
                      ? 'border-white/20 text-white bg-[#111318]/85 hover:bg-[#1E293B] backdrop-blur-xl'
                      : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--raised)]'
                  )}
                >
                  Dashboard
                </Button>
              </div>
            )}

            {/* Mobile Menu Hamburger Button */}
            <Tooltip
              content={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              side="bottom"
              sideOffset={8}
            >
              <button
                ref={menuToggleButtonRef}
                id="mobile-nav-toggle-button"
                type="button"
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className={cn(
                  'lg:hidden w-9 h-9 sm:w-10 sm:h-10 rounded-full cursor-pointer relative shrink-0 transition-all duration-200 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] shadow-2xs',
                  isHeroOverlay
                    ? 'bg-[#111318]/90 text-white border border-white/20 backdrop-blur-xl hover:bg-[#1E293B]'
                    : 'bg-[var(--raised)] hover:bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)]'
                )}
                aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                aria-expanded={isMobileMenuOpen}
                aria-controls="mobile-nav-drawer"
              >
                {isMobileMenuOpen ? (
                  <X className="h-4.5 w-4.5 sm:h-5 sm:w-5" aria-hidden="true" />
                ) : (
                  <Menu className="h-4.5 w-4.5 sm:h-5 sm:w-5" aria-hidden="true" />
                )}
              </button>
            </Tooltip>
          </div>
        </div>

        {/* Row 2 on Tablet ONLY (768px-1023px) /shop: Desktop (>= 1024px) uses dedicated ShopDesktopDiscoveryBar below the header */}
        {isShopIndexRoute && !isMobileViewport && !isDesktopViewport && (
          <div className="hidden md:block lg:hidden max-w-7xl 2xl:max-w-[1600px] mx-auto">
            {renderShopSearchControl('desktop-row')}
          </div>
        )}
      </nav>

      {/* Unified Mobile & Tablet Navigation Drawer (< 1024px) */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            key="mobile-nav-backdrop"
            initial={prefersReducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={() => setIsMobileMenuOpen(false)}
            className="fixed inset-0 bg-[var(--overlay-scrim)] backdrop-blur-sm z-[55] lg:hidden cursor-pointer"
            aria-hidden="true"
          />
        )}

        {isMobileMenuOpen && (
          <motion.aside
            key="mobile-nav-drawer-panel"
            ref={drawerRef}
            id="mobile-nav-drawer"
            data-testid="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Site Navigation"
            tabIndex={-1}
            initial={prefersReducedMotion ? false : { opacity: 0, x: '100%' }}
            animate={{ opacity: 1, x: 0 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: '100%' }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { duration: 0.24, ease: [0.16, 1, 0.3, 1] }
            }
            className="fixed inset-y-0 right-0 w-full max-w-[360px] sm:max-w-[400px] h-[100dvh] max-h-[100dvh] bg-[var(--surface)] text-[var(--ink)] z-[60] shadow-2xl lg:hidden flex flex-col overflow-hidden border-l border-[var(--line)] focus:outline-none"
          >
            {/* Part 1: Fixed Drawer Header (Logo & Close) */}
            <div className="shrink-0 flex items-center justify-between gap-3 pl-[max(1rem,env(safe-area-inset-left))] sm:pl-5 pr-[max(1rem,env(safe-area-inset-right))] sm:pr-[max(1.25rem,env(safe-area-inset-right))] pt-[max(0.875rem,env(safe-area-inset-top))] pb-3.5 border-b border-[var(--line)] bg-[var(--surface)]">
              <MtsLabBrandMark heroOverlay={false} onClick={() => setIsMobileMenuOpen(false)} />

              <button
                ref={drawerCloseButtonRef}
                type="button"
                onClick={() => setIsMobileMenuOpen(false)}
                className="min-w-[44px] min-h-[44px] w-11 h-11 rounded-full flex items-center justify-center text-[var(--ink)] bg-[var(--raised)] hover:bg-[var(--brand-soft)] transition-colors motion-reduce:transition-none cursor-pointer border border-[var(--line)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] shrink-0"
                aria-label="Close navigation menu"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Part 2: Scrollable Navigation Menu (Only Middle Scrolls) */}
            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain pl-[max(1rem,env(safe-area-inset-left))] sm:pl-4 pr-[max(1rem,env(safe-area-inset-right))] sm:pr-[max(1rem,env(safe-area-inset-right))] py-3.5">
              <nav aria-label="Mobile navigation" className="flex flex-col gap-1.5">
                {navLinks.map((link) => {
                  if (link.path === '/shop') {
                    const isShopAllSelected =
                      isShopIndexRoute && !hasSpecificShopDeviceActive;
                    const isShopRootActive = isShopAllSelected || isShopDetailRoute;
                    const isShopSectionActive = isShopContext;

                    return (
                      <div key={link.name} className="space-y-1.5">
                        <div className="flex items-stretch gap-1.5">
                          <Link
                            to="/shop"
                            onClick={() => setIsMobileMenuOpen(false)}
                            aria-current={isShopRootActive ? 'page' : undefined}
                            className={cn(
                              'flex-1 min-w-0 flex items-center justify-between gap-3 px-3 py-2 rounded-2xl transition-colors motion-reduce:transition-none group min-h-[52px] border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]',
                              isShopRootActive
                                ? 'bg-[var(--brand-fill)] text-[var(--on-brand)] font-semibold border-transparent shadow-2xs'
                                : isShopSectionActive
                                  ? 'bg-[var(--brand-soft)] text-[var(--ink)] font-semibold border-[var(--line-strong)]'
                                  : 'border-transparent hover:bg-[var(--raised)] hover:border-[var(--line)] text-[var(--ink)]'
                            )}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={cn(
                                  'w-9 h-9 rounded-xl flex items-center justify-center transition-colors motion-reduce:transition-none shrink-0',
                                  isShopRootActive
                                    ? 'bg-[var(--on-brand)]/15 text-[var(--on-brand)]'
                                    : isShopSectionActive
                                      ? 'bg-[var(--brand-fill)] text-[var(--on-brand)]'
                                      : 'bg-[var(--raised)] text-[var(--ink-2)] group-hover:bg-[var(--brand-fill)] group-hover:text-[var(--on-brand)]'
                                )}
                              >
                                <link.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                              </span>
                              <span className="font-semibold text-[15px] tracking-tight truncate">
                                {link.name}
                              </span>
                            </div>
                            <ChevronRight
                              className={cn(
                                'h-4 w-4 transition-transform motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 group-hover:translate-x-0.5 shrink-0',
                                isShopRootActive ? 'text-[var(--on-brand)]/85' : 'text-[var(--ink-2)]'
                              )}
                              aria-hidden="true"
                            />
                          </Link>

                          <button
                            type="button"
                            onClick={() => setIsShopSubmenuOpen((prev) => !prev)}
                            aria-expanded={isShopSubmenuOpen}
                            aria-controls="mobile-shop-categories-panel"
                            aria-label={
                              isShopSubmenuOpen
                                ? 'Collapse Shop categories'
                                : 'Expand Shop categories'
                            }
                            className={cn(
                              'min-w-[48px] min-h-[52px] w-12 rounded-2xl border flex items-center justify-center transition-colors motion-reduce:transition-none cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]',
                              isShopSubmenuOpen
                                ? 'border-[var(--line-strong)] bg-[var(--brand-soft)] text-[var(--ink)]'
                                : 'border-[var(--line)] bg-[var(--raised)] hover:bg-[var(--surface)] text-[var(--ink)]'
                            )}
                          >
                            <ChevronDown
                              className={cn(
                                'h-4.5 w-4.5 transition-transform duration-200 motion-reduce:transition-none',
                                isShopSubmenuOpen && 'rotate-180'
                              )}
                              aria-hidden="true"
                            />
                          </button>
                        </div>

                        <AnimatePresence initial={false}>
                          {isShopSubmenuOpen && (
                            <motion.div
                              key="mobile-shop-categories-panel"
                              id="mobile-shop-categories-panel"
                              role="region"
                              aria-label="Shop device categories"
                              initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
                              transition={
                                prefersReducedMotion
                                  ? { duration: 0 }
                                  : { duration: 0.16, ease: [0.16, 1, 0.3, 1] }
                              }
                              className="pt-0.5 pb-1"
                            >
                              <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2">
                                {SHOP_DEVICE_SUB_ITEMS.map((sub) => {
                                  const SubIcon = sub.icon;
                                  const isSubActive =
                                    isShopIndexRoute && activeShopDeviceParam === sub.deviceKey;
                                  return (
                                    <Link
                                      key={sub.deviceKey}
                                      to={sub.path}
                                      onClick={() => setIsMobileMenuOpen(false)}
                                      aria-current={isSubActive ? 'page' : undefined}
                                      className={cn(
                                        'flex items-center gap-2.5 px-3 py-2.5 rounded-xl min-h-[48px] border transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] min-w-0',
                                        isSubActive
                                          ? 'bg-[var(--brand-fill)] text-[var(--on-brand)] border-[var(--brand-fill)] font-semibold shadow-2xs'
                                          : 'bg-[var(--raised)] text-[var(--ink)] border-[var(--line)] hover:bg-[var(--surface)] hover:border-[var(--line-strong)] font-medium'
                                      )}
                                    >
                                      <span
                                        className={cn(
                                          'w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors motion-reduce:transition-none',
                                          isSubActive
                                            ? 'bg-[var(--on-brand)]/15 text-[var(--on-brand)]'
                                            : 'bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--line)]'
                                        )}
                                      >
                                        <SubIcon className="h-3.5 w-3.5" aria-hidden="true" />
                                      </span>
                                      <span className="text-[13px] leading-snug tracking-tight">
                                        {sub.label}
                                      </span>
                                    </Link>
                                  );
                                })}

                                <Link
                                  to="/shop"
                                  onClick={() => setIsMobileMenuOpen(false)}
                                  aria-current={isShopAllSelected ? 'page' : undefined}
                                  className={cn(
                                    'min-[340px]:col-span-2 flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl min-h-[48px] border transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] min-w-0',
                                    isShopAllSelected
                                      ? 'bg-[var(--brand-fill)] text-[var(--on-brand)] border-[var(--brand-fill)] font-semibold shadow-2xs'
                                      : 'bg-[var(--raised)] text-[var(--ink)] border-[var(--line)] hover:bg-[var(--surface)] hover:border-[var(--line-strong)] font-semibold'
                                  )}
                                >
                                  <span className="flex items-center gap-2.5 min-w-0">
                                    <span
                                      className={cn(
                                        'w-7 h-7 rounded-lg flex items-center justify-center shrink-0 transition-colors motion-reduce:transition-none',
                                        isShopAllSelected
                                          ? 'bg-[var(--on-brand)]/15 text-[var(--on-brand)]'
                                          : 'bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--line)]'
                                      )}
                                    >
                                      <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                                    </span>
                                    <span className="text-[13px] leading-snug tracking-tight truncate">
                                      View all products
                                    </span>
                                  </span>
                                  <ChevronRight
                                    className={cn(
                                      'h-4 w-4 shrink-0',
                                      isShopAllSelected
                                        ? 'text-[var(--on-brand)]/85'
                                        : 'text-[var(--ink-2)]'
                                    )}
                                    aria-hidden="true"
                                  />
                                </Link>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  }

                  const isActive = isNavLinkActive(link.path);

                  return (
                    <Link
                      key={link.name}
                      to={link.path}
                      onClick={() => setIsMobileMenuOpen(false)}
                      aria-current={isActive ? 'page' : undefined}
                      className={cn(
                        'flex items-center justify-between gap-3 px-3 py-2 rounded-2xl transition-colors motion-reduce:transition-none group min-h-[52px] border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]',
                        isActive
                          ? 'bg-[var(--brand-fill)] text-[var(--on-brand)] font-semibold border-transparent shadow-2xs'
                          : 'border-transparent hover:bg-[var(--raised)] hover:border-[var(--line)] text-[var(--ink)]'
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={cn(
                            'w-9 h-9 rounded-xl flex items-center justify-center transition-colors motion-reduce:transition-none shrink-0',
                            isActive
                              ? 'bg-[var(--on-brand)]/15 text-[var(--on-brand)]'
                              : 'bg-[var(--raised)] text-[var(--ink-2)] group-hover:bg-[var(--brand-fill)] group-hover:text-[var(--on-brand)]'
                          )}
                        >
                          <link.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                        </span>
                        <span className="font-semibold text-[15px] tracking-tight truncate">
                          {link.name}
                        </span>
                      </div>
                      <ChevronRight
                        className={cn(
                          'h-4 w-4 transition-transform motion-reduce:transition-none motion-reduce:group-hover:translate-x-0 group-hover:translate-x-0.5 shrink-0',
                          isActive ? 'text-[var(--on-brand)]/85' : 'text-[var(--ink-2)]'
                        )}
                        aria-hidden="true"
                      />
                    </Link>
                  );
                })}
              </nav>

              {isAuthenticated && (
                <div className="mt-3 pt-3 border-t border-[var(--line)]">
                  <Button
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      navigate('/dashboard');
                    }}
                    className="w-full min-h-[48px] h-12 rounded-2xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-semibold text-[15px] shadow-2xs cursor-pointer transition-colors motion-reduce:transition-none active:scale-[0.99] motion-reduce:active:scale-100"
                  >
                    <LayoutDashboard className="w-4.5 h-4.5 mr-2 shrink-0" aria-hidden="true" />
                    Go to Dashboard
                  </Button>
                </div>
              )}
            </div>

            {/* Part 3: Compact Footer ("Connect With MTS Lab" Social Icons) */}
            <div className="shrink-0 pl-[max(1rem,env(safe-area-inset-left))] sm:pl-5 pr-[max(1rem,env(safe-area-inset-right))] sm:pr-[max(1.25rem,env(safe-area-inset-right))] pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-[var(--line)] bg-[var(--raised)]">
              <div className="space-y-2">
                <div className="flex items-center justify-center gap-2">
                  <span className="h-px flex-1 max-w-8 bg-[var(--line)]" aria-hidden="true" />
                  <p className="text-[11px] font-semibold tracking-wide text-[var(--ink-2)] text-center">
                    Connect With MTS Lab
                  </p>
                  <span className="h-px flex-1 max-w-8 bg-[var(--line)]" aria-hidden="true" />
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  {SOCIAL_LINKS.map((social) => (
                    <a
                      key={social.name}
                      href={social.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={social.label}
                      className={cn(
                        'min-w-[44px] min-h-[44px] w-11 h-11 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)] flex items-center justify-center transition-colors duration-200 motion-reduce:transition-none shadow-2xs group active:scale-95 motion-reduce:active:scale-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]',
                        social.hoverColor
                      )}
                    >
                      <span className="group-hover:scale-110 transition-transform duration-200 motion-reduce:transition-none motion-reduce:group-hover:scale-100">
                        {social.icon}
                      </span>
                    </a>
                  ))}
                </div>
              </div>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </>
  );
}
