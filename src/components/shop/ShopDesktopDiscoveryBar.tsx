import { useState, useEffect, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { filterAndRankShopSuggestions } from '@/lib/shopSearchSuggestions';
import { ShopSearchAutocompleteDropdown } from '@/components/shop/ShopSearchAutocompleteDropdown';
import type { ShopDeviceNavKey, ShopProductRecord } from '@/types/shop';

export const DESKTOP_CATEGORY_FILTER_PILLS: Array<{
  key: string;
  label: string;
  deviceFilter?: ShopDeviceNavKey;
  categoryFilter?: string;
}> = [
  { key: 'all', label: 'All Devices', deviceFilter: 'all' },
  { key: 'iphones', label: 'iPhones', deviceFilter: 'iphones' },
  { key: 'smartphones', label: 'Smartphones', deviceFilter: 'smartphones' },
  { key: 'android', label: 'Android Phones', deviceFilter: 'android' },
  { key: 'ipads', label: 'iPads', deviceFilter: 'ipads' },
  { key: 'tablets', label: 'Tablets', deviceFilter: 'tablets' },
  { key: 'accessories', label: 'Accessories', categoryFilter: 'Accessories' },
];

export const DESKTOP_POPULAR_SUGGESTION_TAGS: Array<{ label: string; query: string }> = [
  { label: 'iPhone 16 Pro Max', query: 'iPhone 16 Pro Max' },
  { label: 'iPhone 15', query: 'iPhone 15' },
  { label: 'Galaxy S25 Ultra', query: 'Galaxy S25 Ultra' },
  { label: 'Original Chargers', query: 'Original Chargers' },
  { label: 'AirPods', query: 'AirPods' },
];

interface ShopDesktopDiscoveryBarProps {
  products: ShopProductRecord[];
  isLoadingCatalog?: boolean;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  selectedCategory: string;
  activeDeviceFilter: ShopDeviceNavKey;
  onSelectCategoryPill: (pill: {
    deviceFilter?: ShopDeviceNavKey;
    categoryFilter?: string;
  }) => void;
  onSelectPopularTag: (query: string) => void;
  onSubmitSearch: () => void;
}

export function ShopDesktopDiscoveryBar({
  products,
  isLoadingCatalog = false,
  searchQuery,
  onSearchQueryChange,
  selectedCategory,
  activeDeviceFilter,
  onSelectCategoryPill,
  onSelectPopularTag,
  onSubmitSearch,
}: ShopDesktopDiscoveryBarProps) {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isSuggestionsOpen, setIsSuggestionsOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState(-1);

  const suggestionResults = useMemo(
    () => filterAndRankShopSuggestions(products, searchQuery, 8),
    [products, searchQuery]
  );

  const shouldShowSuggestions = isSuggestionsOpen && searchQuery.trim().length > 0;

  // Listen to Shop focus events on desktop (>= 1024px)
  useEffect(() => {
    const handleFocusDesktopSearch = () => {
      if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
        inputRef.current?.focus({ preventScroll: true });
      }
    };
    window.addEventListener('mts-shop-focus-header-search', handleFocusDesktopSearch);
    window.addEventListener('mts-shop-focus-search', handleFocusDesktopSearch);
    return () => {
      window.removeEventListener('mts-shop-focus-header-search', handleFocusDesktopSearch);
      window.removeEventListener('mts-shop-focus-search', handleFocusDesktopSearch);
    };
  }, []);

  // Close live search dropdown on outside click / pointerdown
  useEffect(() => {
    if (!isSuggestionsOpen) return;
    const handlePointerDownOutside = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsSuggestionsOpen(false);
        setHighlightedIdx(-1);
      }
    };
    document.addEventListener('pointerdown', handlePointerDownOutside);
    return () => document.removeEventListener('pointerdown', handlePointerDownOutside);
  }, [isSuggestionsOpen]);

  const handleSelectSuggestion = (product: ShopProductRecord) => {
    setIsSuggestionsOpen(false);
    setHighlightedIdx(-1);
    navigate(`/shop/${product.slug || product.id}`);
  };

  const handleClear = () => {
    onSearchQueryChange('');
    setIsSuggestionsOpen(false);
    setHighlightedIdx(-1);
    inputRef.current?.focus({ preventScroll: true });
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    setIsSuggestionsOpen(false);
    setHighlightedIdx(-1);
    onSubmitSearch();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      if (isSuggestionsOpen) {
        e.preventDefault();
        setIsSuggestionsOpen(false);
        setHighlightedIdx(-1);
      }
      return;
    }

    const suggestions = suggestionResults.suggestions;
    if (!isSuggestionsOpen || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev + 1 >= suggestions.length ? 0 : prev + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIdx((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && highlightedIdx >= 0) {
      const selected = suggestions[highlightedIdx];
      if (selected) {
        e.preventDefault();
        handleSelectSuggestion(selected);
      }
    }
  };

  return (
    <section
      id="shop-desktop-discovery-bar"
      data-testid="shop-desktop-discovery-bar"
      aria-label="Shop product search and device categories"
      className="hidden lg:block relative z-30 w-full max-w-6xl mx-auto px-6 pt-2 pb-0"
    >
      {/* Centered Wide Pill-Shaped Search Input + Live Autocomplete Dropdown */}
      <div ref={containerRef} className="max-w-2xl mx-auto relative">
        <form
          onSubmit={handleSubmit}
          role="search"
          aria-label="Search shop catalog"
          data-testid="shop-desktop-pill-search-form"
          className="h-11 w-full rounded-full border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#111827] shadow-xs flex items-center pl-4 pr-1.5 gap-2.5 transition-all focus-within:border-[#111318] dark:focus-within:border-[#94A3B8] focus-within:ring-2 focus-within:ring-[#1E293B]/15 dark:focus-within:ring-[#94A3B8]/20"
        >
          <Search
            className="w-4.5 h-4.5 text-[#64748B] dark:text-[#94A3B8] shrink-0"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            id="shop-desktop-discovery-search-input"
            type="search"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={shouldShowSuggestions}
            aria-controls={
              shouldShowSuggestions ? 'shop-desktop-search-suggestions' : undefined
            }
            value={searchQuery}
            onChange={(e) => {
              const val = e.target.value;
              onSearchQueryChange(val);
              setHighlightedIdx(-1);
              setIsSuggestionsOpen(val.trim().length > 0);
            }}
            onFocus={() => {
              if (searchQuery.trim().length > 0) {
                setIsSuggestionsOpen(true);
              }
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search smartphones, iPhones, accessories..."
            aria-label="Search shop products"
            enterKeyHint="search"
            autoComplete="off"
            className="w-full min-w-0 bg-transparent dark:bg-transparent border-0 border-none outline-none focus:outline-none focus:ring-0 py-1.5 text-sm font-medium text-[#1E293B] dark:text-[#F8FAFC] placeholder:text-[#64748B] dark:placeholder:text-[#94A3B8] [&::-webkit-search-cancel-button]:hidden dark:[&:-webkit-autofill]:shadow-[inset_0_0_0px_1000px_#111827] dark:[&:-webkit-autofill]:[-webkit-text-fill-color:#F8FAFC]"
          />
          {searchQuery && (
            <button
              id="shop-desktop-discovery-search-clear"
              type="button"
              onClick={handleClear}
              aria-label="Clear shop search"
              className="w-8 h-8 shrink-0 rounded-full flex items-center justify-center text-[#64748B] hover:text-[#1E293B] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
          <button
            id="shop-desktop-discovery-search-submit"
            type="submit"
            className="h-9 px-5 rounded-full bg-[#111318] hover:bg-[#1E293B] dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:border dark:border-[#334155] text-white dark:text-[#F8FAFC] text-xs font-semibold tracking-tight transition-colors shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
          >
            Search
          </button>
        </form>

        {shouldShowSuggestions && (
          <ShopSearchAutocompleteDropdown
            id="shop-desktop-search-suggestions"
            query={searchQuery}
            suggestions={suggestionResults.suggestions}
            totalMatches={suggestionResults.totalMatches}
            isLoading={isLoadingCatalog}
            highlightedIndex={highlightedIdx}
            onHighlightIndex={setHighlightedIdx}
            onSelectProduct={handleSelectSuggestion}
            onSubmitSearch={() => handleSubmit()}
          />
        )}
      </div>

      {/* Centered Category Filter Pills Row */}
      <div
        id="shop-desktop-device-filters"
        className="mt-2.5 flex flex-wrap items-center justify-center gap-2"
      >
        {DESKTOP_CATEGORY_FILTER_PILLS.map((pill) => {
          const isActive = pill.categoryFilter
            ? selectedCategory.toLowerCase().includes('accessor')
            : pill.deviceFilter === 'all'
              ? activeDeviceFilter === 'all' && selectedCategory === 'ALL'
              : activeDeviceFilter === pill.deviceFilter && selectedCategory === 'ALL';

          return (
            <button
              key={pill.key}
              type="button"
              aria-pressed={isActive}
              onClick={() => onSelectCategoryPill(pill)}
              className={cn(
                'px-3.5 py-1.5 min-h-[36px] rounded-full text-xs font-semibold whitespace-nowrap transition-all cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]',
                isActive
                  ? 'bg-[#111318] text-white border-[#111318] dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:text-[#F8FAFC] dark:border-[#334155] shadow-2xs'
                  : 'bg-white dark:bg-[#111827] text-[#475569] dark:text-[#CBD5E1] border-[#E2E8F0] dark:border-[#1E293B] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] hover:text-[#1E293B] dark:hover:text-[#F8FAFC]'
              )}
            >
              {pill.label}
            </button>
          );
        })}
      </div>

      {/* Popular Quick Device Suggestion Tags */}
      <div
        id="shop-desktop-popular-suggestions"
        className="mt-2 flex flex-wrap items-center justify-center gap-2"
      >
        <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] mr-0.5">
          Popular:
        </span>
        {DESKTOP_POPULAR_SUGGESTION_TAGS.map((tag) => {
          const isPicked = searchQuery.trim().toLowerCase() === tag.query.toLowerCase();
          return (
            <button
              key={tag.label}
              type="button"
              aria-pressed={isPicked}
              onClick={() => {
                setIsSuggestionsOpen(false);
                setHighlightedIdx(-1);
                onSelectPopularTag(isPicked ? '' : tag.query);
              }}
              className={cn(
                'px-3 py-1 min-h-[32px] rounded-full text-[11px] font-medium whitespace-nowrap transition-all cursor-pointer border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]',
                isPicked
                  ? 'bg-[#111318] text-white border-[#111318] dark:bg-[#1E293B] dark:hover:bg-[#334155] dark:text-[#F8FAFC] dark:border-[#334155] font-semibold'
                  : 'bg-white dark:bg-[#111827] text-[#475569] dark:text-[#CBD5E1] border-[#E2E8F0] dark:border-[#1E293B] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] hover:text-[#1E293B] dark:hover:text-[#F8FAFC]'
              )}
            >
              {tag.label}
            </button>
          );
        })}
      </div>
    </section>
  );
}
