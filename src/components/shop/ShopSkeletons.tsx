import React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

/**
 * Shop Management Navigation Loading Skeleton
 */
export function ShopNavLoadingSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading shop navigation"
      data-testid="shop-nav-loading-skeleton"
      className="space-y-3 py-2 px-2.5"
    >
      <span className="sr-only">Loading Shop Management navigation...</span>
      {Array.from({ length: 5 }).map((_, groupIdx) => (
        <div key={groupIdx} className="space-y-1.5">
          <Skeleton className="h-2.5 w-24 ml-1" />
          <div className="space-y-1">
            {Array.from({ length: groupIdx === 1 ? 4 : 2 }).map((__, itemIdx) => (
              <div key={itemIdx} className="flex items-center gap-2 px-2 py-1.5 rounded-lg">
                <Skeleton className="h-3.5 w-3.5 rounded shrink-0" />
                <Skeleton className="h-3 w-32 max-w-full" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Shop Overview Page Skeleton (8 DB metrics + Recent Added / Updated panels)
 */
export function ShopOverviewSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading shop overview"
      data-testid="shop-overview-skeleton"
      className="space-y-6 min-w-0"
    >
      <span className="sr-only">Loading Shop Overview metrics and activity...</span>

      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <Skeleton className="h-7 w-52 max-w-full" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Skeleton className="h-9 w-24 rounded-xl" />
          <Skeleton className="h-9 w-32 rounded-xl" />
          <Skeleton className="h-9 w-36 rounded-xl" />
        </div>
      </div>

      {/* 8 Real DB Metric Cards */}
      <div className="grid grid-cols-1 min-[400px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 min-w-0">
        {Array.from({ length: 8 }).map((_, idx) => (
          <Card
            key={idx}
            className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs"
          >
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div className="space-y-2 min-w-0 flex-1">
                <Skeleton className="h-3 w-28 max-w-full" />
                <Skeleton className="h-7 w-14" />
                <Skeleton className="h-2.5 w-24 max-w-full" />
              </div>
              <Skeleton className="h-10 w-10 rounded-xl shrink-0" />
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Recently Added & Recently Updated Dual Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 min-w-0">
        {Array.from({ length: 2 }).map((_, panelIdx) => (
          <Card
            key={panelIdx}
            className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden"
          >
            <div className="px-4 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-slate-50/70 dark:bg-slate-950/50">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-6 w-20 rounded-lg" />
            </div>
            <div className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {Array.from({ length: 4 }).map((__, rowIdx) => (
                <div key={rowIdx} className="p-3.5 flex items-center gap-3 min-w-0">
                  <Skeleton className="h-11 w-11 rounded-xl shrink-0" />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <Skeleton className="h-3.5 w-48 max-w-full" />
                    <Skeleton className="h-3 w-32 max-w-full" />
                  </div>
                  <Skeleton className="h-5 w-20 rounded-md shrink-0" />
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

/**
 * Product Management Responsive List Skeleton
 * Matches Desktop 10-column table, Tablet compact view, and Mobile stacked cards (zero horizontal scroll).
 */
export function ShopProductsListSkeleton({
  rows = 6,
  isCollapsed = false,
}: {
  rows?: number;
  isCollapsed?: boolean;
}) {
  const desktopTableClass = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const tabletTableClass = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');

  return (
    <div
      role="status"
      aria-label="Loading shop products"
      data-testid="shop-products-list-skeleton"
      className="space-y-4 min-w-0 w-full"
    >
      <span className="sr-only">Loading Shop Products...</span>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-3">
        {Array.from({ length: Math.min(rows, 5) }).map((_, idx) => (
          <div
            key={idx}
            className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3"
          >
            <div className="flex items-start gap-3">
              <Skeleton className="w-14 h-14 rounded-xl shrink-0" />
              <div className="flex-1 min-w-0 space-y-1.5">
                <Skeleton className="h-4 w-44 max-w-full" />
                <Skeleton className="h-3 w-28 max-w-full" />
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  <Skeleton className="h-5 w-16 rounded-md" />
                  <Skeleton className="h-5 w-20 rounded-md" />
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <Skeleton className="h-3.5 w-24" />
              <Skeleton className="h-3.5 w-20 ml-auto" />
            </div>
            <div className="flex items-center justify-end gap-2 pt-1">
              <Skeleton className="h-8 w-16 rounded-xl" />
              <Skeleton className="h-8 w-16 rounded-xl" />
            </div>
          </div>
        ))}
      </div>

      {/* Tablet Compact Table */}
      <div className={cn(tabletTableClass, 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden')}>
        <table className="w-full table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[40%]" />
            <col className="w-[22%]" />
            <col className="w-[20%]" />
            <col className="w-[18%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
              <th className="py-3 px-3"><Skeleton className="h-3 w-24" /></th>
              <th className="py-3 px-2"><Skeleton className="h-3 w-20" /></th>
              <th className="py-3 px-2"><Skeleton className="h-3 w-16" /></th>
              <th className="py-3 px-3 text-right"><Skeleton className="h-3 w-14 ml-auto" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="py-3 px-3">
                  <div className="flex items-center gap-2.5">
                    <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <Skeleton className="h-3.5 w-36 max-w-full" />
                      <Skeleton className="h-2.5 w-24 max-w-full" />
                    </div>
                  </div>
                </td>
                <td className="py-3 px-2 space-y-1">
                  <Skeleton className="h-3.5 w-24 max-w-full" />
                  <Skeleton className="h-3 w-20 max-w-full" />
                </td>
                <td className="py-3 px-2 space-y-1">
                  <Skeleton className="h-5 w-16 rounded-md" />
                  <Skeleton className="h-4 w-20 rounded-md" />
                </td>
                <td className="py-3 px-3 text-right">
                  <Skeleton className="h-8 w-20 rounded-xl ml-auto" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Desktop 10-Column Table Skeleton */}
      <div className={cn(desktopTableClass, 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden')}>
        <table className="w-full table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[6%]" />
            <col className="w-[17%]" />
            <col className="w-[9%]" />
            <col className="w-[10%]" />
            <col className="w-[11%]" />
            <col className="w-[9%]" />
            <col className="w-[10%]" />
            <col className="w-[9%]" />
            <col className="w-[8%]" />
            <col className="w-[11%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
              {Array.from({ length: 10 }).map((_, colIdx) => (
                <th key={colIdx} className="py-3 px-2">
                  <Skeleton className={cn('h-3 w-12 max-w-full', colIdx === 9 && 'ml-auto')} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="py-3 px-2"><Skeleton className="w-9 h-9 rounded-lg" /></td>
                <td className="py-3 px-2 space-y-1">
                  <Skeleton className="h-3.5 w-32 max-w-full" />
                  <Skeleton className="h-2.5 w-20 max-w-full" />
                </td>
                <td className="py-3 px-2"><Skeleton className="h-3.5 w-16 max-w-full" /></td>
                <td className="py-3 px-2"><Skeleton className="h-5 w-20 max-w-full rounded-md" /></td>
                <td className="py-3 px-2"><Skeleton className="h-3.5 w-20 max-w-full" /></td>
                <td className="py-3 px-2"><Skeleton className="h-3.5 w-16 max-w-full" /></td>
                <td className="py-3 px-2"><Skeleton className="h-5 w-18 max-w-full rounded-md" /></td>
                <td className="py-3 px-2"><Skeleton className="h-5 w-16 max-w-full rounded-md" /></td>
                <td className="py-3 px-2"><Skeleton className="h-3 w-14 max-w-full" /></td>
                <td className="py-3 px-2 text-right"><Skeleton className="h-8 w-20 rounded-xl ml-auto" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Product Form / Editor Skeleton
 */
export function ShopProductFormSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading product form"
      data-testid="shop-product-form-skeleton"
      className="space-y-5 p-1"
    >
      <span className="sr-only">Loading product editor fields...</span>
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <Skeleton className="h-9 w-28 rounded-xl" />
        <Skeleton className="h-9 w-28 rounded-xl" />
        <Skeleton className="h-9 w-32 rounded-xl" />
        <Skeleton className="h-9 w-28 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="space-y-1.5">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <Skeleton className="h-3 w-36" />
        <Skeleton className="h-28 w-full rounded-xl" />
      </div>
    </div>
  );
}

/**
 * Product Categories Responsive List Skeleton (7-column desktop + tablet + mobile cards)
 */
export function ShopCategoriesListSkeleton({
  rows = 5,
  isCollapsed = false,
}: {
  rows?: number;
  isCollapsed?: boolean;
}) {
  const desktopTableClass = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const tabletTableClass = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');

  return (
    <div
      role="status"
      aria-label="Loading product categories"
      data-testid="shop-categories-list-skeleton"
      className="space-y-4 min-w-0 w-full"
    >
      <span className="sr-only">Loading Shop Categories...</span>

      {/* Mobile Cards */}
      <div className="md:hidden space-y-3">
        {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
          <div
            key={idx}
            className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3"
          >
            <div className="flex items-center gap-3">
              <Skeleton className="w-12 h-12 rounded-xl shrink-0" />
              <div className="flex-1 min-w-0 space-y-1.5">
                <Skeleton className="h-4 w-36 max-w-full" />
                <Skeleton className="h-3 w-28 max-w-full" />
              </div>
              <Skeleton className="h-5 w-16 rounded-md shrink-0" />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <Skeleton className="h-3.5 w-24" />
              <div className="flex gap-1.5">
                <Skeleton className="h-8 w-16 rounded-xl" />
                <Skeleton className="h-8 w-16 rounded-xl" />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Tablet Compact Table */}
      <div className={cn(tabletTableClass, 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden')}>
        <table className="w-full table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[44%]" />
            <col className="w-[18%]" />
            <col className="w-[20%]" />
            <col className="w-[18%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
              <th className="py-3 px-3"><Skeleton className="h-3 w-24" /></th>
              <th className="py-3 px-2"><Skeleton className="h-3 w-16" /></th>
              <th className="py-3 px-2"><Skeleton className="h-3 w-16" /></th>
              <th className="py-3 px-3 text-right"><Skeleton className="h-3 w-14 ml-auto" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="py-3 px-3">
                  <div className="flex items-center gap-2.5">
                    <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
                    <div className="space-y-1">
                      <Skeleton className="h-3.5 w-28" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </div>
                </td>
                <td className="py-3 px-2"><Skeleton className="h-4 w-12" /></td>
                <td className="py-3 px-2"><Skeleton className="h-5 w-16 rounded-md" /></td>
                <td className="py-3 px-3 text-right"><Skeleton className="h-8 w-20 rounded-xl ml-auto" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Desktop 7-Column Table Skeleton */}
      <div className={cn(desktopTableClass, 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden')}>
        <table className="w-full table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[8%]" />
            <col className="w-[24%]" />
            <col className="w-[18%]" />
            <col className="w-[14%]" />
            <col className="w-[12%]" />
            <col className="w-[10%]" />
            <col className="w-[14%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
              {Array.from({ length: 7 }).map((_, colIdx) => (
                <th key={colIdx} className="py-3 px-2.5">
                  <Skeleton className={cn('h-3 w-16 max-w-full', colIdx === 6 && 'ml-auto')} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="py-3 px-2.5"><Skeleton className="w-10 h-10 rounded-xl" /></td>
                <td className="py-3 px-2.5 space-y-1">
                  <Skeleton className="h-3.5 w-32 max-w-full" />
                  <Skeleton className="h-3 w-44 max-w-full" />
                </td>
                <td className="py-3 px-2.5"><Skeleton className="h-3.5 w-24 max-w-full" /></td>
                <td className="py-3 px-2.5"><Skeleton className="h-5 w-14 rounded-md" /></td>
                <td className="py-3 px-2.5"><Skeleton className="h-5 w-16 rounded-md" /></td>
                <td className="py-3 px-2.5"><Skeleton className="h-4 w-8" /></td>
                <td className="py-3 px-2.5 text-right"><Skeleton className="h-8 w-20 rounded-xl ml-auto" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Product Images / Media Library Grid Skeleton
 */
export function ShopMediaLibrarySkeleton({ count = 8 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading media library"
      data-testid="shop-media-library-skeleton"
      className="grid grid-cols-1 min-[440px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 min-w-0"
    >
      <span className="sr-only">Loading Shop Media Library...</span>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs"
        >
          <Skeleton className="w-full h-40 rounded-none" />
          <div className="p-3.5 space-y-2.5">
            <Skeleton className="h-3.5 w-40 max-w-full" />
            <Skeleton className="h-3 w-28 max-w-full" />
            <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <Skeleton className="h-5 w-20 rounded-md" />
              <div className="flex gap-1.5">
                <Skeleton className="h-8 w-8 rounded-lg" />
                <Skeleton className="h-8 w-8 rounded-lg" />
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Product Detail Preview Skeleton
 */
export function ShopProductDetailPreviewSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading product preview"
      data-testid="shop-product-preview-skeleton"
      className="grid grid-cols-1 md:grid-cols-2 gap-5 p-1"
    >
      <span className="sr-only">Loading product preview...</span>
      <div className="space-y-3">
        <Skeleton className="w-full aspect-square rounded-2xl" />
        <div className="grid grid-cols-4 gap-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="aspect-square rounded-xl" />
          ))}
        </div>
      </div>
      <div className="space-y-4">
        <Skeleton className="h-5 w-24 rounded-md" />
        <Skeleton className="h-7 w-64 max-w-full" />
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-16 w-full rounded-xl" />
        <div className="space-y-2 pt-2">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Skeleton key={idx} className="h-9 w-full rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Banner Management Responsive List Skeleton (Mobile cards + Tablet compact + Desktop table)
 */
export function ShopBannersListSkeleton({
  rows = 4,
  isCollapsed = false,
}: {
  rows?: number;
  isCollapsed?: boolean;
}) {
  const desktopTableClass = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const tabletTableClass = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');

  return (
    <div
      role="status"
      aria-label="Loading banner management list"
      data-testid="shop-banners-list-skeleton"
      className="space-y-4 min-w-0 w-full"
    >
      <span className="sr-only">Loading Shop Banners...</span>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-3">
        {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
          <div
            key={idx}
            className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3"
          >
            <Skeleton className="w-full h-32 rounded-xl" />
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-5 w-16 rounded-md shrink-0" />
              </div>
              <Skeleton className="h-3 w-28" />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <Skeleton className="h-4 w-24" />
              <div className="flex gap-1.5">
                <Skeleton className="h-8 w-8 rounded-xl" />
                <Skeleton className="h-8 w-16 rounded-xl" />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Tablet Compact Table */}
      <div className={cn(tabletTableClass, 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden')}>
        <table className="w-full table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[46%]" />
            <col className="w-[22%]" />
            <col className="w-[14%]" />
            <col className="w-[18%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
              <th className="py-3 px-3"><Skeleton className="h-3 w-28" /></th>
              <th className="py-3 px-2"><Skeleton className="h-3 w-20" /></th>
              <th className="py-3 px-2"><Skeleton className="h-3 w-14" /></th>
              <th className="py-3 px-3 text-right"><Skeleton className="h-3 w-14 ml-auto" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="py-3 px-3">
                  <div className="flex items-center gap-3">
                    <Skeleton className="w-20 h-11 rounded-lg shrink-0" />
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <Skeleton className="h-3.5 w-36 max-w-full" />
                      <Skeleton className="h-3 w-24 max-w-full" />
                    </div>
                  </div>
                </td>
                <td className="py-3 px-2 space-y-1">
                  <Skeleton className="h-5 w-24 rounded-md" />
                  <Skeleton className="h-3 w-20" />
                </td>
                <td className="py-3 px-2"><Skeleton className="h-5 w-16 rounded-md" /></td>
                <td className="py-3 px-3 text-right"><Skeleton className="h-8 w-20 rounded-xl ml-auto" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Desktop Table */}
      <div className={cn(desktopTableClass, 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden')}>
        <table className="w-full table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[16%]" />
            <col className="w-[24%]" />
            <col className="w-[17%]" />
            <col className="w-[15%]" />
            <col className="w-[8%]" />
            <col className="w-[8%]" />
            <col className="w-[12%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
              {Array.from({ length: 7 }).map((_, colIdx) => (
                <th key={colIdx} className="py-3 px-2.5">
                  <Skeleton className={cn('h-3 w-16 max-w-full', colIdx === 6 && 'ml-auto')} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="py-3 px-2.5"><Skeleton className="w-28 h-14 rounded-lg" /></td>
                <td className="py-3 px-2.5 space-y-1.5">
                  <Skeleton className="h-3.5 w-36 max-w-full" />
                  <Skeleton className="h-3 w-24 max-w-full" />
                </td>
                <td className="py-3 px-2.5"><Skeleton className="h-5 w-28 max-w-full rounded-md" /></td>
                <td className="py-3 px-2.5"><Skeleton className="h-3.5 w-24 max-w-full" /></td>
                <td className="py-3 px-2.5"><Skeleton className="h-5 w-14 rounded-md" /></td>
                <td className="py-3 px-2.5"><Skeleton className="h-5 w-14 rounded-md" /></td>
                <td className="py-3 px-2.5 text-right"><Skeleton className="h-8 w-20 rounded-xl ml-auto" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Product Enquiries Responsive List Skeleton (KPI cards + Mobile cards + Desktop table)
 */
export function ShopEnquiriesListSkeleton({
  rows = 6,
  isCollapsed = false,
}: {
  rows?: number;
  isCollapsed?: boolean;
}) {
  const desktopTableClass = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const tabletTableClass = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');

  return (
    <div
      role="status"
      aria-label="Loading product enquiries"
      data-testid="shop-enquiries-list-skeleton"
      className="space-y-4 min-w-0 w-full"
    >
      <span className="sr-only">Loading Shop Enquiries...</span>

      {/* Summary KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div
            key={idx}
            className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2"
          >
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-6 w-12" />
          </div>
        ))}
      </div>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-3">
        {Array.from({ length: Math.min(rows, 5) }).map((_, idx) => (
          <div
            key={idx}
            className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5 flex-1 min-w-0">
                <Skeleton className="h-4 w-44 max-w-full" />
                <Skeleton className="h-3 w-28" />
              </div>
              <Skeleton className="h-5 w-20 rounded-md shrink-0" />
            </div>
            <Skeleton className="h-10 w-full rounded-xl" />
            <div className="flex items-center justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-8 w-24 rounded-xl" />
            </div>
          </div>
        ))}
      </div>

      {/* Tablet Compact Table */}
      <div className={cn(tabletTableClass, 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden')}>
        <table className="w-full table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[42%]" />
            <col className="w-[20%]" />
            <col className="w-[18%]" />
            <col className="w-[20%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
              <th className="py-3 px-3"><Skeleton className="h-3 w-24" /></th>
              <th className="py-3 px-2"><Skeleton className="h-3 w-16" /></th>
              <th className="py-3 px-2"><Skeleton className="h-3 w-16" /></th>
              <th className="py-3 px-3 text-right"><Skeleton className="h-3 w-16 ml-auto" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="py-3 px-3 space-y-1">
                  <Skeleton className="h-3.5 w-40 max-w-full" />
                  <Skeleton className="h-3 w-24" />
                </td>
                <td className="py-3 px-2"><Skeleton className="h-5 w-20 rounded-md" /></td>
                <td className="py-3 px-2"><Skeleton className="h-3.5 w-24" /></td>
                <td className="py-3 px-3 text-right"><Skeleton className="h-8 w-20 rounded-xl ml-auto" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Desktop Table */}
      <div className={cn(desktopTableClass, 'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden')}>
        <table className="w-full table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[25%]" />
            <col className="w-[13%]" />
            <col className="w-[26%]" />
            <col className="w-[12%]" />
            <col className="w-[12%]" />
            <col className="w-[12%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
              {Array.from({ length: 6 }).map((_, colIdx) => (
                <th key={colIdx} className="py-3 px-3">
                  <Skeleton className={cn('h-3 w-16 max-w-full', colIdx === 5 && 'ml-auto')} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="py-3 px-3 space-y-1">
                  <Skeleton className="h-3.5 w-40 max-w-full" />
                  <Skeleton className="h-3 w-24" />
                </td>
                <td className="py-3 px-3"><Skeleton className="h-5 w-20 rounded-md" /></td>
                <td className="py-3 px-3 space-y-1">
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-2/3" />
                </td>
                <td className="py-3 px-3"><Skeleton className="h-5 w-20 rounded-md" /></td>
                <td className="py-3 px-3"><Skeleton className="h-3.5 w-24" /></td>
                <td className="py-3 px-3 text-right"><Skeleton className="h-8 w-20 rounded-xl ml-auto" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Storefront Preview Workspace Skeleton
 */
export function ShopStorefrontPreviewSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading storefront preview"
      data-testid="shop-storefront-preview-skeleton"
      className="space-y-5 min-w-0"
    >
      <span className="sr-only">Loading Storefront Preview...</span>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-28 rounded-xl" />
          <Skeleton className="h-9 w-28 rounded-xl" />
        </div>
      </div>
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <Skeleton className="h-56 sm:h-72 w-full rounded-2xl" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
              <Skeleton className="w-full h-36 rounded-xl" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-9 w-full rounded-xl" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Public Shop Integrated Search Bar Skeleton (Directly below Promotional Banner)
 */
export function ShopSearchBarSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading shop search bar"
      data-testid="shop-search-bar-skeleton"
      className="py-4 sm:py-5 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/70"
    >
      <span className="sr-only">Loading Shop search bar...</span>
      <div className="max-w-5xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row items-stretch gap-2 p-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
          <Skeleton className="h-11 w-full sm:w-44 md:w-48 rounded-xl shrink-0" />
          <Skeleton className="h-11 flex-1 rounded-xl" />
          <Skeleton className="h-11 w-full sm:w-32 rounded-xl shrink-0" />
        </div>
      </div>
    </div>
  );
}

/**
 * Public Shop Hero Banner Carousel Skeleton (First section below header, Light & Dark compatible)
 */
export function ShopHeroCarouselSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading featured hardware showcase"
      data-testid="shop-hero-carousel-skeleton"
      className="pt-3.5 sm:pt-5 lg:pt-2 pb-2"
    >
      <span className="sr-only">Loading Hero Showcase Carousel...</span>
      <div className="w-full max-w-7xl mx-auto px-3.5 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_240px] xl:grid-cols-[minmax(0,1fr)_256px] min-[1440px]:grid-cols-[minmax(0,1fr)_264px] gap-3 lg:gap-3.5 min-[1440px]:gap-4 items-stretch lg:h-[340px] xl:h-[372px] min-[1440px]:h-[396px]">
          <Skeleton className="w-full min-h-[220px] sm:min-h-[260px] md:min-h-[280px] lg:min-h-0 lg:h-full rounded-2xl" />
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-1 lg:grid-rows-3 gap-2.5 sm:gap-3 lg:gap-2.5 min-[1440px]:gap-3 lg:h-full min-h-0">
            <Skeleton className="w-full min-h-[126px] md:min-h-[146px] lg:min-h-0 lg:h-full rounded-2xl" />
            <Skeleton className="w-full min-h-[126px] md:min-h-[146px] lg:min-h-0 lg:h-full rounded-2xl" />
            <Skeleton className="min-[360px]:col-span-2 md:col-span-1 w-full min-h-[116px] md:min-h-[146px] lg:min-h-0 lg:h-full rounded-2xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Public Shop Filter & Sort Bar Skeleton
 */
export function ShopFilterSortBarSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading catalog filter controls"
      data-testid="shop-filter-sort-bar-skeleton"
      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3"
    >
      <span className="sr-only">Loading filter and sort toolbar...</span>
      <div className="flex flex-wrap items-center gap-2.5 flex-1">
        <Skeleton className="h-10 w-28 rounded-xl" />
        <Skeleton className="h-10 w-40 rounded-xl hidden sm:block" />
        <Skeleton className="h-10 w-40 rounded-xl hidden md:block" />
      </div>
      <Skeleton className="h-10 w-32 rounded-xl shrink-0" />
    </div>
  );
}

/**
 * Public Shop Storefront Full-Page Skeleton (4-Banner Hero -> Repair Categories -> 2-Col Mobile Grid)
 */
export function ShopPublicStorefrontSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading MTS Lab public storefront"
      data-testid="shop-public-storefront-skeleton"
      className="pb-16 min-w-0"
    >
      <span className="sr-only">Loading MTS Lab Shop catalog...</span>
      <ShopHeroCarouselSkeleton />
      <div className="max-w-7xl mx-auto px-3.5 sm:px-6 pt-6 space-y-10">
        <div className="space-y-4">
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-7 w-60 max-w-full" />
          </div>
          <ShopCategoryListingSkeleton count={6} />
        </div>
        <div className="space-y-5">
          <div className="space-y-2">
            <Skeleton className="h-7 w-64 max-w-full" />
            <Skeleton className="h-4 w-56 max-w-full" />
          </div>
          <ShopProductGridSkeleton count={8} />
        </div>
      </div>
    </div>
  );
}

/**
 * Public Individual Product Profile Page Skeleton (/shop/:slug)
 */
export function ShopProductProfileSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading product profile"
      data-testid="shop-product-profile-skeleton"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-24 pb-24 space-y-10 min-w-0"
    >
      <span className="sr-only">Loading product details...</span>

      {/* Breadcrumb */}
      <div className="flex items-center gap-2">
        <Skeleton className="h-3.5 w-14" />
        <Skeleton className="h-3.5 w-14" />
        <Skeleton className="h-3.5 w-24" />
        <Skeleton className="h-3.5 w-36" />
      </div>

      {/* Main 2-column showcase */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
        <div className="lg:col-span-6">
          <ShopProductGallerySkeleton />
        </div>

        <div className="lg:col-span-6 space-y-5">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-9 w-full max-w-md" />
          <Skeleton className="h-4 w-3/4" />
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
              <Skeleton className="h-8 w-36" />
              <Skeleton className="h-5 w-28" />
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <Skeleton className="h-12 flex-1 rounded-2xl" />
              <Skeleton className="h-12 sm:w-32 rounded-2xl" />
            </div>
            <Skeleton className="h-4 w-full" />
          </div>
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-2.5">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton key={idx} className="h-9 w-full rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Homepage Sections Manager Skeleton
 */
export function ShopHomepageSectionsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading homepage sections"
      data-testid="shop-homepage-sections-skeleton"
      className="space-y-4 min-w-0"
    >
      <span className="sr-only">Loading Homepage Sections...</span>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-52" />
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-36 rounded-xl" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div
            key={idx}
            className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Skeleton className="h-9 w-9 rounded-xl shrink-0" />
              <div className="space-y-1.5 flex-1 min-w-0">
                <Skeleton className="h-4 w-44 max-w-full" />
                <Skeleton className="h-3 w-64 max-w-full" />
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Skeleton className="h-8 w-8 rounded-lg" />
              <Skeleton className="h-8 w-8 rounded-lg" />
              <Skeleton className="h-6 w-11 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Global Shop SEO Management & Advisory Audit Skeleton
 */
export function ShopSeoManagementSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading SEO management"
      data-testid="shop-seo-management-skeleton"
      className="space-y-6 min-w-0"
    >
      <span className="sr-only">Loading Shop SEO settings and audit...</span>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-36 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div key={idx} className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-7 w-14" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="space-y-1.5">
              <Skeleton className="h-3 w-32" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ))}
        </div>
        <div className="lg:col-span-5 mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-40 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/**
 * AEO & Structured Data Inspector Skeleton
 */
export function ShopAeoStructuredDataSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading AEO structured data"
      data-testid="shop-aeo-structured-data-skeleton"
      className="space-y-5 min-w-0"
    >
      <span className="sr-only">Loading AEO and Structured Data schemas...</span>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-3.5 w-80 max-w-full" />
        </div>
        <Skeleton className="h-9 w-40 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {Array.from({ length: 2 }).map((_, idx) => (
          <div key={idx} className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-52 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Sitemap & Robots.txt Manager Skeleton
 */
export function ShopSitemapRobotsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading sitemap and robots settings"
      data-testid="shop-sitemap-robots-skeleton"
      className="space-y-5 min-w-0"
    >
      <span className="sr-only">Loading Sitemap and Robots.txt manager...</span>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-52" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </div>
        <Skeleton className="h-9 w-40 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
        <div className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <Skeleton className="h-5 w-36" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/**
 * URL & Redirect Management Responsive List Skeleton
 */
export function ShopRedirectsListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading URL redirects"
      data-testid="shop-redirects-list-skeleton"
      className="space-y-4 min-w-0"
    >
      <span className="sr-only">Loading Shop URL redirects...</span>
      <div className="md:hidden space-y-3">
        {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
          <div key={idx} className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
            <Skeleton className="h-4 w-48 max-w-full" />
            <Skeleton className="h-3.5 w-40 max-w-full" />
            <div className="flex justify-between pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <Skeleton className="h-5 w-16 rounded-md" />
              <Skeleton className="h-8 w-20 rounded-xl" />
            </div>
          </div>
        ))}
      </div>
      <div className="hidden md:block rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <table className="w-full table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[28%]" />
            <col className="w-[28%]" />
            <col className="w-[10%]" />
            <col className="w-[12%]" />
            <col className="w-[10%]" />
            <col className="w-[12%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60">
              {Array.from({ length: 6 }).map((_, idx) => (
                <th key={idx} className="py-3 px-3"><Skeleton className="h-3 w-16" /></th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="py-3 px-3"><Skeleton className="h-3.5 w-40 max-w-full" /></td>
                <td className="py-3 px-3"><Skeleton className="h-3.5 w-40 max-w-full" /></td>
                <td className="py-3 px-3"><Skeleton className="h-5 w-12 rounded-md" /></td>
                <td className="py-3 px-3"><Skeleton className="h-5 w-16 rounded-md" /></td>
                <td className="py-3 px-3"><Skeleton className="h-3.5 w-10" /></td>
                <td className="py-3 px-3 text-right"><Skeleton className="h-8 w-16 rounded-xl ml-auto" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * WhatsApp Enquiry Settings Skeleton
 */
export function ShopWhatsappSettingsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading WhatsApp settings"
      data-testid="shop-whatsapp-settings-skeleton"
      className="space-y-5 min-w-0"
    >
      <span className="sr-only">Loading WhatsApp Enquiry Settings...</span>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </div>
        <Skeleton className="h-9 w-36 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="space-y-1.5">
              <Skeleton className="h-3 w-36" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ))}
        </div>
        <div className="lg:col-span-5 mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-40 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

/**
 * Global Shop Settings Skeleton
 */
export function ShopSettingsSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading Shop settings"
      data-testid="shop-settings-skeleton"
      className="space-y-5 min-w-0"
    >
      <span className="sr-only">Loading Global Shop Settings...</span>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </div>
        <Skeleton className="h-9 w-36 rounded-xl" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {Array.from({ length: 2 }).map((_, idx) => (
          <div key={idx} className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <Skeleton className="h-5 w-44" />
            {Array.from({ length: 4 }).map((__, fIdx) => (
              <div key={fIdx} className="space-y-1.5">
                <Skeleton className="h-3 w-32" />
                <Skeleton className="h-10 w-full rounded-xl" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Public Storefront Category Strip Loading Skeleton
 */
export function ShopCategoryListingSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading shop categories"
      data-testid="shop-category-listing-skeleton"
      className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 min-w-0"
    >
      <span className="sr-only">Loading Shop categories...</span>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="w-9 h-9 rounded-xl shrink-0" />
            <Skeleton className="h-4 w-10 rounded" />
          </div>
          <Skeleton className="h-3.5 w-24 max-w-full" />
          <Skeleton className="h-3 w-16" />
        </div>
      ))}
    </div>
  );
}

/**
 * Public Storefront Search & Filter Results Skeleton
 */
export function ShopSearchResultsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading search results"
      data-testid="shop-search-results-skeleton"
      className="space-y-4 min-w-0"
    >
      <span className="sr-only">Searching MTS Lab catalog...</span>
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-4 w-56" />
        <Skeleton className="h-4 w-24" />
      </div>
      <ShopProductGridSkeleton count={count} />
    </div>
  );
}

/**
 * Public Storefront Product Card Grid Skeleton (used when filtering/paginating catalog)
 */
export function ShopProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading products grid"
      data-testid="shop-product-grid-skeleton"
      className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 min-w-0"
    >
      <span className="sr-only">Loading services and devices...</span>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden"
        >
          <div className="aspect-[4/3] bg-slate-100/80 dark:bg-slate-800/70 p-3 flex items-center justify-center">
            <Skeleton className="w-full h-full rounded-xl" />
          </div>
          <div className="p-3 sm:p-4 space-y-2.5">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-8 w-full rounded-xl" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Public Product Gallery Media Placeholder Skeleton
 */
export function ShopProductGallerySkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading product gallery"
      data-testid="shop-product-gallery-skeleton"
      className="space-y-3 min-w-0"
    >
      <span className="sr-only">Loading product images...</span>
      <div className="w-full aspect-square rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 flex items-center justify-center">
        <Skeleton className="w-full h-full rounded-2xl motion-reduce:animate-none" />
      </div>
      <div className="grid grid-cols-4 gap-3">
        {Array.from({ length: 4 }).map((_, idx) => (
          <Skeleton key={idx} className="aspect-square rounded-xl motion-reduce:animate-none" />
        ))}
      </div>
    </div>
  );
}

/**
 * Horizontal Curated Repair Services Strip Skeleton
 */
export function HomepageRecommendedServicesSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading curated repair services"
      data-testid="homepage-recommended-services-skeleton"
      className="flex items-stretch gap-3 sm:gap-4 overflow-hidden min-w-0"
    >
      <span className="sr-only">Loading curated repair services...</span>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="w-[78%] min-[480px]:w-[46%] md:w-[31.5%] lg:w-[24%] shrink-0 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] p-3.5 sm:p-4 min-h-[176px] sm:min-h-[192px] flex flex-col justify-between"
        >
          <div className="space-y-3">
            <div className="flex items-start justify-between">
              <div className="w-9 h-9 rounded-xl bg-[#F1F5F9] dark:bg-[#1E293B] motion-reduce:animate-none" />
              <div className="w-12 h-4 rounded bg-[#F1F5F9] dark:bg-[#1E293B] motion-reduce:animate-none" />
            </div>
            <div className="space-y-2">
              <div className="w-24 h-3 rounded bg-[#F1F5F9] dark:bg-[#1E293B] motion-reduce:animate-none" />
              <div className="w-full h-4 rounded bg-[#F1F5F9] dark:bg-[#1E293B] motion-reduce:animate-none" />
            </div>
          </div>
          <div className="pt-2.5 border-t border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between">
            <div className="w-20 h-5 rounded bg-[#F1F5F9] dark:bg-[#1E293B] motion-reduce:animate-none" />
            <div className="w-7 h-7 rounded-lg bg-[#F1F5F9] dark:bg-[#1E293B] motion-reduce:animate-none" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Horizontal Homepage Products & Accessories Showcase Strip Skeleton
 */
export function HomepageProductsShowcaseSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading products and accessories showcase"
      data-testid="homepage-products-showcase-skeleton"
      className="space-y-5 min-w-0"
    >
      <span className="sr-only">Loading products and accessories...</span>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-32 motion-reduce:animate-none" />
          <Skeleton className="h-6 w-56 max-w-full motion-reduce:animate-none" />
          <Skeleton className="h-4 w-72 max-w-full motion-reduce:animate-none" />
        </div>
        <Skeleton className="h-10 w-36 rounded-xl shrink-0 motion-reduce:animate-none" />
      </div>
      <div className="flex items-stretch gap-3 sm:gap-4 overflow-hidden min-w-0">
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            className="w-[76%] min-[480px]:w-[46%] md:w-[31.5%] lg:w-[24%] xl:w-[21%] shrink-0 rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden flex flex-col justify-between"
          >
            <div className="aspect-[4/3] bg-[#F8FAFC] dark:bg-slate-800/70 p-3 flex items-center justify-center">
              <Skeleton className="w-full h-full rounded-xl motion-reduce:animate-none" />
            </div>
            <div className="p-3.5 space-y-2.5">
              <Skeleton className="h-3 w-20 motion-reduce:animate-none" />
              <Skeleton className="h-4 w-4/5 motion-reduce:animate-none" />
              <Skeleton className="h-3 w-full motion-reduce:animate-none" />
              <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-20 motion-reduce:animate-none" />
                <Skeleton className="h-8 w-20 rounded-xl motion-reduce:animate-none" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Dashboard Homepage Product Showcase Manager Skeleton
 */
export function ShopHomepageShowcaseDashboardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading homepage product showcase manager"
      data-testid="shop-homepage-showcase-dashboard-skeleton"
      className="space-y-6 min-w-0"
    >
      <span className="sr-only">Loading Homepage Product Showcase settings and items...</span>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-7 w-64 max-w-full motion-reduce:animate-none" />
          <Skeleton className="h-4 w-80 max-w-full motion-reduce:animate-none" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-28 rounded-xl motion-reduce:animate-none" />
          <Skeleton className="h-9 w-36 rounded-xl motion-reduce:animate-none" />
        </div>
      </div>

      <div className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-5 space-y-4">
        <Skeleton className="h-5 w-44 motion-reduce:animate-none" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Skeleton className="h-10 w-full rounded-xl motion-reduce:animate-none" />
          <Skeleton className="h-10 w-full rounded-xl motion-reduce:animate-none" />
          <Skeleton className="h-10 w-full rounded-xl motion-reduce:animate-none" />
          <Skeleton className="h-10 w-full rounded-xl motion-reduce:animate-none" />
        </div>
      </div>

      <div className="space-y-3">
        {Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] p-4 flex items-center justify-between gap-4"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Skeleton className="w-14 h-14 rounded-xl shrink-0 motion-reduce:animate-none" />
              <div className="space-y-2 flex-1 min-w-0">
                <Skeleton className="h-4 w-48 max-w-full motion-reduce:animate-none" />
                <Skeleton className="h-3 w-32 max-w-full motion-reduce:animate-none" />
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Skeleton className="h-8 w-8 rounded-xl motion-reduce:animate-none" />
              <Skeleton className="h-8 w-8 rounded-xl motion-reduce:animate-none" />
              <Skeleton className="h-8 w-16 rounded-xl motion-reduce:animate-none" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Normal Grid Homepage Showcase Section Skeleton
 */
export function HomepageGridSectionSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading homepage grid showcase section"
      data-testid="homepage-grid-section-skeleton"
      className="space-y-5 min-w-0"
    >
      <span className="sr-only">Loading showcase grid items...</span>
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-28 motion-reduce:animate-none" />
          <Skeleton className="h-6 w-56 max-w-full motion-reduce:animate-none" />
          <Skeleton className="h-4 w-72 max-w-full motion-reduce:animate-none" />
        </div>
        <Skeleton className="h-10 w-36 rounded-xl shrink-0 motion-reduce:animate-none" />
      </div>
      <div className="grid grid-cols-1 min-[440px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4 min-w-0">
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden flex flex-col justify-between"
          >
            <div className="aspect-[4/3] bg-[#F8FAFC] dark:bg-slate-800/70 p-3 flex items-center justify-center">
              <Skeleton className="w-full h-full rounded-xl motion-reduce:animate-none" />
            </div>
            <div className="p-3.5 space-y-2.5">
              <Skeleton className="h-3 w-20 motion-reduce:animate-none" />
              <Skeleton className="h-4 w-4/5 motion-reduce:animate-none" />
              <Skeleton className="h-3 w-full motion-reduce:animate-none" />
              <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B] flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-20 motion-reduce:animate-none" />
                <Skeleton className="h-8 w-20 rounded-xl motion-reduce:animate-none" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Homepage Static Image Slots Skeleton
 */
export function HomepageStaticSlotsSkeleton({ count = 1 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading homepage promotional image slots"
      data-testid="homepage-static-slots-skeleton"
      className="space-y-6 min-w-0"
    >
      <span className="sr-only">Loading promotional visual slots...</span>
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#111827] overflow-hidden"
        >
          <Skeleton className="w-full aspect-[16/7] sm:aspect-[21/7] rounded-none motion-reduce:animate-none" />
          <div className="p-4 sm:p-5 space-y-2">
            <Skeleton className="h-5 w-52 max-w-full motion-reduce:animate-none" />
            <Skeleton className="h-3.5 w-80 max-w-full motion-reduce:animate-none" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Composite Public Homepage Showcase Loader (Horizontal + Static Slot Stack)
 */
export function HomepageShowcaseStackSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading homepage showcase sections"
      data-testid="homepage-showcase-stack-skeleton"
      className="space-y-12 min-w-0"
    >
      <HomepageProductsShowcaseSkeleton count={4} />
      <HomepageStaticSlotsSkeleton count={1} />
    </div>
  );
}
