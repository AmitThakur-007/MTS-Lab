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
          <p className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-blue-600 dark:text-cyan-400">
            {eyebrow}
          </p>
          <h2
            id={`${sectionId}-heading`}
            className="text-xl sm:text-2xl font-black tracking-tight text-zinc-900 dark:text-white mt-0.5"
          >
            {title}
          </h2>
          {subtitle && (
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1">
              {subtitle}
            </p>
          )}
        </div>

        <Link
          to="/services"
          className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-900 hover:text-white hover:border-zinc-900 dark:hover:bg-white dark:hover:text-zinc-950 dark:hover:border-white text-xs font-bold transition-colors shrink-0 self-start sm:self-auto group"
        >
          <Wrench className="w-3.5 h-3.5 text-blue-600 dark:text-cyan-400 group-hover:text-white dark:group-hover:text-zinc-950 transition-colors" aria-hidden="true" />
          <span>View All Services</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 md:gap-4">
          {Array.from({ length: maxItems }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl sm:rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/90 p-3.5 min-h-[170px] sm:min-h-[190px] flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between">
                  <div className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-zinc-800" />
                  <div className="w-12 h-5 rounded-md bg-zinc-100 dark:bg-zinc-800" />
                </div>
                <div className="space-y-2">
                  <div className="w-24 h-3 rounded bg-zinc-100 dark:bg-zinc-800" />
                  <div className="w-full h-4 rounded bg-zinc-100 dark:bg-zinc-800" />
                </div>
              </div>
              <div className="pt-2.5 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                <div className="w-20 h-5 rounded bg-zinc-100 dark:bg-zinc-800" />
                <div className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-zinc-800" />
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
                className={`group bg-white dark:bg-zinc-900/90 rounded-2xl sm:rounded-3xl border border-zinc-200 dark:border-zinc-800 hover:border-indigo-400/80 dark:hover:border-indigo-500/80 p-2.5 sm:p-3.5 h-full flex flex-col justify-between hover:shadow-lg dark:hover:shadow-none hover:-translate-y-1 ${catInfo.cardHover} transition-all duration-200 cursor-pointer relative overflow-hidden select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 min-h-[170px] sm:min-h-[190px]`}
              >
                {/* Top: Category Icon Badge & Brand Pill (Exact Services Page Card Style - No Images) */}
                <div className="space-y-1.5 sm:space-y-2">
                  <div className="flex items-start justify-between gap-1.5">
                    <div
                      className={`w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl ${catInfo.bgClass} flex items-center justify-center border border-zinc-100 dark:border-zinc-800 group-hover:scale-105 transition-transform shrink-0 shadow-2xs`}
                    >
                      <CategoryIcon className={`w-4 h-4 sm:w-5 sm:h-5 ${catInfo.iconClass}`} />
                    </div>

                    <span className="text-[9px] sm:text-[10px] font-black uppercase text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 px-1.5 py-0.5 rounded-md tracking-wider truncate max-w-[70px] sm:max-w-[90px] shrink-0">
                      {item.brand}
                    </span>
                  </div>

                  {/* Device Model & Service Name */}
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-1 text-[10px] sm:text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 truncate">
                      {isTablet ? (
                        <Tablet className="w-3 h-3 text-indigo-500 shrink-0" />
                      ) : isLaptop ? (
                        <Laptop className="w-3 h-3 text-blue-500 shrink-0" />
                      ) : isTv ? (
                        <Tv className="w-3 h-3 text-amber-500 shrink-0" />
                      ) : (
                        <Smartphone className="w-3 h-3 text-zinc-400 dark:text-zinc-500 shrink-0" />
                      )}
                      <span className="truncate">{fullDeviceName}</span>
                    </div>

                    <h3 className="text-xs sm:text-sm font-black text-zinc-950 dark:text-white tracking-tight leading-snug group-hover:text-indigo-600 dark:group-hover:text-cyan-400 transition-colors line-clamp-2 min-h-[2rem] sm:min-h-[2.25rem] flex items-center">
                      {displayServiceTitle}
                    </h3>
                  </div>
                </div>

                {/* Bottom: NPR Service Price & Chevron Action Indicator */}
                <div className="pt-2 sm:pt-2.5 mt-2 sm:mt-2.5 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-1.5">
                  <div className="min-w-0 flex-1">
                    {renderServicePriceBadge(item)}
                  </div>

                  <div
                    className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg sm:rounded-xl bg-zinc-100 dark:bg-zinc-800 group-hover:bg-zinc-900 dark:group-hover:bg-white text-zinc-500 group-hover:text-white dark:text-zinc-400 dark:group-hover:text-zinc-950 flex items-center justify-center shrink-0 transition-all duration-200 shadow-2xs"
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
