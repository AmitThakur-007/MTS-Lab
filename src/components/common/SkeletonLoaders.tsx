import React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface StatCardSkeletonProps {
  className?: string;
  count?: number;
}

/**
 * KPI Stat Card Skeleton
 */
export function StatCardSkeleton({ className }: { className?: string }) {
  return (
    <Card className={cn('mts-surface-card rounded-2xl bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80 shadow-xs', className)}>
      <CardContent className="p-3.5 sm:p-4 space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-7 w-16 mt-1" />
        <div className="flex items-center gap-1.5 pt-1">
          <Skeleton className="h-3 w-3 rounded-full" />
          <Skeleton className="h-2.5 w-20" />
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * High-density 6/7 KPI Grid Skeleton matching SMS Center & Dashboard headers
 */
export function SmsKpiCardsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className={cn(
      "grid gap-3 sm:gap-4 min-w-0",
      count === 7
        ? "grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7"
        : count === 5
        ? "grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-5"
        : "grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-6"
    )}>
      {Array.from({ length: count }).map((_, i) => (
        <Card 
          key={i} 
          className={cn(
            "shadow-xs rounded-2xl min-w-0",
            i === 0 
              ? "bg-[var(--accent-primary)] border-[var(--accent-border)] text-white" 
              : "mts-surface-card bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80"
          )}
        >
          <CardContent className="p-3.5 sm:p-4 space-y-2 min-w-0">
            <Skeleton className={cn("h-2.5 w-20", i === 0 ? "bg-white/25" : "")} />
            <Skeleton className={cn("h-7 sm:h-8 w-14 my-1", i === 0 ? "bg-white/30" : "")} />
            <div className="flex items-center gap-1.5 pt-0.5">
              <Skeleton className={cn("h-3 w-3 rounded-full", i === 0 ? "bg-white/25" : "")} />
              <Skeleton className={cn("h-2 w-16", i === 0 ? "bg-white/25" : "")} />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/**
 * Generic Table Skeleton with header and configurable rows/columns
 */
export function TableSkeleton({
  rows = 5,
  columns = 5,
  className,
}: {
  rows?: number;
  columns?: number;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading table records"
      className={cn('mts-surface-card w-full border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden bg-white dark:bg-slate-900 shadow-xs', className)}
    >
      <span className="sr-only">Loading table records...</span>
      <div className="p-3 border-b border-slate-200 dark:border-slate-700/80 mts-surface-secondary bg-slate-50 dark:bg-slate-950/40 flex items-center justify-between">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-4 w-20" />
      </div>
      <div className="divide-y divide-[var(--border-subtle)]">
        {Array.from({ length: rows }).map((_, rowIndex) => (
          <div key={rowIndex} className="p-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 flex-1 min-w-0">
              <Skeleton className="h-8 w-8 rounded-lg shrink-0" />
              <div className="space-y-1.5 flex-1 max-w-sm">
                <Skeleton className="h-3.5 w-3/4" />
                <Skeleton className="h-2.5 w-1/2" />
              </div>
            </div>
            {Array.from({ length: columns - 1 }).map((_, colIndex) => (
              <Skeleton
                key={colIndex}
                className={cn(
                  'h-4 hidden sm:block',
                  colIndex === 0 ? 'w-24' : colIndex === 1 ? 'w-16' : 'w-20'
                )}
              />
            ))}
            <Skeleton className="h-8 w-20 rounded-lg shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Filter Bar Skeleton
 */
export function FilterBarSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading filters"
      className="mts-surface-card p-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl flex flex-wrap items-center justify-between gap-3 shadow-xs"
    >
      <span className="sr-only">Loading filters...</span>
      <div className="flex items-center gap-2 flex-wrap">
        <Skeleton className="h-4 w-12 mr-1" />
        <Skeleton className="h-7 w-16 rounded-lg" />
        <Skeleton className="h-7 w-20 rounded-lg" />
        <Skeleton className="h-7 w-20 rounded-lg" />
        <Skeleton className="h-7 w-24 rounded-lg" />
        <Skeleton className="h-7 w-16 rounded-lg" />
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="h-8 w-44 rounded-xl" />
        <Skeleton className="h-8 w-8 rounded-xl" />
      </div>
    </div>
  );
}

/**
 * Chart or Graph Card Skeleton
 */
export function ChartSkeleton({ height = 'h-64' }: { height?: string }) {
  return (
    <Card
      role="status"
      aria-busy="true"
      aria-label="Loading chart data"
      className="mts-surface-card rounded-2xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs"
    >
      <span className="sr-only">Loading chart data...</span>
      <CardContent className="p-5 space-y-4">
        <div className="flex items-center justify-between">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-20" />
        </div>
        <div className={cn("w-full flex items-end gap-3 pt-6 pb-2", height)}>
          {[40, 65, 30, 85, 55, 90, 45, 70, 60, 80, 50, 95].map((val, idx) => (
            <div key={idx} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
              <Skeleton 
                className="w-full rounded-t-sm" 
                style={{ height: `${val}%` }} 
              />
              <Skeleton className="h-2 w-3 rounded-full" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Responsive Skeleton for SMS Report containers
 * Matches the active layout: Stacked Cards (< md), Compact Grouped Table (tablet / narrow desktop),
 * and Full Table (lg+ when sidebar collapsed, xl+ when sidebar expanded).
 */
export function SmsReportContainerSkeleton({
  rows = 5,
  columns = 6,
  variant,
  isCollapsed = false,
  className,
}: {
  rows?: number;
  columns?: number;
  variant?: 'audit-log' | 'staff-activity' | 'daily-volume';
  isCollapsed?: boolean;
  className?: string;
}) {
  const resolvedVariant =
    variant ??
    (columns === 8 ? 'audit-log' : columns === 7 ? 'staff-activity' : columns === 5 ? 'daily-volume' : 'audit-log');

  const tabletVisibility = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');
  const desktopVisibility = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');

  const nameWidths = ['w-28', 'w-24', 'w-32', 'w-20'];
  const msgWidths = ['w-full', 'w-4/5', 'w-11/12', 'w-3/4'];

  return (
    <div
      role="status"
      aria-label="Loading report records"
      data-testid={`sms-report-skeleton-${resolvedVariant}`}
      className={cn('space-y-3 min-w-0 w-full', className)}
    >
      <span className="sr-only">Loading notification report records...</span>

      {/* MOBILE (< md): Stacked Card Skeletons */}
      <div className="md:hidden space-y-2.5 min-w-0">
        {Array.from({ length: Math.min(rows, 5) }).map((_, idx) =>
          resolvedVariant === 'audit-log' ? (
            <div
              key={idx}
              className="mts-surface-card p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5 min-w-0"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Skeleton className="h-3.5 w-16" />
                    <Skeleton className="h-4 w-16 rounded-md" />
                  </div>
                  <Skeleton className={cn('h-4 max-w-full', nameWidths[idx % nameWidths.length])} />
                </div>
                <Skeleton className="h-5 w-20 rounded-md shrink-0" />
              </div>

              <div className="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 space-y-1.5">
                <Skeleton className={cn('h-3', msgWidths[idx % msgWidths.length])} />
                <Skeleton className="h-3 w-2/3" />
              </div>

              <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800">
                <div className="space-y-1">
                  <Skeleton className="h-2.5 w-10" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <div className="space-y-1">
                  <Skeleton className="h-2.5 w-12" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <div className="space-y-1">
                  <Skeleton className="h-2.5 w-10" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <div className="space-y-1">
                  <Skeleton className="h-2.5 w-14" />
                  <Skeleton className="h-3 w-20" />
                </div>
              </div>
            </div>
          ) : (
            <div
              key={idx}
              className="mts-surface-card p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-5 w-16 rounded-md" />
              </div>
              <div className={cn('grid gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800', resolvedVariant === 'daily-volume' ? 'grid-cols-3' : 'grid-cols-2 min-[420px]:grid-cols-4')}>
                {Array.from({ length: resolvedVariant === 'daily-volume' ? 3 : 4 }).map((__, boxIdx) => (
                  <div key={boxIdx} className="space-y-1">
                    <Skeleton className="h-2.5 w-12" />
                    <Skeleton className="h-4 w-8" />
                  </div>
                ))}
              </div>
            </div>
          )
        )}
      </div>

      {/* AUDIT LOG: TABLET COMPACT GROUPED TABLE SKELETON & DESKTOP 8-COL TABLE SKELETON */}
      {resolvedVariant === 'audit-log' && (
        <>
          <div className={cn(tabletVisibility, 'rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden bg-white dark:bg-slate-900')}>
            <table className="w-full table-fixed text-left text-xs border-collapse">
              <colgroup>
                <col className="w-[23%]" />
                <col className="w-[26%]" />
                <col className="w-[30%]" />
                <col className="w-[21%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-950/70">
                  <th className="py-2.5 px-2.5"><Skeleton className="h-3 w-16" /></th>
                  <th className="py-2.5 px-2.5"><Skeleton className="h-3 w-24" /></th>
                  <th className="py-2.5 px-2.5"><Skeleton className="h-3 w-24" /></th>
                  <th className="py-2.5 px-2.5 text-right"><Skeleton className="h-3 w-16 ml-auto" /></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {Array.from({ length: rows }).map((_, rowIdx) => (
                  <tr key={rowIdx}>
                    <td className="py-2.5 px-2.5 align-top space-y-1.5">
                      <Skeleton className="h-3.5 w-16" />
                      <Skeleton className="h-5 w-20 rounded-md" />
                    </td>
                    <td className="py-2.5 px-2.5 align-top space-y-1.5">
                      <Skeleton className={cn('h-3.5 max-w-full', nameWidths[rowIdx % nameWidths.length])} />
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <Skeleton className="h-3 w-20" />
                        <Skeleton className="h-4 w-14 rounded-md" />
                      </div>
                    </td>
                    <td className="py-2.5 px-2.5 align-top space-y-1.5">
                      <Skeleton className={cn('h-3', msgWidths[rowIdx % msgWidths.length])} />
                      <Skeleton className="h-3 w-2/3" />
                    </td>
                    <td className="py-2.5 px-2.5 align-top space-y-1.5">
                      <Skeleton className="h-3 w-20 ml-auto" />
                      <Skeleton className="h-3 w-16 ml-auto" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={cn(desktopVisibility, 'rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden bg-white dark:bg-slate-900')}>
            <table className="w-full table-fixed text-left text-xs border-collapse">
              <colgroup>
                <col className="w-[11%]" />
                <col className="w-[14%]" />
                <col className="w-[12%]" />
                <col className="w-[10%]" />
                <col className="w-[13%]" />
                <col className="w-[12%]" />
                <col className="w-[17%]" />
                <col className="w-[11%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-950/70">
                  <th className="py-2.5 px-2.5"><Skeleton className="h-3 w-12" /></th>
                  <th className="py-2.5 px-2.5"><Skeleton className="h-3 w-16" /></th>
                  <th className="py-2.5 px-2.5"><Skeleton className="h-3 w-12" /></th>
                  <th className="py-2.5 px-2.5"><Skeleton className="h-3 w-12" /></th>
                  <th className="py-2.5 px-2.5"><Skeleton className="h-3 w-12" /></th>
                  <th className="py-2.5 px-2.5"><Skeleton className="h-3 w-10" /></th>
                  <th className="py-2.5 px-2.5"><Skeleton className="h-3 w-24" /></th>
                  <th className="py-2.5 px-2.5 text-right"><Skeleton className="h-3 w-14 ml-auto" /></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {Array.from({ length: rows }).map((_, rowIdx) => (
                  <tr key={rowIdx}>
                    <td className="py-2.5 px-2.5"><Skeleton className="h-3.5 w-16 max-w-full" /></td>
                    <td className="py-2.5 px-2.5"><Skeleton className={cn('h-3.5 max-w-full', nameWidths[rowIdx % nameWidths.length])} /></td>
                    <td className="py-2.5 px-2.5"><Skeleton className="h-3.5 w-20 max-w-full" /></td>
                    <td className="py-2.5 px-2.5"><Skeleton className="h-5 w-16 max-w-full rounded-md" /></td>
                    <td className="py-2.5 px-2.5"><Skeleton className="h-5 w-20 max-w-full rounded-md" /></td>
                    <td className="py-2.5 px-2.5"><Skeleton className="h-3.5 w-20 max-w-full" /></td>
                    <td className="py-2.5 px-2.5 space-y-1">
                      <Skeleton className={cn('h-3 max-w-full', msgWidths[rowIdx % msgWidths.length])} />
                      <Skeleton className="h-2.5 w-2/3" />
                    </td>
                    <td className="py-2.5 px-2.5 space-y-1">
                      <Skeleton className="h-3 w-16 ml-auto" />
                      <Skeleton className="h-2.5 w-12 ml-auto" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* STAFF ACTIVITY & DAILY VOLUME TABLE SKELETONS (md+) */}
      {resolvedVariant === 'staff-activity' && (
        <>
          <div className={cn(tabletVisibility, 'rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden bg-white dark:bg-slate-900')}>
            <table className="w-full table-fixed text-left text-xs border-collapse">
              <colgroup>
                <col className="w-[34%]" />
                <col className="w-[16%]" />
                <col className="w-[16%]" />
                <col className="w-[18%]" />
                <col className="w-[16%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-950/70">
                  <th className="py-2.5 px-2.5"><Skeleton className="h-3 w-20" /></th>
                  <th className="py-2.5 px-2"><Skeleton className="h-3 w-8 mx-auto" /></th>
                  <th className="py-2.5 px-2"><Skeleton className="h-3 w-8 mx-auto" /></th>
                  <th className="py-2.5 px-2"><Skeleton className="h-3 w-12 mx-auto" /></th>
                  <th className="py-2.5 px-2.5"><Skeleton className="h-3 w-10 ml-auto" /></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {Array.from({ length: rows }).map((_, rowIdx) => (
                  <tr key={rowIdx}>
                    <td className="py-2.5 px-2.5 space-y-1">
                      <Skeleton className="h-3.5 w-24 max-w-full" />
                      <Skeleton className="h-4 w-16 rounded-md" />
                    </td>
                    <td className="py-2.5 px-2"><Skeleton className="h-3.5 w-8 mx-auto" /></td>
                    <td className="py-2.5 px-2"><Skeleton className="h-3.5 w-8 mx-auto" /></td>
                    <td className="py-2.5 px-2"><Skeleton className="h-3.5 w-10 mx-auto" /></td>
                    <td className="py-2.5 px-2.5"><Skeleton className="h-4 w-10 ml-auto" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className={cn(desktopVisibility, 'rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden bg-white dark:bg-slate-900')}>
            <table className="w-full table-fixed text-left text-xs border-collapse">
              <colgroup>
                <col className="w-[22%]" />
                <col className="w-[16%]" />
                <col className="w-[12%]" />
                <col className="w-[14%]" />
                <col className="w-[10%]" />
                <col className="w-[13%]" />
                <col className="w-[13%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-950/70">
                  <th className="py-2.5 px-3"><Skeleton className="h-3 w-20" /></th>
                  <th className="py-2.5 px-3"><Skeleton className="h-3 w-10" /></th>
                  <th className="py-2.5 px-3"><Skeleton className="h-3 w-12 mx-auto" /></th>
                  <th className="py-2.5 px-3"><Skeleton className="h-3 w-16 mx-auto" /></th>
                  <th className="py-2.5 px-3"><Skeleton className="h-3 w-10 mx-auto" /></th>
                  <th className="py-2.5 px-3"><Skeleton className="h-3 w-14 mx-auto" /></th>
                  <th className="py-2.5 px-3"><Skeleton className="h-3 w-16 ml-auto" /></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
                {Array.from({ length: rows }).map((_, rowIdx) => (
                  <tr key={rowIdx}>
                    <td className="py-2.5 px-3"><Skeleton className="h-3.5 w-24 max-w-full" /></td>
                    <td className="py-2.5 px-3"><Skeleton className="h-5 w-20 max-w-full rounded-md" /></td>
                    <td className="py-2.5 px-3"><Skeleton className="h-3.5 w-8 mx-auto" /></td>
                    <td className="py-2.5 px-3"><Skeleton className="h-3.5 w-8 mx-auto" /></td>
                    <td className="py-2.5 px-3"><Skeleton className="h-3.5 w-8 mx-auto" /></td>
                    <td className="py-2.5 px-3"><Skeleton className="h-3.5 w-8 mx-auto" /></td>
                    <td className="py-2.5 px-3"><Skeleton className="h-4 w-10 ml-auto" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {resolvedVariant === 'daily-volume' && (
        <div className="hidden md:block rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden bg-white dark:bg-slate-900">
          <table className="w-full table-fixed text-left text-xs border-collapse">
            <colgroup>
              <col className="w-[26%]" />
              <col className="w-[18%]" />
              <col className="w-[20%]" />
              <col className="w-[14%]" />
              <col className="w-[22%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-950/70">
                <th className="py-2.5 px-3"><Skeleton className="h-3 w-16" /></th>
                <th className="py-2.5 px-3"><Skeleton className="h-3 w-12 mx-auto" /></th>
                <th className="py-2.5 px-3"><Skeleton className="h-3 w-16 mx-auto" /></th>
                <th className="py-2.5 px-3"><Skeleton className="h-3 w-10 mx-auto" /></th>
                <th className="py-2.5 px-3"><Skeleton className="h-3 w-16 ml-auto" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {Array.from({ length: rows }).map((_, rowIdx) => (
                <tr key={rowIdx}>
                  <td className="py-2.5 px-3"><Skeleton className="h-3.5 w-24 max-w-full" /></td>
                  <td className="py-2.5 px-3"><Skeleton className="h-3.5 w-8 mx-auto" /></td>
                  <td className="py-2.5 px-3"><Skeleton className="h-3.5 w-8 mx-auto" /></td>
                  <td className="py-2.5 px-3"><Skeleton className="h-3.5 w-8 mx-auto" /></td>
                  <td className="py-2.5 px-3"><Skeleton className="h-4 w-10 ml-auto" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination bar skeleton */}
      <div className="mts-surface-card flex flex-col sm:flex-row items-center justify-between gap-3 px-3 sm:px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/60 dark:bg-slate-950/40">
        <Skeleton className="h-3.5 w-44 max-w-full" />
        <div className="flex items-center gap-1.5">
          <Skeleton className="h-8 w-8 rounded-lg" />
          <Skeleton className="h-8 w-16 rounded-lg" />
          <Skeleton className="h-8 w-8 rounded-lg" />
          <Skeleton className="h-8 w-16 rounded-lg" />
          <Skeleton className="h-8 w-8 rounded-lg" />
        </div>
      </div>
    </div>
  );
}

/**
 * Full page or section placeholder state
 */
export function SectionLoadingSkeleton({ title = 'Loading...' }: { title?: string }) {
  return (
    <div className="space-y-6 motion-safe:animate-pulse p-1" aria-label={title}>
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-4">
        <div className="space-y-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-3.5 w-72" />
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-8 w-20 rounded-lg" />
          <Skeleton className="h-8 w-24 rounded-lg" />
        </div>
      </div>
      <SmsKpiCardsSkeleton count={6} />
      <FilterBarSkeleton />
      <TableSkeleton rows={6} columns={6} />
    </div>
  );
}

/**
 * Grid of Repair Card Skeletons
 */
export function RepairCardsGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <Card key={i} className="mts-surface-card rounded-2xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <CardContent className="p-4 space-y-3">
            <div className="flex justify-between items-start">
              <div className="space-y-1.5 flex-1">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3 w-36" />
              </div>
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
              <Skeleton className="h-3 w-4/5" />
              <Skeleton className="h-3 w-3/5" />
            </div>
            <div className="flex items-center justify-between pt-2">
              <Skeleton className="h-6 w-20 rounded-lg" />
              <Skeleton className="h-6 w-16 rounded-lg" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/**
 * Form Input Fields Skeleton
 */
export function FormSkeleton({ fields = 6 }: { fields?: number }) {
  return (
    <div className="mts-surface-card space-y-5 p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-xs">
      <Skeleton className="h-5 w-48 mb-2" />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {Array.from({ length: fields }).map((_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
        ))}
      </div>
      <div className="flex justify-end gap-3 pt-4 border-t border-[var(--border-subtle)]">
        <Skeleton className="h-9 w-20 rounded-xl" />
        <Skeleton className="h-9 w-28 rounded-xl" />
      </div>
    </div>
  );
}

/**
 * Customer Profile — Repair History Cards Skeleton (reused during initial load & filter/page transitions)
 */
export function CustomerProfileRepairListSkeleton({ count = 3 }: { count?: number }) {
  const titleWidths = ['w-44', 'w-36', 'w-48', 'w-40'];
  const descWidths = ['w-56', 'w-48', 'w-64', 'w-52'];

  return (
    <div
      role="status"
      aria-label="Loading repair history"
      data-testid="customer-profile-repairs-skeleton"
      className="space-y-3 min-w-0"
    >
      <span className="sr-only">Loading repair history...</span>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="mts-surface-card bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden"
        >
          <div className="p-4 sm:p-5">
            <div className="flex items-start gap-3">
              {/* Device Icon */}
              <Skeleton className="w-10 h-10 rounded-xl shrink-0" />

              {/* Content */}
              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1.5 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Skeleton className="h-3.5 w-24" />
                      <Skeleton className="h-5 w-20 rounded-full" />
                    </div>
                    <Skeleton className={cn('h-4 max-w-full', titleWidths[i % titleWidths.length])} />
                    <Skeleton className={cn('h-3 max-w-full', descWidths[i % descWidths.length])} />
                  </div>
                  <Skeleton className="w-4 h-4 rounded shrink-0 mt-1" />
                </div>

                {/* Meta row */}
                <div className="pt-1 flex items-center gap-3 flex-wrap">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-3 w-16" />
                </div>

                {/* Optional Warranty / Courier badge row */}
                {i === 0 && (
                  <div className="pt-0.5 flex flex-wrap gap-1.5">
                    <Skeleton className="h-6 w-44 max-w-full rounded-lg" />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Customer Profile Header, Left Info/Notifications & Right Repair History 1:1 Skeleton
 */
export function CustomerProfileSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading customer profile"
      data-testid="customer-profile-skeleton"
      className="w-full max-w-full min-w-0 box-border pb-16 space-y-5 sm:space-y-6 overflow-x-clip"
    >
      <span className="sr-only">Loading customer profile...</span>

      {/* Top Navigation Bar */}
      <div className="flex items-center gap-2 sm:gap-3 pt-2 flex-wrap min-w-0">
        <Skeleton className="h-10 w-10 rounded-full shrink-0" />
        <div className="flex items-center gap-2 min-w-0">
          <Skeleton className="h-3.5 w-16" />
          <Skeleton className="h-3 w-3 rounded-full shrink-0" />
          <Skeleton className="h-3.5 w-28 sm:w-36" />
        </div>
        <div className="ml-auto flex items-center gap-2 flex-wrap justify-end">
          <Skeleton className="h-9 w-24 rounded-xl" />
          <Skeleton className="h-9 w-28 sm:w-36 rounded-xl" />
        </div>
      </div>

      {/* Main 2-Column Responsive Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] xl:grid-cols-[360px_1fr] gap-5 sm:gap-6 min-w-0">
        {/* LEFT COLUMN — Profile Card + Notifications Card */}
        <div className="space-y-4 min-w-0">
          {/* Profile Card */}
          <div className="mts-surface-card rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm overflow-hidden">
            {/* Dark Hero Header (uses bright subtle opacity skeletons visible over slate-950 in both themes) */}
            <div className="bg-slate-950 p-5 sm:p-6 border-b border-slate-900 dark:border-slate-800">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-4 min-w-0 flex-1">
                  <Skeleton className="w-14 h-14 rounded-2xl shrink-0 bg-white/15" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-5 w-36 max-w-full bg-white/20" />
                    <div className="flex items-center gap-2 flex-wrap">
                      <Skeleton className="h-3.5 w-20 bg-white/15" />
                      <Skeleton className="h-4 w-24 rounded-full bg-white/15" />
                    </div>
                  </div>
                </div>
                <Skeleton className="h-9 w-9 rounded-xl shrink-0 bg-white/10" />
              </div>
            </div>

            {/* Contact, Stats, Dates & New Repair Action */}
            <div className="p-5 sm:p-6 space-y-4">
              <div className="space-y-3">
                {[
                  { labelW: 'w-12', valueW: 'w-28' },
                  { labelW: 'w-10', valueW: 'w-40' },
                  { labelW: 'w-16', valueW: 'w-44' },
                ].map((item, idx) => (
                  <div key={idx} className="flex items-center gap-3 min-w-0">
                    <Skeleton className="w-8 h-8 rounded-lg shrink-0" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Skeleton className={cn('h-2.5', item.labelW)} />
                      <Skeleton className={cn('h-4 max-w-full', item.valueW)} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="h-px w-full bg-slate-100 dark:bg-slate-800" />

              {/* 2x2 Stats Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div className="mts-surface-secondary p-3 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-100 dark:border-slate-800 flex flex-col items-center gap-1.5">
                  <Skeleton className="h-7 w-10" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <div className="p-3 bg-amber-50/70 dark:bg-amber-950/30 rounded-2xl border border-amber-100 dark:border-amber-900/50 flex flex-col items-center gap-1.5">
                  <Skeleton className="h-7 w-8" />
                  <Skeleton className="h-3 w-12" />
                </div>
                <div className="p-3 bg-emerald-50/70 dark:bg-emerald-950/30 rounded-2xl border border-emerald-100 dark:border-emerald-900/50 flex flex-col items-center gap-1.5">
                  <Skeleton className="h-7 w-10" />
                  <Skeleton className="h-3 w-16" />
                </div>
                <div className="p-3 bg-rose-50/70 dark:bg-rose-950/30 rounded-2xl border border-rose-100 dark:border-rose-900/50 flex flex-col items-center gap-1.5">
                  <Skeleton className="h-7 w-8" />
                  <Skeleton className="h-3 w-16" />
                </div>
              </div>

              {/* Last Visit & Customer Since */}
              <div className="mts-surface-secondary flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-3.5 w-24" />
              </div>
              <div className="mts-surface-secondary flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-800">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3.5 w-24" />
              </div>

              {/* + New Repair CTA */}
              <Skeleton className="w-full h-11 rounded-2xl" />
            </div>
          </div>

          {/* Customer Notifications Card Skeleton */}
          <div className="mts-surface-card rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden bg-white dark:bg-slate-900">
            <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2.5">
              <Skeleton className="w-9 h-9 rounded-xl shrink-0" />
              <div className="space-y-1.5 flex-1 min-w-0">
                <Skeleton className="h-4 w-40 max-w-full" />
                <Skeleton className="h-3 w-44 max-w-full" />
              </div>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2">
                {[0, 1].map(idx => (
                  <div
                    key={idx}
                    className="mts-surface-secondary p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 space-y-1.5"
                  >
                    <Skeleton className="h-2.5 w-20" />
                    <Skeleton className="h-5 w-20 rounded-md" />
                    <Skeleton className="h-2.5 w-16" />
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <Skeleton className="h-2.5 w-36" />
                <div className="mts-surface-secondary p-2.5 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-3 w-16" />
                  </div>
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-2.5 w-28" />
                </div>
              </div>

              <Skeleton className="w-full h-9 rounded-xl" />
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN — Repair History Header, Filters, Cards & Pagination */}
        <div className="space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <Skeleton className="w-5 h-5 rounded shrink-0" />
                <Skeleton className="h-6 w-36" />
              </div>
              <Skeleton className="h-3 w-32" />
            </div>

            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
              <Skeleton className="h-9 w-full sm:w-36 rounded-xl" />
              <Skeleton className="h-9 w-full sm:w-36 rounded-xl" />
            </div>
          </div>

          <CustomerProfileRepairListSkeleton count={4} />

          {/* Matching Pagination Footer Skeleton */}
          <div className="mts-surface-card p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col sm:flex-row items-center justify-between gap-3">
            <Skeleton className="h-3.5 w-44 max-w-full" />
            <div className="flex items-center gap-2">
              <Skeleton className="h-8 w-16 rounded-lg" />
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-8 w-16 rounded-lg" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Public Website Service / Catalog Cards Skeleton
 */
export function PublicServicesSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="p-6 rounded-3xl bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <Skeleton className="w-12 h-12 rounded-2xl" />
          <Skeleton className="h-5 w-40" />
          <div className="space-y-2">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
          </div>
          <div className="pt-2 flex justify-between items-center">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-4 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Battery Warranty Hub — 6-card KPI Metric Skeleton
 */
export function BatteryWarrantyMetricSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading battery warranty metrics"
      className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3 min-w-0"
    >
      {Array.from({ length: 6 }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#11161f] p-3.5 sm:p-4 flex items-center gap-3 shadow-2xs min-w-0"
        >
          <Skeleton className="w-10 h-10 rounded-xl shrink-0 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
          <div className="space-y-2 flex-1 min-w-0">
            <Skeleton className="h-2.5 w-20 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
            <Skeleton className="h-6 w-12 bg-slate-300 dark:bg-zinc-700 motion-reduce:animate-none" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Battery Warranty Hub — Responsive Records Skeleton
 * Mobile/Portrait Tablet (< lg): 1-col phone / 2-col tablet detailed warranty record cards
 * Laptop/Desktop (lg+): Fixed 8-column table rows matching warranty columns
 */
export function BatteryWarrantyRecordsSkeleton({
  rows = 6,
  isSuperAdmin = false,
}: {
  rows?: number;
  isSuperAdmin?: boolean;
}) {
  return (
    <div role="status" aria-label="Loading battery warranty records" className="w-full">
      {/* Mobile / Portrait Tablet stacked record cards skeleton (< lg) */}
      <div className="lg:hidden p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
        {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-slate-200 dark:border-zinc-800 bg-slate-50/70 dark:bg-[#141a24] p-3.5 sm:p-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200/80 dark:border-zinc-800">
              <div className="space-y-1.5 flex-1">
                <Skeleton className="h-4 w-32 bg-slate-300 dark:bg-zinc-700 motion-reduce:animate-none" />
                <Skeleton className="h-3 w-24 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
              </div>
              <Skeleton className="h-6 w-20 rounded-lg bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Skeleton className="h-2.5 w-16 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                <Skeleton className="h-3.5 w-32 bg-slate-300 dark:bg-zinc-700 motion-reduce:animate-none" />
                <Skeleton className="h-3 w-24 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-2.5 w-14 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                <Skeleton className="h-3.5 w-36 bg-slate-300 dark:bg-zinc-700 motion-reduce:animate-none" />
                <Skeleton className="h-3 w-24 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
              </div>
            </div>

            <div className="space-y-2 rounded-xl bg-white/60 dark:bg-zinc-900/50 p-2.5 border border-slate-200/70 dark:border-zinc-800">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-24 rounded-md bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                <Skeleton className="h-6 w-20 rounded-lg bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
              </div>
              <Skeleton className="h-3 w-44 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-slate-200/70 dark:border-zinc-800">
              <Skeleton className="h-11 flex-1 rounded-xl bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
              <Skeleton className="h-11 flex-1 rounded-xl bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
              <Skeleton className="h-11 w-11 shrink-0 rounded-xl bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
            </div>
          </div>
        ))}
      </div>

      {/* Laptop / Desktop Fixed 8-Column table skeleton (>= lg) */}
      <div className="hidden lg:block mts-table-scroll">
        <table className="w-full lg:table-fixed text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#0d1118]">
              {isSuperAdmin && (
                <th className="py-3 pl-2 xl:pl-2.5 pr-1 w-7 xl:w-8">
                  <Skeleton className="h-4 w-4 rounded bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                </th>
              )}
              <th className="py-3 px-2 xl:px-2.5 w-[132px] xl:w-[140px] 2xl:w-[152px]"><Skeleton className="h-3 w-20 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" /></th>
              <th className="py-3 px-2 xl:px-2.5"><Skeleton className="h-3 w-16 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" /></th>
              <th className="py-3 px-2 xl:px-2.5"><Skeleton className="h-3 w-20 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" /></th>
              <th className="py-3 px-2 xl:px-2.5"><Skeleton className="h-3 w-20 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" /></th>
              <th className="py-3 px-1.5 xl:px-2 w-[96px] xl:w-[100px] 2xl:w-[108px]"><Skeleton className="h-3 w-14 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" /></th>
              <th className="py-3 px-1.5 xl:px-2 w-[108px] xl:w-[122px] 2xl:w-[126px]"><Skeleton className="h-3 w-12 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" /></th>
              <th className="py-3 pl-1.5 pr-2.5 xl:pl-2 xl:pr-3.5 2xl:pr-4 w-[208px] xl:w-[246px] 2xl:w-[324px] text-right"><Skeleton className="h-3 w-16 ml-auto bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 dark:divide-zinc-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                {isSuperAdmin && (
                  <td className="py-3.5 pl-2 xl:pl-2.5 pr-1">
                    <Skeleton className="h-4 w-4 rounded bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                  </td>
                )}
                <td className="py-3.5 px-2 xl:px-2.5">
                  <div className="space-y-1.5">
                    <Skeleton className="h-3.5 w-24 bg-slate-300 dark:bg-zinc-700 motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-20 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                  </div>
                </td>
                <td className="py-3.5 px-2 xl:px-2.5">
                  <div className="space-y-1.5">
                    <Skeleton className="h-3.5 w-20 bg-slate-300 dark:bg-zinc-700 motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-16 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                  </div>
                </td>
                <td className="py-3.5 px-2 xl:px-2.5">
                  <div className="space-y-1.5">
                    <Skeleton className="h-3.5 w-20 bg-slate-300 dark:bg-zinc-700 motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-20 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                  </div>
                </td>
                <td className="py-3.5 px-2 xl:px-2.5">
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-20 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-16 bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                  </div>
                </td>
                <td className="py-3.5 px-1.5 xl:px-2">
                  <Skeleton className="h-6 w-20 rounded-lg bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                </td>
                <td className="py-3.5 px-1.5 xl:px-2">
                  <Skeleton className="h-7 w-[88px] rounded-lg bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                </td>
                <td className="py-3.5 pl-1.5 pr-2.5 xl:pl-2 xl:pr-3.5 2xl:pr-4 text-right">
                  <div className="flex items-center justify-end gap-2">
                    <div className="flex items-center gap-2 shrink-0">
                      <Skeleton className="h-8 w-16 xl:w-[100px] rounded-lg bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                      <Skeleton className="h-8 w-[70px] rounded-lg bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
                    </div>
                    <Skeleton className="h-8 w-8 rounded-lg bg-slate-200 dark:bg-zinc-800 motion-reduce:animate-none" />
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

/**
 * Repair Management Dashboard — 1:1 Structural Dual-Theme Skeleton
 * Mirrors exact layout, proportions, role-specific columns, mobile cards, and pagination of Repairs.tsx.
 */
export interface RepairsDashboardSkeletonProps {
  rows?: number;
  canDelete?: boolean;
  isRestrictedBasicTech?: boolean;
  isCollapsed?: boolean;
  canSendSms?: boolean;
  showCustomDateRow?: boolean;
}

export function RepairsDashboardSkeleton({
  rows = 6,
  canDelete = false,
  isRestrictedBasicTech = false,
  isCollapsed = false,
  canSendSms = false,
  showCustomDateRow = false,
}: RepairsDashboardSkeletonProps) {
  const statusTabWidths = [
    'w-[96px]',
    'w-[88px]',
    'w-[94px]',
    'w-[106px]',
    'w-[92px]',
    'w-[96px]',
    'w-[110px]',
    'w-[96px]',
  ];
  const datePresetWidths = ['w-9', 'w-14', 'w-[74px]', 'w-[78px]', 'w-[84px]', 'w-16'];
  const deviceTitleWidths = ['w-32', 'w-28', 'w-36', 'w-32', 'w-28', 'w-36'];
  const problemWidths = ['w-44', 'w-36', 'w-48', 'w-40', 'w-32', 'w-44'];

  return (
    <div
      role="status"
      aria-label="Loading repair management dashboard"
      className="space-y-6 min-w-0 w-full"
    >
      <span className="sr-only">Loading repair records, statistics, and filters...</span>

      {/* 1. 5 KPI Summary Cards — exact grid & card cadence of Repairs.tsx */}
      <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 min-w-0">
        {/* Card 1: Total Repairs (Active ALL default dark card) */}
        <div className="rounded-2xl border border-slate-900 bg-slate-900 dark:border-indigo-500 dark:bg-indigo-600 p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-4 w-24 bg-slate-700 dark:bg-indigo-400/50 motion-reduce:animate-none" />
            <Skeleton className="h-4 w-4 rounded bg-slate-700 dark:bg-indigo-400/50 shrink-0 motion-reduce:animate-none" />
          </div>
          <Skeleton className="mt-2 h-8 w-14 bg-slate-600 dark:bg-indigo-300/50 motion-reduce:animate-none" />
          {!isRestrictedBasicTech ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Skeleton className="h-[15px] w-20 bg-slate-700 dark:bg-indigo-400/40 motion-reduce:animate-none" />
              <Skeleton className="h-[15px] w-16 bg-slate-700 dark:bg-indigo-400/40 motion-reduce:animate-none" />
            </div>
          ) : (
            <Skeleton className="mt-1 h-[15px] w-28 bg-slate-700 dark:bg-indigo-400/40 motion-reduce:animate-none" />
          )}
        </div>

        {/* Cards 2–5: Pending, Received, In Progress, Repaired / Ready */}
        {[
          { labelW: 'w-16', subW: 'w-24', extraClass: '' },
          { labelW: 'w-20', subW: 'w-28', extraClass: '' },
          { labelW: 'w-22', subW: 'w-32', extraClass: '' },
          { labelW: 'w-28', subW: 'w-28', extraClass: 'col-span-1 min-[380px]:col-span-2 sm:col-span-1' },
        ].map((card, i) => (
          <div
            key={i}
            className={cn(
              'rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm',
              card.extraClass
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <Skeleton className={cn('h-4 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none', card.labelW)} />
              <Skeleton className="h-4 w-4 rounded bg-slate-200 dark:bg-slate-800 shrink-0 motion-reduce:animate-none" />
            </div>
            <Skeleton className="mt-2 h-8 w-12 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className={cn('mt-1 h-[15px] bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none', card.subW)} />
          </div>
        ))}
      </div>

      {/* 2. Filter Toolbar: 8 Status Tabs, Search + Technician/Sort Dropdowns, 6 Date Presets */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-4 sm:p-5 shadow-sm space-y-4 min-w-0">
        {/* Status Tabs Navigation (8 tabs) */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 dark:border-slate-800 pb-3">
          {statusTabWidths.map((wClass, i) => (
            <div
              key={i}
              className={cn(
                'h-8 px-3.5 rounded-xl flex items-center gap-2 shrink-0',
                i === 0
                  ? 'bg-slate-900 dark:bg-indigo-600 shadow-sm'
                  : 'bg-slate-100/80 dark:bg-slate-800',
                wClass
              )}
            >
              <Skeleton
                className={cn(
                  'h-3 flex-1 rounded motion-reduce:animate-none',
                  i === 0 ? 'bg-slate-600 dark:bg-indigo-300/60' : 'bg-slate-300 dark:bg-slate-700'
                )}
              />
              <Skeleton
                className={cn(
                  'h-4 w-5 rounded-md shrink-0 motion-reduce:animate-none',
                  i === 0 ? 'bg-slate-800 dark:bg-indigo-700' : 'bg-slate-200 dark:bg-slate-700'
                )}
              />
            </div>
          ))}
        </div>

        {/* Date Filter & Search Controls */}
        <div className="flex flex-col gap-3 min-w-0">
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 min-w-0">
            {/* Search Box */}
            <div className="relative flex-1 min-w-0 sm:min-w-[220px] h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center px-3.5 gap-2.5">
              <Skeleton className="h-4 w-4 rounded shrink-0 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
              <Skeleton className="h-3.5 w-52 max-w-full rounded bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
            </div>

            {/* Technician & Sort Dropdowns */}
            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:flex sm:items-center gap-2 shrink-0 min-w-0">
              <div className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 w-full sm:w-40 min-w-0 px-3 flex items-center justify-between gap-2">
                <Skeleton className="h-3 w-20 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                <Skeleton className="h-3.5 w-3.5 rounded shrink-0 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
              </div>
              <div className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 w-full sm:w-36 min-w-0 px-3 flex items-center justify-between gap-2">
                <Skeleton className="h-3 w-16 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                <Skeleton className="h-3.5 w-3.5 rounded shrink-0 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
              </div>
            </div>
          </div>

          {/* Date Filter Presets (6 presets + NPT badge) */}
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <div className="flex items-center gap-1 mr-1 shrink-0">
              <Skeleton className="h-3.5 w-9 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              <Skeleton className="h-[21px] w-8 rounded bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
            </div>
            {datePresetWidths.map((wClass, i) => (
              <Skeleton
                key={i}
                className={cn(
                  'h-[26px] rounded-lg shrink-0 motion-reduce:animate-none',
                  i === 0
                    ? 'bg-indigo-600/80 dark:bg-indigo-600/70'
                    : 'bg-slate-100 dark:bg-slate-800',
                  wClass
                )}
              />
            ))}
          </div>
        </div>

        {showCustomDateRow && (
          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
            <Skeleton className="h-9 w-48 rounded-xl bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
            <Skeleton className="h-9 w-44 rounded-xl bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
          </div>
        )}
      </div>

      {/* 3. Repair Table (md+), Mobile Cards (<md), and Pagination Bar */}
      <div className="space-y-4 min-w-0">
        {/* Desktop & Tablet Table View — mirrors exact columns & lg:table-fixed */}
        <div className="hidden md:block min-w-0 w-full bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="mts-table-scroll">
            <table
              className={cn(
                'w-full lg:table-fixed text-left text-xs xl:text-sm border-collapse',
                isCollapsed ? 'min-w-[820px] lg:min-w-0' : 'min-w-[860px] xl:min-w-0'
              )}
            >
              <thead className="bg-slate-50/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  {canDelete && (
                    <th className="py-3 pl-2.5 pr-1 lg:px-1.5 w-[36px] text-center">
                      <Skeleton className="w-4 h-4 rounded mx-auto bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                    </th>
                  )}
                  <th className="py-3 px-2 lg:px-2.5 w-[16%]">
                    <Skeleton className="h-3 w-24 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                  </th>
                  <th className="py-3 px-2 lg:px-2.5 w-[17%]">
                    <Skeleton className="h-3 w-16 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                  </th>
                  <th className="py-3 px-2 lg:px-2.5">
                    <Skeleton className="h-3 w-24 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                  </th>
                  <th className="py-3 px-2 lg:px-2.5">
                    <Skeleton className="h-3 w-16 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                  </th>
                  <th className="py-3 px-2 lg:px-2.5 w-[11%]">
                    <Skeleton className="h-3 w-20 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                  </th>
                  <th className="py-3 px-2 lg:px-2.5 w-[11%]">
                    <Skeleton className="h-3 w-12 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                  </th>
                  {!isRestrictedBasicTech && (
                    <th className="py-3 px-2 lg:px-2.5 w-[9%]">
                      <Skeleton className="h-3 w-14 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                    </th>
                  )}
                  <th className="py-3 px-2 lg:px-2.5 text-right w-[116px] xl:w-[124px] md:max-lg:sticky md:max-lg:right-0 md:max-lg:z-10 md:max-lg:bg-slate-50/95 dark:md:max-lg:bg-slate-800/95">
                    <Skeleton className="h-3 w-14 ml-auto bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {Array.from({ length: rows }).map((_, i) => {
                  const showExtraBadge = i % 3 === 0;
                  const showUnassigned = i % 4 === 2;
                  const showSmsSubStatus = i % 3 === 1;
                  return (
                    <tr key={i}>
                      {canDelete && (
                        <td className="py-3 pl-2.5 pr-1 lg:px-1.5 text-center align-middle">
                          <Skeleton className="w-4 h-4 rounded mx-auto bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                        </td>
                      )}

                      {/* Stacked Repair # + Date (NPT) */}
                      <td className="py-3 px-2 lg:px-2.5 align-middle min-w-0">
                        <div className="flex flex-wrap items-center gap-1 min-w-0">
                          <Skeleton className="h-4 xl:h-[18px] w-24 bg-indigo-200/80 dark:bg-indigo-900/50 motion-reduce:animate-none" />
                          {showExtraBadge && (
                            <Skeleton className="h-3.5 w-8 rounded bg-amber-200/70 dark:bg-amber-900/40 shrink-0 motion-reduce:animate-none" />
                          )}
                        </div>
                        <Skeleton className="h-3.5 w-28 max-w-full mt-0.5 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                      </td>

                      {/* Customer + Call & WhatsApp Icons */}
                      <td className="py-3 px-2 lg:px-2.5 align-middle min-w-0">
                        <Skeleton className="h-4 xl:h-[18px] w-28 max-w-full bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                        <div className="flex items-center gap-1 mt-0.5 min-w-0">
                          <Skeleton className="h-3.5 w-20 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                          <Skeleton className="w-6 h-6 rounded-md bg-emerald-100 dark:bg-emerald-950/50 shrink-0 motion-reduce:animate-none" />
                          <Skeleton className="w-6 h-6 rounded-md bg-emerald-100 dark:bg-emerald-950/50 shrink-0 motion-reduce:animate-none" />
                        </div>
                      </td>

                      {/* Device / Model */}
                      <td className="py-3 px-2 lg:px-2.5 align-middle min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Skeleton className="w-3.5 h-3.5 rounded shrink-0 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                          <Skeleton
                            className={cn(
                              'h-4 xl:h-[18px] max-w-full bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none',
                              deviceTitleWidths[i % deviceTitleWidths.length]
                            )}
                          />
                        </div>
                        {i % 3 === 0 && (
                          <Skeleton className="h-3 w-24 mt-0.5 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                        )}
                      </td>

                      {/* Problem (1-Line Truncated) */}
                      <td className="py-3 px-2 lg:px-2.5 align-middle min-w-0">
                        <Skeleton
                          className={cn(
                            'h-4 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none',
                            problemWidths[i % problemWidths.length]
                          )}
                        />
                      </td>

                      {/* Technician */}
                      <td className="py-3 px-2 lg:px-2.5 align-middle min-w-0">
                        {showUnassigned ? (
                          <Skeleton className="h-6 w-16 rounded-lg bg-amber-100/80 dark:bg-amber-950/50 motion-reduce:animate-none" />
                        ) : (
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Skeleton className="w-5 h-5 xl:w-6 xl:h-6 rounded-full bg-slate-300 dark:bg-slate-700 shrink-0 motion-reduce:animate-none" />
                            <Skeleton className="h-3.5 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                          </div>
                        )}
                      </td>

                      {/* Status (+ SMS sub-status badge when Repaired/Ready) */}
                      <td className="py-3 px-2 lg:px-2.5 align-middle min-w-0">
                        <div className="flex flex-col items-start gap-1 min-w-0">
                          <Skeleton className="h-5 w-20 max-w-full rounded-lg bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                          {showSmsSubStatus && (
                            <Skeleton className="h-3.5 w-16 max-w-full rounded bg-slate-100 dark:bg-slate-800/80 motion-reduce:animate-none" />
                          )}
                        </div>
                      </td>

                      {/* Payment (hidden for basic technician roles) */}
                      {!isRestrictedBasicTech && (
                        <td className="py-3 px-2 lg:px-2.5 align-middle whitespace-nowrap min-w-0">
                          <Skeleton className="h-4 w-16 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                          <Skeleton className="mt-1 h-4 w-14 rounded bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                        </td>
                      )}

                      {/* Actions (sticky on tablet md:max-lg) */}
                      <td className="py-3 px-1.5 xl:px-2.5 text-right align-middle whitespace-nowrap md:max-lg:sticky md:max-lg:right-0 md:max-lg:z-10 md:max-lg:bg-white dark:md:max-lg:bg-slate-900 md:max-lg:shadow-[-6px_0_12px_-6px_rgba(0,0,0,0.08)]">
                        <div className="flex items-center justify-end gap-0.5 xl:gap-1">
                          <Skeleton className="h-7 xl:h-8 w-14 xl:w-16 rounded-lg bg-slate-200 dark:bg-slate-800 shrink-0 motion-reduce:animate-none" />
                          {canSendSms && showSmsSubStatus && (
                            <Skeleton className="h-7 w-7 xl:h-8 xl:w-8 rounded-lg bg-teal-100 dark:bg-teal-950/50 shrink-0 motion-reduce:animate-none" />
                          )}
                          <Skeleton className="h-7 w-7 xl:h-8 xl:w-8 rounded-lg bg-slate-200 dark:bg-slate-800 shrink-0 motion-reduce:animate-none" />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Dedicated Mobile Workorder Cards (<768px / Smartphones) */}
        <div className="grid grid-cols-1 gap-3 md:hidden min-w-0">
          {Array.from({ length: Math.min(rows, 4) }).map((_, i) => (
            <div
              key={i}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-sm space-y-3 min-w-0"
            >
              {/* Card Top Bar */}
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0 pt-0.5">
                  {canDelete && (
                    <Skeleton className="w-6 h-6 rounded-md bg-slate-200 dark:bg-slate-800 shrink-0 motion-reduce:animate-none" />
                  )}
                  <Skeleton className="h-5 w-24 bg-indigo-200/80 dark:bg-indigo-900/50 motion-reduce:animate-none" />
                  <Skeleton className="h-5 w-20 rounded-md bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
                <Skeleton className="h-9 w-9 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0 motion-reduce:animate-none" />
              </div>

              {/* Device + Problem + NPT Time */}
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-5 w-40 max-w-full bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                  <Skeleton className="h-3.5 w-24 shrink-0 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
                <div className="space-y-1">
                  <Skeleton className="h-3.5 w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  <Skeleton className="h-3.5 w-4/5 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
              </div>

              {/* Customer + Call & WhatsApp + Tech/Payment */}
              <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0 space-y-1">
                    <Skeleton className="h-2.5 w-14 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                    <Skeleton className="h-4 w-32 max-w-full bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                    <Skeleton className="h-3.5 w-24 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Skeleton className="h-11 w-[74px] rounded-xl bg-emerald-100 dark:bg-emerald-950/50 motion-reduce:animate-none" />
                    <Skeleton className="h-11 w-11 rounded-xl bg-emerald-100 dark:bg-emerald-950/50 motion-reduce:animate-none" />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-4 w-28 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  {!isRestrictedBasicTech && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Skeleton className="h-4 w-16 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                      <Skeleton className="h-4 w-12 rounded bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                    </div>
                  )}
                </div>
              </div>

              {/* Card Footer Actions */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Skeleton className="h-6 w-24 rounded-lg bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
                <Skeleton className="min-h-[44px] w-36 rounded-xl bg-slate-900/80 dark:bg-slate-200/80 ml-auto motion-reduce:animate-none" />
              </div>
            </div>
          ))}
        </div>

        {/* Pagination Bar Skeleton */}
        <div className="mt-6 w-full min-w-0 max-w-full flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 bg-white/95 dark:bg-slate-900/95 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-700/80 shadow-xs">
          <Skeleton className="h-4 w-52 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <div className="flex items-center gap-1 sm:gap-1.5">
            <Skeleton className="hidden sm:block h-9 w-9 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            <Skeleton className="h-11 sm:h-9 w-24 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            <Skeleton className="h-11 sm:h-9 w-10 sm:w-9 rounded-xl bg-slate-900/80 dark:bg-cyan-500/50 motion-reduce:animate-none" />
            <Skeleton className="h-11 sm:h-9 w-10 sm:w-9 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            <Skeleton className="h-11 sm:h-9 w-10 sm:w-9 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            <Skeleton className="h-11 sm:h-9 w-20 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            <Skeleton className="hidden sm:block h-9 w-9 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Communication & Technical Notes — Theme-Aware Skeleton
 * Supports both full card shell (`compact = false`) and inner notes reload (`compact = true`).
 */
export function CommunicationNotesSkeleton({
  compact = false,
  entries = 3,
}: {
  compact?: boolean;
  entries?: number;
}) {
  const entriesList = (
    <div
      role={compact ? 'status' : undefined}
      aria-label={compact ? 'Loading communication and technical notes' : undefined}
      className="space-y-3"
    >
      {compact && <span className="sr-only">Loading communication and technical notes...</span>}
      {Array.from({ length: entries }).map((_, idx) => (
        <div
          key={idx}
          className="p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 min-w-0">
              <Skeleton className="h-7 w-7 rounded-full shrink-0 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
              <Skeleton className="h-3.5 w-28 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
              <Skeleton className="h-4 w-16 rounded-md bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            </div>
            <Skeleton className="h-3 w-28 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          </div>
          <div className="space-y-1.5 pl-0 sm:pl-9">
            <Skeleton className="h-3 w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            <Skeleton className="h-3 w-5/6 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            {idx === 0 && (
              <Skeleton className="h-3 w-2/3 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            )}
          </div>
        </div>
      ))}
    </div>
  );

  if (compact) {
    return entriesList;
  }

  return (
    <div
      role="status"
      aria-label="Loading communication and technical notes"
      className="rounded-[28px] sm:rounded-[36px] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden bg-white dark:bg-slate-900 w-full min-w-0"
    >
      <span className="sr-only">Loading communication and technical notes...</span>
      {/* Card Header Skeleton */}
      <div className="bg-slate-50/70 dark:bg-slate-800/50 p-4 sm:p-6 lg:p-7 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Skeleton className="h-10 w-10 rounded-2xl shrink-0 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <div className="space-y-1.5 min-w-0">
            <Skeleton className="h-5 w-48 sm:w-60 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="h-3 w-44 sm:w-72 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Skeleton className="h-8 w-24 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-8 w-24 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>
      </div>

      {/* Entries + Composer Skeleton */}
      <div className="p-4 sm:p-6 lg:p-7 space-y-5">
        {entriesList}
        <div className="space-y-2.5 pt-3 border-t border-slate-100 dark:border-slate-800">
          <Skeleton className="h-20 w-full rounded-2xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 motion-reduce:animate-none" />
          <div className="flex items-center justify-between gap-3">
            <Skeleton className="h-3 w-32 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            <Skeleton className="h-11 sm:h-9 w-28 rounded-xl bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Repair Details Dashboard — Full-Layout Responsive & Dual-Theme Skeleton
 * Closely matches header toolbar, 6 main detail cards, operations workflow, and notes card.
 */
export function RepairDetailsSkeleton() {
  const cardConfigs = [
    { rows: 5, hasHero: true },
    { rows: 4, hasHero: false, hasActions: true },
    { rows: 5, hasHero: false },
    { rows: 4, hasHero: false, hasButton: true },
    { rows: 3, hasHero: true },
    { rows: 2, hasHero: true },
  ];

  return (
    <div
      role="status"
      aria-label="Loading repair details"
      className="space-y-6 sm:space-y-8 pb-24 max-w-7xl 2xl:max-w-[1440px] min-[1920px]:max-w-[1600px] mx-auto px-0 sm:px-1 w-full min-w-0 overflow-x-clip"
    >
      <span className="sr-only">Loading repair details...</span>

      {/* Top Header Toolbar Skeleton */}
      <div className="bg-white dark:bg-slate-900 p-4 sm:p-6 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm w-full min-w-0 space-y-4">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <Skeleton className="h-11 w-11 sm:h-10 sm:w-10 rounded-2xl shrink-0 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <div className="space-y-2 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-6 w-28 rounded-xl bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
              <Skeleton className="h-6 w-24 rounded-lg bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              <Skeleton className="h-6 w-20 rounded-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            </div>
            <Skeleton className="h-7 sm:h-8 w-56 sm:w-80 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton
              key={idx}
              className="h-11 sm:h-10 w-24 sm:w-28 rounded-2xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none"
            />
          ))}
        </div>
      </div>

      {/* 6 Organized Sections Grid Skeleton */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6 w-full min-w-0">
        {cardConfigs.map((card, cardIdx) => (
          <div
            key={cardIdx}
            className="rounded-[32px] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden bg-white dark:bg-slate-900 flex flex-col justify-between min-w-0"
          >
            <div>
              {/* Section Card Header */}
              <div className="bg-slate-50/70 dark:bg-slate-800/40 p-4 sm:p-5 lg:p-6 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <Skeleton className="h-10 w-10 rounded-2xl shrink-0 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <Skeleton className="h-4 w-36 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-28 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  </div>
                </div>
                <Skeleton className="h-5 w-16 rounded-full shrink-0 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              </div>

              {/* Section Card Body */}
              <div className="p-4 sm:p-5 lg:p-6 space-y-3.5">
                {card.hasHero && (
                  <div className="p-3.5 rounded-2xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 space-y-2">
                    <Skeleton className="h-2.5 w-28 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                    <Skeleton className="h-4 w-3/4 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                  </div>
                )}

                <div className="space-y-2.5">
                  {Array.from({ length: card.rows }).map((_, rowIdx) => (
                    <div
                      key={rowIdx}
                      className="flex items-center justify-between gap-3 py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                    >
                      <Skeleton className="h-3 w-24 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                      <Skeleton className="h-3.5 w-28 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                    </div>
                  ))}
                </div>

                {card.hasActions && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Skeleton className="h-11 sm:h-9 w-full rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                    <Skeleton className="h-11 sm:h-9 w-full rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  </div>
                )}

                {card.hasButton && (
                  <Skeleton className="h-11 sm:h-10 w-full rounded-2xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                )}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Operations & Workflow Management Skeleton */}
      <div className="rounded-[32px] sm:rounded-[40px] border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden bg-white dark:bg-slate-900 w-full min-w-0">
        <div className="bg-slate-50/70 dark:bg-slate-800/50 p-5 sm:p-6 lg:p-8 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3.5">
          <Skeleton className="h-11 w-11 rounded-2xl shrink-0 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
          <div className="space-y-1.5 min-w-0">
            <Skeleton className="h-5 w-56 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="h-3 w-64 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          </div>
        </div>

        <div className="p-5 sm:p-6 lg:p-8 space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Skeleton
                key={idx}
                className="h-16 w-full rounded-2xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 motion-reduce:animate-none"
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-2 pt-4 border-t border-slate-100 dark:border-slate-800">
            {Array.from({ length: 8 }).map((_, idx) => (
              <Skeleton
                key={idx}
                className="h-10 w-24 sm:w-28 rounded-2xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none"
              />
            ))}
          </div>
        </div>
      </div>

      {/* Communication & Technical Notes Skeleton */}
      <CommunicationNotesSkeleton />
    </div>
  );
}

/**
 * Customer Notification Dispatch Modal — Theme-Aware Skeleton
 */
export function SmsNotificationModalSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading repair notification details"
      className="space-y-4"
    >
      <span className="sr-only">Loading repair notification details...</span>
      <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="space-y-1.5">
              <Skeleton className="h-2.5 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              <Skeleton className="h-3.5 w-28 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            </div>
          ))}
        </div>
        <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
          <Skeleton className="h-4 w-36 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-7 w-24 rounded-lg bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-8 w-44 rounded-lg bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        <Skeleton className="h-8 w-44 rounded-lg bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
      </div>

      <Skeleton className="h-24 w-full rounded-xl bg-slate-100 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 motion-reduce:animate-none" />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <Skeleton className="h-11 w-full rounded-xl bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
        <Skeleton className="h-11 w-full rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
      </div>
    </div>
  );
}

export type SettingsTabSkeletonKey =
  | 'profile'
  | 'appearance'
  | 'workspace'
  | 'security'
  | 'sessions'
  | 'activity';

/**
 * Settings Dashboard — Header & Tab Navigation Skeleton
 */
export function SettingsPageHeaderSkeleton() {
  const tabWidths = ['w-24', 'w-32', 'w-28', 'w-24', 'w-24', 'w-20'];

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <Skeleton className="h-7 sm:h-8 w-56 sm:w-72 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
        <Skeleton className="h-3.5 sm:h-4 w-72 sm:w-[440px] max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
      </div>

      <div className="bg-slate-100/90 dark:bg-slate-800/80 p-1.5 rounded-xl border border-slate-200/70 dark:border-slate-700/70 w-full sm:w-fit flex flex-wrap gap-1.5">
        {tabWidths.map((widthClass, idx) => (
          <Skeleton
            key={idx}
            className={cn(
              'h-9 rounded-lg motion-reduce:animate-none',
              widthClass,
              idx === 0
                ? 'bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700'
                : 'bg-slate-200/80 dark:bg-slate-700/70'
            )}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Settings Tab 1 (Identity) — Hero Banner, Avatar & 6-Card Grid / Edit Form Skeleton
 */
export function SettingsProfileSkeleton({ editing = false }: { editing?: boolean }) {
  return (
    <div
      role="status"
      aria-label="Loading profile identity settings"
      className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden bg-white dark:bg-slate-900 min-w-0"
    >
      <span className="sr-only">Loading profile identity settings...</span>
      {/* Banner + overlapping avatar */}
      <div className="h-32 sm:h-40 bg-gradient-to-r from-slate-100 via-slate-200/70 to-slate-100 dark:from-slate-800 dark:via-slate-900 dark:to-slate-800 relative">
        <div className="absolute -bottom-10 left-5 sm:left-8">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white dark:bg-slate-800 p-1 shadow-md border border-slate-200 dark:border-slate-700">
            <Skeleton className="w-full h-full rounded-xl bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
          </div>
        </div>
      </div>

      {/* Name, Role Badge, Address & Action Button */}
      <div className="pt-14 pb-5 px-5 sm:px-8 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div className="space-y-2.5 min-w-0 flex-1">
          <Skeleton className="h-6 sm:h-7 w-44 sm:w-56 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-5 w-24 rounded-full bg-indigo-200/70 dark:bg-indigo-900/60 motion-reduce:animate-none" />
            <Skeleton className="h-3.5 w-36 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          </div>
        </div>
        <Skeleton className="h-10 w-36 rounded-xl shrink-0 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
      </div>

      {/* Identity Details Grid or Edit Form */}
      <div className="px-5 sm:px-8 pb-8 pt-2">
        {editing ? (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="space-y-2">
                  <Skeleton className="h-3 w-28 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  <Skeleton className="h-11 w-full rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 motion-reduce:animate-none" />
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3 w-24 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              <Skeleton className="h-44 w-full rounded-2xl bg-slate-100 dark:bg-slate-800/60 border border-dashed border-slate-300 dark:border-slate-700 motion-reduce:animate-none" />
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {Array.from({ length: 5 }).map((_, idx) => (
              <div
                key={idx}
                className="p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 flex items-start gap-3.5 min-w-0"
              >
                <Skeleton className="h-10 w-10 rounded-xl shrink-0 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                <div className="space-y-2 flex-1 min-w-0">
                  <Skeleton className="h-2.5 w-24 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                  <Skeleton className="h-4 w-3/4 bg-slate-300 dark:bg-slate-600 motion-reduce:animate-none" />
                </div>
              </div>
            ))}
            {/* Verified Role / Access Clearance Highlight Card */}
            <div className="p-5 rounded-xl bg-indigo-600/80 dark:bg-indigo-800/70 flex flex-col justify-between min-h-[108px]">
              <div className="flex items-center justify-between">
                <Skeleton className="h-6 w-6 rounded-md bg-white/25 motion-reduce:animate-none" />
                <Skeleton className="h-4 w-20 rounded-full bg-white/25 motion-reduce:animate-none" />
              </div>
              <div className="space-y-1.5 mt-3">
                <Skeleton className="h-4 w-32 bg-white/30 motion-reduce:animate-none" />
                <Skeleton className="h-3 w-44 bg-white/20 motion-reduce:animate-none" />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Settings Tab 2 (Display & Theme) — 6-Option Appearance Picker Skeleton
 */
export function SettingsAppearanceSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading display and theme settings"
      className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 min-w-0"
    >
      <span className="sr-only">Loading display and theme settings...</span>
      <div className="p-5 sm:p-6 pb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-5 sm:h-6 w-48 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
          <Skeleton className="h-3.5 w-72 sm:w-96 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>
        <Skeleton className="h-6 w-32 rounded-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
      </div>

      <div className="p-5 sm:p-6 pt-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="h-8 w-8 rounded-lg bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                  <Skeleton className="h-4 w-32 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                </div>
                <Skeleton className="h-6 w-6 rounded-full shrink-0 bg-slate-300 dark:bg-slate-600 motion-reduce:animate-none" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-3 w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                <Skeleton className="h-3 w-4/5 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Settings Tab 3 (Shop & Locale) — 4-Card Regional Configuration Skeleton
 */
export function SettingsWorkspaceSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading workshop and regional defaults"
      className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 min-w-0"
    >
      <span className="sr-only">Loading workshop and regional defaults...</span>
      <div className="p-5 sm:p-6 pb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-5 sm:h-6 w-56 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
          <Skeleton className="h-3.5 w-72 sm:w-96 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>
        <Skeleton className="h-6 w-36 rounded-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
      </div>

      <div className="p-5 sm:p-6 pt-3 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-800 space-y-2"
            >
              <Skeleton className="h-2.5 w-32 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
              <Skeleton className="h-4 w-56 max-w-full bg-slate-300 dark:bg-slate-600 motion-reduce:animate-none" />
            </div>
          ))}
        </div>

        <div className="p-4 rounded-xl bg-slate-100/70 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center gap-3">
          <Skeleton className="h-4 w-4 rounded-full shrink-0 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
          <Skeleton className="h-3.5 flex-1 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );
}

/**
 * Settings Tab 4 (Security) — Role-Aware Credential & Session Danger Skeleton
 * IMPORTANT: Only renders the Primary Super Admin Email card skeleton when `isSuperAdmin` is true,
 * matching strict backend/UI authorization boundaries across all user roles.
 */
export function SettingsSecuritySkeleton({
  isSuperAdmin = false,
}: {
  isSuperAdmin?: boolean;
}) {
  return (
    <div
      role="status"
      aria-label="Loading security and verification settings"
      className="space-y-6 min-w-0"
    >
      <span className="sr-only">Loading security and verification settings...</span>

      {/* Card 1: Password & 2FA Verification */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden bg-white dark:bg-slate-900">
        <div className="p-5 sm:p-6 pb-3 flex items-center gap-4">
          <Skeleton className="h-12 w-12 rounded-xl shrink-0 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <div className="space-y-2 flex-1 min-w-0">
            <Skeleton className="h-5 w-52 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="h-3.5 w-80 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          </div>
        </div>
        <div className="p-5 sm:p-6 pt-3 max-w-md space-y-4">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="space-y-1.5">
              <Skeleton className="h-3 w-32 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              <Skeleton className="h-11 w-full rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 motion-reduce:animate-none" />
            </div>
          ))}
          <Skeleton className="h-11 w-full sm:w-52 rounded-xl bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
        </div>
      </div>

      {/* Card 2: Exclusive SUPER_ADMIN Primary Email Change Card */}
      {isSuperAdmin && (
        <div
          data-role-section="super-admin-email-skeleton"
          className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden bg-white dark:bg-slate-900"
        >
          <div className="p-5 sm:p-6 pb-3 flex items-center gap-4">
            <Skeleton className="h-12 w-12 rounded-xl shrink-0 bg-amber-100 dark:bg-amber-950/50 motion-reduce:animate-none" />
            <div className="space-y-2 flex-1 min-w-0">
              <Skeleton className="h-5 w-52 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
              <Skeleton className="h-3.5 w-64 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            </div>
          </div>
          <div className="p-5 sm:p-6 pt-3 max-w-md space-y-4">
            <Skeleton className="h-3.5 w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            <div className="space-y-1.5">
              <Skeleton className="h-3 w-40 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              <Skeleton className="h-11 w-full rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700 motion-reduce:animate-none" />
            </div>
            <Skeleton className="h-11 w-full sm:w-64 rounded-xl bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
          </div>
        </div>
      )}

      {/* Card 3: Terminate All Active Sessions Danger Zone */}
      <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5 max-w-xl flex-1 min-w-0">
          <Skeleton className="h-10 w-10 rounded-xl shrink-0 bg-rose-200 dark:bg-rose-900/50 motion-reduce:animate-none" />
          <div className="space-y-2 flex-1 min-w-0">
            <Skeleton className="h-5 w-52 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="h-3.5 w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          </div>
        </div>
        <Skeleton className="h-11 w-full md:w-44 rounded-xl shrink-0 bg-rose-200 dark:bg-rose-900/50 motion-reduce:animate-none" />
      </div>
    </div>
  );
}

/**
 * Settings Tab 5 (Sessions) — Active Device Sessions List + Pagination Skeleton
 */
export function SettingsSessionsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading active device sessions"
      className="space-y-3 min-w-0"
    >
      <span className="sr-only">Loading active device sessions...</span>
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="flex flex-col sm:flex-row sm:items-center justify-between p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 gap-3"
        >
          <div className="flex items-center gap-3.5 min-w-0 flex-1">
            <Skeleton className="w-11 h-11 rounded-xl shrink-0 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
            <div className="space-y-2 min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-4 w-44 sm:w-56 bg-slate-300 dark:bg-slate-600 motion-reduce:animate-none" />
                {idx === 0 && (
                  <Skeleton className="h-5 w-20 rounded-full bg-emerald-200/80 dark:bg-emerald-900/50 motion-reduce:animate-none" />
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <Skeleton className="h-4 w-16 rounded bg-indigo-100 dark:bg-indigo-950/60 motion-reduce:animate-none" />
                <Skeleton className="h-3 w-28 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                <Skeleton className="h-3 w-36 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
              </div>
            </div>
          </div>

          {idx > 0 && (
            <Skeleton className="h-9 w-28 rounded-lg self-end sm:self-center shrink-0 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
          )}
        </div>
      ))}

      {/* Pagination Bar Skeleton */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
        <Skeleton className="h-3.5 w-40 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        <div className="flex items-center gap-1.5">
          <Skeleton className="h-8 w-8 rounded-lg bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-8 w-16 rounded-lg bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-8 w-8 rounded-lg bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );
}

/**
 * Settings Tab 6 (Logs) — Authentication Activity Logs Responsive Skeleton
 * Mobile (< md): stacked log cards; Tablet/Desktop (>= md): 4-column table + pagination.
 */
export function SettingsActivityLogsSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading authentication activity logs"
      className="min-w-0"
    >
      <span className="sr-only">Loading authentication activity logs...</span>

      {/* Mobile stacked log card skeletons */}
      <div className="md:hidden px-4 sm:px-6 pb-5 space-y-2.5">
        {Array.from({ length: Math.min(rows, 5) }).map((_, idx) => (
          <div
            key={idx}
            className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="space-y-1">
                <Skeleton className="h-3.5 w-24 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                <Skeleton className="h-2.5 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              </div>
              <Skeleton className="h-5 w-20 rounded-full bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
              <div className="space-y-1">
                <Skeleton className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                <Skeleton className="h-2.5 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              </div>
              <Skeleton className="h-6 w-24 rounded-md bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
            </div>
          </div>
        ))}
      </div>

      {/* Tablet / Desktop 4-column table skeleton */}
      <div className="hidden md:block">
        <div className="bg-slate-50 dark:bg-slate-800/60 border-y border-slate-200/70 dark:border-slate-800 px-4 sm:px-6 py-3.5 grid grid-cols-4 gap-4">
          <Skeleton className="h-3 w-20 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
          <Skeleton className="h-3 w-14 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
          <Skeleton className="h-3 w-28 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
          <Skeleton className="h-3 w-20 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {Array.from({ length: rows }).map((_, rowIdx) => (
            <div key={rowIdx} className="px-4 sm:px-6 py-3.5 grid grid-cols-4 gap-4 items-center">
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-24 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                <Skeleton className="h-2.5 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              </div>
              <Skeleton className="h-4 w-20 rounded-full bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-36 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                <Skeleton className="h-2.5 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              </div>
              <Skeleton className="h-6 w-28 rounded-md bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      </div>

      {/* Footer Pagination Skeleton */}
      <div className="px-4 sm:px-6 py-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
        <Skeleton className="h-3.5 w-44 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        <div className="flex items-center gap-1.5">
          <Skeleton className="h-8 w-8 rounded-lg bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-8 w-16 rounded-lg bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-8 w-8 rounded-lg bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );
}

/**
 * Settings Dashboard — Full Hydration Skeleton Shell (used before auth store hydrates)
 */
export function SettingsDashboardSkeleton({
  activeTab = 'profile',
  isSuperAdmin = false,
}: {
  activeTab?: SettingsTabSkeletonKey;
  isSuperAdmin?: boolean;
}) {
  return (
    <div
      role="status"
      aria-label="Loading account and workspace settings"
      className="w-full max-w-6xl 2xl:max-w-[1440px] min-[1920px]:max-w-[1520px] mx-auto space-y-6 pb-20 min-w-0 overflow-x-clip"
    >
      <span className="sr-only">Loading account and workspace settings...</span>
      <SettingsPageHeaderSkeleton />

      {activeTab === 'profile' && <SettingsProfileSkeleton />}
      {activeTab === 'appearance' && <SettingsAppearanceSkeleton />}
      {activeTab === 'workspace' && <SettingsWorkspaceSkeleton />}
      {activeTab === 'security' && <SettingsSecuritySkeleton isSuperAdmin={isSuperAdmin} />}
      {activeTab === 'sessions' && (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden bg-white dark:bg-slate-900">
          <div className="p-5 sm:p-6 pb-4 space-y-2">
            <Skeleton className="h-5 w-44 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="h-3.5 w-72 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          </div>
          <div className="px-5 sm:px-6 pb-6">
            <SettingsSessionsSkeleton rows={4} />
          </div>
        </div>
      )}
      {activeTab === 'activity' && (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden bg-white dark:bg-slate-900">
          <div className="p-5 sm:p-6 space-y-2">
            <Skeleton className="h-5 w-52 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="h-3.5 w-80 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          </div>
          <SettingsActivityLogsSkeleton rows={5} />
        </div>
      )}
    </div>
  );
}

/**
 * Super Admin Exclusive Global Theme Controller — Full-Layout Dual-Theme Skeleton
 */
export function ThemeControllerSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading global theme controller"
      className="space-y-6 sm:space-y-8 max-w-7xl mx-auto pb-12 min-w-0"
    >
      <span className="sr-only">Loading global theme controller...</span>

      {/* Top Header & Actions */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div className="flex items-center gap-3 min-w-0">
          <Skeleton className="w-12 h-12 rounded-2xl shrink-0 bg-indigo-200 dark:bg-indigo-950/60 motion-reduce:animate-none" />
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-6 sm:h-7 w-52 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
              <Skeleton className="h-5 w-32 rounded-full bg-amber-100 dark:bg-amber-950/50 motion-reduce:animate-none" />
            </div>
            <Skeleton className="h-3.5 w-72 sm:w-[460px] max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Skeleton className="h-9 w-24 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-9 w-32 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-9 w-36 rounded-xl bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
        </div>
      </div>

      {/* 3-Column Active Global Status Card */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900 p-4 sm:p-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className={cn('space-y-2', idx > 0 ? 'pt-3 md:pt-0 md:px-4' : 'md:pr-4')}>
              <Skeleton className="h-2.5 w-36 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              <Skeleton className="h-5 w-44 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
              <Skeleton className="h-3 w-52 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            </div>
          ))}
        </div>
      </div>

      {/* 8 Theme Catalog Cards */}
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Skeleton className="h-5 w-52 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
          <Skeleton className="h-3.5 w-96 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl p-4 sm:p-5 border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-24 rounded-md bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                <Skeleton className="h-4 w-12 rounded-md bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              </div>
              <div className="flex items-start gap-3">
                <Skeleton className="w-12 h-12 rounded-xl shrink-0 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                <div className="space-y-1.5 flex-1 min-w-0">
                  <Skeleton className="h-4 w-28 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                  <Skeleton className="h-3 w-36 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-3 w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                <Skeleton className="h-3 w-5/6 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              </div>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: 4 }).map((__, sIdx) => (
                    <Skeleton
                      key={sIdx}
                      className="w-4 h-4 rounded-full bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none"
                    />
                  ))}
                </div>
                <Skeleton className="h-3 w-14 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Preview Sandbox + Bottom Config Row */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-56 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="h-3 w-80 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          </div>
          <Skeleton className="h-8 w-32 rounded-xl bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {Array.from({ length: 3 }).map((_, idx) => (
            <Skeleton
              key={idx}
              className="h-24 w-full rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-800 motion-reduce:animate-none"
            />
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {Array.from({ length: 2 }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3"
          >
            <Skeleton className="h-4 w-48 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="h-3 w-72 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            <Skeleton className="h-10 w-full rounded-xl bg-slate-100 dark:bg-slate-800/70 motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Services & Repair Prices Dashboard — 1:1 Structural Skeleton Loader
 * Matches Header + 5-Card Stats Strip + Breadcrumbs Bar + Filter Bar + Folder Grid/List + Desktop Table / Mobile Cards + Pagination
 */
export function RepairPricesDashboardSkeleton({
  viewMode = 'grid',
  folderCount = 8,
  rows = 6,
}: {
  viewMode?: 'grid' | 'list';
  folderCount?: number;
  rows?: number;
}) {
  return (
    <div
      role="status"
      aria-label="Loading services and repair prices catalog"
      className="space-y-6 max-w-7xl mx-auto pb-24 px-1 sm:px-2 min-w-0"
    >
      <span className="sr-only">Loading services and repair prices catalog...</span>

      {/* 1. TOP HEADER & ACTION BUTTONS */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-5 sm:p-7 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs">
        <div className="space-y-2 min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <Skeleton className="h-7 sm:h-8 w-56 sm:w-72 rounded-xl bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="h-5 w-32 rounded-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          </div>
          <Skeleton className="h-3.5 w-72 sm:w-[440px] max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <Skeleton className="h-10 sm:h-11 w-28 sm:w-36 rounded-2xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-10 sm:h-11 w-28 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 motion-reduce:animate-none" />
          <Skeleton className="h-10 sm:h-11 w-28 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 motion-reduce:animate-none" />
          <Skeleton className="h-10 sm:h-11 w-28 rounded-2xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70 motion-reduce:animate-none" />
          <Skeleton className="h-10 sm:h-11 w-28 rounded-2xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-10 sm:h-11 w-32 rounded-2xl bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
        </div>
      </div>

      {/* 2. 5-CARD STATS STRIP */}
      <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-5 gap-3 min-w-0">
        {Array.from({ length: 5 }).map((_, idx) => (
          <div
            key={idx}
            className={cn(
              'bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs space-y-2',
              idx === 4 && 'min-[380px]:col-span-2 lg:col-span-1'
            )}
          >
            <Skeleton className="h-2.5 w-24 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            <Skeleton className="h-7 sm:h-8 w-14 rounded-lg bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
          </div>
        ))}
      </div>

      {/* 3. BREADCRUMBS & VIEW TOGGLE BAR */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-hidden">
          <Skeleton className="h-8 w-24 rounded-xl bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
          <Skeleton className="h-4 w-4 rounded bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-8 w-24 rounded-xl bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>
        <div className="flex items-center gap-2 self-end md:self-auto">
          <Skeleton className="h-9 w-20 rounded-xl bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>
      </div>

      {/* 4. SEARCH & FILTER TOOLBAR */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col md:flex-row gap-3 items-center justify-between">
        <Skeleton className="h-11 w-full md:w-96 rounded-xl bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-between md:justify-end">
          <Skeleton className="h-10 w-28 rounded-xl bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-10 w-36 rounded-xl bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-10 w-24 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>
      </div>

      {/* 5. FOLDERS EXPLORER SKELETON (GRID OR LIST) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <Skeleton className="h-3 w-28 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-3 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>

        {viewMode === 'list' ? (
          <div className="space-y-2">
            {Array.from({ length: folderCount }).map((_, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Skeleton className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  <Skeleton className="w-9 h-9 rounded-xl bg-slate-200 dark:bg-slate-800 shrink-0 motion-reduce:animate-none" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-32 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-40 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Skeleton className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
                  <Skeleton className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
                  <Skeleton className="h-8 w-16 rounded-xl bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
            {Array.from({ length: folderCount }).map((_, idx) => (
              <div
                key={idx}
                className="p-5 rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between min-h-[140px]"
              >
                <div className="flex items-start justify-between gap-2">
                  <Skeleton className="w-11 h-11 rounded-2xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  <Skeleton className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
                <div className="py-2 space-y-1.5">
                  <Skeleton className="h-4 w-28 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                  <Skeleton className="h-3 w-36 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
                <div className="pt-2 border-t border-slate-100/80 dark:border-slate-800 flex items-center justify-between">
                  <Skeleton className="h-3 w-16 bg-emerald-100 dark:bg-emerald-950/60 motion-reduce:animate-none" />
                  <div className="flex items-center gap-1">
                    <Skeleton className="h-6 w-6 rounded-lg bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
                    <Skeleton className="h-6 w-6 rounded-lg bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 6. SERVICES TABLE (MD+) & MOBILE SERVICE CARDS (< MD) */}
      <div className="space-y-3">
        <div className="flex items-center justify-between px-1">
          <Skeleton className="h-3 w-36 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-3 w-20 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>

        {/* Mobile Cards (< md) */}
        <div className="md:hidden space-y-3">
          {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <Skeleton className="w-4 h-4 rounded mt-0.5 bg-slate-200 dark:bg-slate-800 shrink-0 motion-reduce:animate-none" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-36 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-24 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  </div>
                </div>
                <Skeleton className="h-6 w-16 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 shrink-0 motion-reduce:animate-none" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-48 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                <Skeleton className="h-3 w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-24 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                <div className="flex items-center gap-1.5">
                  <Skeleton className="h-8 w-16 rounded-xl bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
                  <Skeleton className="h-8 w-8 rounded-xl bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table (md+) */}
        <div className="hidden md:block bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
          <div className="bg-slate-50 dark:bg-slate-800/80 px-4 py-3.5 border-b border-slate-200 dark:border-slate-700 grid grid-cols-12 gap-3 items-center">
            <div className="col-span-1 flex justify-center">
              <Skeleton className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
            </div>
            <Skeleton className="col-span-2 h-3 w-28 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="col-span-3 h-3 w-32 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="col-span-2 h-3 w-20 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="col-span-2 h-3 w-24 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="col-span-1 h-3 w-14 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <div className="col-span-1 flex justify-end">
              <Skeleton className="h-3 w-12 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, idx) => (
              <div key={idx} className="px-4 py-4 grid grid-cols-12 gap-3 items-center">
                <div className="col-span-1 flex justify-center">
                  <Skeleton className="w-4 h-4 rounded bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
                <div className="col-span-2 space-y-1.5">
                  <Skeleton className="h-4 w-32 max-w-full bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                  <Skeleton className="h-3 w-16 rounded bg-indigo-100 dark:bg-indigo-950/60 motion-reduce:animate-none" />
                </div>
                <div className="col-span-3 space-y-1.5">
                  <Skeleton className="h-4 w-44 max-w-full bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                  <Skeleton className="h-3 w-52 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
                <div className="col-span-2">
                  <Skeleton className="h-6 w-20 rounded-lg bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
                <div className="col-span-2 space-y-1">
                  <Skeleton className="h-4 w-24 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                  <Skeleton className="h-2.5 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
                <div className="col-span-1">
                  <Skeleton className="h-6 w-16 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 motion-reduce:animate-none" />
                </div>
                <div className="col-span-1 flex justify-end gap-1">
                  <Skeleton className="h-8 w-14 rounded-xl bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
                  <Skeleton className="h-8 w-8 rounded-xl bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
              </div>
            ))}
          </div>

          <div className="p-3 sm:p-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <Skeleton className="h-3.5 w-40 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            <div className="flex items-center gap-2">
              <Skeleton className="h-8 w-20 rounded-xl bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
              <Skeleton className="h-8 w-20 rounded-xl bg-slate-100 dark:bg-slate-800 motion-reduce:animate-none" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * SMS Center — Tab-Specific Layout-Matching Skeletons
 * Mirrors exact column counts, colgroup widths, padding, row cadence, badge pills,
 * exact action button groups, and sidebar-aware mobile/tablet card breakpoints for all 4 tabs.
 */
export type SmsCenterTabVariant = 'REPAIRED' | 'RECEIVED' | 'CONFIRMATION' | 'HISTORY';

export interface SmsCenterTableSkeletonProps {
  variant: SmsCenterTabVariant;
  rows?: number;
  isCollapsed?: boolean;
  isReadOnly?: boolean;
}

export function SmsCenterTableSkeleton({
  variant,
  rows = 6,
  isCollapsed = false,
  isReadOnly = false,
}: SmsCenterTableSkeletonProps) {
  const desktopVisibility = isCollapsed ? 'hidden lg:block' : 'hidden xl:block';
  const mobileCardVisibility = isCollapsed ? 'lg:hidden' : 'xl:hidden';
  const tableMinWidthRelax = isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0';

  const ariaLabelMap: Record<SmsCenterTabVariant, string> = {
    REPAIRED: 'Loading repaired devices notification table',
    RECEIVED: 'Loading received devices notification table',
    CONFIRMATION: 'Loading awaiting confirmation queue',
    HISTORY: 'Loading notification audit history',
  };

  const paginationFooterSkeleton = (padded: boolean) => (
    <div className={padded ? 'p-3 sm:p-4 border-t border-slate-100 dark:border-slate-800' : 'mt-4'}>
      <div className="w-full min-w-0 max-w-full flex flex-col sm:flex-row items-center justify-between gap-2.5 sm:gap-3 px-3 sm:px-4 py-2.5 sm:py-3 bg-white/95 dark:bg-slate-900/95 rounded-xl sm:rounded-2xl border border-slate-200 dark:border-slate-700/80 shadow-xs">
        <Skeleton className="h-3.5 w-48 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        <div className="flex items-center gap-1 sm:gap-1.5">
          <Skeleton className="hidden sm:block h-9 w-9 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-10 sm:h-9 w-24 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-10 sm:h-9 w-9 rounded-xl bg-slate-900/70 dark:bg-cyan-500/40 motion-reduce:animate-none" />
          <Skeleton className="h-10 sm:h-9 w-9 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="h-10 sm:h-9 w-20 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
          <Skeleton className="hidden sm:block h-9 w-9 rounded-xl bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );

  // Repaired & Received share exact 9-column desktop layout & mobile card layout
  if (variant === 'REPAIRED' || variant === 'RECEIVED') {
    const customerWidths = ['w-20', 'w-24', 'w-16', 'w-24', 'w-20', 'w-24'];
    const deviceWidths = ['w-24', 'w-20', 'w-28', 'w-20', 'w-24', 'w-28'];
    const problemWidths = ['w-28', 'w-24', 'w-32', 'w-20', 'w-28', 'w-24'];
    const isRepaired = variant === 'REPAIRED';

    return (
      <div role="status" aria-label={ariaLabelMap[variant]} className="w-full min-w-0">
        <span className="sr-only">{ariaLabelMap[variant]}...</span>

        {/* Mobile & Compact Tablet Card Skeletons */}
        <div className={cn(mobileCardVisibility, 'p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0')}>
          {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-3 min-w-0"
            >
              <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-slate-200/70 dark:border-slate-800">
                <div className="space-y-1.5 min-w-0">
                  <Skeleton className="h-4 w-28 bg-cyan-200/70 dark:bg-cyan-900/50 motion-reduce:animate-none" />
                  <Skeleton className="h-3 w-24 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Skeleton className="h-5 w-16 rounded-md bg-emerald-100 dark:bg-emerald-950/60 motion-reduce:animate-none" />
                  <Skeleton className="h-5 w-20 rounded-md bg-amber-100 dark:bg-amber-950/60 motion-reduce:animate-none" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="space-y-1">
                  <Skeleton className="h-2.5 w-14 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  <Skeleton className="h-3.5 w-28 max-w-full bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                  <Skeleton className="h-3 w-24 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
                <div className="space-y-1">
                  <Skeleton className="h-2.5 w-12 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  <Skeleton className="h-3.5 w-28 max-w-full bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                  <Skeleton className="h-3 w-20 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
              </div>

              <div className="space-y-1">
                <Skeleton className="h-2.5 w-20 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                <Skeleton className="h-3.5 w-4/5 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              </div>

              <div className="pt-2.5 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2">
                {isReadOnly ? (
                  <Skeleton className="h-6 w-20 rounded-md bg-slate-200 dark:bg-slate-800 mr-auto motion-reduce:animate-none" />
                ) : (
                  <>
                    <Skeleton className="h-9 flex-1 min-w-[104px] rounded-lg bg-cyan-600/70 dark:bg-cyan-700/60 motion-reduce:animate-none" />
                    <Skeleton className="h-9 flex-1 min-w-[104px] rounded-lg bg-emerald-100 dark:bg-emerald-950/60 motion-reduce:animate-none" />
                  </>
                )}
                <Skeleton className="h-9 w-9 shrink-0 rounded-lg bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Fixed 9-Column Table Skeleton matching real table colgroup & cells */}
        <div className={cn(desktopVisibility, 'mts-table-scroll w-full min-w-0')}>
          <table className={cn('w-full table-fixed text-left text-xs border-collapse', tableMinWidthRelax)}>
            <colgroup>
              <col className="w-[106px] xl:w-[114px] 2xl:w-[130px]" />
              <col />
              <col className="w-[120px] xl:w-[126px] 2xl:w-[136px]" />
              <col />
              <col />
              <col className="w-[92px] xl:w-[102px] 2xl:w-[124px]" />
              <col className="w-[88px] xl:w-[96px] 2xl:w-[116px]" />
              <col className="w-[88px] xl:w-[94px] 2xl:w-[104px]" />
              <col className={isReadOnly ? 'w-[122px]' : 'w-[224px] xl:w-[228px] 2xl:w-[240px]'} />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60">
                <th className="py-3 px-1.5 2xl:px-2 overflow-hidden"><Skeleton className="h-3 w-14 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-3 px-2 overflow-hidden"><Skeleton className="h-3 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-3 px-2 overflow-hidden"><Skeleton className="h-3 w-12 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-3 px-2 overflow-hidden"><Skeleton className="h-3 w-20 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-3 px-2 overflow-hidden"><Skeleton className="h-3 w-24 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-3 px-1.5 2xl:px-2 overflow-hidden"><Skeleton className="h-3 w-12 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-3 px-1.5 2xl:px-2 overflow-hidden"><Skeleton className="h-3 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-3 px-1.5 2xl:px-2 overflow-hidden"><Skeleton className="h-3 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-3 px-1.5 2xl:px-2 text-right overflow-hidden"><Skeleton className="h-3 w-12 ml-auto bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {Array.from({ length: rows }).map((_, rowIdx) => (
                <tr key={rowIdx}>
                  {/* Repair # */}
                  <td className="py-3 px-1.5 2xl:px-2 overflow-hidden min-w-0 align-middle">
                    <Skeleton className="h-3.5 w-[88px] max-w-full bg-cyan-200/70 dark:bg-cyan-900/50 motion-reduce:animate-none" />
                  </td>
                  {/* Customer */}
                  <td className="py-3 px-2 overflow-hidden min-w-0 align-middle">
                    <Skeleton className={cn('h-3.5 max-w-full bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none', customerWidths[rowIdx % customerWidths.length])} />
                  </td>
                  {/* Phone */}
                  <td className="py-3 px-2 overflow-hidden min-w-0 align-middle">
                    <Skeleton className="h-3.5 w-[98px] max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  </td>
                  {/* Device Model */}
                  <td className="py-3 px-2 overflow-hidden min-w-0 align-middle">
                    <Skeleton className={cn('h-3.5 max-w-full bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none', deviceWidths[rowIdx % deviceWidths.length])} />
                  </td>
                  {/* Repair / Reported Problem */}
                  <td className="py-3 px-2 overflow-hidden min-w-0 align-middle">
                    <Skeleton className={cn('h-3.5 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none', problemWidths[rowIdx % problemWidths.length])} />
                  </td>
                  {/* Status badge */}
                  <td className="py-3 px-1.5 2xl:px-2 overflow-hidden min-w-0 align-middle">
                    <Skeleton
                      className={cn(
                        'h-5 w-[72px] max-w-full rounded-md motion-reduce:animate-none',
                        isRepaired ? 'bg-emerald-100 dark:bg-emerald-950/60' : 'bg-slate-200 dark:bg-slate-800'
                      )}
                    />
                  </td>
                  {/* Completed / Received (NPT) */}
                  <td className="py-3 px-1.5 2xl:px-2 overflow-hidden min-w-0 align-middle">
                    <Skeleton className="h-3.5 w-[66px] max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  </td>
                  {/* SMS Status badge */}
                  <td className="py-3 px-1.5 2xl:px-2 overflow-hidden min-w-0 align-middle">
                    <Skeleton
                      className={cn(
                        'h-5 w-[74px] max-w-full rounded-md motion-reduce:animate-none',
                        rowIdx % 2 === 0
                          ? 'bg-emerald-100 dark:bg-emerald-950/60'
                          : 'bg-amber-100 dark:bg-amber-950/60'
                      )}
                    />
                  </td>
                  {/* Actions: Send SMS + WhatsApp + View (or Audit Only + View) */}
                  <td className="py-3 px-1.5 2xl:px-2 text-right overflow-hidden align-middle">
                    <div className="inline-flex items-center justify-end gap-1 2xl:gap-1.5 max-w-full">
                      {isReadOnly ? (
                        <Skeleton className="h-5 w-[70px] rounded-md bg-slate-200 dark:bg-slate-800 shrink-0 motion-reduce:animate-none" />
                      ) : (
                        <>
                          <Skeleton className="h-7 w-[82px] rounded-md bg-cyan-600/70 dark:bg-cyan-700/60 shrink-0 motion-reduce:animate-none" />
                          <Skeleton className="h-7 w-[88px] rounded-md bg-emerald-100 dark:bg-emerald-950/60 shrink-0 motion-reduce:animate-none" />
                        </>
                      )}
                      <Skeleton className="h-7 w-7 rounded-md bg-slate-200 dark:bg-slate-800 shrink-0 motion-reduce:animate-none" />
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {paginationFooterSkeleton(true)}
      </div>
    );
  }

  // Tab 3: Awaiting Confirmation Queue (7 columns + YES/NO/Cancel controls)
  if (variant === 'CONFIRMATION') {
    const previewWidths = ['w-44', 'w-36', 'w-48', 'w-40'];
    return (
      <div role="status" aria-label={ariaLabelMap[variant]} className="w-full min-w-0">
        <span className="sr-only">{ariaLabelMap[variant]}...</span>

        {/* Mobile & Compact Tablet Cards */}
        <div className={cn(mobileCardVisibility, 'grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0')}>
          {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-2xl border border-amber-200/70 dark:border-amber-900/40 bg-amber-50/30 dark:bg-slate-950/50 p-3.5 space-y-3 min-w-0"
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-800">
                <Skeleton className="h-4 w-28 bg-cyan-200/70 dark:bg-cyan-900/50 motion-reduce:animate-none" />
                <Skeleton className="h-5 w-24 rounded-md bg-cyan-100 dark:bg-cyan-950/60 motion-reduce:animate-none" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="space-y-1">
                  <Skeleton className="h-3.5 w-28 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                  <Skeleton className="h-3 w-24 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
                <div className="text-right space-y-1">
                  <Skeleton className="h-3 w-20 ml-auto bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  <Skeleton className="h-3 w-14 ml-auto bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </div>
              </div>
              <Skeleton className="h-10 w-full rounded-lg bg-slate-200/80 dark:bg-slate-800/80 motion-reduce:animate-none" />
              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-end gap-1.5">
                {isReadOnly ? (
                  <Skeleton className="h-6 w-40 rounded-md bg-amber-100 dark:bg-amber-950/60 mr-auto motion-reduce:animate-none" />
                ) : (
                  <>
                    <Skeleton className="h-9 flex-1 min-w-[100px] rounded-lg bg-emerald-600/70 dark:bg-emerald-700/60 motion-reduce:animate-none" />
                    <Skeleton className="h-9 flex-1 min-w-[104px] rounded-lg bg-rose-100 dark:bg-rose-950/60 motion-reduce:animate-none" />
                    <Skeleton className="h-9 w-16 rounded-lg bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  </>
                )}
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Fixed 7-Column Table Skeleton */}
        <div className={cn(desktopVisibility, 'mts-table-scroll w-full min-w-0')}>
          <table className={cn('w-full table-fixed text-left text-xs border-collapse', tableMinWidthRelax)}>
            <colgroup>
              <col className="w-[108px] xl:w-[118px]" />
              <col className="w-[15%]" />
              <col className="w-[116px] xl:w-[126px]" />
              <col />
              <col className="w-[12%]" />
              <col className="w-[84px] xl:w-[92px]" />
              <col className={isReadOnly ? 'w-[176px]' : 'w-[258px] xl:w-[270px]'} />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800">
                <th className="py-2.5 px-2 overflow-hidden"><Skeleton className="h-3 w-14 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-2.5 px-2 overflow-hidden"><Skeleton className="h-3 w-28 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-2.5 px-2 overflow-hidden"><Skeleton className="h-3 w-14 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-2.5 px-2 overflow-hidden"><Skeleton className="h-3 w-24 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-2.5 px-2 overflow-hidden"><Skeleton className="h-3 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-2.5 px-2 overflow-hidden"><Skeleton className="h-3 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
                <th className="py-2.5 px-2 text-right overflow-hidden"><Skeleton className="h-3 w-24 ml-auto bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {Array.from({ length: rows }).map((_, rowIdx) => (
                <tr key={rowIdx}>
                  <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                    <Skeleton className="h-3.5 w-[88px] max-w-full bg-cyan-200/70 dark:bg-cyan-900/50 motion-reduce:animate-none" />
                  </td>
                  <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle space-y-1">
                    <Skeleton className="h-3.5 w-24 max-w-full bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                    <Skeleton className="h-3 w-20 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  </td>
                  <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                    <Skeleton className="h-5 w-24 max-w-full rounded-md bg-cyan-100 dark:bg-cyan-950/60 motion-reduce:animate-none" />
                  </td>
                  <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                    <Skeleton className={cn('h-3.5 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none', previewWidths[rowIdx % previewWidths.length])} />
                  </td>
                  <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                    <Skeleton className="h-3.5 w-20 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  </td>
                  <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                    <Skeleton className="h-3.5 w-14 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  </td>
                  <td className="py-2.5 px-2 text-right overflow-hidden align-middle">
                    {isReadOnly ? (
                      <Skeleton className="h-5 w-36 ml-auto rounded-md bg-amber-100 dark:bg-amber-950/60 motion-reduce:animate-none" />
                    ) : (
                      <div className="inline-flex items-center justify-end gap-1 max-w-full">
                        <Skeleton className="h-7 w-[88px] rounded-md bg-emerald-600/70 dark:bg-emerald-700/60 shrink-0 motion-reduce:animate-none" />
                        <Skeleton className="h-7 w-[94px] rounded-md bg-rose-100 dark:bg-rose-950/60 shrink-0 motion-reduce:animate-none" />
                        <Skeleton className="h-7 w-12 rounded-md bg-slate-200 dark:bg-slate-800 shrink-0 motion-reduce:animate-none" />
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {paginationFooterSkeleton(false)}
      </div>
    );
  }

  // Tab 4: Notification Audit History (8 columns)
  const historyMsgWidths = ['w-44', 'w-36', 'w-48', 'w-32', 'w-40', 'w-36'];
  return (
    <div role="status" aria-label={ariaLabelMap.HISTORY} className="w-full min-w-0">
      <span className="sr-only">{ariaLabelMap.HISTORY}...</span>

      {/* Mobile & Compact Tablet Cards */}
      <div className={cn(mobileCardVisibility, 'grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0')}>
        {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-2.5 min-w-0"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200/70 dark:border-slate-800">
              <Skeleton className="h-4 w-28 bg-cyan-200/70 dark:bg-cyan-900/50 motion-reduce:animate-none" />
              <div className="flex items-center gap-1.5 shrink-0">
                <Skeleton className="h-5 w-16 rounded-md bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                <Skeleton className="h-5 w-24 rounded-md bg-emerald-100 dark:bg-emerald-950/60 motion-reduce:animate-none" />
              </div>
            </div>
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-3.5 w-28 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
              <Skeleton className="h-3 w-24 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            </div>
            <Skeleton className="h-9 w-full rounded-lg bg-slate-200/80 dark:bg-slate-800/80 motion-reduce:animate-none" />
            <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-200/70 dark:border-slate-800">
              <Skeleton className="h-3 w-28 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
              <Skeleton className="h-3 w-24 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Fixed 8-Column Table Skeleton */}
      <div className={cn(desktopVisibility, 'mts-table-scroll w-full min-w-0')}>
        <table className={cn('w-full table-fixed text-left text-xs border-collapse', tableMinWidthRelax)}>
          <colgroup>
            <col className="w-[106px] xl:w-[116px]" />
            <col className="w-[12%]" />
            <col className="w-[118px] xl:w-[126px]" />
            <col className="w-[92px] xl:w-[102px]" />
            <col className="w-[132px] xl:w-[146px]" />
            <col className="w-[13%]" />
            <col />
            <col className="w-[116px] xl:w-[128px]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800">
              <th className="py-2.5 px-2 overflow-hidden"><Skeleton className="h-3 w-14 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              <th className="py-2.5 px-2 overflow-hidden"><Skeleton className="h-3 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              <th className="py-2.5 px-2 overflow-hidden"><Skeleton className="h-3 w-12 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              <th className="py-2.5 px-1.5 overflow-hidden"><Skeleton className="h-3 w-14 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              <th className="py-2.5 px-1.5 overflow-hidden"><Skeleton className="h-3 w-12 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              <th className="py-2.5 px-2 overflow-hidden"><Skeleton className="h-3 w-20 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              <th className="py-2.5 px-2 overflow-hidden"><Skeleton className="h-3 w-24 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              <th className="py-2.5 px-2 text-right overflow-hidden"><Skeleton className="h-3 w-16 ml-auto bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                  <Skeleton className="h-3.5 w-[84px] max-w-full bg-cyan-200/70 dark:bg-cyan-900/50 motion-reduce:animate-none" />
                </td>
                <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                  <Skeleton className="h-3.5 w-24 max-w-full bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                </td>
                <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                  <Skeleton className="h-3.5 w-[96px] max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </td>
                <td className="py-2.5 px-1.5 overflow-hidden min-w-0 align-middle">
                  <Skeleton className="h-5 w-[76px] max-w-full rounded-md bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </td>
                <td className="py-2.5 px-1.5 overflow-hidden min-w-0 align-middle">
                  <Skeleton
                    className={cn(
                      'h-5 w-[108px] max-w-full rounded-md motion-reduce:animate-none',
                      rowIdx % 4 === 2
                        ? 'bg-rose-100 dark:bg-rose-950/60'
                        : 'bg-emerald-100 dark:bg-emerald-950/60'
                    )}
                  />
                </td>
                <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                  <Skeleton className="h-3.5 w-24 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </td>
                <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                  <Skeleton className={cn('h-3.5 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none', historyMsgWidths[rowIdx % historyMsgWidths.length])} />
                </td>
                <td className="py-2.5 px-2 text-right overflow-hidden min-w-0 align-middle">
                  <Skeleton className="h-3.5 w-24 ml-auto max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {paginationFooterSkeleton(false)}
    </div>
  );
}

/**
 * SMS Center Metric Modal — 7-Column Responsive Skeleton (Cards on mobile, 7-col fixed table on md+)
 */
export function SmsMetricModalSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading notification metric records" className="w-full min-w-0">
      <span className="sr-only">Loading notification metric records...</span>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-2.5">
        {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-4 w-24 bg-cyan-200/70 dark:bg-cyan-900/50 motion-reduce:animate-none" />
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-5 w-14 rounded-md bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                <Skeleton className="h-5 w-20 rounded-md bg-emerald-100 dark:bg-emerald-950/60 motion-reduce:animate-none" />
              </div>
            </div>
            <Skeleton className="h-3.5 w-32 bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
            <Skeleton className="h-8 w-full rounded-lg bg-slate-200/80 dark:bg-slate-800/80 motion-reduce:animate-none" />
          </div>
        ))}
      </div>

      {/* Desktop 7-Column Fixed Table (md+) */}
      <div className="hidden md:block rounded-lg border border-slate-200 dark:border-slate-800 overflow-hidden">
        <table className="w-full table-fixed text-left text-xs border-collapse">
          <colgroup>
            <col className="w-[106px]" />
            <col className="w-[17%]" />
            <col className="w-[82px]" />
            <col className="w-[120px]" />
            <col className="w-[14%]" />
            <col />
            <col className="w-[116px]" />
          </colgroup>
          <thead className="bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-2 px-2.5"><Skeleton className="h-3 w-14 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              <th className="py-2 px-2.5"><Skeleton className="h-3 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              <th className="py-2 px-2"><Skeleton className="h-3 w-12 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              <th className="py-2 px-2"><Skeleton className="h-3 w-12 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              <th className="py-2 px-2"><Skeleton className="h-3 w-12 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              <th className="py-2 px-2"><Skeleton className="h-3 w-16 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
              <th className="py-2 px-2.5 text-right"><Skeleton className="h-3 w-16 ml-auto bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="py-2.5 px-2.5"><Skeleton className="h-3.5 w-20 bg-cyan-200/70 dark:bg-cyan-900/50 motion-reduce:animate-none" /></td>
                <td className="py-2.5 px-2.5 space-y-1">
                  <Skeleton className="h-3.5 w-24 max-w-full bg-slate-300 dark:bg-slate-700 motion-reduce:animate-none" />
                  <Skeleton className="h-3 w-20 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </td>
                <td className="py-2 px-2"><Skeleton className="h-5 w-14 rounded-md bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></td>
                <td className="py-2 px-2"><Skeleton className="h-5 w-24 rounded-md bg-emerald-100 dark:bg-emerald-950/60 motion-reduce:animate-none" /></td>
                <td className="py-2 px-2 space-y-1">
                  <Skeleton className="h-3.5 w-20 max-w-full bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                  <Skeleton className="h-2.5 w-14 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                </td>
                <td className="py-2 px-2"><Skeleton className="h-3.5 w-4/5 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></td>
                <td className="py-2.5 px-2.5 text-right"><Skeleton className="h-3.5 w-24 ml-auto bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Customer Hub — 1:1 Structural Dual-Theme Skeleton
 * Mirrors exact Desktop 10-column table (>=1280px), Tablet 7-column compact table (768-1279px),
 * Mobile/Card grid view, and Pagination footer of CustomerHub.tsx.
 */
export interface CustomerHubRecordsSkeletonProps {
  rows?: number;
  viewMode?: 'table' | 'cards';
  isCollapsed?: boolean;
}

export function CustomerHubRecordsSkeleton({
  rows = 7,
  viewMode = 'table',
  isCollapsed = false,
}: CustomerHubRecordsSkeletonProps) {
  const nameWidths = ['w-24', 'w-28', 'w-20', 'w-32', 'w-24', 'w-28', 'w-20'];
  const emailWidths = ['w-28', 'w-24', 'w-32', 'w-20', 'w-28', 'w-24', 'w-28'];
  const locationWidths = ['w-20', 'w-16', 'w-24', 'w-20', 'w-16', 'w-24', 'w-20'];

  const cardsSkeletonGrid = (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 min-w-0">
      {Array.from({ length: Math.min(rows, 6) }).map((_, idx) => (
        <div
          key={idx}
          className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col justify-between space-y-3.5 min-w-0 overflow-hidden"
        >
          <div className="space-y-3 min-w-0">
            {/* Identity Header */}
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <Skeleton className="w-4 h-4 rounded shrink-0" />
                <Skeleton className="w-9 h-9 rounded-full shrink-0" />
                <div className="space-y-1.5 min-w-0 flex-1">
                  <Skeleton className="h-3 w-20 max-w-full" />
                  <Skeleton className={cn('h-4 max-w-full', nameWidths[idx % nameWidths.length])} />
                </div>
              </div>
              <Skeleton className="h-5 w-20 rounded-full shrink-0" />
            </div>

            {/* Contact, Location, Reg & Last Activity */}
            <div className="space-y-2 pt-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Skeleton className="w-3.5 h-3.5 rounded shrink-0" />
                  <Skeleton className="h-3.5 w-24" />
                </div>
                <Skeleton className="w-6 h-6 rounded shrink-0" />
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <Skeleton className="w-3.5 h-3.5 rounded shrink-0" />
                <Skeleton className="h-3.5 w-40 max-w-full" />
              </div>
              <div className="flex items-center justify-between gap-2 pt-0.5">
                <div className="flex items-center gap-2 min-w-0">
                  <Skeleton className="w-3.5 h-3.5 rounded shrink-0" />
                  <Skeleton className="h-3 w-24" />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <Skeleton className="w-3 h-3 rounded-full shrink-0" />
                  <Skeleton className="h-3 w-20" />
                </div>
              </div>

              {/* Notification Badges */}
              <div className="pt-1.5 flex items-center gap-1.5 flex-wrap">
                <Skeleton className="h-5 w-24 rounded-md" />
                <Skeleton className="h-5 w-28 rounded-md" />
              </div>
            </div>
          </div>

          {/* Card Footer Actions */}
          <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
            <Skeleton className="h-9 flex-1 rounded-xl" />
            <Skeleton className="h-9 w-9 rounded-xl shrink-0" />
            <Skeleton className="h-9 w-9 rounded-xl shrink-0" />
          </div>
        </div>
      ))}
    </div>
  );

  return (
    <div
      role="status"
      aria-label="Loading customer records"
      data-testid="customer-hub-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      className="space-y-4 w-full max-w-full min-w-0"
    >
      <span className="sr-only">Loading customer records...</span>

      {viewMode === 'cards' ? (
        cardsSkeletonGrid
      ) : (
        <>
          {/* Mobile (< 768px): Stacked Customer Card Skeletons (matches mobile auto-cards) */}
          <div className="md:hidden">
            {cardsSkeletonGrid}
          </div>

          {/* Tablet (768px–1279px): Compact 7-Column Responsive Table Skeleton */}
          <div className="hidden md:block xl:hidden bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden min-w-0 w-full">
            <div className="mts-table-scroll">
              <table className="w-full table-fixed text-left border-collapse">
                <colgroup>
                  <col className="w-[5%]" />
                  <col className="w-[22.5%]" />
                  <col className="w-[19.5%]" />
                  <col className="w-[10%]" />
                  <col className="w-[16%]" />
                  <col className="w-[12%]" />
                  <col className="w-[15%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
                    <th className="py-3 px-2 text-center"><Skeleton className="h-4 w-4 rounded mx-auto" /></th>
                    <th className="py-3 px-2.5"><Skeleton className="h-3 w-20" /></th>
                    <th className="py-3 px-2.5"><Skeleton className="h-3 w-24" /></th>
                    <th className="py-3 px-1.5 text-center"><Skeleton className="h-3 w-12 mx-auto" /></th>
                    <th className="py-3 px-2"><Skeleton className="h-3 w-20" /></th>
                    <th className="py-3 px-2"><Skeleton className="h-3 w-20" /></th>
                    <th className="py-3 px-2 text-right"><Skeleton className="h-3 w-14 ml-auto" /></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {Array.from({ length: rows }).map((_, rowIdx) => (
                    <tr key={rowIdx}>
                      <td className="py-3.5 px-2 text-center"><Skeleton className="h-4 w-4 rounded mx-auto" /></td>
                      <td className="py-3.5 px-2.5 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <Skeleton className="w-7 h-7 rounded-full shrink-0" />
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <Skeleton className={cn('h-3.5 max-w-full', nameWidths[rowIdx % nameWidths.length])} />
                            <Skeleton className="h-2.5 w-20 max-w-full" />
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-2.5 min-w-0 space-y-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Skeleton className="h-3.5 w-20 max-w-full" />
                          <Skeleton className="h-4 w-4 rounded shrink-0" />
                        </div>
                        <Skeleton className={cn('h-2.5 max-w-full', locationWidths[rowIdx % locationWidths.length])} />
                      </td>
                      <td className="py-3.5 px-1.5 text-center">
                        <Skeleton className="h-5 w-14 rounded-full mx-auto max-w-full" />
                      </td>
                      <td className="py-3.5 px-2 min-w-0">
                        <div className="flex flex-col items-start gap-1">
                          <Skeleton className="h-4 w-20 max-w-full rounded-md" />
                          <Skeleton className="h-4 w-24 max-w-full rounded-md" />
                        </div>
                      </td>
                      <td className="py-3.5 px-2 min-w-0 space-y-1.5">
                        <Skeleton className="h-3 w-16 max-w-full" />
                        <Skeleton className="h-2.5 w-20 max-w-full" />
                      </td>
                      <td className="py-3.5 px-2 text-right">
                        <div className="flex items-center justify-end gap-0.5">
                          <Skeleton className="h-7 w-7 rounded-lg shrink-0" />
                          <Skeleton className="h-7 w-7 rounded-lg shrink-0" />
                          <Skeleton className="h-7 w-7 rounded-lg shrink-0" />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Desktop & Laptop (>= 1280px): Full 10-Column Fixed Table Skeleton */}
          <div className="hidden xl:block bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden min-w-0 w-full">
            <div className="mts-table-scroll">
              <table className="w-full table-fixed text-left border-collapse">
                <colgroup>
                  <col className="w-[3.5%]" />
                  <col className="w-[9.5%]" />
                  <col className="w-[15.5%]" />
                  <col className="w-[12%]" />
                  <col className="w-[10.5%]" />
                  <col className="w-[8%]" />
                  <col className="w-[13%]" />
                  <col className="w-[8.5%]" />
                  <col className="w-[8.5%]" />
                  <col className="w-[11%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40">
                    <th className="py-3.5 px-1.5 text-center"><Skeleton className="h-4 w-4 rounded mx-auto" /></th>
                    <th className="py-3.5 px-2"><Skeleton className="h-3 w-16 max-w-full" /></th>
                    <th className="py-3.5 px-2"><Skeleton className="h-3 w-24 max-w-full" /></th>
                    <th className="py-3.5 px-2"><Skeleton className="h-3 w-24 max-w-full" /></th>
                    <th className="py-3.5 px-2"><Skeleton className="h-3 w-16 max-w-full" /></th>
                    <th className="py-3.5 px-1.5 text-center"><Skeleton className="h-3 w-12 mx-auto max-w-full" /></th>
                    <th className="py-3.5 px-2"><Skeleton className="h-3 w-20 max-w-full" /></th>
                    <th className="py-3.5 px-2"><Skeleton className="h-3 w-16 max-w-full" /></th>
                    <th className="py-3.5 px-2"><Skeleton className="h-3 w-16 max-w-full" /></th>
                    <th className="py-3.5 px-2 text-right"><Skeleton className="h-3 w-14 ml-auto max-w-full" /></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {Array.from({ length: rows }).map((_, rowIdx) => (
                    <tr key={rowIdx}>
                      <td className="py-3.5 px-1.5 text-center">
                        <Skeleton className="h-4 w-4 rounded mx-auto" />
                      </td>
                      <td className="py-3.5 px-2 min-w-0">
                        <Skeleton className="h-3.5 w-20 max-w-full" />
                      </td>
                      <td className="py-3.5 px-2 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <Skeleton className="w-7 h-7 rounded-full shrink-0" />
                          <div className="space-y-1.5 min-w-0 flex-1">
                            <Skeleton className={cn('h-3.5 max-w-full', nameWidths[rowIdx % nameWidths.length])} />
                            <Skeleton className={cn('h-2.5 max-w-full', emailWidths[rowIdx % emailWidths.length])} />
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-2 min-w-0">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Skeleton className="h-3.5 w-20 max-w-full" />
                          <Skeleton className="h-4 w-4 rounded shrink-0" />
                        </div>
                      </td>
                      <td className="py-3.5 px-2 min-w-0 space-y-1.5">
                        <Skeleton className={cn('h-3.5 max-w-full', locationWidths[rowIdx % locationWidths.length])} />
                        <Skeleton className="h-2.5 w-16 max-w-full" />
                      </td>
                      <td className="py-3.5 px-1.5 text-center">
                        <Skeleton className="h-5 w-14 rounded-full mx-auto max-w-full" />
                      </td>
                      <td className="py-3.5 px-2 min-w-0">
                        <div className="flex flex-col items-start gap-1">
                          <Skeleton className="h-5 w-20 max-w-full rounded-md" />
                          <Skeleton className="h-5 w-24 max-w-full rounded-md" />
                        </div>
                      </td>
                      <td className="py-3.5 px-2 min-w-0">
                        <Skeleton className="h-3.5 w-16 max-w-full" />
                      </td>
                      <td className="py-3.5 px-2 min-w-0">
                        <Skeleton className="h-3.5 w-20 max-w-full" />
                      </td>
                      <td className="py-3.5 px-2 text-right">
                        <div className="flex items-center justify-end gap-0.5 2xl:gap-1">
                          <Skeleton className="h-7 w-7 2xl:h-8 2xl:w-8 rounded-lg shrink-0" />
                          <Skeleton className="h-7 w-7 2xl:h-8 2xl:w-8 rounded-lg shrink-0" />
                          <Skeleton className="h-7 w-7 2xl:h-8 2xl:w-8 rounded-lg shrink-0" />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Matching Pagination Footer Skeleton */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
        <Skeleton className="h-3.5 w-48 max-w-full" />
        <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 sm:gap-3">
          <div className="flex items-center gap-1.5">
            <Skeleton className="h-3 w-14" />
            <Skeleton className="h-8 w-[72px] rounded-lg" />
          </div>
          <div className="flex items-center gap-1">
            <Skeleton className="h-8 w-16 rounded-lg" />
            <Skeleton className="h-4 w-20 mx-1" />
            <Skeleton className="h-8 w-16 rounded-lg" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Revenue Hub — Initial Overview Skeleton (10 KPI Summary Cards [6+4] + Both Charts Rows)
 * Mirrors RevenueSummaryCards and RevenueCharts breakpoints with Dark & Light theme tokens.
 */
export function RevenueOverviewSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading revenue overview"
      data-testid="revenue-overview-skeleton"
      className="space-y-6 sm:space-y-8 min-w-0 w-full"
    >
      <span className="sr-only">Loading revenue overview...</span>

      {/* Row 1: 6 Core KPI Cards Skeleton */}
      <div className="space-y-4 min-w-0">
        <div className="grid gap-3.5 sm:gap-4 grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 min-w-0">
          {Array.from({ length: 6 }).map((_, idx) => (
            <Card
              key={idx}
              className={cn(
                'py-0 gap-0 min-w-0 rounded-2xl border shadow-xs flex flex-col justify-between',
                idx === 0
                  ? 'border-slate-800 dark:border-slate-700/90 bg-slate-900 text-white'
                  : 'mts-surface-card border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900'
              )}
            >
              <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-4 min-w-0">
                <div className="min-w-0 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className={cn('h-3 w-24', idx === 0 ? 'bg-slate-700' : '')} />
                    <Skeleton className={cn('h-5 w-14 rounded-md shrink-0', idx === 0 ? 'bg-slate-700' : '')} />
                  </div>
                  <div className="space-y-1.5">
                    <Skeleton className={cn('h-7 w-28', idx === 0 ? 'bg-slate-700' : '')} />
                    <Skeleton className={cn('h-3 w-36 max-w-full', idx === 0 ? 'bg-slate-800' : '')} />
                  </div>
                </div>
                <div className={cn('pt-3 border-t flex items-center justify-between gap-2', idx === 0 ? 'border-slate-800' : 'border-slate-100 dark:border-slate-800')}>
                  <Skeleton className={cn('h-3 w-20', idx === 0 ? 'bg-slate-800' : '')} />
                  <Skeleton className={cn('h-4 w-14 rounded-md shrink-0', idx === 0 ? 'bg-slate-700' : '')} />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {/* Row 2: 4 Supporting Financial KPI Cards Skeleton */}
        <div className="grid gap-3.5 sm:gap-4 grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 min-w-0">
          {Array.from({ length: 4 }).map((_, idx) => (
            <Card
              key={idx}
              className="mts-surface-card py-0 gap-0 min-w-0 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex flex-col justify-between"
            >
              <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-3.5 min-w-0">
                <div className="min-w-0 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-3 w-28" />
                    <Skeleton className="h-5 w-16 rounded-md shrink-0" />
                  </div>
                  <Skeleton className="h-6 w-28" />
                  <Skeleton className="h-3 w-40 max-w-full" />
                </div>
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-4 w-16 rounded-md shrink-0" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>

      {/* Charts & Breakdown Row 1 */}
      <div className="grid gap-6 lg:grid-cols-12 min-w-0">
        <Card className="mts-surface-card lg:col-span-8 min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
          <div className="p-5 pb-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1.5 min-w-0">
              <Skeleton className="h-4 w-56 max-w-full" />
              <Skeleton className="h-3 w-72 max-w-full" />
            </div>
            <Skeleton className="h-8 w-44 rounded-xl shrink-0" />
          </div>
          <CardContent className="p-5 min-h-[320px] flex items-end gap-2.5 pt-10">
            {[42, 68, 50, 88, 60, 92, 48, 76, 64, 84].map((h, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-2 h-[240px] justify-end">
                <Skeleton className="w-full rounded-t-md" style={{ height: `${h}%` }} />
                <Skeleton className="h-2.5 w-6" />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="mts-surface-card lg:col-span-4 min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
          <div className="p-5 pb-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 space-y-1.5">
            <Skeleton className="h-4 w-44 max-w-full" />
            <Skeleton className="h-3 w-52 max-w-full" />
          </div>
          <CardContent className="p-5 space-y-4">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-3.5 w-16" />
                </div>
                <Skeleton className="h-2 w-full rounded-full" />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Charts & Breakdown Row 2: Brand Share + Technician Performance */}
      <div className="grid gap-6 xl:grid-cols-12 min-w-0">
        <Card className="mts-surface-card xl:col-span-5 min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
          <div className="p-5 pb-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 space-y-1.5">
            <Skeleton className="h-4 w-40 max-w-full" />
            <Skeleton className="h-3 w-52 max-w-full" />
          </div>
          <CardContent className="p-5 grid grid-cols-1 min-[420px]:grid-cols-2 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-3.5 w-16" />
                  <Skeleton className="h-4 w-10 rounded-md" />
                </div>
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-2.5 w-20" />
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="mts-surface-card xl:col-span-7 min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
          <div className="p-5 pb-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 space-y-1.5">
            <Skeleton className="h-4 w-48 max-w-full" />
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
          <div className="p-4 space-y-3 flex-1">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-3 py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Skeleton className="h-7 w-7 rounded-full shrink-0" />
                  <div className="space-y-1 min-w-0">
                    <Skeleton className="h-3.5 w-28" />
                    <Skeleton className="h-2.5 w-20" />
                  </div>
                </div>
                <Skeleton className="h-4 w-20 shrink-0" />
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

/**
 * Revenue Hub — Repair-Level Profitability & Billing Ledger Responsive Skeleton
 * Mirrors the exact 10-column desktop/landscape-tablet fixed table (>= 1024px)
 * and stacked 2-column financial breakdown cards (< 1024px portrait tablet & mobile).
 */
export interface RevenueLedgerTableSkeletonProps {
  rows?: number;
  isCollapsed?: boolean;
  className?: string;
}

export function RevenueLedgerTableSkeleton({
  rows = 8,
  isCollapsed = false,
  className,
}: RevenueLedgerTableSkeletonProps) {
  const customerWidths = ['w-24', 'w-28', 'w-20', 'w-32', 'w-24', 'w-28'];
  const deviceWidths = ['w-28', 'w-24', 'w-32', 'w-20', 'w-28', 'w-24'];
  const edgePad = isCollapsed ? 'px-2 2xl:px-3' : 'px-1.5 2xl:px-2.5';
  const numPad = isCollapsed ? 'px-1.5 2xl:px-2.5' : 'px-1 2xl:px-2';
  const badgePad = isCollapsed ? 'px-1 2xl:px-2' : 'px-0.5 2xl:px-1.5';

  return (
    <div
      role="status"
      aria-label="Loading repair profitability ledger"
      data-testid="revenue-ledger-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      className={cn('min-w-0 w-full', className)}
    >
      <span className="sr-only">Loading repair profitability ledger...</span>

      {/* Tablet & Mobile Stacked Card Skeletons (< xl / 1280px) */}
      <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 min-w-0">
        {Array.from({ length: Math.min(rows, 6) }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3 min-w-0"
          >
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="space-y-1 min-w-0">
                <Skeleton className="h-4 w-28 bg-slate-300 dark:bg-slate-700" />
                <Skeleton className="h-3 w-20" />
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Skeleton className="h-5 w-11 rounded-full" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
            </div>

            <div className="space-y-1.5 min-w-0">
              <Skeleton className={cn('h-4 max-w-full bg-slate-300 dark:bg-slate-700', customerWidths[idx % customerWidths.length])} />
              <Skeleton className={cn('h-3.5 max-w-full', deviceWidths[idx % deviceWidths.length])} />
            </div>

            <div className="grid grid-cols-2 gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-100 dark:border-slate-800">
              {Array.from({ length: 6 }).map((__, cellIdx) => (
                <div key={cellIdx} className={cn('space-y-1', cellIdx % 2 === 1 ? 'text-right' : '')}>
                  <Skeleton className={cn('h-2.5 w-14', cellIdx % 2 === 1 ? 'ml-auto' : '')} />
                  <Skeleton className={cn('h-3.5 w-20', cellIdx % 2 === 1 ? 'ml-auto' : '')} />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2 pt-0.5">
              {idx % 2 === 0 && <Skeleton className="h-8 w-28 rounded-lg" />}
              <Skeleton className="h-8 w-24 rounded-lg" />
            </div>
          </div>
        ))}
      </div>

      {/* Desktop 10-Column Fixed Table Skeleton (>= xl / 1280px) */}
      <div className="hidden xl:block mts-table-scroll min-w-0 w-full">
        <table className="w-full min-w-0 xl:table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[11.5%]" />
            <col className="w-[16%]" />
            <col className="w-[9.5%]" />
            <col className="w-[9.5%]" />
            <col className="w-[9%]" />
            <col className="w-[9%]" />
            <col className="w-[9.5%]" />
            <col className="w-[6.5%]" />
            <col className="w-[9%]" />
            <col className="w-[10.5%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
              <th className={cn(edgePad, 'py-3')}><Skeleton className="h-3 w-16 max-w-full" /></th>
              <th className={cn(edgePad, 'py-3')}><Skeleton className="h-3 w-24 max-w-full" /></th>
              <th className={cn(numPad, 'py-3')}><Skeleton className="h-3 w-14 ml-auto max-w-full" /></th>
              <th className={cn(numPad, 'py-3')}><Skeleton className="h-3 w-14 ml-auto max-w-full" /></th>
              <th className={cn(numPad, 'py-3')}><Skeleton className="h-3 w-14 ml-auto max-w-full" /></th>
              <th className={cn(numPad, 'py-3')}><Skeleton className="h-3 w-14 ml-auto max-w-full" /></th>
              <th className={cn(numPad, 'py-3')}><Skeleton className="h-3 w-14 ml-auto max-w-full" /></th>
              <th className={cn(badgePad, 'py-3')}><Skeleton className="h-3 w-10 mx-auto max-w-full" /></th>
              <th className={cn(badgePad, 'py-3')}><Skeleton className="h-3 w-12 mx-auto max-w-full" /></th>
              <th className={cn(edgePad, 'py-3')}><Skeleton className="h-3 w-12 ml-auto max-w-full" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className={cn(edgePad, 'py-3.5 min-w-0 space-y-1')}>
                  <Skeleton className="h-3.5 w-20 max-w-full bg-slate-300 dark:bg-slate-700" />
                  <Skeleton className="h-2.5 w-14 max-w-full" />
                </td>
                <td className={cn(edgePad, 'py-3.5 min-w-0 space-y-1')}>
                  <Skeleton className={cn('h-3.5 max-w-full bg-slate-300 dark:bg-slate-700', customerWidths[rowIdx % customerWidths.length])} />
                  <Skeleton className={cn('h-3 max-w-full', deviceWidths[rowIdx % deviceWidths.length])} />
                  <Skeleton className="h-2.5 w-16 max-w-full" />
                </td>
                <td className={cn(numPad, 'py-3.5 text-right')}>
                  <Skeleton className="h-3.5 w-14 ml-auto max-w-full" />
                </td>
                <td className={cn(numPad, 'py-3.5 text-right space-y-1')}>
                  <Skeleton className="h-3.5 w-14 ml-auto max-w-full bg-emerald-200/70 dark:bg-emerald-900/50" />
                </td>
                <td className={cn(numPad, 'py-3.5 text-right')}>
                  <Skeleton className="h-3.5 w-12 ml-auto max-w-full" />
                </td>
                <td className={cn(numPad, 'py-3.5 text-right')}>
                  <Skeleton className="h-3.5 w-12 ml-auto max-w-full" />
                </td>
                <td className={cn(numPad, 'py-3.5 text-right')}>
                  <Skeleton className="h-3.5 w-14 ml-auto max-w-full bg-emerald-200/70 dark:bg-emerald-900/50" />
                </td>
                <td className={cn(badgePad, 'py-3.5 text-center')}>
                  <Skeleton className="h-5 w-10 rounded-full mx-auto max-w-full" />
                </td>
                <td className={cn(badgePad, 'py-3.5 text-center')}>
                  <Skeleton className="h-5 w-14 rounded-full mx-auto max-w-full" />
                </td>
                <td className={cn(numPad, 'py-3.5 text-right')}>
                  <div className="flex items-center justify-end gap-1">
                    {rowIdx % 2 === 0 && (
                      <Skeleton className="h-7 w-11 rounded-lg shrink-0" />
                    )}
                    <Skeleton className="h-7 w-7 rounded-lg shrink-0" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Matching Slice Summary & Pagination Footer Skeleton */}
      <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 flex flex-wrap items-center justify-between gap-2">
        <Skeleton className="h-3.5 w-36 max-w-full" />
        <div className="flex flex-wrap items-center gap-3">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-3.5 w-20" />
        </div>
      </div>
      <div className="p-3.5 sm:p-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3">
        <Skeleton className="h-3.5 w-44 max-w-full" />
        <div className="flex items-center gap-1.5">
          <Skeleton className="h-8 w-16 rounded-lg" />
          <Skeleton className="h-8 w-8 rounded-lg" />
          <Skeleton className="h-8 w-8 rounded-lg" />
          <Skeleton className="h-8 w-16 rounded-lg" />
        </div>
      </div>
    </div>
  );
}

/**
 * Revenue Hub — Unit Economics Manager & Interactive Calculator Skeleton
 */
export function UnitEconomicsSectionSkeleton({
  isCollapsed = false,
  className,
}: {
  isCollapsed?: boolean;
  className?: string;
}) {
  const pad = isCollapsed ? 'px-3.5' : 'px-3';

  return (
    <div
      role="status"
      aria-label="Loading unit economics workspace"
      data-testid="unit-economics-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      className={cn('space-y-6 min-w-0 w-full', className)}
    >
      <span className="sr-only">Loading unit economics records and interactive calculator...</span>

      {/* Top Card: Product/Service Unit Economics List */}
      <Card className="mts-surface-card py-0 gap-0 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <Skeleton className="h-4 w-56 max-w-full" />
            <Skeleton className="h-3 w-72 max-w-full" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-9 w-36 rounded-xl" />
            <Skeleton className="h-9 w-28 rounded-xl" />
            <Skeleton className="h-9 w-36 rounded-xl" />
          </div>
        </div>

        {/* Mobile & Tablet Cards (< xl) */}
        <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <Skeleton className="h-5 w-16 rounded-md" />
              </div>
              <div className="grid grid-cols-2 gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                {Array.from({ length: 4 }).map((__, j) => (
                  <div key={j} className="space-y-1">
                    <Skeleton className="h-2.5 w-14" />
                    <Skeleton className="h-3.5 w-20" />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Desktop 9-Column Table (>= xl) */}
        <div className="hidden xl:block mts-table-scroll">
          <table className="w-full xl:table-fixed text-left border-collapse">
            <colgroup>
              <col className="w-[21%]" />
              <col className="w-[10.5%]" />
              <col className="w-[10.5%]" />
              <col className="w-[10.5%]" />
              <col className="w-[9%]" />
              <col className="w-[9%]" />
              <col className="w-[9%]" />
              <col className="w-[12%]" />
              <col className="w-[8.5%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
                {['w-28', 'w-16', 'w-16', 'w-16', 'w-16', 'w-12', 'w-20', 'w-20', 'w-14'].map((w, i) => (
                  <th key={i} className={cn(pad, 'py-3')}>
                    <Skeleton className={cn('h-3', w)} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {Array.from({ length: 4 }).map((_, r) => (
                <tr key={r}>
                  <td className={cn(pad, 'py-3 space-y-1')}>
                    <Skeleton className="h-3.5 w-32" />
                    <Skeleton className="h-2.5 w-20" />
                  </td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-5 w-16 rounded-md" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-5 w-16 rounded-md" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-16 ml-auto" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-16 ml-auto" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-10 ml-auto" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-20 ml-auto" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-20 ml-auto" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-7 w-14 ml-auto rounded-lg" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Bottom Interactive Unit Economics Calculator Skeleton */}
      <UnitEconomicsCalculatorSkeleton />
    </div>
  );
}

export function UnitEconomicsCalculatorSkeleton({ className }: { className?: string }) {
  return (
    <Card
      role="status"
      aria-label="Loading unit economics calculator"
      data-testid="unit-economics-calculator-skeleton"
      className={cn(
        'mts-surface-card py-0 gap-0 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs',
        className
      )}
    >
      <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-56 max-w-full" />
          <Skeleton className="h-3 w-72 max-w-full" />
        </div>
        <Skeleton className="h-9 w-36 rounded-xl shrink-0" />
      </div>
      <CardContent className="p-4 sm:p-5 grid grid-cols-1 xl:grid-cols-12 gap-5 min-w-0">
        {/* Left Inputs Column */}
        <div className="xl:col-span-6 space-y-4 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Skeleton className="h-3 w-28" />
              <Skeleton className="h-9 w-full rounded-xl" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-9 w-full rounded-xl" />
            </div>
          </div>
          <Skeleton className="h-10 w-full rounded-xl" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Skeleton className="h-14 w-full rounded-xl" />
            <Skeleton className="h-14 w-full rounded-xl" />
          </div>
          <Skeleton className="h-24 w-full rounded-xl" />
        </div>
        {/* Right Computed Output Tiles */}
        <div className="xl:col-span-6 space-y-4 min-w-0">
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 gap-2.5">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-1.5">
                <Skeleton className="h-2.5 w-20" />
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
          </div>
          <Skeleton className="h-16 w-full rounded-xl" />
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Revenue Hub — Fixed Overhead Management & Allocation Inspector Skeleton
 */
export function FixedOverheadSectionSkeleton({
  isCollapsed = false,
  className,
}: {
  isCollapsed?: boolean;
  className?: string;
}) {
  const pad = isCollapsed ? 'px-3.5' : 'px-3';

  return (
    <div
      role="status"
      aria-label="Loading fixed overhead workspace"
      data-testid="fixed-overhead-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      className={cn('space-y-6 min-w-0 w-full', className)}
    >
      <span className="sr-only">Loading fixed overhead expenses and allocation inspector...</span>

      <Card className="mts-surface-card py-0 gap-0 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-56 max-w-full" />
            <Skeleton className="h-3 w-72 max-w-full" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-9 w-36 rounded-xl" />
            <Skeleton className="h-9 w-36 rounded-xl" />
          </div>
        </div>

        {/* 5-Tile Summary Strip */}
        <div className="p-4 sm:p-5 grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-5 gap-3 border-b border-slate-100 dark:border-slate-800">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-1.5">
              <Skeleton className="h-2.5 w-24" />
              <Skeleton className="h-5 w-28" />
            </div>
          ))}
        </div>

        {/* Mobile & Tablet Cards (< xl) */}
        <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-20" />
                </div>
                <Skeleton className="h-5 w-16 rounded-md" />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <Skeleton className="h-8 w-full rounded-lg" />
                <Skeleton className="h-8 w-full rounded-lg" />
              </div>
            </div>
          ))}
        </div>

        {/* Desktop Table (>= xl) */}
        <div className="hidden xl:block mts-table-scroll">
          <table className="w-full xl:table-fixed text-left border-collapse">
            <colgroup>
              <col className="w-[23%]" />
              <col className="w-[9.5%]" />
              <col className="w-[9.5%]" />
              <col className="w-[12.5%]" />
              <col className="w-[12.5%]" />
              <col className="w-[11%]" />
              <col className="w-[10%]" />
              <col className="w-[12%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
                {['w-28', 'w-20', 'w-16', 'w-16', 'w-16', 'w-20', 'w-16', 'w-16'].map((w, i) => (
                  <th key={i} className={cn(pad, 'py-3')}>
                    <Skeleton className={cn('h-3', w)} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {Array.from({ length: 4 }).map((_, r) => (
                <tr key={r}>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-32" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-5 w-20 rounded-md" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-5 w-16 rounded-md" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-5 w-16 rounded-md" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-20 ml-auto" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-20 ml-auto" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-5 w-16 mx-auto rounded-md" /></td>
                  <td className={cn(pad, 'py-3')}><Skeleton className="h-7 w-16 ml-auto rounded-lg" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Allocation Inspector Card Skeleton */}
      <Card className="mts-surface-card py-0 gap-0 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
          <Skeleton className="h-9 w-36 rounded-xl shrink-0" />
        </div>
        <div className="p-4 sm:p-5 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Skeleton className="h-10 w-full rounded-xl" />
            <Skeleton className="h-10 w-full rounded-xl" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
          <Skeleton className="h-12 w-full rounded-xl" />
        </div>
      </Card>
    </div>
  );
}

/**
 * Revenue Hub — Product / Service Profitability Table Skeleton
 */
export function ProductProfitabilitySkeleton({
  isCollapsed = false,
  className,
}: {
  isCollapsed?: boolean;
  className?: string;
}) {
  const pad = isCollapsed ? 'px-3' : 'px-2.5';

  return (
    <Card
      role="status"
      aria-label="Loading product profitability breakdown"
      data-testid="product-profitability-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      className={cn(
        'mts-surface-card py-0 gap-0 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs min-w-0',
        className
      )}
    >
      <span className="sr-only">Loading product profitability breakdown...</span>
      <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-60 max-w-full" />
            <Skeleton className="h-3 w-72 max-w-full" />
          </div>
          <Skeleton className="h-9 w-40 rounded-xl shrink-0" />
        </div>
        <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="p-3 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5">
              <Skeleton className="h-2.5 w-24" />
              <Skeleton className="h-5 w-28" />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-9 flex-1 min-w-[180px] rounded-xl" />
          <Skeleton className="h-9 w-36 rounded-xl" />
          <Skeleton className="h-9 w-32 rounded-xl" />
        </div>
      </div>

      {/* Mobile & Tablet Cards (< xl) */}
      <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3 w-20" />
              </div>
              <Skeleton className="h-5 w-16 rounded-md" />
            </div>
            <div className="grid grid-cols-2 gap-2.5 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
              {Array.from({ length: 6 }).map((__, j) => (
                <div key={j} className="space-y-1">
                  <Skeleton className="h-2.5 w-14" />
                  <Skeleton className="h-3.5 w-20" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* Desktop 11-Column Table (>= xl) */}
      <div className="hidden xl:block mts-table-scroll">
        <table className="w-full xl:table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[15%]" />
            <col className="w-[8%]" />
            <col className="w-[8%]" />
            <col className="w-[8%]" />
            <col className="w-[6%]" />
            <col className="w-[9%]" />
            <col className="w-[9%]" />
            <col className="w-[9.5%]" />
            <col className="w-[9.5%]" />
            <col className="w-[7%]" />
            <col className="w-[11%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
              {['w-28', 'w-14', 'w-14', 'w-10', 'w-14', 'w-14', 'w-16', 'w-16', 'w-16', 'w-12', 'w-14'].map((w, i) => (
                <th key={i} className={cn(pad, 'py-3')}>
                  <Skeleton className={cn('h-3', w)} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: 5 }).map((_, r) => (
              <tr key={r}>
                <td className={cn(pad, 'py-3 space-y-1')}>
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-2.5 w-16" />
                </td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-14 ml-auto" /></td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-14 ml-auto" /></td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-10 ml-auto" /></td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-14 ml-auto" /></td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-14 ml-auto" /></td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-16 ml-auto" /></td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-16 ml-auto" /></td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-16 ml-auto" /></td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-12 ml-auto" /></td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-7 w-14 ml-auto rounded-lg" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

/**
 * Revenue Hub — Break-Even & Volume Forecasting Studio Skeleton
 */
export function BreakEvenStudioSkeleton({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading break-even and pricing studio"
      data-testid="breakeven-studio-skeleton"
      className={cn('space-y-6 min-w-0 w-full', className)}
    >
      <span className="sr-only">Loading break-even calculator, sensitivity chart, and target selling price studio...</span>

      <Card className="mts-surface-card py-0 gap-0 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-64 max-w-full" />
            <Skeleton className="h-3 w-72 max-w-full" />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Skeleton className="h-9 w-36 rounded-xl" />
            <Skeleton className="h-9 w-28 rounded-xl" />
          </div>
        </div>
        <CardContent className="p-4 sm:p-5 space-y-5">
          {/* 5 Parameter Inputs */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-5 gap-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="space-y-1.5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-9 w-full rounded-xl" />
              </div>
            ))}
          </div>

          {/* 6 KPI Metric Tiles */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-1.5">
                <Skeleton className="h-2.5 w-20" />
                <Skeleton className="h-5 w-24" />
              </div>
            ))}
          </div>

          {/* Interactive Slider & Chart Area */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
            <div className="xl:col-span-5 space-y-3 p-4 rounded-xl border border-slate-100 dark:border-slate-800">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-full rounded-full" />
              <div className="grid grid-cols-2 gap-2.5 pt-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 w-full rounded-xl" />
                ))}
              </div>
            </div>
            <div className="xl:col-span-7 p-4 rounded-xl border border-slate-100 dark:border-slate-800 min-h-[240px] flex items-end gap-2.5 pt-8">
              {[25, 38, 52, 65, 78, 90, 96].map((h, i) => (
                <div key={i} className="flex-1 flex flex-col items-center gap-2 h-[180px] justify-end">
                  <Skeleton className="w-full rounded-t-md" style={{ height: `${h}%` }} />
                  <Skeleton className="h-2.5 w-8" />
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * Revenue Hub — Multi-Product Overhead Allocation Studio Skeleton
 */
export function OverheadAllocationSkeleton({
  isCollapsed = false,
  className,
}: {
  isCollapsed?: boolean;
  className?: string;
}) {
  const pad = isCollapsed ? 'px-3' : 'px-2.5';

  return (
    <div
      role="status"
      aria-label="Loading overhead allocation studio"
      data-testid="overhead-allocation-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      className={cn('space-y-6 min-w-0 w-full', className)}
    >
      <span className="sr-only">Loading overhead allocation workspace and historical snapshots...</span>

      <Card className="mts-surface-card py-0 gap-0 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-60 max-w-full" />
            <Skeleton className="h-3 w-72 max-w-full" />
          </div>
          <Skeleton className="h-9 w-40 rounded-xl shrink-0" />
        </div>

        <div className="p-4 sm:p-5 space-y-5">
          {/* 4 Allocation Control Dropdowns */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="space-y-1.5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-9 w-full rounded-xl" />
              </div>
            ))}
          </div>

          {/* 5 Reconciliation Summary Tiles */}
          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-5 gap-3">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="p-3 rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-1.5">
                <Skeleton className="h-2.5 w-24" />
                <Skeleton className="h-5 w-24" />
              </div>
            ))}
          </div>

          {/* Target Margin Simulator Banner */}
          <Skeleton className="h-14 w-full rounded-xl" />
        </div>

        {/* Mobile & Tablet Cards (< xl) */}
        <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 border-t border-slate-100 dark:border-slate-800">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-5 w-14 rounded-md" />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {Array.from({ length: 4 }).map((__, j) => (
                  <Skeleton key={j} className="h-9 w-full rounded-lg" />
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Desktop 10-Column Table (>= xl) */}
        <div className="hidden xl:block mts-table-scroll border-t border-slate-100 dark:border-slate-800">
          <table className="w-full xl:table-fixed text-left border-collapse">
            <colgroup>
              <col className="w-[15%]" />
              <col className="w-[7%]" />
              <col className="w-[10.5%]" />
              <col className="w-[9%]" />
              <col className="w-[10%]" />
              <col className="w-[9%]" />
              <col className="w-[10%]" />
              <col className="w-[10.5%]" />
              <col className="w-[8%]" />
              <col className="w-[11%]" />
            </colgroup>
            <thead>
              <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
                {Array.from({ length: 10 }).map((_, i) => (
                  <th key={i} className={cn(pad, 'py-3')}>
                    <Skeleton className="h-3 w-14 max-w-full" />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {Array.from({ length: 4 }).map((_, r) => (
                <tr key={r}>
                  {Array.from({ length: 10 }).map((__, c) => (
                    <td key={c} className={cn(pad, 'py-3')}>
                      <Skeleton className={cn('h-3.5 max-w-full', c === 0 ? 'w-24' : 'w-14 ml-auto')} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

/**
 * Revenue Hub — Structured Financial Reports Hub Skeleton
 * Mirrors report filters, summary cards, report chart container, mobile cards / desktop table, and preserved snapshots.
 */
export function FinancialReportsSkeleton({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading structured financial reports"
      data-testid="financial-reports-skeleton"
      className={cn('space-y-6 min-w-0 w-full', className)}
    >
      <span className="sr-only">Loading financial reports, visual charts, and historical snapshots...</span>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="mts-surface-card py-0 gap-0 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <CardContent className="p-4 space-y-2">
              <Skeleton className="h-2.5 w-28" />
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-2.5 w-24" />
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Report Visual Chart Card */}
      <Card className="mts-surface-card py-0 gap-0 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 flex items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-52 max-w-full" />
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
          <Skeleton className="h-6 w-24 rounded-md shrink-0" />
        </div>
        <CardContent className="p-4 sm:p-5 min-h-[240px] flex items-end gap-3 pt-8">
          {[48, 76, 62, 92, 56, 84].map((h, i) => (
            <div key={i} className="flex-1 flex flex-col items-center gap-2 h-[180px] justify-end">
              <Skeleton className="w-full rounded-t-md" style={{ height: `${h}%` }} />
              <Skeleton className="h-2.5 w-10" />
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Report Breakdown Table / Mobile Cards */}
      <Card className="mts-surface-card py-0 gap-0 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 space-y-1.5">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-3 w-64 max-w-full" />
        </div>
        <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="rounded-xl border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-2.5">
              <Skeleton className="h-4 w-32" />
              <div className="grid grid-cols-2 gap-2">
                <Skeleton className="h-8 w-full rounded-lg" />
                <Skeleton className="h-8 w-full rounded-lg" />
              </div>
            </div>
          ))}
        </div>
        <div className="hidden xl:block p-4 space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between gap-4 py-2 border-b last:border-b-0 border-slate-100 dark:border-slate-800">
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="h-3.5 w-24" />
            </div>
          ))}
        </div>
      </Card>

      {/* Preserved Historical Snapshots Card */}
      <Card className="mts-surface-card py-0 gap-0 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
        <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40 space-y-1.5">
          <Skeleton className="h-4 w-56" />
          <Skeleton className="h-3 w-72 max-w-full" />
        </div>
        <div className="p-4 space-y-2.5">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-xl" />
          ))}
        </div>
      </Card>
    </div>
  );
}

/**
 * Revenue Hub — Financial Transaction Journal Skeleton
 */
export function FinancialTransactionsJournalSkeleton({
  rows = 6,
  isCollapsed = false,
  className,
}: {
  rows?: number;
  isCollapsed?: boolean;
  className?: string;
}) {
  const pad = isCollapsed ? 'px-3' : 'px-2.5';

  return (
    <div
      role="status"
      aria-label="Loading financial transaction journal"
      data-testid="transactions-journal-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      className={cn('min-w-0 w-full', className)}
    >
      <span className="sr-only">Loading financial transaction journal...</span>

      {/* Mobile Cards (< lg) */}
      <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 min-w-0">
        {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
          <div key={idx} className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3 w-20" />
              </div>
              <Skeleton className="h-5 w-16 rounded-md" />
            </div>
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-28" />
            </div>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <Skeleton className="h-5 w-16 rounded-md" />
              <Skeleton className="h-4 w-24" />
            </div>
          </div>
        ))}
      </div>

      {/* Desktop 6-Column Fixed Table (>= lg) */}
      <div className="hidden lg:block mts-table-scroll min-w-0 w-full">
        <table className="w-full lg:table-fixed text-left border-collapse">
          <colgroup>
            <col className="w-[15%]" />
            <col className="w-[15%]" />
            <col className="w-[14%]" />
            <col className="w-[26%]" />
            <col className="w-[14%]" />
            <col className="w-[16%]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
              {['w-20', 'w-16', 'w-16', 'w-28', 'w-16', 'w-16'].map((w, i) => (
                <th key={i} className={cn(pad, 'py-3')}>
                  <Skeleton className={cn('h-3', i === 5 ? 'ml-auto' : '', w)} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className={cn(pad, 'py-3 space-y-1')}>
                  <Skeleton className="h-3.5 w-20" />
                  <Skeleton className="h-2.5 w-14" />
                </td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-5 w-16 rounded-md" /></td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-20" /></td>
                <td className={cn(pad, 'py-3 space-y-1')}>
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-2.5 w-32" />
                </td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-5 w-16 rounded-md" /></td>
                <td className={cn(pad, 'py-3')}><Skeleton className="h-3.5 w-20 ml-auto" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Revenue Hub — Loss & Margin Intelligence Insight Cards Skeleton
 * Mirrors the 3-card insight grid (Top Service Earner, Workshop Incident Impact, COGS Parts Ratio).
 */
export function LossMarginIntelligenceSkeleton({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading loss and margin intelligence"
      data-testid="loss-margin-intelligence-skeleton"
      className={cn('grid gap-4 sm:gap-6 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 min-w-0 w-full', className)}
    >
      <span className="sr-only">Loading loss and margin intelligence insights...</span>
      {Array.from({ length: 3 }).map((_, idx) => (
        <Card
          key={idx}
          className="mts-surface-card py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 p-5 space-y-3 min-w-0"
        >
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3 w-36 max-w-full" />
            <Skeleton className="h-7 w-7 rounded-lg shrink-0" />
          </div>
          <div className="space-y-2 min-w-0">
            <Skeleton className="h-5 w-44 max-w-full bg-slate-300 dark:bg-slate-700" />
            <Skeleton className="h-3 w-full max-w-full" />
            <Skeleton className="h-3 w-4/5 max-w-full" />
          </div>
        </Card>
      ))}
    </div>
  );
}

/**
 * Dedicated Responsive Skeleton for Security & Surveillance -> Staff Accounts & Live Presence Surveillance
 * Matches:
 * - Mobile (< 768px): Stacked staff cards
 * - Tablet (768px to desktop threshold): Compact surveillance rows
 * - Desktop (>= 1024px collapsed / >= 1280px expanded): Full 7-column fixed table
 */
export function ActiveStaffTableSkeleton({
  rows = 6,
  isCollapsed = false,
  className,
}: {
  rows?: number;
  isCollapsed?: boolean;
  className?: string;
}) {
  const tabletVisibility = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');
  const desktopVisibility = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const nameWidths = ['w-28', 'w-24', 'w-32', 'w-24'];
  const emailWidths = ['w-40', 'w-36', 'w-44', 'w-32'];

  return (
    <div
      role="status"
      aria-label="Loading staff presence surveillance"
      data-testid="active-staff-table-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      className={cn('w-full min-w-0', className)}
    >
      <span className="sr-only">Loading staff accounts and live presence surveillance...</span>

      {/* MOBILE (< 768px): Stacked Card Skeletons */}
      <div className="md:hidden p-3 space-y-3 min-w-0">
        {Array.from({ length: Math.min(rows, 5) }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-3.5 space-y-3 min-w-0"
          >
            <div className="flex items-start justify-between gap-2.5 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <Skeleton className="h-10 w-10 rounded-full shrink-0" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className={cn('h-3.5 max-w-full', nameWidths[idx % nameWidths.length])} />
                  <Skeleton className={cn('h-3 max-w-full', emailWidths[idx % emailWidths.length])} />
                  <Skeleton className="h-2.5 w-24 max-w-full" />
                </div>
              </div>
              <Skeleton className="h-6 w-20 rounded-full shrink-0" />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Skeleton className="h-5 w-20 rounded-md" />
              <Skeleton className="h-5 w-20 rounded-sm" />
              <Skeleton className="h-6 w-24 rounded-md" />
            </div>

            <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
              <div className="space-y-1">
                <Skeleton className="h-4 w-24 rounded-sm" />
                <Skeleton className="h-3 w-32 max-w-full" />
              </div>
              <div className="space-y-1 min-[340px]:text-right">
                <Skeleton className="h-3.5 w-20 min-[340px]:ml-auto" />
                <Skeleton className="h-2.5 w-24 min-[340px]:ml-auto" />
              </div>
            </div>

            <Skeleton className="h-9 w-full rounded-md" />
          </div>
        ))}
      </div>

      {/* TABLET (768px to desktop threshold): Compact Surveillance Rows Skeleton */}
      <div className={cn(tabletVisibility, 'divide-y divide-slate-100 dark:divide-slate-800 min-w-0')}>
        {Array.from({ length: Math.min(rows, 6) }).map((_, idx) => (
          <div key={idx} className="p-3.5 sm:p-4 space-y-2.5 min-w-0">
            <div className="flex items-start justify-between gap-3 min-w-0">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <Skeleton className="h-9 w-9 rounded-full shrink-0" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-2">
                    <Skeleton className={cn('h-3.5 max-w-full', nameWidths[idx % nameWidths.length])} />
                    <Skeleton className="h-3.5 w-3.5 rounded-full shrink-0" />
                  </div>
                  <Skeleton className={cn('h-3 max-w-full', emailWidths[idx % emailWidths.length])} />
                  <Skeleton className="h-2.5 w-28 max-w-full" />
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Skeleton className="h-6 w-20 rounded-full" />
                <Skeleton className="h-8 w-20 rounded-md" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <div className="flex flex-wrap items-center gap-1.5">
                <Skeleton className="h-5 w-20 rounded-md" />
                <Skeleton className="h-5 w-20 rounded-sm" />
                <Skeleton className="h-6 w-24 rounded-md" />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Skeleton className="h-5 w-24 rounded-sm" />
                <Skeleton className="h-3 w-20" />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* DESKTOP (>= lg collapsed / >= xl expanded): Full 7-Column Fixed Table Skeleton */}
      <div className={cn(desktopVisibility, 'w-full min-w-0')}>
        <table className="w-full table-fixed text-left border-collapse min-w-0">
          <colgroup>
            <col className="w-[23%]" />
            <col className="w-[14%]" />
            <col className="w-[12%]" />
            <col className="w-[13%]" />
            <col className="w-[15%]" />
            <col className="w-[12%]" />
            <col className="w-[11%]" />
          </colgroup>
          <thead>
            <tr className="bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800">
              <th className="py-2.5 pl-3 pr-2"><Skeleton className="h-3.5 w-24 max-w-full" /></th>
              <th className="py-2.5 px-2"><Skeleton className="h-3.5 w-20 max-w-full" /></th>
              <th className="py-2.5 px-2"><Skeleton className="h-3.5 w-20 max-w-full" /></th>
              <th className="py-2.5 px-2"><Skeleton className="h-3.5 w-20 max-w-full" /></th>
              <th className="py-2.5 px-2"><Skeleton className="h-3.5 w-24 max-w-full" /></th>
              <th className="py-2.5 px-2"><Skeleton className="h-3.5 w-16 max-w-full" /></th>
              <th className="py-2.5 pl-1.5 pr-3 text-right"><Skeleton className="h-3.5 w-12 ml-auto" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="py-3 pl-3 pr-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Skeleton className="h-8 w-8 rounded-full shrink-0" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Skeleton className={cn('h-3.5 max-w-full', nameWidths[rowIdx % nameWidths.length])} />
                      <Skeleton className={cn('h-3 max-w-full', emailWidths[rowIdx % emailWidths.length])} />
                      <Skeleton className="h-2.5 w-20 max-w-full" />
                    </div>
                  </div>
                </td>
                <td className="py-3 px-2">
                  <div className="space-y-1.5">
                    <Skeleton className="h-5 w-20 max-w-full rounded-md" />
                    <Skeleton className="h-4 w-20 max-w-full rounded-sm" />
                  </div>
                </td>
                <td className="py-3 px-2">
                  <Skeleton className="h-6 w-20 max-w-full rounded-full" />
                </td>
                <td className="py-3 px-2">
                  <Skeleton className="h-7 w-24 max-w-full rounded-md" />
                </td>
                <td className="py-3 px-2">
                  <div className="space-y-1.5">
                    <Skeleton className="h-5 w-24 max-w-full rounded-sm" />
                    <Skeleton className="h-3 w-28 max-w-full" />
                  </div>
                </td>
                <td className="py-3 px-2">
                  <div className="space-y-1.5">
                    <Skeleton className="h-3.5 w-16 max-w-full" />
                    <Skeleton className="h-2.5 w-20 max-w-full" />
                  </div>
                </td>
                <td className="py-3 pl-1.5 pr-3 text-right">
                  <Skeleton className="h-7 w-16 rounded-md ml-auto" />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Responsive Skeleton for Security sibling tables (Devices, Activity Timeline, Access Requests)
 */
export function SecurityModuleTableSkeleton({
  rows = 6,
  columns = 7,
  isCollapsed = false,
  className,
}: {
  rows?: number;
  columns?: number;
  isCollapsed?: boolean;
  className?: string;
}) {
  const desktopVisibility = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const cardVisibility = cn(isCollapsed ? 'lg:hidden' : 'xl:hidden');

  return (
    <div
      role="status"
      aria-label="Loading security records"
      className={cn('w-full min-w-0', className)}
    >
      <span className="sr-only">Loading security surveillance records...</span>

      {/* Mobile & Tablet (< desktop threshold): Responsive Card Skeletons */}
      <div className={cn(cardVisibility, 'p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0')}>
        {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-3.5 space-y-2.5 min-w-0"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5 flex-1 min-w-0">
                <Skeleton className="h-3.5 w-32 max-w-full" />
                <Skeleton className="h-3 w-40 max-w-full" />
              </div>
              <Skeleton className="h-5 w-20 rounded-md shrink-0" />
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-4 w-20" />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Skeleton className="h-8 w-20 rounded-md" />
              <Skeleton className="h-8 w-20 rounded-md" />
            </div>
          </div>
        ))}
      </div>

      {/* Desktop: Table Skeleton */}
      <div className={cn(desktopVisibility, 'w-full min-w-0 p-3')}>
        <TableSkeleton rows={rows} columns={columns} />
      </div>
    </div>
  );
}

/**
 * Attendance Dashboard — Executive KPI Cards Skeleton (2-col mobile, 3-col sm, 6-col lg)
 */
export function AttendanceStatsSkeleton({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading attendance statistics"
      data-testid="attendance-stats-skeleton"
      className={cn('grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-3 w-full min-w-0', className)}
    >
      <span className="sr-only">Loading attendance summary cards...</span>
      {Array.from({ length: 6 }).map((_, idx) => (
        <div
          key={idx}
          className="border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-2.5 sm:p-3.5 flex items-center gap-2.5 sm:gap-3 min-w-0"
        >
          <Skeleton className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg shrink-0" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-2.5 w-16 max-w-full" />
            <Skeleton className="h-5 w-10 max-w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Attendance Dashboard — Today's Roster Skeleton
 * Adapts to Mobile (<768px stacked cards), Tablet (768px..desktop compact rows), and Desktop (5-col fixed table)
 * plus sidebar state (collapsed/expanded) and role permissions (showQuickActions / isSuperAdmin).
 */
export function AttendanceRosterTableSkeleton({
  rows = 6,
  isCollapsed = false,
  isSuperAdmin = false,
  showQuickActions = true,
  className,
}: {
  rows?: number;
  isCollapsed?: boolean;
  isSuperAdmin?: boolean;
  showQuickActions?: boolean;
  className?: string;
}) {
  const tabletVisibility = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');
  const desktopVisibility = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const nameWidths = ['w-28', 'w-24', 'w-32', 'w-24'];
  const emailWidths = ['w-36', 'w-40', 'w-32', 'w-44'];

  return (
    <div
      role="status"
      aria-label="Loading today's attendance roster"
      data-testid="attendance-roster-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      className={cn('w-full min-w-0', className)}
    >
      <span className="sr-only">Loading staff attendance roster...</span>

      {/* Mobile (<768px): Stacked Attendance Cards */}
      <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 min-w-0">
        {Array.from({ length: Math.min(rows, 5) }).map((_, idx) => (
          <div key={idx} className="p-3.5 sm:p-4 space-y-3 min-w-0">
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <Skeleton className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl shrink-0" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className={cn('h-3.5 max-w-full', nameWidths[idx % nameWidths.length])} />
                  <Skeleton className={cn('h-3 max-w-full', emailWidths[idx % emailWidths.length])} />
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Skeleton className="w-8 h-8 rounded-lg" />
                <Skeleton className="w-8 h-8 rounded-lg" />
                {isSuperAdmin && <Skeleton className="w-8 h-8 rounded-lg" />}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700">
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-5 w-16 rounded-md" />
                <Skeleton className="h-3 w-20" />
              </div>
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>

            {showQuickActions && (
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                <Skeleton className="h-9 w-full rounded-xl" />
                <Skeleton className="h-9 w-full rounded-xl" />
                <Skeleton className="h-9 w-full rounded-xl" />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Tablet (768px to desktop threshold): Compact Rows */}
      <div className={cn(tabletVisibility, 'divide-y divide-slate-100 dark:divide-slate-800 min-w-0')}>
        {Array.from({ length: Math.min(rows, 6) }).map((_, idx) => (
          <div key={idx} className="p-3.5 sm:p-4 space-y-2.5 min-w-0">
            <div className="flex items-start justify-between gap-3 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <Skeleton className="w-9 h-9 rounded-xl shrink-0" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className={cn('h-3.5 max-w-full', nameWidths[idx % nameWidths.length])} />
                  <Skeleton className={cn('h-3 max-w-full', emailWidths[idx % emailWidths.length])} />
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Skeleton className="h-5 w-16 rounded-md" />
                <Skeleton className="h-6 w-20 rounded-full" />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              {showQuickActions ? (
                <div className="flex items-center gap-1.5">
                  <Skeleton className="h-8 w-20 rounded-lg" />
                  <Skeleton className="h-8 w-16 rounded-lg" />
                  <Skeleton className="h-8 w-20 rounded-lg" />
                </div>
              ) : (
                <Skeleton className="h-4 w-28" />
              )}
              <div className="flex items-center gap-1 shrink-0">
                <Skeleton className="w-8 h-8 rounded-lg" />
                <Skeleton className="w-8 h-8 rounded-lg" />
                {isSuperAdmin && <Skeleton className="w-8 h-8 rounded-lg" />}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop: Full 5-Column Fixed Table */}
      <div className={cn(desktopVisibility, 'w-full min-w-0')}>
        <table className="w-full table-fixed text-left border-collapse min-w-0">
          <colgroup>
            <col className="w-[26%]" />
            <col className="w-[16%]" />
            <col className="w-[19%]" />
            <col className="w-[27%]" />
            <col className="w-[12%]" />
          </colgroup>
          <thead>
            <tr className="bg-slate-50/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
              <th className="py-3.5 pl-4 pr-2"><Skeleton className="h-3 w-24 max-w-full" /></th>
              <th className="py-3.5 px-2"><Skeleton className="h-3 w-24 max-w-full" /></th>
              <th className="py-3.5 px-2"><Skeleton className="h-3 w-24 max-w-full" /></th>
              <th className="py-3.5 px-2"><Skeleton className="h-3 w-28 mx-auto max-w-full" /></th>
              <th className="py-3.5 pl-2 pr-4 text-right"><Skeleton className="h-3 w-14 ml-auto max-w-full" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="py-3.5 pl-4 pr-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Skeleton className="w-9 h-9 rounded-xl shrink-0" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Skeleton className={cn('h-3.5 max-w-full', nameWidths[rowIdx % nameWidths.length])} />
                      <Skeleton className={cn('h-3 max-w-full', emailWidths[rowIdx % emailWidths.length])} />
                    </div>
                  </div>
                </td>
                <td className="py-3.5 px-2">
                  <div className="space-y-1.5">
                    <Skeleton className="h-5 w-16 max-w-full rounded-md" />
                    <Skeleton className="h-3 w-20 max-w-full" />
                  </div>
                </td>
                <td className="py-3.5 px-2">
                  <div className="space-y-1.5">
                    <Skeleton className="h-6 w-20 max-w-full rounded-full" />
                    <Skeleton className="h-3 w-24 max-w-full" />
                  </div>
                </td>
                <td className="py-3.5 px-2">
                  <div className="flex items-center justify-center gap-1.5">
                    <Skeleton className="h-8 w-20 rounded-lg" />
                    <Skeleton className="h-8 w-16 rounded-lg" />
                    <Skeleton className="h-8 w-20 rounded-lg" />
                  </div>
                </td>
                <td className="py-3.5 pl-2 pr-4 text-right">
                  <div className="inline-flex items-center justify-end gap-1">
                    <Skeleton className="w-8 h-8 rounded-lg" />
                    <Skeleton className="w-8 h-8 rounded-lg" />
                    {isSuperAdmin && <Skeleton className="w-8 h-8 rounded-lg" />}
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

/**
 * Attendance Dashboard — Attendance Logs & Audit Trail Skeleton
 */
export function AttendanceHistoryTableSkeleton({
  rows = 6,
  variant = 'records',
  isCollapsed = false,
  isAdminOrSuperAdmin = false,
  isSuperAdmin = false,
  className,
}: {
  rows?: number;
  variant?: 'records' | 'audit';
  isCollapsed?: boolean;
  isAdminOrSuperAdmin?: boolean;
  isSuperAdmin?: boolean;
  className?: string;
}) {
  const showActions = isAdminOrSuperAdmin || isSuperAdmin;
  const tabletVisibility = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');
  const desktopVisibility = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');

  if (variant === 'audit') {
    return (
      <div
        role="status"
        aria-label="Loading attendance audit logs"
        data-testid="attendance-audit-skeleton"
        className={cn('w-full min-w-0', className)}
      >
        <span className="sr-only">Loading attendance audit trail...</span>
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
            <div key={idx} className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-5 w-28 rounded-md" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-3.5 w-36" />
              <Skeleton className="h-10 w-full rounded-lg" />
            </div>
          ))}
        </div>
        <div className="hidden md:block p-3">
          <TableSkeleton rows={rows} columns={4} />
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-label="Loading attendance history records"
      data-testid="attendance-history-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      className={cn('w-full min-w-0', className)}
    >
      <span className="sr-only">Loading attendance history records...</span>

      {/* Mobile Cards (<768px) */}
      <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
        {Array.from({ length: Math.min(rows, 5) }).map((_, idx) => (
          <div key={idx} className="p-4 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Skeleton className="w-8 h-8 rounded-lg shrink-0" />
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-2.5 w-24" />
                </div>
              </div>
              {showActions && (
                <div className="flex items-center gap-1 shrink-0">
                  {isAdminOrSuperAdmin && <Skeleton className="w-7 h-7 rounded-lg" />}
                  {isSuperAdmin && <Skeleton className="w-7 h-7 rounded-lg" />}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700">
              <Skeleton className="h-6 w-20 rounded-full" />
              <Skeleton className="h-3.5 w-16" />
            </div>
          </div>
        ))}
      </div>

      {/* Tablet Compact Rows */}
      <div className={cn(tabletVisibility, 'divide-y divide-slate-100 dark:divide-slate-800')}>
        {Array.from({ length: Math.min(rows, 6) }).map((_, idx) => (
          <div key={idx} className="p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Skeleton className="w-8 h-8 rounded-lg shrink-0" />
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-3 w-40" />
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Skeleton className="h-6 w-20 rounded-full" />
              {showActions && (
                <div className="flex items-center gap-1">
                  {isAdminOrSuperAdmin && <Skeleton className="w-8 h-8 rounded-lg" />}
                  {isSuperAdmin && <Skeleton className="w-8 h-8 rounded-lg" />}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>

      {/* Desktop Fixed Table */}
      <div className={cn(desktopVisibility, 'w-full min-w-0 p-3')}>
        <TableSkeleton rows={rows} columns={showActions ? 6 : 5} />
      </div>
    </div>
  );
}

/**
 * Attendance Dashboard — Monthly Matrix & Analytics Skeleton
 */
export function MonthlyMatrixTableSkeleton({
  rows = 6,
  isCollapsed = false,
  className,
}: {
  rows?: number;
  isCollapsed?: boolean;
  className?: string;
}) {
  const desktopVisibility = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const cardVisibility = cn(isCollapsed ? 'lg:hidden' : 'xl:hidden');

  return (
    <div
      role="status"
      aria-label="Loading monthly attendance matrix"
      data-testid="monthly-matrix-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      className={cn('w-full min-w-0', className)}
    >
      <span className="sr-only">Loading monthly attendance performance matrix...</span>

      {/* Mobile & Tablet (< desktop threshold): Responsive Matrix Summary Cards */}
      <div className={cn(cardVisibility, 'grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 sm:p-4 min-w-0')}>
        {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 p-3.5 space-y-3 min-w-0"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Skeleton className="w-8 h-8 rounded-lg shrink-0" />
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-2.5 w-20" />
                </div>
              </div>
              <Skeleton className="h-5 w-20 rounded-full shrink-0" />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <Skeleton className="h-9 rounded-lg" />
              <Skeleton className="h-9 rounded-lg" />
              <Skeleton className="h-9 rounded-lg" />
            </div>
            <Skeleton className="h-7 w-full rounded-lg" />
          </div>
        ))}
      </div>

      {/* Desktop: Compact Monthly Matrix Table Skeleton */}
      <div className={cn(desktopVisibility, 'w-full min-w-0')}>
        <table className="w-full table-fixed text-left border-collapse min-w-0">
          <thead>
            <tr className="bg-slate-100/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700">
              <th className="p-2.5 w-[126px]"><Skeleton className="h-3 w-20" /></th>
              <th className="p-2"><Skeleton className="h-3 w-full" /></th>
              <th className="p-2.5 w-[50px]"><Skeleton className="h-3 w-8 mx-auto" /></th>
              <th className="p-2.5 w-[50px]"><Skeleton className="h-3 w-8 mx-auto" /></th>
              <th className="p-2.5 w-[54px]"><Skeleton className="h-3 w-8 mx-auto" /></th>
              <th className="p-2.5 w-[104px]"><Skeleton className="h-3 w-16 mx-auto" /></th>
              <th className="p-2.5 w-[44px]"><Skeleton className="h-3 w-6 mx-auto" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                <td className="p-2.5 w-[126px]">
                  <div className="flex items-center gap-2">
                    <Skeleton className="w-7 h-7 rounded-lg shrink-0" />
                    <div className="min-w-0 flex-1 space-y-1">
                      <Skeleton className="h-3 w-16 max-w-full" />
                      <Skeleton className="h-2.5 w-12 max-w-full" />
                    </div>
                  </div>
                </td>
                <td className="p-2">
                  <Skeleton className="h-5 w-full rounded-md" />
                </td>
                <td className="p-2.5 w-[50px]"><Skeleton className="h-4 w-6 mx-auto" /></td>
                <td className="p-2.5 w-[50px]"><Skeleton className="h-4 w-6 mx-auto" /></td>
                <td className="p-2.5 w-[54px]"><Skeleton className="h-4 w-9 mx-auto" /></td>
                <td className="p-2.5 w-[104px]"><Skeleton className="h-5 w-20 mx-auto rounded-full" /></td>
                <td className="p-2.5 w-[44px]"><Skeleton className="h-7 w-7 mx-auto rounded-lg" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Attendance Dashboard — Staff Personal Attendance View Skeleton
 */
export function PersonalAttendanceSkeleton({ className }: { className?: string }) {
  return (
    <div
      role="status"
      aria-label="Loading personal attendance"
      data-testid="personal-attendance-skeleton"
      className={cn('space-y-4 sm:space-y-6 w-full min-w-0', className)}
    >
      <span className="sr-only">Loading your personal attendance summary and daily logs...</span>

      {/* Hero Banner Skeleton */}
      <div className="rounded-2xl sm:rounded-3xl bg-slate-900/90 dark:bg-slate-900 border border-slate-800 p-4 sm:p-6 md:p-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="space-y-2.5 flex-1 min-w-0">
            <div className="flex items-center gap-2">
              <Skeleton className="h-6 w-28 rounded-full bg-slate-800" />
              <Skeleton className="h-4 w-24 bg-slate-800" />
            </div>
            <Skeleton className="h-8 w-52 max-w-full bg-slate-800" />
            <Skeleton className="h-4 w-72 max-w-full bg-slate-800" />
          </div>
          <Skeleton className="h-20 w-full sm:w-64 rounded-2xl bg-slate-800 shrink-0" />
        </div>
      </div>

      {/* 3 Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {Array.from({ length: 3 }).map((_, idx) => (
          <div
            key={idx}
            className="border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-2xl p-5 flex items-center gap-4"
          >
            <Skeleton className="w-12 h-12 rounded-2xl shrink-0" />
            <div className="space-y-2 flex-1 min-w-0">
              <Skeleton className="h-3 w-28 max-w-full" />
              <Skeleton className="h-7 w-20 max-w-full" />
            </div>
          </div>
        ))}
      </div>

      {/* Daily Log Rows Skeleton */}
      <div className="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-44" />
            <Skeleton className="h-3 w-64 max-w-full" />
          </div>
          <Skeleton className="h-9 w-36 rounded-xl" />
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-24" />
                  <Skeleton className="h-3 w-28" />
                </div>
              </div>
              <Skeleton className="h-6 w-20 rounded-full shrink-0" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Super Admin Console — Audit Surveillance Table & Card Skeleton
 * Matches `< xl` responsive cards (`1-col` mobile, `2-col` tablet) and
 * `>= xl` 7-column (+ Super Admin checkbox) fixed desktop table with zero CLS.
 */
export function SuperAdminAuditTableSkeleton({
  rows = 6,
  isSuperAdmin = false,
  isCollapsed = false,
  className,
}: {
  rows?: number;
  isSuperAdmin?: boolean;
  isCollapsed?: boolean;
  className?: string;
}) {
  const edgePad = isCollapsed ? 'px-2.5 2xl:px-3.5' : 'px-2 xl:px-2.5 2xl:px-3';
  const cellPad = isCollapsed ? 'px-2 2xl:px-3' : 'px-1.5 xl:px-2 2xl:px-2.5';

  return (
    <div
      role="status"
      aria-label="Loading security and activity audit logs"
      data-testid="superadmin-audit-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      data-super-admin={isSuperAdmin ? 'true' : 'false'}
      className={cn(
        'border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden min-w-0 w-full bg-white dark:bg-slate-900',
        className
      )}
    >
      <span className="sr-only">Loading security and activity audit logs...</span>

      {/* Mobile & Tablet (< 1280px): 1-col / 2-col Card Grid Skeleton */}
      <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 min-w-0">
        {Array.from({ length: Math.min(rows, 6) }).map((_, idx) => (
          <div
            key={idx}
            className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30 p-3.5 sm:p-4 space-y-3 min-w-0"
          >
            <div className="flex items-start justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                {isSuperAdmin && <Skeleton className="h-4 w-4 rounded shrink-0" />}
                <Skeleton className="h-6 w-36 max-w-full rounded-full" />
              </div>
              <Skeleton className="h-3.5 w-28 shrink-0" />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
              <div className="space-y-1.5 min-w-0">
                <Skeleton className="h-2.5 w-16" />
                <Skeleton className="h-3.5 w-28 max-w-full" />
                <Skeleton className="h-3 w-40 max-w-full" />
                <Skeleton className="h-4 w-20 rounded-md" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <Skeleton className="h-2.5 w-16" />
                <Skeleton className="h-5 w-16 rounded-md" />
                <Skeleton className="h-3 w-32 max-w-full" />
              </div>
            </div>

            <div className="p-2.5 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-700/60 space-y-1.5">
              <Skeleton className="h-2.5 w-12" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-4/5" />
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
              <div className="space-y-1 min-w-0">
                <Skeleton className="h-2.5 w-14" />
                <Skeleton className="h-3 w-28 max-w-full" />
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Skeleton className="h-9 w-9 rounded-xl" />
                {isSuperAdmin && <Skeleton className="h-9 w-9 rounded-xl" />}
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Laptop & Desktop (>= 1280px): 7-Column Fixed Table Skeleton */}
      <div className="hidden xl:block w-full min-w-0">
        <table className="w-full table-fixed text-left text-xs border-collapse min-w-0">
          <colgroup>
            {isSuperAdmin ? (
              <>
                <col className="w-[4%]" />
                <col className="w-[11%]" />
                <col className="w-[14%]" />
                <col className="w-[17%]" />
                <col className="w-[12%]" />
                <col className="w-[21.5%]" />
                <col className="w-[11%]" />
                <col className="w-[9.5%]" />
              </>
            ) : (
              <>
                <col className="w-[11.5%]" />
                <col className="w-[14.5%]" />
                <col className="w-[17.5%]" />
                <col className="w-[12.5%]" />
                <col className="w-[23%]" />
                <col className="w-[11.5%]" />
                <col className="w-[9.5%]" />
              </>
            )}
          </colgroup>
          <thead>
            <tr className="bg-slate-100/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800">
              {isSuperAdmin && (
                <th className="py-3.5 px-2 text-center">
                  <Skeleton className="h-4 w-4 rounded mx-auto" />
                </th>
              )}
              <th className={cn('py-3.5', edgePad)}><Skeleton className="h-3 w-16 max-w-full" /></th>
              <th className={cn('py-3.5', cellPad)}><Skeleton className="h-3 w-14 max-w-full" /></th>
              <th className={cn('py-3.5', cellPad)}><Skeleton className="h-3 w-20 max-w-full" /></th>
              <th className={cn('py-3.5', cellPad)}><Skeleton className="h-3 w-16 max-w-full" /></th>
              <th className={cn('py-3.5', cellPad)}><Skeleton className="h-3 w-16 max-w-full" /></th>
              <th className={cn('py-3.5', cellPad)}><Skeleton className="h-3 w-16 max-w-full" /></th>
              <th className={cn('py-3.5 text-center', edgePad)}><Skeleton className="h-3 w-12 mx-auto max-w-full" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {Array.from({ length: rows }).map((_, rowIdx) => (
              <tr key={rowIdx}>
                {isSuperAdmin && (
                  <td className="py-3.5 px-2 text-center align-top">
                    <Skeleton className="h-4 w-4 rounded mx-auto mt-0.5" />
                  </td>
                )}
                <td className={cn('py-3.5 align-top', edgePad)}>
                  <div className="space-y-1.5">
                    <Skeleton className="h-3 w-20 max-w-full" />
                    <Skeleton className="h-2.5 w-14 max-w-full" />
                  </div>
                </td>
                <td className={cn('py-3.5 align-top', cellPad)}>
                  <Skeleton className="h-6 w-28 max-w-full rounded-xl" />
                </td>
                <td className={cn('py-3.5 align-top', cellPad)}>
                  <div className="space-y-1.5 min-w-0">
                    <Skeleton className="h-3.5 w-24 max-w-full" />
                    <Skeleton className="h-2.5 w-32 max-w-full" />
                    <Skeleton className="h-4 w-20 max-w-full rounded-md" />
                  </div>
                </td>
                <td className={cn('py-3.5 align-top', cellPad)}>
                  <div className="space-y-1.5 min-w-0">
                    <Skeleton className="h-5 w-16 max-w-full rounded-md" />
                    <Skeleton className="h-2.5 w-20 max-w-full" />
                  </div>
                </td>
                <td className={cn('py-3.5 align-top', cellPad)}>
                  <div className="space-y-1.5 min-w-0">
                    <Skeleton className="h-3 w-full" />
                    <Skeleton className="h-3 w-4/5" />
                  </div>
                </td>
                <td className={cn('py-3.5 align-top', cellPad)}>
                  <div className="space-y-1.5 min-w-0">
                    <Skeleton className="h-3 w-20 max-w-full" />
                    <Skeleton className="h-2.5 w-14 max-w-full" />
                  </div>
                </td>
                <td className={cn('py-3.5 text-center align-top', edgePad)}>
                  <div className="flex items-center justify-center gap-1">
                    <Skeleton className="h-8 w-8 rounded-lg" />
                    {isSuperAdmin && <Skeleton className="h-8 w-8 rounded-lg" />}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer Skeleton */}
      <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 sm:p-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row justify-between items-center gap-3">
        <Skeleton className="h-3.5 w-44 max-w-full" />
        <div className="flex items-center gap-2 shrink-0">
          <Skeleton className="h-9 w-24 rounded-xl" />
          <Skeleton className="h-9 w-20 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/**
 * Staff Management Directory Skeleton
 * Matches responsive Staff cards below the sidebar-aware desktop threshold
 * (`lg` when sidebar collapsed, `xl` when expanded) and the 6-column fixed
 * desktop table at/above that threshold with zero layout shift.
 */
export function StaffManagementTableSkeleton({
  rows = 6,
  isCollapsed = false,
  viewMode = 'auto',
  className,
}: {
  rows?: number;
  isCollapsed?: boolean;
  viewMode?: 'auto' | 'grid' | 'table';
  className?: string;
}) {
  const desktopEdgePad = isCollapsed
    ? 'px-3 lg:px-3.5 xl:px-4 2xl:px-5'
    : 'px-3 xl:px-4 2xl:px-5';
  const desktopCellPad = isCollapsed
    ? 'px-2 lg:px-2.5 xl:px-3 2xl:px-4'
    : 'px-2 xl:px-3 2xl:px-4';

  const cardGridVisibility =
    viewMode === 'grid'
      ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
      : isCollapsed
        ? 'grid-cols-1 md:grid-cols-2 lg:hidden'
        : 'grid-cols-1 md:grid-cols-2 xl:hidden';

  const desktopTableVisibility =
    viewMode === 'grid'
      ? 'hidden'
      : isCollapsed
        ? 'hidden lg:block'
        : 'hidden xl:block';

  return (
    <div
      role="status"
      aria-label="Loading staff management directory"
      data-testid="staff-management-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      className={cn('min-w-0 w-full space-y-4', className)}
    >
      <span className="sr-only">Loading staff management directory...</span>

      {/* Responsive Staff Card Skeletons (< desktop threshold or grid mode) */}
      <div className={cn('grid gap-3.5 sm:gap-4 min-w-0', cardGridVisibility)}>
        {Array.from({ length: Math.min(rows, 6) }).map((_, idx) => (
          <div
            key={idx}
            className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-3.5 min-w-0"
          >
            {/* 1. Staff Personnel */}
            <div className="flex items-start gap-3 min-w-0">
              <Skeleton className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl shrink-0" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <Skeleton className="h-4 w-36 max-w-full" />
                <Skeleton className="h-3 w-28 max-w-full" />
              </div>
            </div>

            {/* 2. Role & Clearance + Account Status + 2FA */}
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 gap-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
              <div className="space-y-1.5 min-w-0">
                <Skeleton className="h-2.5 w-20" />
                <Skeleton className="h-5 w-24 rounded-lg" />
                <Skeleton className="h-3 w-28 max-w-full" />
              </div>
              <div className="space-y-1.5 min-w-0">
                <Skeleton className="h-2.5 w-24" />
                <div className="flex flex-wrap gap-1.5">
                  <Skeleton className="h-5 w-16 rounded-full" />
                  <Skeleton className="h-5 w-20 rounded-full" />
                </div>
              </div>
            </div>

            {/* 3. Contact & Verification */}
            <div className="space-y-1.5 pt-2.5 border-t border-slate-100 dark:border-slate-800 min-w-0">
              <Skeleton className="h-2.5 w-28" />
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <Skeleton className="h-3.5 w-44 max-w-full" />
                <Skeleton className="h-4 w-16 rounded-md shrink-0" />
              </div>
              <Skeleton className="h-3 w-32 max-w-full" />
            </div>

            {/* 4. Operations */}
            <div className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-slate-800">
              <Skeleton className="h-9 flex-1 min-w-[92px] rounded-xl" />
              <Skeleton className="h-9 flex-1 min-w-[92px] rounded-xl" />
              <Skeleton className="h-9 w-24 rounded-xl shrink-0" />
            </div>
          </div>
        ))}
      </div>

      {/* Desktop 6-Column Fixed Table Skeleton */}
      <div
        className={cn(
          'min-w-0 w-full bg-white dark:bg-slate-900 rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-sm overflow-hidden',
          desktopTableVisibility
        )}
      >
        <div className="mts-table-scroll min-w-0 w-full">
          <table className="w-full min-w-0 table-fixed text-left border-collapse">
            <colgroup>
              <col className="w-[20%]" />
              <col className="w-[16%]" />
              <col className="w-[24%]" />
              <col className="w-[12%]" />
              <col className="w-[12%]" />
              <col className="w-[16%]" />
            </colgroup>
            <thead>
              <tr className="bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800">
                <th className={cn('py-3.5', desktopEdgePad)}><Skeleton className="h-3 w-24 max-w-full" /></th>
                <th className={cn('py-3.5', desktopCellPad)}><Skeleton className="h-3 w-24 max-w-full" /></th>
                <th className={cn('py-3.5', desktopCellPad)}><Skeleton className="h-3 w-28 max-w-full" /></th>
                <th className={cn('py-3.5 text-center', desktopCellPad)}><Skeleton className="h-3 w-20 mx-auto max-w-full" /></th>
                <th className={cn('py-3.5 text-center', desktopCellPad)}><Skeleton className="h-3 w-16 mx-auto max-w-full" /></th>
                <th className={cn('py-3.5 text-right', desktopEdgePad)}><Skeleton className="h-3 w-16 ml-auto max-w-full" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {Array.from({ length: rows }).map((_, rowIdx) => (
                <tr key={rowIdx}>
                  <td className={cn('py-3.5 align-middle', desktopEdgePad)}>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Skeleton className="w-9 h-9 lg:w-10 lg:h-10 rounded-xl shrink-0" />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <Skeleton className="h-3.5 w-28 max-w-full" />
                        <Skeleton className="h-2.5 w-20 max-w-full" />
                      </div>
                    </div>
                  </td>
                  <td className={cn('py-3.5 align-middle', desktopCellPad)}>
                    <div className="space-y-1.5 min-w-0">
                      <Skeleton className="h-5 w-24 max-w-full rounded-lg" />
                      <Skeleton className="h-2.5 w-20 max-w-full" />
                    </div>
                  </td>
                  <td className={cn('py-3.5 align-middle', desktopCellPad)}>
                    <div className="space-y-1.5 min-w-0">
                      <Skeleton className="h-3.5 w-40 max-w-full" />
                      <div className="flex items-center gap-2">
                        <Skeleton className="h-4 w-16 rounded" />
                        <Skeleton className="h-3 w-20" />
                      </div>
                    </div>
                  </td>
                  <td className={cn('py-3.5 align-middle text-center', desktopCellPad)}>
                    <Skeleton className="h-5 w-16 rounded-full mx-auto max-w-full" />
                  </td>
                  <td className={cn('py-3.5 align-middle text-center', desktopCellPad)}>
                    <Skeleton className="h-5 w-20 rounded-full mx-auto max-w-full" />
                  </td>
                  <td className={cn('py-3.5 align-middle text-right', desktopEdgePad)}>
                    <div className="flex items-center justify-end gap-1">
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

      {/* Pagination Footer Skeleton */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 px-4 py-3 flex flex-col sm:flex-row justify-between items-center gap-3">
        <Skeleton className="h-3.5 w-44 max-w-full" />
        <div className="flex items-center gap-2 shrink-0">
          <Skeleton className="h-9 w-24 rounded-xl" />
          <Skeleton className="h-9 w-20 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/**
 * Technician Manager — Technician Overview & Staff Workload Directory Skeleton
 * Mirrors the exact 10 KPI stat cards, filter bar, responsive card layout (< desktop / narrow sidebar),
 * 10-column table-fixed desktop directory, and anchored pagination footer.
 */
export function TechnicianDirectorySkeleton({
  rows = 6,
  isCollapsed = false,
  hasDesktopTableRoom = true,
  includeKpiCards = true,
  includeToolbar = true,
  className,
}: {
  rows?: number;
  isCollapsed?: boolean;
  hasDesktopTableRoom?: boolean;
  includeKpiCards?: boolean;
  includeToolbar?: boolean;
  className?: string;
}) {
  const mobileCardVisibility = hasDesktopTableRoom
    ? 'block lg:hidden p-3.5 sm:p-4'
    : 'block p-3.5 sm:p-4';

  const desktopTableVisibility = hasDesktopTableRoom
    ? 'hidden lg:block w-full min-w-0'
    : 'hidden';

  const nameWidths = ['w-28', 'w-32', 'w-24', 'w-36'];
  const emailWidths = ['w-36', 'w-40', 'w-32', 'w-44'];

  return (
    <div
      role="status"
      aria-label="Loading technician workload directory"
      data-testid="technician-directory-skeleton"
      data-sidebar-collapsed={isCollapsed ? 'true' : 'false'}
      data-desktop-table={hasDesktopTableRoom ? 'true' : 'false'}
      className={cn('space-y-6 w-full min-w-0', className)}
    >
      <span className="sr-only">Loading technician workload directory...</span>

      {/* 1. Ten Summary Metric Cards Skeleton (2 cols mobile, 3 cols tablet, 5 cols desktop) */}
      {includeKpiCards && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3 lg:gap-4 min-w-0">
          {Array.from({ length: 10 }).map((_, idx) => (
            <Card
              key={idx}
              className={cn(
                'mts-surface-card h-full rounded-2xl shadow-xs min-w-0',
                idx === 9
                  ? 'border-rose-200/80 dark:border-rose-900/50 bg-rose-50/20 dark:bg-rose-950/20'
                  : 'border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95'
              )}
            >
              <CardContent className="p-3.5 sm:p-4 h-full flex flex-col justify-between space-y-2">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <Skeleton className="h-3 w-20 max-w-full" />
                  <Skeleton className="w-8 h-8 rounded-xl shrink-0" />
                </div>
                <div className="flex items-baseline gap-1.5 pt-1">
                  <Skeleton className="h-7 sm:h-8 w-12" />
                  <Skeleton className="h-3 w-10" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* 2. Search & Workload Filter Chips Toolbar Skeleton */}
      {includeToolbar && (
        <div className="mts-surface-card bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs min-w-0">
          <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 min-w-0">
            <Skeleton className="h-10 flex-1 xl:max-w-sm rounded-xl" />
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <Skeleton className="h-9 w-28 rounded-xl" />
              <Skeleton className="h-9 w-28 rounded-xl" />
              <Skeleton className="h-9 w-24 rounded-xl" />
              <Skeleton className="h-9 w-24 rounded-xl" />
              <Skeleton className="h-9 w-28 rounded-xl" />
            </div>
          </div>
        </div>
      )}

      {/* 3. Directory Card Shell */}
      <div className="mts-surface-card bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden min-w-0">
        {/* Directory Header Skeleton */}
        <div className="px-4 sm:px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Skeleton className="w-4 h-4 rounded shrink-0" />
              <Skeleton className="h-4 sm:h-5 w-56 max-w-full" />
              <Skeleton className="h-3.5 w-24" />
            </div>
            <Skeleton className="h-3 w-80 max-w-full" />
          </div>
          <Skeleton className="h-8 w-20 rounded-xl shrink-0" />
        </div>

        {/* Mobile & Tablet Card Skeletons (< desktop or narrow expanded-sidebar container) */}
        <div className={mobileCardVisibility}>
          <div className="grid grid-cols-1 @[640px]:grid-cols-2 gap-3">
            {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
              <div
                key={idx}
                className="mts-surface-secondary rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3.5 sm:p-4 space-y-3 min-w-0"
              >
                {/* Top: Avatar, Identity, Role & Workload Status */}
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <Skeleton className={cn('h-4 max-w-full', nameWidths[idx % nameWidths.length])} />
                      <Skeleton className={cn('h-3 max-w-full', emailWidths[idx % emailWidths.length])} />
                      <Skeleton className="h-4 w-24 rounded-md" />
                    </div>
                  </div>
                  <Skeleton className="h-5 w-20 rounded-lg shrink-0" />
                </div>

                {/* Middle: Active Jobs Capacity Bar */}
                <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                  <div className="flex items-center justify-between">
                    <Skeleton className="h-3 w-20" />
                    <Skeleton className="h-3.5 w-16" />
                  </div>
                  <Skeleton className="h-2 w-full rounded-full" />
                </div>

                {/* Bottom: 3x2 Stat Grid */}
                <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                  {Array.from({ length: 6 }).map((__, statIdx) => (
                    <div
                      key={statIdx}
                      className="mts-surface-card p-2 rounded-lg bg-white dark:bg-slate-900/90 border border-slate-200/60 dark:border-slate-800 flex flex-col items-center gap-1.5 min-w-0"
                    >
                      <Skeleton className="h-2.5 w-14 max-w-full" />
                      <Skeleton className="h-4 w-6" />
                    </div>
                  ))}
                </div>

                {/* Action Button */}
                <div className="pt-1">
                  <Skeleton className="w-full h-10.5 rounded-xl" />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Desktop 10-Column Fixed Table Skeleton */}
        <div className={desktopTableVisibility}>
          <table className="w-full min-w-0 lg:min-w-0 table-fixed text-left border-collapse text-xs">
            <colgroup>
              <col className="w-[19.5%]" />
              <col className="w-[11%]" />
              <col className="w-[12.5%]" />
              <col className="w-[8%]" />
              <col className="w-[7.5%]" />
              <col className="w-[7.5%]" />
              <col className="w-[8%]" />
              <col className="w-[8.5%]" />
              <col className="w-[7.5%]" />
              <col className="w-[10%]" />
            </colgroup>
            <thead>
              <tr className="mts-table-header-row bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800">
                <th className="py-3 pl-3 pr-2"><Skeleton className="h-3 w-20 max-w-full" /></th>
                <th className="py-3 px-1.5"><Skeleton className="h-3 w-12 max-w-full" /></th>
                <th className="py-3 px-1.5"><Skeleton className="h-3 w-20 mx-auto max-w-full" /></th>
                <th className="py-3 px-1"><Skeleton className="h-3 w-12 mx-auto max-w-full" /></th>
                <th className="py-3 px-1"><Skeleton className="h-3 w-12 mx-auto max-w-full" /></th>
                <th className="py-3 px-1"><Skeleton className="h-3 w-12 mx-auto max-w-full" /></th>
                <th className="py-3 px-1"><Skeleton className="h-3 w-12 mx-auto max-w-full" /></th>
                <th className="py-3 px-1"><Skeleton className="h-3 w-14 mx-auto max-w-full" /></th>
                <th className="py-3 px-1"><Skeleton className="h-3 w-12 mx-auto max-w-full" /></th>
                <th className="py-3 pl-1.5 pr-3 text-right"><Skeleton className="h-3 w-12 ml-auto max-w-full" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-subtle)]">
              {Array.from({ length: rows }).map((_, rowIdx) => (
                <tr key={rowIdx}>
                  <td className="py-3 pl-3 pr-2 min-w-0">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Skeleton className="w-8 h-8 xl:w-9 xl:h-9 rounded-xl shrink-0" />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <Skeleton className={cn('h-3.5 max-w-full', nameWidths[rowIdx % nameWidths.length])} />
                        <Skeleton className={cn('h-2.5 max-w-full', emailWidths[rowIdx % emailWidths.length])} />
                      </div>
                    </div>
                  </td>
                  <td className="py-3 px-1.5 min-w-0">
                    <Skeleton className="h-5 w-20 max-w-full rounded-lg" />
                  </td>
                  <td className="py-3 px-1.5 min-w-0">
                    <Skeleton className="h-5 w-20 max-w-full rounded-lg mx-auto" />
                  </td>
                  <td className="py-3 px-1">
                    <div className="flex flex-col items-center gap-1">
                      <Skeleton className="h-4 w-6" />
                      <Skeleton className="h-1.5 w-12 max-w-full rounded-full" />
                    </div>
                  </td>
                  <td className="py-3 px-1"><Skeleton className="h-4 w-6 mx-auto" /></td>
                  <td className="py-3 px-1"><Skeleton className="h-5 w-7 rounded-md mx-auto" /></td>
                  <td className="py-3 px-1"><Skeleton className="h-4 w-6 mx-auto" /></td>
                  <td className="py-3 px-1"><Skeleton className="h-4 w-6 mx-auto" /></td>
                  <td className="py-3 px-1"><Skeleton className="h-5 w-8 rounded-md mx-auto" /></td>
                  <td className="py-3 pl-1.5 pr-3 text-right">
                    <Skeleton className="h-8 w-16 rounded-xl ml-auto max-w-full" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Directory Anchored Pagination Footer Skeleton */}
        <div className="border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/95 px-4 py-3 flex flex-col sm:flex-row justify-between items-center gap-3">
          <Skeleton className="h-3.5 w-44 max-w-full" />
          <div className="flex items-center gap-2 shrink-0">
            <Skeleton className="h-8 w-20 rounded-xl" />
            <Skeleton className="h-8 w-28 rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

export {
  ShopNavLoadingSkeleton,
  ShopOverviewSkeleton,
  ShopProductsListSkeleton,
  ShopProductFormSkeleton,
  ShopCategoriesListSkeleton,
  ShopMediaLibrarySkeleton,
  ShopProductDetailPreviewSkeleton,
  ShopBannersListSkeleton,
  ShopEnquiriesListSkeleton,
  ShopStorefrontPreviewSkeleton,
  ShopPublicStorefrontSkeleton,
  ShopProductProfileSkeleton,
  ShopHomepageSectionsSkeleton,
  ShopSeoManagementSkeleton,
  ShopAeoStructuredDataSkeleton,
  ShopSitemapRobotsSkeleton,
  ShopRedirectsListSkeleton,
  ShopWhatsappSettingsSkeleton,
  ShopSettingsSkeleton,
  ShopCategoryListingSkeleton,
  ShopSearchResultsSkeleton,
  ShopProductGridSkeleton,
  ShopProductGallerySkeleton,
  ShopHeroCarouselSkeleton,
  ShopSearchBarSkeleton,
  ShopFilterSortBarSkeleton,
  HomepageRecommendedServicesSkeleton,
  HomepageProductsShowcaseSkeleton,
  HomepageGridSectionSkeleton,
  HomepageStaticSlotsSkeleton,
  HomepageShowcaseStackSkeleton,
  ShopHomepageShowcaseDashboardSkeleton,
} from '@/components/shop/ShopSkeletons';

/**
 * Transfer Requests Tab Skeleton (Technician Manager Console)
 */
export function TechnicianManagerTransfersSkeleton({
  rows = 6,
  isCollapsed = false,
}: {
  rows?: number;
  isCollapsed?: boolean;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading transfer requests"
      className="space-y-3"
    >
      <span className="sr-only">Loading transfer requests...</span>
      {/* Mobile & Tablet Cards (< lg) */}
      <div className="block lg:hidden space-y-3">
        {Array.from({ length: Math.min(rows, 4) }).map((_, i) => (
          <Card key={i} className="mts-surface-card rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-5 w-20 rounded-lg" />
              </div>
              <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                <Skeleton className="h-3.5 w-44" />
                <Skeleton className="h-3 w-36" />
              </div>
              <div className="mts-surface-secondary p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <div className="space-y-1 flex-1">
                  <Skeleton className="h-2.5 w-10" />
                  <Skeleton className="h-3.5 w-24" />
                </div>
                <Skeleton className="h-4 w-4 rounded-full shrink-0" />
                <div className="space-y-1 flex-1 flex flex-col items-end">
                  <Skeleton className="h-2.5 w-8" />
                  <Skeleton className="h-3.5 w-24" />
                </div>
              </div>
              <div className="flex items-center justify-between pt-1">
                <Skeleton className="h-3 w-28" />
                <div className="flex gap-2">
                  <Skeleton className="h-8 w-20 rounded-xl" />
                  <Skeleton className="h-8 w-20 rounded-xl" />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Desktop 7-Col Table (>= lg) */}
      <div className="mts-surface-card hidden lg:block rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="mts-table-header-row grid grid-cols-7 gap-3 px-4 py-3 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800">
          {['18%', '24%', '22%', '20%', '14%', '16%', '18%'].map((w, idx) => (
            <Skeleton key={idx} className="h-3" style={{ width: w }} />
          ))}
        </div>
        <div className="divide-y divide-[var(--border-subtle)]">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="grid grid-cols-7 gap-3 items-center px-4 py-3.5">
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-2.5 w-16" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-2.5 w-20" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-3.5 w-32" />
              <Skeleton className="h-5 w-20 rounded-lg" />
              <Skeleton className={cn('h-3', isCollapsed ? 'w-20' : 'w-16')} />
              <div className="flex justify-end gap-1.5">
                <Skeleton className="h-7 w-16 rounded-lg" />
                <Skeleton className="h-7 w-16 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Technician Workload Tab Skeleton (Technician Manager Console)
 */
export function TechnicianManagerWorkloadSkeleton({
  containerWidth = 1200,
}: {
  containerWidth?: number;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading technician workload matrix"
      className="space-y-6"
    >
      <span className="sr-only">Loading technician workload matrix...</span>
      {/* 4-Card Capacity Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i} className="mts-surface-card rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <CardContent className="p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-3 w-28" />
                <Skeleton className="w-8 h-8 rounded-xl shrink-0" />
              </div>
              <div className="flex items-baseline gap-2">
                <Skeleton className="h-8 w-10" />
                <Skeleton className="h-3 w-24" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="mts-surface-card p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-8 w-24 rounded-xl" />
          ))}
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-36 rounded-xl" />
          <Skeleton className="h-8 w-28 rounded-xl" />
        </div>
      </div>

      {/* Specialist Bench Cards */}
      <div
        className={cn(
          'grid gap-4',
          containerWidth >= 1200 ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3' : 'grid-cols-1 md:grid-cols-2'
        )}
      >
        {Array.from({ length: 6 }).map((_, idx) => (
          <Card key={idx} className="mts-surface-card rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
            <CardContent className="p-4 space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <Skeleton className="w-10 h-10 rounded-xl shrink-0" />
                  <div className="space-y-1.5">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-24" />
                  </div>
                </div>
                <Skeleton className="h-5 w-20 rounded-lg shrink-0" />
              </div>
              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-3 w-12" />
                </div>
                <Skeleton className="h-2 w-full rounded-full" />
              </div>
              <div className="grid grid-cols-4 gap-2 pt-1">
                {Array.from({ length: 4 }).map((__, s) => (
                  <div key={s} className="p-2 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border-subtle)] flex flex-col items-center gap-1">
                    <Skeleton className="h-2.5 w-10" />
                    <Skeleton className="h-4 w-6" />
                  </div>
                ))}
              </div>
              <div className="space-y-2 pt-2 border-t border-[var(--border-subtle)]">
                <Skeleton className="h-11 w-full rounded-xl" />
                <Skeleton className="h-11 w-full rounded-xl" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

/**
 * Repair Assignments Tab Skeleton (Technician Manager Console)
 */
export function TechnicianManagerAssignmentsSkeleton({
  rows = 6,
  isCollapsed = false,
}: {
  rows?: number;
  isCollapsed?: boolean;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading repair assignment queue"
      className="space-y-3"
    >
      <span className="sr-only">Loading repair assignment queue...</span>
      {/* Mobile/Tablet Cards (< lg) */}
      <div className="block lg:hidden space-y-3">
        {Array.from({ length: Math.min(rows, 4) }).map((_, i) => (
          <Card key={i} className="mts-surface-card rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-5 w-16 rounded-md" />
                </div>
                <Skeleton className="h-5 w-20 rounded-md" />
              </div>
              <div className="space-y-1.5 pt-1 border-t border-[var(--border-subtle)]">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-36" />
              </div>
              <div className="flex items-center justify-between pt-1">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-8 w-24 rounded-xl" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Desktop 6-Col Table (>= lg) */}
      <div className="mts-surface-card hidden lg:block rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="mts-table-header-row grid grid-cols-6 gap-3 px-4 py-3 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-16 ml-auto" />
        </div>
        <div className="divide-y divide-[var(--border-subtle)]">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="grid grid-cols-6 gap-3 items-center px-4 py-3.5">
              <div className="space-y-1">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-2.5 w-16" />
              </div>
              <div className="space-y-1">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-2.5 w-24" />
              </div>
              <Skeleton className="h-5 w-16 rounded-md" />
              <Skeleton className="h-5 w-24 rounded-md" />
              <Skeleton className={cn('h-4', isCollapsed ? 'w-28' : 'w-24')} />
              <Skeleton className="h-8 w-24 rounded-xl ml-auto" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Priority Management Tab Skeleton (Technician Manager Console)
 */
export function TechnicianManagerPrioritiesSkeleton({
  rows = 6,
  isCollapsed = false,
}: {
  rows?: number;
  isCollapsed?: boolean;
}) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading priority escalation queue"
      className="space-y-3"
    >
      <span className="sr-only">Loading priority escalation queue...</span>
      {/* Mobile/Tablet Cards (< lg) */}
      <div className="block lg:hidden space-y-3">
        {Array.from({ length: Math.min(rows, 4) }).map((_, i) => (
          <Card key={i} className="mts-surface-card rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-5 w-20 rounded-md" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-44" />
                <Skeleton className="h-3 w-36" />
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-8 w-28 rounded-xl" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Desktop Table (>= lg) */}
      <div className="mts-surface-card hidden lg:block rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="mts-table-header-row grid grid-cols-6 gap-3 px-4 py-3 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-20 ml-auto" />
        </div>
        <div className="divide-y divide-[var(--border-subtle)]">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="grid grid-cols-6 gap-3 items-center px-4 py-3.5">
              <Skeleton className="h-3.5 w-24" />
              <div className="space-y-1">
                <Skeleton className="h-3.5 w-32" />
                <Skeleton className="h-2.5 w-20" />
              </div>
              <Skeleton className="h-5 w-20 rounded-md" />
              <Skeleton className="h-5 w-24 rounded-md" />
              <Skeleton className={cn('h-3.5', isCollapsed ? 'w-28' : 'w-24')} />
              <Skeleton className="h-8 w-28 rounded-xl ml-auto" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Products & Parts Catalog Skeleton
 */
export function ProductsInventorySkeleton({ cards = 8 }: { cards?: number }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading products catalog"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5"
    >
      <span className="sr-only">Loading products catalog...</span>
      {Array.from({ length: cards }).map((_, i) => (
        <Card key={i} className="mts-surface-card rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <Skeleton className="aspect-square w-full rounded-none" />
          <CardContent className="p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5 flex-1">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-3 w-1/2" />
              </div>
              <Skeleton className="h-7 w-7 rounded-lg shrink-0" />
            </div>
            <div className="flex items-center justify-between pt-1">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-5 w-16 rounded-full" />
            </div>
            <Skeleton className="h-3 w-full" />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/**
 * Repair-Related Damage Records Skeleton (Supports grid and table view modes)
 */
export function RepairDamageRecordsSkeleton({
  viewMode = 'grid',
  rows = 6,
}: {
  viewMode?: 'grid' | 'table';
  rows?: number;
}) {
  if (viewMode === 'table') {
    return (
      <div
        role="status"
        aria-busy="true"
        aria-label="Loading damage records table"
        className="space-y-3"
      >
        <span className="sr-only">Loading damage records table...</span>
        <div className="block lg:hidden space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="mts-surface-card rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <Skeleton className="h-4 w-28" />
                  <Skeleton className="h-5 w-20 rounded-md" />
                </div>
                <Skeleton className="h-3.5 w-48" />
                <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-7 w-20 rounded-lg" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
        <div className="mts-surface-card hidden lg:block rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xs">
          <div className="mts-table-header-row grid grid-cols-7 gap-3 px-4 py-3 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800">
            {Array.from({ length: 7 }).map((_, idx) => (
              <Skeleton key={idx} className="h-3 w-20" />
            ))}
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {Array.from({ length: rows }).map((_, i) => (
              <div key={i} className="grid grid-cols-7 gap-3 items-center px-4 py-3.5">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-5 w-20 rounded-md" />
                <Skeleton className="h-3.5 w-20" />
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-5 w-16 rounded-md" />
                <Skeleton className="h-7 w-20 rounded-lg ml-auto" />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading damage records grid"
      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5"
    >
      <span className="sr-only">Loading damage records grid...</span>
      {Array.from({ length: rows }).map((_, i) => (
        <Card key={i} className="mts-surface-card rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <CardContent className="p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-28" />
                <Skeleton className="h-3 w-20" />
              </div>
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
              <Skeleton className="h-4 w-44" />
              <Skeleton className="h-3 w-full" />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Skeleton className="h-10 rounded-xl" />
              <Skeleton className="h-10 rounded-xl" />
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
              <Skeleton className="h-3 w-24" />
              <div className="flex gap-1.5">
                <Skeleton className="h-7 w-16 rounded-lg" />
                <Skeleton className="h-7 w-7 rounded-lg" />
              </div>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

/**
 * Manager Workload Tracker 6-Card Skeleton (Matches Specialist Workload & Capacity Tracker)
 */
export function ManagerWorkloadTrackerSkeleton({ cards = 6 }: { cards?: number }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading specialist workload tracker"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
    >
      <span className="sr-only">Loading specialist workload tracker...</span>
      {Array.from({ length: cards }).map((_, i) => (
        <div
          key={i}
          className="mts-surface-card p-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-3 min-w-0">
              <Skeleton className="w-10 h-10 rounded-2xl shrink-0" />
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-2.5 w-20" />
              </div>
            </div>
            <Skeleton className="h-5 w-16 rounded-full shrink-0" />
          </div>
          <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[var(--border-subtle)]">
            {Array.from({ length: 4 }).map((__, s) => (
              <div key={s} className="p-2 rounded-xl bg-[var(--surface-secondary)] flex flex-col items-center gap-1">
                <Skeleton className="h-2.5 w-8" />
                <Skeleton className="h-4 w-5" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}





