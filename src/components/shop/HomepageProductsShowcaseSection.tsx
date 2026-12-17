import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  Package,
  ArrowRight,
  ExternalLink,
  ShoppingBag,
  RefreshCw,
  AlertTriangle,
  Wrench,
  Smartphone,
  Tablet,
  Laptop,
  Tv,
  Clock,
  Image as ImageIcon,
} from 'lucide-react';
import { api } from '@/services/api';
import { useRealtimeSync } from '@/services/realtime';
import { getLocalWebpSource, optimizeImageUrl } from '@/lib/imageOptimization';
import { formatNPR } from '@/lib/format';
import { getCategoryInfo, renderServicePriceBadge } from '@/lib/serviceCardStyle';
import { cn } from '@/lib/utils';
import { HorizontalScrollStrip } from '@/components/common/HorizontalScrollStrip';
import { HomepageShowcaseStackSkeleton } from '@/components/shop/ShopSkeletons';
import type {
  HomepageSectionLayout,
  HomepageShowcasePublicPayload,
  HomepageShowcaseResolvedItem,
  HomepageShowcaseResolvedSection,
  HomepageStaticSlotRecord,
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

function getDeviceTypeIcon(deviceType?: string | null) {
  const norm = String(deviceType || '').toLowerCase();
  if (norm.includes('tablet') || norm.includes('ipad')) return Tablet;
  if (norm.includes('laptop')) return Laptop;
  if (norm.includes('tv')) return Tv;
  return Smartphone;
}

export function ShowcaseProductCard({
  item,
  layout = 'HORIZONTAL',
  failedImageKeys,
  onImageError,
}: {
  item: HomepageShowcaseResolvedItem;
  layout?: HomepageSectionLayout;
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
      className={cn(
        'group rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden flex flex-col justify-between shadow-2xs hover:shadow-sm dark:hover:shadow-none hover:border-[#CBD5E1] dark:hover:border-[#475569] transition-all duration-200 select-none',
        layout === 'HORIZONTAL'
          ? 'w-[76%] min-[480px]:w-[46%] md:w-[31.5%] lg:w-[23.8%] shrink-0 snap-start'
          : 'w-full min-w-0 h-full'
      )}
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

export function ShowcaseServiceCard({
  item,
  layout = 'HORIZONTAL',
  failedImageKeys,
  onImageError,
}: {
  item: HomepageShowcaseResolvedItem;
  layout?: HomepageSectionLayout;
  failedImageKeys: Set<string>;
  onImageError: (key: string) => void;
}) {
  const imageUrl = item.imageUrl ? item.imageUrl.trim() : '';
  const imageErrorKey = `${item.id}:${imageUrl}`;
  const hasValidImage = Boolean(imageUrl) && !failedImageKeys.has(imageErrorKey);
  const webpSource = imageUrl ? getLocalWebpSource(imageUrl) : null;
  const hasDestination = Boolean(item.destinationUrl);
  const catInfo = getCategoryInfo(item.category || '', item.title);
  const CategoryIcon = catInfo.icon;
  const DeviceIcon = getDeviceTypeIcon(item.deviceType);
  const deviceLabel = [item.brand, item.model].filter(Boolean).join(' ').trim();

  const pricePayload = item.showPrice
    ? {
        price: typeof item.price === 'number' ? item.price : 0,
        priceType:
          item.priceType ||
          (typeof item.price === 'number' && item.price > 0 ? 'FIXED' : 'CONTACT_FOR_PRICE'),
        originalPrice: item.originalPrice ?? undefined,
      }
    : null;

  const actionButton = hasDestination ? (
    item.isExternalUrl ? (
      <a
        href={item.destinationUrl!}
        target="_blank"
        rel="noopener noreferrer"
        className="w-full min-h-[40px] rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#334155] dark:hover:border-[#475569] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
      >
        <span>View Service</span>
        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      </a>
    ) : (
      <Link
        to={item.destinationUrl!}
        className="w-full min-h-[40px] rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#1E293B] text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#334155] dark:hover:border-[#475569] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
      >
        <span>View Service</span>
        <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      </Link>
    )
  ) : null;

  return (
    <article
      data-testid="homepage-showcase-service-card"
      className={cn(
        'group rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden flex flex-col justify-between shadow-2xs hover:shadow-sm dark:hover:shadow-none hover:border-[#CBD5E1] dark:hover:border-[#475569] transition-all duration-200 select-none',
        layout === 'HORIZONTAL'
          ? 'w-[78%] min-[480px]:w-[46%] md:w-[31.5%] lg:w-[23.8%] shrink-0 snap-start'
          : 'w-full min-w-0 h-full'
      )}
    >
      <div>
        {imageUrl ? (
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
              <div className="w-full h-full flex flex-col items-center justify-center text-[#64748B] dark:text-[#94A3B8]">
                <Wrench className="w-7 h-7 opacity-45" aria-hidden="true" />
              </div>
            )}
          </div>
        ) : null}

        <div className="p-3.5 sm:p-4 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div
                className={cn(
                  'w-9 h-9 rounded-xl flex items-center justify-center border border-[#E2E8F0] dark:border-[#1E293B] shrink-0',
                  'bg-[#F8FAFC] dark:bg-slate-800/80'
                )}
              >
                <CategoryIcon className={cn('w-4 h-4', catInfo.iconClass)} aria-hidden="true" />
              </div>
              {item.category && (
                <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
                  {item.category}
                </span>
              )}
            </div>

            {item.estimatedTime && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] shrink-0">
                <Clock className="w-3 h-3" aria-hidden="true" />
                {item.estimatedTime}
              </span>
            )}
          </div>

          {deviceLabel && (
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
              <DeviceIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{deviceLabel}</span>
            </div>
          )}

          {hasDestination ? (
            item.isExternalUrl ? (
              <a href={item.destinationUrl!} target="_blank" rel="noopener noreferrer" className="block">
                <h3 className="text-[15px] font-semibold text-[#1E293B] dark:text-[#F8FAFC] tracking-tight leading-snug line-clamp-2 min-h-[2.5rem] group-hover:text-[#111318] dark:group-hover:text-white transition-colors">
                  {item.title}
                </h3>
              </a>
            ) : (
              <Link to={item.destinationUrl!} className="block">
                <h3 className="text-[15px] font-semibold text-[#1E293B] dark:text-[#F8FAFC] tracking-tight leading-snug line-clamp-2 min-h-[2.5rem] group-hover:text-[#111318] dark:group-hover:text-white transition-colors">
                  {item.title}
                </h3>
              </Link>
            )
          ) : (
            <h3 className="text-[15px] font-semibold text-[#1E293B] dark:text-[#F8FAFC] tracking-tight leading-snug line-clamp-2 min-h-[2.5rem]">
              {item.title}
            </h3>
          )}

          {item.shortDescription && (
            <p className="text-xs text-[#475569] dark:text-[#CBD5E1] line-clamp-2 leading-relaxed">
              {item.shortDescription}
            </p>
          )}
        </div>
      </div>

      {(pricePayload || actionButton) && (
        <div className="px-3.5 pb-3.5 sm:px-4 sm:pb-4 pt-2.5 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-2.5">
          {pricePayload && (
            <div className="min-w-0 tabular-nums">{renderServicePriceBadge(pricePayload)}</div>
          )}
          {actionButton}
        </div>
      )}
    </article>
  );
}

