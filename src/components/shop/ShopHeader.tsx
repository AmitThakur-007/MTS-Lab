import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import ThemeToggle from '@/components/common/ThemeToggle';
import { cn } from '@/lib/utils';
import { formatNPR } from '@/lib/format';
import {
  getPublicShopProductEffectivePrice,
  type ShopProductRecord,
  type ShopPublicCatalogResponse,
} from '@/types/shop';
import {
  Search,
  X,
  Menu,
  ClipboardCheck,
  User,
  Loader2,
  ArrowUpRight,
} from 'lucide-react';

export type ShopDeviceNavKey =
  | 'all'
  | 'smartphones'
  | 'iphones'
  | 'android'
  | 'ipads'
  | 'tablets';

export interface ShopSearchSuggestion {
  id: string;
  label: string;
  category: string;
  sublabel?: string;
  priceText?: string;
  href: string;
  kind: 'product' | 'repair';
  searchQuery?: string;
}

interface ShopHeaderProps {
  searchQuery: string;
  onSearchChange: (val: string) => void;
  onSearchSubmit?: (query: string) => void;
  activeDeviceFilter?: ShopDeviceNavKey;
  onSelectDeviceFilter?: (device: ShopDeviceNavKey) => void;
  onOpenMobileDrawer: () => void;
}

interface RepairPriceSearchRow {
  id: string;
  brand?: string;
  model?: string;
  variant?: string | null;
  category?: string;
  serviceName?: string | null;
  problem?: string;
  deviceType?: string;
}

const DESKTOP_SECONDARY_LINKS: Array<{
  label: string;
  href?: string;
  deviceKey?: ShopDeviceNavKey;
}> = [
  { label: 'Home', href: '/' },
  { label: 'Services', href: '/services' },
  { label: 'Smartphones', deviceKey: 'smartphones' },
  { label: 'iPhones', deviceKey: 'iphones' },
  { label: 'Android', deviceKey: 'android' },
  { label: 'iPads', deviceKey: 'ipads' },
  { label: 'Tablets', deviceKey: 'tablets' },
  { label: 'Track Repair', href: '/track' },
];

