import React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export function SlideshowCmsStatsSkeleton() {
  return (
    <div
      aria-hidden="true"
      data-testid="slideshow-cms-stats-skeleton"
      className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3 pt-1"
    >
      {Array.from({ length: 6 }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3 space-y-2 shadow-[var(--shadow)]"
        >
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3 w-16 max-w-full" />
            <Skeleton className="h-4 w-4 rounded shrink-0" />
          </div>
          <Skeleton className="h-6 w-10" />
        </div>
      ))}
    </div>
  );
}

export function SlideshowCmsFiltersSkeleton() {
  return (
    <div
      aria-hidden="true"
      data-testid="slideshow-cms-filters-skeleton"
      className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center gap-2.5 sm:gap-3 min-w-0 shadow-[var(--shadow)]"
    >
      <Skeleton className="h-10 flex-1 rounded-xl min-w-0" />
      <div className="grid grid-cols-1 min-[420px]:grid-cols-3 lg:flex lg:items-center gap-2 shrink-0">
        <Skeleton className="h-10 w-full lg:w-36 rounded-xl" />
        <Skeleton className="h-10 w-full lg:w-32 rounded-xl" />
        <Skeleton className="h-10 w-full lg:w-40 rounded-xl" />
      </div>
    </div>
  );
}

export function SlideshowCmsListSkeleton({
  rows = 5,
  isCollapsed = false,
  decorativeOnly = false,
}: {
  rows?: number;
  isCollapsed?: boolean;
  decorativeOnly?: boolean;
}) {
  const desktopTableClass = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const tabletTableClass = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');

  return (
    <div
      role={decorativeOnly ? undefined : 'status'}
      aria-busy={decorativeOnly ? undefined : 'true'}
      aria-label={decorativeOnly ? undefined : 'Loading Slideshow CMS banners'}
      aria-hidden={decorativeOnly ? 'true' : undefined}
      data-testid="slideshow-cms-list-skeleton"
      className="space-y-4 min-w-0 w-full motion-reduce:animate-none"
    >
      {!decorativeOnly && <span className="sr-only">Loading promotional banners...</span>}

      {/* Mobile Stacked Cards (< md) */}
      <div className="md:hidden space-y-3" aria-hidden="true">
        {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden mts-shell-card"
          >
            <Skeleton className="h-36 w-full rounded-none" />
            <div className="p-4 space-y-2.5">
              <Skeleton className="h-2.5 w-24" />
              <Skeleton className="h-4 w-3/4" />
              <div className="flex flex-wrap gap-1.5">
                <Skeleton className="h-5 w-20 rounded-md" />
                <Skeleton className="h-5 w-16 rounded-md" />
                <Skeleton className="h-5 w-16 rounded-md" />
              </div>
              <Skeleton className="h-3 w-48 max-w-full" />
            </div>
            <div className="p-3 border-t border-[var(--line)] bg-[var(--raised)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-9 w-9 rounded-lg" />
                <Skeleton className="h-9 w-9 rounded-lg" />
              </div>
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-9 w-20 rounded-lg" />
                <Skeleton className="h-9 w-16 rounded-lg" />
                <Skeleton className="h-9 w-9 rounded-lg" />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Tablet & Compact Laptop Table (md to < lg/xl depending on sidebar state) */}
      <div
        aria-hidden="true"
        className={cn(
          tabletTableClass,
          'rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden mts-shell-card'
        )}
      >
        <table className="w-full table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[34%]" />
            <col className="w-[20%]" />
            <col className="w-[18%]" />
            <col className="w-[12%]" />
            <col className="w-[16%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-[var(--line)] bg-[var(--raised)]">
              {['Banner', 'Category & Media', 'Schedule', 'Status', 'Actions'].map((h, i) => (
                <th
                  key={h}
                  className={cn(
                    'py-3 px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-2)]',
                    i === 4 && 'text-right'
                  )}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]">
            {Array.from({ length: rows }).map((_, idx) => (
              <tr key={idx}>
                <td className="py-3 px-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Skeleton className="h-11 w-16 rounded-lg shrink-0" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Skeleton className="h-2.5 w-16" />
                      <Skeleton className="h-3.5 w-32 max-w-full" />
                    </div>
                  </div>
                </td>
                <td className="py-3 px-3 space-y-1.5">
                  <Skeleton className="h-5 w-24 rounded-md" />
                  <Skeleton className="h-3 w-20" />
                </td>
                <td className="py-3 px-3 space-y-1">
                  <Skeleton className="h-3 w-24 max-w-full" />
                  <Skeleton className="h-3 w-20 max-w-full" />
                </td>
                <td className="py-3 px-3">
                  <Skeleton className="h-5 w-16 rounded-md" />
                </td>
                <td className="py-3 px-3">
                  <div className="flex justify-end gap-1">
                    <Skeleton className="h-8 w-8 rounded-lg" />
                    <Skeleton className="h-8 w-8 rounded-lg" />
                    <Skeleton className="h-8 w-8 rounded-lg" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Desktop Full Table (lg+ collapsed / xl+ expanded) */}
      <div
        aria-hidden="true"
        className={cn(
          desktopTableClass,
          'rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden mts-shell-card'
        )}
      >
        <table className="w-full table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[8%]" />
            <col className="w-[27%]" />
            <col className="w-[13%]" />
            <col className="w-[13%]" />
            <col className="w-[16%]" />
            <col className="w-[10%]" />
            <col className="w-[13%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-[var(--line)] bg-[var(--raised)]">
              {['Order', 'Banner', 'Category', 'Media', 'Schedule (NPT)', 'Status', 'Actions'].map(
                (h, i) => (
                  <th
                    key={h}
                    className={cn(
                      'py-3.5 px-3 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-2)]',
                      i === 6 && 'text-right'
                    )}
                  >
                    {h}
                  </th>
                )
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]">
            {Array.from({ length: rows }).map((_, idx) => (
              <tr key={idx}>
                <td className="py-3.5 px-3">
                  <div className="flex items-center gap-1.5">
                    <Skeleton className="h-7 w-7 rounded-lg shrink-0" />
                    <div className="space-y-1">
                      <Skeleton className="h-3 w-3" />
                      <Skeleton className="h-3 w-3" />
                    </div>
                  </div>
                </td>
                <td className="py-3.5 px-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <Skeleton className="h-12 w-20 rounded-xl shrink-0" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Skeleton className="h-2.5 w-20" />
                      <Skeleton className="h-3.5 w-36 max-w-full" />
                      <Skeleton className="h-3 w-28 max-w-full" />
                    </div>
                  </div>
                </td>
                <td className="py-3.5 px-3">
                  <Skeleton className="h-6 w-24 max-w-full rounded-lg" />
                </td>
                <td className="py-3.5 px-3">
                  <div className="flex flex-col gap-1">
                    <Skeleton className="h-5 w-20 rounded-md" />
                    <Skeleton className="h-5 w-20 rounded-md" />
                  </div>
                </td>
                <td className="py-3.5 px-3 space-y-1.5">
                  <Skeleton className="h-3 w-28 max-w-full" />
                  <Skeleton className="h-3 w-24 max-w-full" />
                </td>
                <td className="py-3.5 px-3">
                  <Skeleton className="h-6 w-16 rounded-md" />
                </td>
                <td className="py-3.5 px-3">
                  <div className="flex justify-end gap-1">
                    <Skeleton className="h-8 w-8 rounded-lg" />
                    <Skeleton className="h-8 w-8 rounded-lg" />
                    <Skeleton className="h-8 w-8 rounded-lg" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function SlideshowCmsSkeleton({
  rows = 5,
  isCollapsed = false,
}: {
  rows?: number;
  isCollapsed?: boolean;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading Slideshow CMS"
      data-testid="slideshow-cms-skeleton"
      className="space-y-4 min-w-0 w-full motion-reduce:animate-none"
    >
      <span className="sr-only">Loading Slideshow CMS workspace...</span>
      <SlideshowCmsStatsSkeleton />
      <SlideshowCmsFiltersSkeleton />
      <SlideshowCmsListSkeleton rows={rows} isCollapsed={isCollapsed} decorativeOnly />
    </div>
  );
}
