import { useState } from 'react';
import { ChevronRight, Package } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatNPR } from '@/lib/format';
import { getLocalWebpSource, optimizeImageUrl } from '@/lib/imageOptimization';
import {
  getShopSuggestionThumbnailUrl,
  getEffectiveShopSuggestionPrice,
  splitHighlightSegments,
} from '@/lib/shopSearchSuggestions';
import type { ShopProductRecord } from '@/types/shop';

export function HighlightedQueryText({ text, query }: { text: string; query: string }) {
  const segments = splitHighlightSegments(text, query);
  return (
    <>
      {segments.map((segment, idx) =>
        segment.matched ? (
          <mark
            key={`${idx}-${segment.text}`}
            className="bg-[var(--warn-soft)] text-[var(--ink)] rounded px-0.5 font-semibold"
          >
            {segment.text}
          </mark>
        ) : (
          <span key={`${idx}-${segment.text}`}>{segment.text}</span>
        )
      )}
    </>
  );
}

interface ShopSearchAutocompleteDropdownProps {
  id: string;
  query: string;
  suggestions: ShopProductRecord[];
  totalMatches: number;
  isLoading?: boolean;
  highlightedIndex: number;
  onHighlightIndex: (index: number) => void;
  onSelectProduct: (product: ShopProductRecord) => void;
  onSubmitSearch: () => void;
  isInlineMobile?: boolean;
  mobileLayout?: { top: number; maxHeightPx: number };
}

export function ShopSearchAutocompleteDropdown({
  id,
  query,
  suggestions,
  totalMatches,
  isLoading = false,
  highlightedIndex,
  onHighlightIndex,
  onSelectProduct,
  onSubmitSearch,
  isInlineMobile = false,
  mobileLayout,
}: ShopSearchAutocompleteDropdownProps) {
  const [failedImageIds, setFailedImageIds] = useState<Set<string>>(() => new Set());
  const trimmedQuery = query.trim();

  const shouldCapMobileHeight =
    isInlineMobile || (typeof window !== 'undefined' && window.innerWidth < 1024);

  return (
    <div
      id={id}
      data-testid={id}
      role="listbox"
      aria-label="Live shop product suggestions"
      className={cn(
        'z-[65] rounded-2xl border border-[var(--line-strong)] bg-[var(--surface)] shadow-2xl overflow-hidden',
        isInlineMobile
          ? 'fixed inset-x-3'
          : 'absolute left-0 right-0 top-[calc(100%+8px)]'
      )}
      style={isInlineMobile && mobileLayout ? { top: `${mobileLayout.top}px` } : undefined}
    >
      <div
        className="max-h-80 overflow-y-auto overscroll-contain divide-y divide-[var(--line)]"
        style={
          shouldCapMobileHeight && mobileLayout
            ? { maxHeight: `${mobileLayout.maxHeightPx}px` }
            : undefined
        }
      >
        {suggestions.length > 0 ? (
          suggestions.map((product, idx) => {
            const thumbUrl = getShopSuggestionThumbnailUrl(product);
            const hasThumb = Boolean(thumbUrl) && !failedImageIds.has(product.id);
            const priceInfo = getEffectiveShopSuggestionPrice(product);
            const isHighlighted = idx === highlightedIndex;
            const subMeta = [product.brand, product.model].filter(Boolean).join(' · ');

            return (
              <button
                key={product.id}
                type="button"
                role="option"
                aria-selected={isHighlighted}
                onMouseEnter={() => onHighlightIndex(idx)}
                onClick={() => onSelectProduct(product)}
                className={cn(
                  'w-full min-h-[56px] px-3.5 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer focus-visible:outline-none',
                  isHighlighted
                    ? 'bg-[var(--raised)] ring-inset ring-1 ring-[var(--line-strong)]'
                    : 'hover:bg-[var(--raised)]/75'
                )}
              >
                <div className="w-11 h-11 rounded-xl border border-[var(--line-strong)] bg-[var(--bg)] p-1 flex items-center justify-center shrink-0 overflow-hidden">
                  {hasThumb && thumbUrl ? (
                    <picture className="w-full h-full flex items-center justify-center">
                      {getLocalWebpSource(thumbUrl) && (
                        <source srcSet={getLocalWebpSource(thumbUrl)} type="image/webp" />
                      )}
                      <img
                        src={optimizeImageUrl(thumbUrl, { width: 120 })}
                        alt={product.name}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() => {
                          setFailedImageIds((prev) => {
                            const next = new Set(prev);
                            next.add(product.id);
                            return next;
                          });
                        }}
                        className="w-full h-full object-contain"
                      />
                    </picture>
                  ) : (
                    <Package
                      className="w-5 h-5 text-[var(--ink-3)]"
                      aria-hidden="true"
                    />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <p className="text-[13px] sm:text-sm font-semibold text-[var(--ink)] truncate">
                      <HighlightedQueryText text={product.name} query={query} />
                    </p>
                    {product.category && (
                      <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md bg-[var(--raised)] border border-[var(--line)] text-[10px] font-medium text-[var(--ink-2)] shrink-0">
                        <HighlightedQueryText text={product.category} query={query} />
                      </span>
                    )}
                  </div>
                  {(subMeta || product.category) && (
                    <p className="text-[11px] font-medium text-[var(--ink-2)] truncate mt-0.5">
                      <HighlightedQueryText
                        text={subMeta || product.category || ''}
                        query={query}
                      />
                    </p>
                  )}
                </div>

                <div className="shrink-0 text-right pl-2">
                  {priceInfo.effectivePrice !== null ? (
                    <div className="flex flex-col items-end">
                      <span className="text-[13px] sm:text-sm font-bold text-[var(--ink)] whitespace-nowrap tabular-nums">
                        {formatNPR(priceInfo.effectivePrice, { decimals: 0 })}
                      </span>
                      {priceInfo.hasDiscount && priceInfo.basePrice !== null && (
                        <span className="text-[10px] font-medium text-[var(--ink-3)] line-through whitespace-nowrap tabular-nums">
                          {formatNPR(priceInfo.basePrice, { decimals: 0 })}
                        </span>
                      )}
                    </div>
                  ) : (
                    <span className="text-[11px] font-semibold text-[var(--ink-2)] whitespace-nowrap">
                      {priceInfo.priceLabel || 'Enquire'}
                    </span>
                  )}
                </div>
              </button>
            );
          })
        ) : (
          <div className="px-4 py-5 text-center">
            <p className="text-xs sm:text-sm font-semibold text-[var(--ink-2)]">
              {isLoading
                ? 'Searching shop catalog...'
                : `No matching products found for "${trimmedQuery}"`}
            </p>
          </div>
        )}
      </div>

      {totalMatches > 0 && (
        <button
          type="button"
          onClick={onSubmitSearch}
          className="w-full min-h-[44px] px-3.5 py-2.5 border-t border-[var(--line)] bg-[var(--raised)] hover:bg-[var(--line)]/50 text-xs font-semibold text-[var(--ink)] flex items-center justify-between transition-colors cursor-pointer"
        >
          <span className="truncate">
            Filter all <span className="tabular-nums">{totalMatches}</span> result
            {totalMatches === 1 ? '' : 's'} for &ldquo;{trimmedQuery}&rdquo;
          </span>
          <ChevronRight className="w-4 h-4 shrink-0 ml-2" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
