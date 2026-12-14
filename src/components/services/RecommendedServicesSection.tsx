import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
  maxItems = 4,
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

  useEffect(() => {
    if (initialServices && initialServices.length > 0) {
      setServices(initialServices);
      setLoading(false);
    }
  }, [initialServices]);

  const fetchActiveServices = useCallback(
    async (silent = false) => {
      try {
        if (!silent && services.length === 0) setLoading(true);
        const res = await fetch('/api/public/repair-prices');
        if (!res.ok) return;
        const data: RepairPriceItem[] = await res.json();
        const active = Array.isArray(data)
          ? data.filter((item) => item.status === 'ACTIVE')
          : [];
        setServices(active);
        setCachedServices(active);
      } catch {
        // Non-fatal: omit section cleanly if unavailable
      } finally {
        setLoading(false);
      }
    },
    [services.length, setCachedServices]
  );

  useEffect(() => {
    if (initialServices && initialServices.length > 0) return;
    if (!cachedServices || cachedServices.length === 0) {
      fetchActiveServices(false);
    } else if (services.length === 0) {
      setServices(cachedServices);
      setLoading(false);
    }
  }, [cachedServices, fetchActiveServices, initialServices, services.length]);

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
      className={cn('w-full space-y-5', className)}
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#92400E] dark:text-[#F59E0B] tracking-wide">
            {eyebrow}
          </p>
          <h2
            id={`${sectionId}-heading`}
            className="text-lg sm:text-[22px] font-semibold tracking-tight text-[#1E293B] dark:text-[#F8FAFC] mt-0.5"
          >
            {title}
          </h2>
          {subtitle && (
            <p className="text-sm text-[#475569] dark:text-[#CBD5E1] mt-1 leading-relaxed">
              {subtitle}
            </p>
          )}
        </div>

        <Link
          to="/services"
          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-[#E2E8F0] dark:border-[#334155] bg-white dark:bg-[#111827] text-[#1E293B] dark:text-[#F8FAFC] hover:bg-[#111318] hover:text-white hover:border-[#111318] dark:hover:bg-[#1E293B] dark:hover:border-[#475569] text-xs font-semibold transition-colors shrink-0 self-start sm:self-auto group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
        >
          <Wrench className="w-3.5 h-3.5 text-[#475569] dark:text-[#CBD5E1] group-hover:text-white transition-colors" aria-hidden="true" />
          <span>View All Services</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 md:gap-4">
          {Array.from({ length: maxItems }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] p-3.5 min-h-[170px] sm:min-h-[190px] flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-[#F1F5F9] dark:bg-[#1E293B]" />
                  <div className="w-12 h-4 rounded bg-[#F1F5F9] dark:bg-[#1E293B]" />
                </div>
                <div className="space-y-2">
                  <div className="w-24 h-3 rounded bg-[#F1F5F9] dark:bg-[#1E293B]" />
                  <div className="w-full h-4 rounded bg-[#F1F5F9] dark:bg-[#1E293B]" />
                </div>
              </div>
              <div className="pt-2.5 border-t border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between">
                <div className="w-20 h-5 rounded bg-[#F1F5F9] dark:bg-[#1E293B]" />
                <div className="w-7 h-7 rounded-lg bg-[#F1F5F9] dark:bg-[#1E293B]" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div
          data-testid="recommended-services-grid"
          className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 md:gap-4"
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
                className="group bg-white dark:bg-[#111827] rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#1E293B]/45 dark:hover:border-[#475569] p-3 sm:p-4 h-full flex flex-col justify-between hover:shadow-sm dark:hover:shadow-none transition-all duration-200 cursor-pointer relative overflow-hidden select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1] min-h-[170px] sm:min-h-[190px]"
              >
                {/* Top: Category Icon Badge & Unboxed Brand Label */}
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl ${catInfo.bgClass} flex items-center justify-center border border-[#E2E8F0] dark:border-[#1E293B] shrink-0`}
                    >
                      <CategoryIcon className={`w-4 h-4 sm:w-5 sm:h-5 ${catInfo.iconClass}`} />
                    </div>

                    <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate max-w-[80px] sm:max-w-[100px] shrink-0">
                      {item.brand}
                    </span>
                  </div>

                  {/* Device Model & Service Name */}
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8] truncate">
                      {isTablet ? (
                        <Tablet className="w-3.5 h-3.5 text-[#64748B] dark:text-[#94A3B8] shrink-0" />
                      ) : isLaptop ? (
                        <Laptop className="w-3.5 h-3.5 text-[#64748B] dark:text-[#94A3B8] shrink-0" />
                      ) : isTv ? (
                        <Tv className="w-3.5 h-3.5 text-[#64748B] dark:text-[#94A3B8] shrink-0" />
                      ) : (
                        <Smartphone className="w-3.5 h-3.5 text-[#64748B] dark:text-[#94A3B8] shrink-0" />
                      )}
                      <span className="truncate">{fullDeviceName}</span>
                    </div>

                    <h3 className="text-[15px] font-semibold text-[#1E293B] dark:text-[#F8FAFC] tracking-tight leading-snug group-hover:text-[#111318] dark:group-hover:text-white transition-colors line-clamp-2 min-h-[2.5rem] flex items-center">
                      {displayServiceTitle}
                    </h3>
                  </div>
                </div>

                {/* Bottom: NPR Service Price & Chevron Action Indicator */}
                <div className="pt-2.5 mt-2.5 border-t border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between gap-1.5">
                  <div className="min-w-0 flex-1 tabular-nums">
                    {renderServicePriceBadge(item)}
                  </div>

                  <div
                    className="w-7 h-7 rounded-lg bg-[#F1F5F9] dark:bg-[#1E293B] group-hover:bg-[#111318] dark:group-hover:bg-[#334155] text-[#475569] group-hover:text-white dark:text-[#CBD5E1] flex items-center justify-center shrink-0 transition-all duration-200"
                    aria-hidden="true"
                  >
                    <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
