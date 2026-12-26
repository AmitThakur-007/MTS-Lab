import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Smartphone,
  Tablet,
  Laptop,
  Tv,
  ChevronRight,
  ArrowRight,
  Wrench,
} from 'lucide-react';
import { buildSlugMap } from '@/lib/seo';
import { getCleanCatalogDeviceName } from '@/lib/serviceSearch';
import {
  getCategoryInfo,
  renderServicePriceBadge,
  selectFeaturedServices,
} from '@/lib/serviceCardStyle';
import { useServiceCache, type RepairPriceItem } from '@/store/serviceCache';
import { useRealtimeSync } from '@/services/realtime';
import { HorizontalScrollStrip } from '@/components/common/HorizontalScrollStrip';
import { HomepageRecommendedServicesSkeleton } from '@/components/shop/ShopSkeletons';
import { cn } from '@/lib/utils';

interface RecommendedServicesSectionProps {
  className?: string;
  sectionId?: string;
  maxItems?: number;
  title?: string;
  eyebrow?: string;
  subtitle?: string;
  initialServices?: RepairPriceItem[];
}

export function RecommendedServicesSection({
  className,
  sectionId = 'recommended-services',
  maxItems = 10,
  title = 'Recommended Services',
  eyebrow = 'Curated Repair Services',
  subtitle = 'Featured laboratory services with transparent NPR pricing — book or inspect full specifications.',
  initialServices,
}: RecommendedServicesSectionProps) {
  const navigate = useNavigate();
  const cachedServices = useServiceCache((state) => state.services);
  const setCachedServices = useServiceCache((state) => state.setServices);

  const [services, setServices] = useState<RepairPriceItem[]>(() => {
    if (initialServices && initialServices.length > 0) return initialServices;
    return cachedServices && cachedServices.length > 0 ? cachedServices : [];
  });
  const [loading, setLoading] = useState(() => {
    const seed = initialServices?.length ? initialServices : cachedServices;
    return !seed || seed.length === 0;
  });
  const servicesCountRef = useRef(services.length);
  servicesCountRef.current = services.length;
  const hasFetchedRef = useRef(false);

  useEffect(() => {
    if (initialServices && initialServices.length > 0) {
      setServices(initialServices);
      setLoading(false);
    }
  }, [initialServices]);

  const fetchActiveServices = useCallback(
    async (silent = false) => {
      try {
        if (!silent && servicesCountRef.current === 0) setLoading(true);
        const res = await fetch('/api/public/repair-prices');
        if (!res.ok) return;
        const data: RepairPriceItem[] = await res.json();
        const active = Array.isArray(data)
          ? data.filter((item) => item.status === 'ACTIVE')
          : [];
        setServices((prev) => (prev.length === 0 && active.length === 0 ? prev : active));
        setCachedServices(active);
      } catch {
        // Non-fatal: omit section cleanly if unavailable
      } finally {
        setLoading(false);
      }
    },
    [setCachedServices]
  );

  useEffect(() => {
    if (initialServices && initialServices.length > 0) return;
    if (cachedServices && cachedServices.length > 0) {
      if (servicesCountRef.current === 0) {
        setServices(cachedServices);
        setLoading(false);
      }
      return;
    }
    if (hasFetchedRef.current) return;
    hasFetchedRef.current = true;
    fetchActiveServices(false);
  }, [cachedServices, fetchActiveServices, initialServices]);

  useRealtimeSync(['repairPrice', 'repairprice', 'price', 'sync'], () => {
    fetchActiveServices(true);
  });

  const { serviceIdToSlug } = useMemo(() => buildSlugMap(services), [services]);

  const featuredServices = useMemo(
    () => selectFeaturedServices(services, maxItems),
    [services, maxItems]
  );

  if (!loading && featuredServices.length === 0) {
    return null;
  }

  return (
    <section
      id={sectionId}
      aria-labelledby={`${sectionId}-heading`}
      className={cn('w-full max-w-full min-w-0 space-y-5', className)}
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-[var(--brand)] tracking-wide">
            {eyebrow}
          </p>
          <h2
            id={`${sectionId}-heading`}
            className="text-lg sm:text-[22px] font-semibold tracking-tight text-[var(--ink)] mt-0.5"
          >
            {title}
          </h2>
          {subtitle && (
            <p className="text-sm text-[var(--ink-2)] mt-1 leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>

        <Link
          to="/services"
          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--brand-fill)] hover:text-[var(--on-brand)] hover:border-[var(--brand-fill)] text-xs font-semibold transition-colors shrink-0 self-start sm:self-auto group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
        >
          <Wrench
            className="w-3.5 h-3.5 text-[var(--ink-2)] group-hover:text-[var(--on-brand)] transition-colors"
            aria-hidden="true"
          />
          <span>View All Services</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>

      {loading ? (
        <HomepageRecommendedServicesSkeleton count={Math.min(4, Math.max(2, maxItems))} />
      ) : (
        <HorizontalScrollStrip
          ariaLabel={title}
          itemCount={featuredServices.length}
          testId="recommended-services-grid"
        >
          {featuredServices.map((item) => {
            const catInfo = getCategoryInfo(item.category, item.serviceName);
            const CategoryIcon = catInfo.icon;
            const fullDeviceName = getCleanCatalogDeviceName(item);
            const displayServiceTitle =
              String(item.serviceName || '').trim() || item.problem || item.category;
            const isTablet = item.deviceType === 'Tablet' || item.deviceType === 'iPad';
            const isLaptop = item.deviceType === 'Laptop';
            const isTv = item.deviceType === 'Smart TV' || item.deviceType === 'TV';
            const serviceSlug = serviceIdToSlug.get(item.id);
            const serviceUrl = serviceSlug ? `/services/${serviceSlug}` : '/services';

            return (
              <article
                key={item.id}
                tabIndex={0}
                role="link"
                aria-label={`View repair service details for ${displayServiceTitle} - ${fullDeviceName}`}
                onClick={() => navigate(serviceUrl)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    navigate(serviceUrl);
                  }
                }}
                className="group w-[78%] min-[480px]:w-[46%] md:w-[31.5%] lg:w-[23.8%] shrink-0 snap-start bg-[var(--surface)] rounded-2xl border border-[var(--line)] hover:border-[var(--line-strong)] p-3.5 sm:p-4 flex flex-col justify-between hover:shadow-sm transition-all duration-200 cursor-pointer relative overflow-hidden select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] min-h-[176px] sm:min-h-[192px]"
              >
                {/* Top: Category Icon Badge & Unboxed Brand Label */}
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl ${catInfo.bgClass} flex items-center justify-center border border-[var(--line)] shrink-0`}
                    >
                      <CategoryIcon className={`w-4 h-4 sm:w-5 sm:h-5 ${catInfo.iconClass}`} />
                    </div>

                    <span className="text-[11px] font-medium text-[var(--ink-3)] truncate max-w-[90px] sm:max-w-[110px] shrink-0">
                      {item.brand}
                    </span>
                  </div>

                  {/* Device Model & Service Name */}
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink-3)] truncate">
                      {isTablet ? (
                        <Tablet className="w-3.5 h-3.5 text-[var(--ink-3)] shrink-0" />
                      ) : isLaptop ? (
                        <Laptop className="w-3.5 h-3.5 text-[var(--ink-3)] shrink-0" />
                      ) : isTv ? (
                        <Tv className="w-3.5 h-3.5 text-[var(--ink-3)] shrink-0" />
                      ) : (
                        <Smartphone className="w-3.5 h-3.5 text-[var(--ink-3)] shrink-0" />
                      )}
                      <span className="truncate">{fullDeviceName}</span>
                    </div>

                    <h3 className="text-[15px] font-semibold text-[var(--ink)] tracking-tight leading-snug group-hover:text-[var(--brand)] transition-colors line-clamp-2 min-h-[2.5rem] flex items-center">
                      {displayServiceTitle}
                    </h3>
                  </div>
                </div>

                {/* Bottom: NPR Service Price & Chevron Action Indicator */}
                <div className="pt-2.5 mt-3 border-t border-[var(--line)] flex items-center justify-between gap-1.5">
                  <div className="min-w-0 flex-1 tabular-nums">
                    {renderServicePriceBadge(item)}
                  </div>

                  <div
                    className="w-7 h-7 rounded-lg bg-[var(--raised)] group-hover:bg-[var(--brand-fill)] text-[var(--ink-2)] group-hover:text-[var(--on-brand)] flex items-center justify-center shrink-0 transition-all duration-200"
                    aria-hidden="true"
                  >
                    <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </div>
              </article>
            );
          })}
        </HorizontalScrollStrip>
      )}
    </section>
  );
}

