import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  ArrowRight,
  ExternalLink,
  ShoppingBag,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react';
import { api } from '@/services/api';
import { useRealtimeSync } from '@/services/realtime';
import { getLocalWebpSource, optimizeImageUrl } from '@/lib/imageOptimization';
import { formatNPR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { HorizontalScrollStrip } from '@/components/common/HorizontalScrollStrip';
import { HomepageProductsShowcaseSkeleton } from '@/components/shop/ShopSkeletons';
import type {
  HomepageShowcasePublicPayload,
  HomepageShowcaseResolvedItem,
  ShopAvailabilityStatus,
} from '@/types/shop';

interface HomepageProductsShowcaseSectionProps {
  className?: string;
  sectionId?: string;
  initialData?: HomepageShowcasePublicPayload;
  showEmptyState?: boolean;
}

function getAvailabilityTextClass(status?: ShopAvailabilityStatus | null): string {
  switch (status) {
    case 'IN_STOCK':
      return 'text-emerald-700 dark:text-emerald-400';
    case 'LIMITED_STOCK':
      return 'text-[#92400E] dark:text-[#FCD34D]';
    case 'OUT_OF_STOCK':
      return 'text-rose-700 dark:text-rose-400';
    default:
      return 'text-[#475569] dark:text-[#CBD5E1]';
  }
}

export function ShowcaseProductCard({
  item,
  failedImageKeys,
  onImageError,
}: {
  item: HomepageShowcaseResolvedItem;
  failedImageKeys: Set<string>;
  onImageError: (key: string) => void;
}) {
  const imageUrl = item.imageUrl ? item.imageUrl.trim() : '';
  const imageErrorKey = `${item.id}:${imageUrl}`;
  const hasValidImage = Boolean(imageUrl) && !failedImageKeys.has(imageErrorKey);
  const webpSource = imageUrl ? getLocalWebpSource(imageUrl) : null;
  const hasDestination = Boolean(item.destinationUrl);
  const hasPrice = Boolean(item.showPrice && typeof item.price === 'number' && item.price > 0);
  const hasOriginalPrice = Boolean(
    hasPrice &&
      typeof item.originalPrice === 'number' &&
      item.originalPrice > (item.price || 0)
  );
  const availabilityText =
    item.itemType === 'EXISTING_PRODUCT' ? item.availabilityLabel : null;

  const mediaContent = (
    <div className="aspect-[4/3] bg-[#F8FAFC] dark:bg-slate-800/70 border-b border-[#E2E8F0] dark:border-[#1E293B] p-3 flex items-center justify-center overflow-hidden">
      {hasValidImage ? (
        <picture className="w-full h-full flex items-center justify-center">
          {webpSource && <source srcSet={webpSource} type="image/webp" />}
          <img
            src={optimizeImageUrl(imageUrl, { width: 480 })}
            alt={item.title}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => onImageError(imageErrorKey)}
            className="w-full h-full object-contain group-hover:scale-[1.03] transition-transform duration-300 motion-reduce:transition-none"
          />
        </picture>
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center text-[#64748B] dark:text-[#94A3B8] text-center px-2">
          <Package className="w-8 h-8 opacity-45" aria-hidden="true" />
          <span className="text-[11px] font-medium mt-1.5">No image available</span>
        </div>
      )}
    </div>
  );

  const actionButton = hasDestination ? (
    item.isExternalUrl ? (
      <a
        href={item.destinationUrl!}
        target="_blank"
        rel="noopener noreferrer"
        className="w-full min-h-[42px] rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#334155] dark:hover:border-[#475569] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
      >
        <span>View Product</span>
        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      </a>
    ) : (
      <Link
        to={item.destinationUrl!}
        className="w-full min-h-[42px] rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#334155] dark:hover:border-[#475569] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
      >
        <span>View Details</span>
        <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      </Link>
    )
  ) : null;

  return (
    <article
      data-testid="homepage-showcase-card"
      className="group w-[76%] min-[480px]:w-[46%] md:w-[31.5%] lg:w-[23.8%] shrink-0 snap-start rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden flex flex-col justify-between shadow-2xs hover:shadow-sm dark:hover:shadow-none hover:border-[#CBD5E1] dark:hover:border-[#475569] transition-all duration-200 select-none"
    >
      <div>
        {hasDestination ? (
          item.isExternalUrl ? (
            <a href={item.destinationUrl!} target="_blank" rel="noopener noreferrer" className="block">
              {mediaContent}
            </a>
          ) : (
            <Link to={item.destinationUrl!} className="block">
              {mediaContent}
            </Link>
          )
        ) : (
          mediaContent
        )}

        <div className="p-3 sm:p-4 space-y-1.5">
          {item.category && (
            <p className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
              {item.category}
            </p>
          )}

          {hasDestination ? (
            item.isExternalUrl ? (
              <a href={item.destinationUrl!} target="_blank" rel="noopener noreferrer" className="block">
                <h3 className="text-[14px] sm:text-[15px] font-semibold text-[#1E293B] dark:text-[#F8FAFC] leading-snug line-clamp-2 min-h-[2.45rem] group-hover:text-[#111318] dark:group-hover:text-white transition-colors">
                  {item.title}
                </h3>
              </a>
            ) : (
              <Link to={item.destinationUrl!} className="block">
                <h3 className="text-[14px] sm:text-[15px] font-semibold text-[#1E293B] dark:text-[#F8FAFC] leading-snug line-clamp-2 min-h-[2.45rem] group-hover:text-[#111318] dark:group-hover:text-white transition-colors">
                  {item.title}
                </h3>
              </Link>
            )
          ) : (
            <h3 className="text-[14px] sm:text-[15px] font-semibold text-[#1E293B] dark:text-[#F8FAFC] leading-snug line-clamp-2 min-h-[2.45rem]">
              {item.title}
            </h3>
          )}

          {item.shortDescription && (
            <p className="text-xs text-[#475569] dark:text-[#CBD5E1] line-clamp-2 leading-relaxed">
              {item.shortDescription}
            </p>
          )}

          {availabilityText && (
            <p className={cn('text-[11px] font-medium pt-0.5 truncate', getAvailabilityTextClass(item.availabilityStatus))}>
              {availabilityText}
            </p>
          )}
        </div>
      </div>

      {(hasPrice || item.priceLabel || actionButton) && (
        <div className="px-3 pb-3 sm:px-4 sm:pb-4 pt-2.5 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-2.5">
          {(hasPrice || item.priceLabel) && (
            <div className="flex items-baseline gap-1.5 flex-wrap tabular-nums">
              {hasPrice ? (
                <>
                  <span className="text-sm sm:text-base font-bold text-[#111318] dark:text-white tracking-tight">
                    {formatNPR(item.price!, { decimals: 0 })}
                  </span>
                  {hasOriginalPrice && (
                    <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8] line-through">
                      {formatNPR(item.originalPrice!, { decimals: 0 })}
                    </span>
                  )}
                </>
              ) : (
                <span className="text-xs font-semibold text-[#475569] dark:text-[#CBD5E1]">
                  {item.priceLabel}
                </span>
              )}
            </div>
          )}

          {actionButton}
        </div>
      )}
    </article>
  );
}