export function HomepageShowcaseSectionView({
  section,
  failedImageKeys,
  onImageError,
  sectionDomId,
}: {
  section: HomepageShowcaseResolvedSection;
  failedImageKeys: Set<string>;
  onImageError: (key: string) => void;
  sectionDomId?: string;
}) {
  const isServiceSection = section.sectionType === 'SERVICES';
  const domId = sectionDomId || `homepage-showcase-section-${section.id}`;
  const defaultCtaUrl = isServiceSection ? '/services' : '/shop';
  const defaultCtaLabel = isServiceSection ? 'View All Services' : 'Browse Shop';
  const ctaUrl = section.ctaUrl || defaultCtaUrl;
  const ctaLabel = section.ctaLabel || defaultCtaLabel;
  const isExternalCta = /^https?:\/\//i.test(ctaUrl);

  const cards = section.items.map((item) =>
    isServiceSection || item.itemType === 'EXISTING_SERVICE' || item.itemKind === 'SERVICE' ? (
      <ShowcaseServiceCard
        key={item.id}
        item={item}
        layout={section.layout}
        failedImageKeys={failedImageKeys}
        onImageError={onImageError}
      />
    ) : (
      <ShowcaseProductCard
        key={item.id}
        item={item}
        layout={section.layout}
        failedImageKeys={failedImageKeys}
        onImageError={onImageError}
      />
    )
  );

  const ctaElement = isExternalCta ? (
    <a
      href={ctaUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#111827] text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#1E293B] dark:hover:border-[#475569] text-xs font-semibold transition-colors shrink-0 self-start sm:self-auto group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
    >
      {isServiceSection ? (
        <Wrench className="w-3.5 h-3.5 text-[#475569] dark:text-[#CBD5E1] group-hover:text-white transition-colors" aria-hidden="true" />
      ) : (
        <ShoppingBag className="w-3.5 h-3.5 text-[#475569] dark:text-[#CBD5E1] group-hover:text-white transition-colors" aria-hidden="true" />
      )}
      <span>{ctaLabel}</span>
      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
    </a>
  ) : (
    <Link
      to={ctaUrl}
      className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#111827] text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#1E293B] dark:hover:border-[#475569] text-xs font-semibold transition-colors shrink-0 self-start sm:self-auto group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
    >
      {isServiceSection ? (
        <Wrench className="w-3.5 h-3.5 text-[#475569] dark:text-[#CBD5E1] group-hover:text-white transition-colors" aria-hidden="true" />
      ) : (
        <ShoppingBag className="w-3.5 h-3.5 text-[#475569] dark:text-[#CBD5E1] group-hover:text-white transition-colors" aria-hidden="true" />
      )}
      <span>{ctaLabel}</span>
      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
    </Link>
  );

  return (
    <div
      data-testid={`homepage-showcase-section-${section.layout.toLowerCase()}`}
      data-section-type={section.sectionType}
      className="w-full max-w-full min-w-0 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] tracking-wide">
            {isServiceSection ? 'MTS Lab Repair Services' : 'MTS Lab Storefront'}
          </p>
          <h2
            id={`${domId}-heading`}
            className="text-lg sm:text-[22px] font-semibold tracking-tight text-[#1E293B] dark:text-[#F8FAFC] mt-0.5"
          >
            {section.title}
          </h2>
          {section.subtitle && (
            <p className="text-sm text-[#475569] dark:text-[#CBD5E1] mt-1 leading-relaxed">
              {section.subtitle}
            </p>
          )}
        </div>

        {ctaElement}
      </div>

      {section.layout === 'GRID' ? (
        <div
          role="region"
          aria-label={section.title}
          data-testid="homepage-showcase-grid"
          className="grid grid-cols-1 min-[440px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 w-full min-w-0"
        >
          {cards}
        </div>
      ) : (
        <HorizontalScrollStrip
          ariaLabel={section.title}
          itemCount={section.items.length}
          testId="homepage-products-showcase-strip"
        >
          {cards}
        </HorizontalScrollStrip>
      )}
    </div>
  );
}

export function ShowcaseStaticSlotsBlock({
  slots,
  failedImageKeys,
  onImageError,
}: {
  slots: HomepageStaticSlotRecord[];
  failedImageKeys: Set<string>;
  onImageError: (key: string) => void;
}) {
  if (!slots || slots.length === 0) return null;

  return (
    <div
      data-testid="homepage-static-slots-container"
      className="w-full max-w-full min-w-0 space-y-6"
    >
      {slots.map((slot) => {
        const desktopUrl = slot.imageUrl?.trim() || '';
        const mobileUrl = slot.mobileImageUrl?.trim() || '';
        const desktopErrKey = `slot-desktop:${slot.id}:${desktopUrl}`;
        const mobileErrKey = `slot-mobile:${slot.id}:${mobileUrl}`;
        const desktopFailed = failedImageKeys.has(desktopErrKey);
        const mobileFailed = !mobileUrl || failedImageKeys.has(mobileErrKey);
        const desktopWebp = desktopUrl ? getLocalWebpSource(desktopUrl) : null;

        const mediaNode = (
          <div className="w-full bg-[#F8FAFC] dark:bg-[#090D16] flex items-center justify-center overflow-hidden">
            {mobileUrl && !mobileFailed && (
              <img
                src={optimizeImageUrl(mobileUrl, { width: 900 })}
                alt={slot.altText || slot.name}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => onImageError(mobileErrKey)}
                className="block md:hidden w-full h-auto max-h-[540px] object-contain mx-auto"
              />
            )}

            {!desktopFailed && desktopUrl ? (
              <picture
                className={cn(
                  'w-full flex items-center justify-center',
                  mobileUrl && !mobileFailed ? 'hidden md:flex' : 'flex'
                )}
              >
                {desktopWebp && <source srcSet={desktopWebp} type="image/webp" />}
                <img
                  src={optimizeImageUrl(desktopUrl, { width: 1600 })}
                  alt={slot.altText || slot.name}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() => onImageError(desktopErrKey)}
                  className="w-full h-auto max-h-[560px] object-contain mx-auto block"
                />
              </picture>
            ) : (
              <div className="w-full min-h-[200px] sm:min-h-[260px] flex flex-col items-center justify-center text-[#64748B] dark:text-[#94A3B8] px-4 py-8 text-center">
                <ImageIcon className="w-8 h-8 opacity-45" aria-hidden="true" />
                <span className="text-xs font-medium mt-2">{slot.name}</span>
              </div>
            )}
          </div>
        );

        const captionNode =
          slot.heading || slot.description ? (
            <div className="p-4 sm:p-5 border-t border-[#E2E8F0] dark:border-[#1E293B] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0 space-y-1">
                {slot.heading && (
                  <h3 className="text-base sm:text-lg font-semibold text-[#1E293B] dark:text-[#F8FAFC] leading-snug">
                    {slot.heading}
                  </h3>
                )}
                {slot.description && (
                  <p className="text-xs sm:text-sm text-[#475569] dark:text-[#CBD5E1] leading-relaxed">
                    {slot.description}
                  </p>
                )}
              </div>
              {slot.destinationUrl && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E293B] dark:text-[#F8FAFC] shrink-0">
                  <span>Explore</span>
                  {slot.isExternalUrl ? (
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </span>
              )}
            </div>
          ) : null;

        const cardBody = (
          <figure className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden shadow-2xs transition-colors">
            {mediaNode}
            {captionNode && <figcaption>{captionNode}</figcaption>}
          </figure>
        );

        if (slot.destinationUrl) {
          return slot.isExternalUrl ? (
            <a
              key={slot.id}
              data-testid="homepage-static-slot"
              href={slot.destinationUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={slot.heading || slot.altText || slot.name}
              className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
            >
              {cardBody}
            </a>
          ) : (
            <Link
              key={slot.id}
              data-testid="homepage-static-slot"
              to={slot.destinationUrl}
              aria-label={slot.heading || slot.altText || slot.name}
              className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
            >
              {cardBody}
            </Link>
          );
        }

        return (
          <div key={slot.id} data-testid="homepage-static-slot">
            {cardBody}
          </div>
        );
      })}
    </div>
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
      setError(err?.message || 'Unable to load homepage showcase sections right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialData) return;
    fetchShowcase(false);
  }, [fetchShowcase, initialData]);

  useRealtimeSync(
    ['product', 'shopproduct', 'repairPrice', 'repairprice', 'price', 'shopsettings', 'homepageshowcase'],
    () => {
      if (!initialData) {
        fetchShowcase(true);
      }
    }
  );

  const handleImageError = useCallback((key: string) => {
    setFailedImageKeys((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);

  const resolvedSections = useMemo<HomepageShowcaseResolvedSection[]>(() => {
    if (!data || !data.enabled) return [];
    if (Array.isArray(data.sections)) {
      return data.sections.filter((s) => s.isActive && s.isPublished && s.items.length > 0);
    }
    // Backwards compatibility for legacy payloads without sections array
    if (Array.isArray(data.items) && data.items.length > 0) {
      return [
        {
          id: 'legacy-products-showcase',
          title: data.heading || 'Products & Accessories',
          subtitle:
            data.subtitle ??
            'Explore smartphone accessories and essential products available at MTS Lab.',
          sectionType: 'PRODUCTS',
          layout: 'HORIZONTAL',
          contentSource: 'MIXED',
          displayOrder: 1,
          maxItems: data.maxItems || 12,
          isActive: true,
          isPublished: true,
          items: data.items,
          counts: {
            total: data.items.length,
            active: data.items.length,
            existingProducts: data.items.filter((i) => i.itemType === 'EXISTING_PRODUCT').length,
            existingServices: 0,
            manualItems: data.items.filter((i) => i.itemType === 'MANUAL').length,
            unavailableSource: 0,
          },
          createdAt: data.updatedAt,
          updatedAt: data.updatedAt,
        },
      ];
    }
    return [];
  }, [data]);

  const resolvedStaticSlots = useMemo<HomepageStaticSlotRecord[]>(() => {
    if (!data || !data.enabled || !Array.isArray(data.staticSlots)) return [];
    return data.staticSlots.filter((s) => s.isActive && s.isPublished && Boolean(s.imageUrl));
  }, [data]);

  if (loading && !data) {
    return (
      <section
        id={sectionId}
        aria-label="Loading homepage showcase sections"
        className={cn('w-full max-w-full min-w-0', className)}
      >
        <HomepageShowcaseStackSkeleton />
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

  if (resolvedSections.length === 0 && resolvedStaticSlots.length === 0) {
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

  return (
    <section
      id={sectionId}
      aria-label="Homepage product, service and promotional showcase"
      className={cn('w-full max-w-full min-w-0 space-y-14 sm:space-y-20', className)}
    >
      {resolvedSections.map((section, idx) => (
        <HomepageShowcaseSectionView
          key={section.id}
          section={section}
          sectionDomId={idx === 0 ? sectionId : `homepage-showcase-section-${section.id}`}
          failedImageKeys={failedImageKeys}
          onImageError={handleImageError}
        />
      ))}

      {resolvedStaticSlots.length > 0 && (
        <ShowcaseStaticSlotsBlock
          slots={resolvedStaticSlots}
          failedImageKeys={failedImageKeys}
          onImageError={handleImageError}
        />
      )}
    </section>
  );
}