export function ShopHeader({
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  activeDeviceFilter = 'all',
  onSelectDeviceFilter,
  onOpenMobileDrawer,
}: ShopHeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, token } = useAuthStore();
  const isAuthenticated = Boolean(user && token);

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [suggestions, setSuggestions] = useState<ShopSearchSuggestion[]>([]);
  const [highlightedIdx, setHighlightedIdx] = useState<number>(-1);

  const desktopSearchWrapperRef = useRef<HTMLDivElement | null>(null);
  const mobileSearchWrapperRef = useRef<HTMLDivElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const dashboardHref =
    user?.role === 'CUSTOMER' ? '/customer/dashboard' : '/dashboard';

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const inDesktop = desktopSearchWrapperRef.current?.contains(target);
      const inMobile = mobileSearchWrapperRef.current?.contains(target);
      if (!inDesktop && !inMobile) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Debounced real database search for Shop catalog + Repair services
  useEffect(() => {
    const trimmed = searchQuery.trim();
    abortControllerRef.current?.abort();

    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearching(false);
      setHighlightedIdx(-1);
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const encoded = encodeURIComponent(trimmed);
        const [catalogRes, repairsRes] = await Promise.all([
          api
            .get<ShopPublicCatalogResponse>(
              `/public/shop/catalog?search=${encoded}&limit=5`,
              { signal: controller.signal }
            )
            .catch(() => null),
          api
            .get<RepairPriceSearchRow[] | { prices?: RepairPriceSearchRow[] }>(
              `/public/repair-prices?search=${encoded}`,
              { signal: controller.signal }
            )
            .catch(() => null),
        ]);

        if (controller.signal.aborted) return;

        const nextSuggestions: ShopSearchSuggestion[] = [];
        const seenLabels = new Set<string>();

        const catalogProducts: ShopProductRecord[] = catalogRes?.products || [];
        for (const p of catalogProducts.slice(0, 6)) {
          const key = `p:${p.name.toLowerCase()}`;
          if (seenLabels.has(key)) continue;
          seenLabels.add(key);
          const effectivePrice = getPublicShopProductEffectivePrice({
            showPublicPrice: true,
            price: p.price,
            discountPrice: p.discountPrice,
          });
          nextSuggestions.push({
            id: `prod-${p.id}`,
            label: p.name,
            category: p.category || 'Shop Product',
            sublabel: [p.brand, p.model].filter(Boolean).join(' · ') || undefined,
            priceText:
              effectivePrice !== null
                ? formatNPR(effectivePrice, { decimals: 0 })
                : undefined,
            href: `/shop/${p.slug || p.id}`,
            kind: 'product',
          });
        }

        const rawRepairs = Array.isArray(repairsRes)
          ? repairsRes
          : Array.isArray(repairsRes?.prices)
          ? repairsRes.prices
          : [];

        for (const item of rawRepairs.slice(0, 3)) {
          const deviceLabel = [item.brand, item.model, item.variant]
            .filter(Boolean)
            .join(' ')
            .trim();
          const serviceLabel = item.serviceName || item.problem || item.category || 'Repair Service';
          const label = deviceLabel ? `${deviceLabel} — ${serviceLabel}` : serviceLabel;
          const key = `r:${label.toLowerCase()}`;
          if (seenLabels.has(key)) continue;
          seenLabels.add(key);
          nextSuggestions.push({
            id: `rep-${item.id}`,
            label,
            category: `Service · ${item.category || 'Repair'}`,
            sublabel: deviceLabel || undefined,
            href: `/services?q=${encodeURIComponent(deviceLabel || trimmed)}&focus=search`,
            kind: 'repair',
            searchQuery: deviceLabel || trimmed,
          });
        }

        setSuggestions(nextSuggestions.slice(0, 8));
        setHighlightedIdx(-1);
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const handleSelectSuggestion = useCallback(
    (item: ShopSearchSuggestion) => {
      setDropdownOpen(false);
      navigate(item.href);
    },
    [navigate]
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setDropdownOpen(false);
      return;
    }
    if (!dropdownOpen || suggestions.length === 0) {
      if (e.key === 'Enter') {
        e.preventDefault();
        setDropdownOpen(false);
        if (location.pathname !== '/shop') {
          navigate(`/shop?q=${encodeURIComponent(searchQuery.trim())}`);
        } else {
          onSearchSubmit?.(searchQuery.trim());
        }
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlightedIdx >= 0 && suggestions[highlightedIdx]) {
        handleSelectSuggestion(suggestions[highlightedIdx]);
      } else {
        setDropdownOpen(false);
        if (location.pathname !== '/shop') {
          navigate(`/shop?q=${encodeURIComponent(searchQuery.trim())}`);
        } else {
          onSearchSubmit?.(searchQuery.trim());
        }
      }
    }
  };

  const handleDeviceLinkClick = (deviceKey: ShopDeviceNavKey) => {
    if (location.pathname !== '/shop') {
      navigate(`/shop?device=${deviceKey}`);
      return;
    }
    onSelectDeviceFilter?.(deviceKey);
  };

  const renderSearchDropdown = (dropdownClassName?: string) => {
    if (!dropdownOpen || searchQuery.trim().length < 2) return null;

    return (
      <div
        role="listbox"
        aria-label="Live shop and repair search suggestions"
        className={cn(
          'absolute top-[calc(100%+6px)] z-50 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-xl overflow-hidden',
          dropdownClassName || 'left-0 right-0'
        )}
      >
        {searching ? (
          <div className="px-4 py-4 flex items-center gap-2.5 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-cyan-400 shrink-0" />
            <span>Searching shop products and services...</span>
          </div>
        ) : suggestions.length === 0 ? (
          <div className="px-4 py-4 text-xs text-slate-500 dark:text-slate-400">
            No matching products or services found for &ldquo;{searchQuery.trim()}&rdquo;.
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-80 overflow-y-auto">
            {suggestions.map((item, idx) => (
              <li key={item.id}>
                <button
                  type="button"
                  role="option"
                  aria-selected={highlightedIdx === idx}
                  onClick={() => handleSelectSuggestion(item)}
                  onMouseEnter={() => setHighlightedIdx(idx)}
                  className={cn(
                    'w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer',
                    highlightedIdx === idx
                      ? 'bg-blue-50 dark:bg-slate-800/90'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {item.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.category}
                        {item.sublabel ? ` · ${item.sublabel}` : ''}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {item.priceText && (
                      <span className="text-[11px] font-black text-slate-900 dark:text-cyan-300 whitespace-nowrap">
                        {item.priceText}
                      </span>
                    )}
                    <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  };

  return (
    <header
      className="sticky top-0 z-40 w-full bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/80 transition-colors"
      data-testid="shop-header"
    >
      {/* Desktop Header (lg+) */}
      <div className="hidden lg:block">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-5">
          {/* Official MTS LAB Logo */}
          <Link
            to="/"
            className="flex items-center gap-2.5 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-xl"
          >
            <img
              src="/images/mts-lab-logo.png"
              alt="MTS LAB - Mobile Technology Station"
              className="h-9 w-9 rounded-xl object-contain bg-slate-900/5 dark:bg-white/5 p-0.5 border border-slate-200 dark:border-slate-800"
            />
            <div className="leading-tight">
              <span className="block text-sm font-black tracking-tight text-slate-900 dark:text-white">
                MTS LAB
              </span>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Repair &amp; Hardware Discovery
              </span>
            </div>
          </Link>

          {/* Wide Center Search Bar with Live Dropdown */}
          <div ref={desktopSearchWrapperRef} className="relative flex-1 max-w-2xl">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setDropdownOpen(false);
                if (location.pathname !== '/shop') {
                  navigate(`/shop?q=${encodeURIComponent(searchQuery.trim())}`);
                } else {
                  onSearchSubmit?.(searchQuery.trim());
                }
              }}
              className="relative flex items-center"
            >
              <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  setDropdownOpen(true);
                }}
                onFocus={() => setDropdownOpen(true)}
                onKeyDown={handleKeyDown}
                placeholder="Search in smartphones and iPhones..."
                aria-label="Search in smartphones and iPhones"
                className="w-full h-10 pl-10 pr-20 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-cyan-400 focus:border-transparent transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => {
                    onSearchChange('');
                    setSuggestions([]);
                    setDropdownOpen(false);
                  }}
                  className="absolute right-11 p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="submit"
                aria-label="Submit search"
                className="absolute right-1.5 h-7 px-2.5 rounded-lg bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer"
              >
                Search
              </button>
            </form>

            {renderSearchDropdown()}
          </div>

          {/* Right Controls (Track Repair, Account/Sign In, Theme Toggle) */}
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to="/track"
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 transition-colors"
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400" />
              <span>Track Repair</span>
            </Link>

            <Link
              to={isAuthenticated ? dashboardHref : '/login'}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-xs font-bold text-white transition-colors"
            >
              <User className="w-3.5 h-3.5" />
              <span>{isAuthenticated ? 'Dashboard' : 'Sign In'}</span>
            </Link>

            <ThemeToggle />
          </div>
        </div>

        {/* Desktop Row 2: Secondary Navigation Bar */}
        <nav
          aria-label="Shop categories and navigation"
          className="border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/60"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-10 flex items-center gap-1 overflow-x-auto no-scrollbar">
            {DESKTOP_SECONDARY_LINKS.map((item) => {
              if (item.href) {
                const isActive = location.pathname === item.href;
                return (
                  <Link
                    key={item.label}
                    to={item.href}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors',
                      isActive
                        ? 'text-blue-700 dark:text-cyan-300 bg-blue-50 dark:bg-cyan-950/60'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                    )}
                  >
                    {item.label}
                  </Link>
                );
              }
              const devKey = item.deviceKey!;
              const isActive = location.pathname === '/shop' && activeDeviceFilter === devKey;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleDeviceLinkClick(devKey)}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer',
                    isActive
                      ? 'text-blue-700 dark:text-cyan-300 bg-blue-50 dark:bg-cyan-950/60'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/60 dark:hover:bg-slate-800/70'
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
        </nav>
      </div>

      {/* Mobile & Tablet Header (< lg) — Single-Row Pill Search, Zero Sign In / Account */}
      <div className="lg:hidden relative" ref={mobileSearchWrapperRef}>
        <div className="px-2.5 min-[400px]:px-4 sm:px-5 h-14 flex items-center justify-between gap-2">
          <Link
            to="/"
            className="flex items-center gap-1.5 min-[400px]:gap-2 shrink-0 focus:outline-none"
            aria-label="MTS LAB Home"
          >
            <img
              src="/images/mts-lab-logo.png"
              alt="MTS LAB"
              className="h-7 w-7 min-[400px]:h-8 min-[400px]:w-8 rounded-lg object-contain bg-slate-900/5 dark:bg-white/5 p-0.5 border border-slate-200 dark:border-slate-800 shrink-0"
            />
            <div className="leading-tight">
              <span className="block text-xs min-[400px]:text-sm font-black tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
                MTS LAB
              </span>
              <span className="hidden min-[400px]:block text-[9px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 whitespace-nowrap">
                Device Shop
              </span>
            </div>
          </Link>

          {/* Inline Pill-Shaped Mobile Search Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setDropdownOpen(false);
              if (location.pathname !== '/shop') {
                navigate(`/shop?q=${encodeURIComponent(searchQuery.trim())}`);
              } else {
                onSearchSubmit?.(searchQuery.trim());
              }
            }}
            className="relative flex-1 min-w-[100px] max-w-[320px] flex items-center"
            role="search"
          >
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                onSearchChange(e.target.value);
                setDropdownOpen(true);
              }}
              onFocus={() => setDropdownOpen(true)}
              onKeyDown={handleKeyDown}
              placeholder="Search..."
              aria-label="Search shop products"
              className="w-full h-9 pl-3.5 pr-8 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100/95 dark:bg-slate-900 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 dark:focus:ring-cyan-400 focus:bg-white dark:focus:bg-slate-900 transition-colors"
            />
            {searchQuery ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  onSearchChange('');
                  setSuggestions([]);
                  setDropdownOpen(false);
                }}
                className="absolute right-2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="submit"
                aria-label="Submit search"
                className="absolute right-2 p-1 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </form>

          <div className="flex items-center gap-1.5 shrink-0">
            <ThemeToggle size="sm" />

            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={onOpenMobileDrawer}
              className="h-9 w-9 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100/90 dark:bg-slate-900 text-slate-800 dark:text-slate-100 flex items-center justify-center hover:bg-slate-200/80 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
          </div>
        </div>

        {renderSearchDropdown('left-2.5 right-2.5 sm:left-5 sm:right-5')}
      </div>
    </header>
  );
}