export function HomepageProductsShowcaseSection({
  className,
  sectionId = 'homepage-products-showcase',
  initialData,
  showEmptyState = false,
}: HomepageProductsShowcaseSectionProps) {
  const [data, setData] = useState<HomepageShowcasePublicPayload | null>(() => initialData || null);
  const [loading, setLoading] = useState<boolean>(() => !initialData);
  const [error, setError] = useState<string | null>(null);
  const [failedImageKeys, setFailedImageKeys] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (initialData) {
      setData(initialData);
      setLoading(false);
      setError(null);
    }
  }, [initialData]);

  const fetchShowcase = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
    }
    setError(null);
    try {
      const payload = await api.get<HomepageShowcasePublicPayload>('/public/shop/homepage-showcase');
      setData(payload);
    } catch (err: any) {
      setError(err?.message || 'Unable to load Products & Accessories right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialData) return;
    fetchShowcase(false);
  }, [fetchShowcase, initialData]);

  useRealtimeSync(['product', 'shopproduct', 'shopsettings', 'homepageshowcase'], () => {
    if (!initialData) {
      fetchShowcase(true);
    }
  });

  const handleImageError = useCallback((key: string) => {
    setFailedImageKeys((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);

  if (loading && !data) {
    return (
      <section
        id={sectionId}
        aria-labelledby={`${sectionId}-heading`}
        className={cn('w-full max-w-full min-w-0', className)}
      >
        <HomepageProductsShowcaseSkeleton count={4} />
      </section>
    );
  }

  if (error && !data) {
    return (
      <section
        id={sectionId}
        aria-labelledby={`${sectionId}-heading`}
        className={cn(
          'w-full max-w-full min-w-0 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] p-6 sm:p-8 text-center space-y-3',
          className
        )}
      >
        <div className="w-10 h-10 rounded-xl bg-[#F1F5F9] dark:bg-[#1E293B] text-[#64748B] dark:text-[#94A3B8] flex items-center justify-center mx-auto">
          <AlertTriangle className="w-5 h-5" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h2
            id={`${sectionId}-heading`}
            className="text-base font-semibold text-[#1E293B] dark:text-[#F8FAFC]"
          >
            Products &amp; Accessories
          </h2>
          <p className="text-xs sm:text-sm text-[#475569] dark:text-[#CBD5E1]">{error}</p>
        </div>
        <button
          type="button"
          onClick={() => fetchShowcase(false)}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-xs font-semibold text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          Retry
        </button>
      </section>
    );
  }

  if (!data || !data.enabled) {
    return null;
  }

  if (data.items.length === 0) {
    if (!showEmptyState) {
      return null;
    }
    return (
      <section
        id={sectionId}
        aria-labelledby={`${sectionId}-heading`}
        className={cn(
          'w-full max-w-full min-w-0 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] p-6 sm:p-8 text-center space-y-2',
          className
        )}
      >
        <h2
          id={`${sectionId}-heading`}
          className="text-base font-semibold text-[#1E293B] dark:text-[#F8FAFC]"
        >
          {data.heading || 'Products & Accessories'}
        </h2>
        <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#94A3B8]">
          No active products or accessories configured for this showcase yet.
        </p>
      </section>
    );
  }

  const headingText = data.heading || 'Products & Accessories';
  const subtitleText =
    data.subtitle ??
    'Explore smartphone accessories and essential products available at MTS Lab.';

  return (
    <section
      id={sectionId}
      aria-labelledby={`${sectionId}-heading`}
      className={cn('w-full max-w-full min-w-0 space-y-5', className)}
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] tracking-wide">
            MTS Lab Storefront
          </p>
          <h2
            id={`${sectionId}-heading`}
            className="text-lg sm:text-[22px] font-semibold tracking-tight text-[#1E293B] dark:text-[#F8FAFC] mt-0.5"
          >
            {headingText}
          </h2>
          {subtitleText && (
            <p className="text-sm text-[#475569] dark:text-[#CBD5E1] mt-1 leading-relaxed">
              {subtitleText}
            </p>
          )}
        </div>

        <Link
          to="/shop"
          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#111827] text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#1E293B] dark:hover:border-[#475569] text-xs font-semibold transition-colors shrink-0 self-start sm:self-auto group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
        >
          <ShoppingBag
            className="w-3.5 h-3.5 text-[#475569] dark:text-[#CBD5E1] group-hover:text-white transition-colors"
            aria-hidden="true"
          />
          <span>Browse Shop</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>

      <HorizontalScrollStrip
        ariaLabel={headingText}
        itemCount={data.items.length}
        testId="homepage-products-showcase-strip"
      >
        {data.items.map((item) => (
          <ShowcaseProductCard
            key={item.id}
            item={item}
            failedImageKeys={failedImageKeys}
            onImageError={handleImageError}
          />
        ))}
      </HorizontalScrollStrip>
    </section>
  );
}
