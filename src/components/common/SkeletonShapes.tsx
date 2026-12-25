import React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export interface SkeletonRegionProps extends React.HTMLAttributes<HTMLDivElement> {
  label?: string;
  ariaLabel?: string;
  busy?: boolean;
}

/**
 * Accessible live-region wrapper for loading states.
 * Marks the loading region aria-busy with a single screen-reader label
 * while inner <Skeleton /> shapes remain aria-hidden="true".
 */
export function SkeletonRegion({
  label = 'Loading content...',
  ariaLabel,
  busy = true,
  className,
  children,
  ...props
}: SkeletonRegionProps) {
  return (
    <div
      role="status"
      aria-busy={busy ? 'true' : undefined}
      aria-label={ariaLabel || label}
      className={cn('min-w-0', className)}
      {...props}
    >
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

export interface SkeletonHeaderProps {
  hasIcon?: boolean;
  hasBadge?: boolean;
  hasSubtitle?: boolean;
  actionCount?: number;
  className?: string;
}

export function SkeletonHeader({
  hasIcon = false,
  hasBadge = true,
  hasSubtitle = true,
  actionCount = 2,
  className,
}: SkeletonHeaderProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'mts-surface-card bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 shadow-[var(--shadow)] flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0',
        className
      )}
    >
      <div className="flex items-start gap-3 min-w-0 flex-1">
        {hasIcon && <Skeleton className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl shrink-0" />}
        <div className="space-y-2 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Skeleton className="h-6 sm:h-7 w-48 sm:w-60 max-w-full rounded-lg" />
            {hasBadge && <Skeleton className="h-5 w-20 rounded-md shrink-0" />}
          </div>
          {hasSubtitle && <Skeleton className="h-3.5 w-64 sm:w-80 max-w-full rounded-md" />}
        </div>
      </div>
      {actionCount > 0 && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {Array.from({ length: actionCount }).map((_, idx) => (
            <Skeleton key={idx} className="h-9 sm:h-10 w-24 sm:w-28 rounded-xl" />
          ))}
        </div>
      )}
    </div>
  );
}

export interface SkeletonStatCardsProps {
  count?: number;
  columnsClassName?: string;
  compact?: boolean;
  hasSubtitle?: boolean;
  className?: string;
}

export function SkeletonStatCards({
  count = 4,
  columnsClassName = 'grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4',
  compact = false,
  hasSubtitle = true,
  className,
}: SkeletonStatCardsProps) {
  return (
    <div
      aria-hidden="true"
      className={cn('grid gap-3 sm:gap-4 min-w-0', columnsClassName, className)}
    >
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className={cn(
            'mts-surface-card bg-[var(--surface)] border border-[var(--line)] rounded-2xl shadow-[var(--shadow)] min-w-0',
            compact ? 'p-3 sm:p-3.5 space-y-2' : 'p-4 sm:p-5 space-y-3'
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <Skeleton className="h-3 w-20 sm:w-24 max-w-full" />
            <Skeleton className="h-7 w-7 sm:h-8 sm:w-8 rounded-xl shrink-0" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className={cn(compact ? 'h-6 w-14' : 'h-7 w-16 sm:w-20', 'max-w-full')} />
            {hasSubtitle && <Skeleton className="h-2.5 w-24 sm:w-28 max-w-full" />}
          </div>
        </div>
      ))}
    </div>
  );
}

export interface SkeletonFilterBarProps {
  filterCount?: number;
  hasAction?: boolean;
  className?: string;
}

export function SkeletonFilterBar({
  filterCount = 2,
  hasAction = false,
  className,
}: SkeletonFilterBarProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'mts-surface-card bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-3.5 sm:p-4 shadow-[var(--shadow)] flex flex-col lg:flex-row lg:items-center gap-2.5 sm:gap-3 min-w-0',
        className
      )}
    >
      <Skeleton className="h-10 flex-1 rounded-xl min-w-0" />
      {(filterCount > 0 || hasAction) && (
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap lg:flex-nowrap items-center gap-2 shrink-0">
          {Array.from({ length: filterCount }).map((_, idx) => (
            <Skeleton key={idx} className="h-10 w-full sm:w-32 lg:w-36 rounded-xl" />
          ))}
          {hasAction && (
            <Skeleton className="h-10 w-full sm:w-28 rounded-xl col-span-2 sm:col-span-1" />
          )}
        </div>
      )}
    </div>
  );
}

export interface SkeletonMobileCardsProps {
  cards?: number;
  columnsClassName?: string;
  hasFooter?: boolean;
  className?: string;
}

export function SkeletonMobileCards({
  cards = 4,
  columnsClassName = 'grid-cols-1 md:grid-cols-2',
  hasFooter = true,
  className,
}: SkeletonMobileCardsProps) {
  return (
    <div aria-hidden="true" className={cn('grid gap-3 min-w-0', columnsClassName, className)}>
      {Array.from({ length: cards }).map((_, idx) => (
        <div
          key={idx}
          className="mts-surface-card rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3 shadow-[var(--shadow)] min-w-0"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1.5 min-w-0 flex-1">
              <Skeleton className="h-4 w-32 max-w-full" />
              <Skeleton className="h-3 w-24 max-w-full" />
            </div>
            <Skeleton className="h-5 w-16 rounded-md shrink-0" />
          </div>
          <div className="space-y-1.5 pt-2 border-t border-[var(--line)]">
            <Skeleton className="h-3.5 w-44 max-w-full" />
            <Skeleton className="h-3 w-36 max-w-full" />
          </div>
          {hasFooter && (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--line)]">
              <Skeleton className="h-4 w-20" />
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-8 w-16 rounded-lg" />
                <Skeleton className="h-8 w-8 rounded-lg" />
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export interface SkeletonResponsiveTableProps {
  rows?: number;
  columns?: number;
  showMobileCards?: boolean;
  breakpoint?: 'md' | 'lg' | 'xl';
  mobileCardsCount?: number;
  className?: string;
}

export function SkeletonResponsiveTable({
  rows = 6,
  columns = 5,
  showMobileCards = true,
  breakpoint = 'lg',
  mobileCardsCount,
  className,
}: SkeletonResponsiveTableProps) {
  const safeCols = Math.max(2, Math.min(columns, 10));
  const desktopVisibility =
    breakpoint === 'md'
      ? showMobileCards
        ? 'hidden md:block'
        : 'block'
      : breakpoint === 'xl'
      ? showMobileCards
        ? 'hidden xl:block'
        : 'block'
      : showMobileCards
      ? 'hidden lg:block'
      : 'block';
  const mobileVisibility =
    breakpoint === 'md' ? 'md:hidden' : breakpoint === 'xl' ? 'xl:hidden' : 'lg:hidden';

  return (
    <div aria-hidden="true" className={cn('space-y-3 min-w-0 w-full', className)}>
      {showMobileCards && (
        <div className={mobileVisibility}>
          <SkeletonMobileCards cards={mobileCardsCount ?? Math.min(rows, 4)} />
        </div>
      )}

      <div
        className={cn(
          desktopVisibility,
          'mts-surface-card rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden shadow-[var(--shadow)] min-w-0'
        )}
      >
        <div
          className="mts-table-header-row grid gap-3 px-4 py-3 bg-[var(--raised)] border-b border-[var(--line)]"
          style={{ gridTemplateColumns: `repeat(${safeCols}, minmax(0, 1fr))` }}
        >
          {Array.from({ length: safeCols }).map((_, idx) => (
            <Skeleton
              key={idx}
              className={cn('h-3 w-20 max-w-full', idx === safeCols - 1 && 'ml-auto')}
            />
          ))}
        </div>
        <div className="divide-y divide-[var(--line)]">
          {Array.from({ length: rows }).map((_, rowIdx) => (
            <div
              key={rowIdx}
              className="grid gap-3 items-center px-4 py-3.5"
              style={{ gridTemplateColumns: `repeat(${safeCols}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: safeCols }).map((__, colIdx) => (
                <Skeleton
                  key={colIdx}
                  className={cn(
                    colIdx === 0
                      ? 'h-4 w-28 max-w-full'
                      : colIdx === safeCols - 1
                      ? 'h-7 w-16 rounded-lg ml-auto'
                      : 'h-3.5 w-24 max-w-full'
                  )}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export interface SkeletonFormProps {
  fields?: number;
  columns?: 1 | 2;
  hasHeader?: boolean;
  className?: string;
}

export function SkeletonForm({
  fields = 4,
  columns = 2,
  hasHeader = true,
  className,
}: SkeletonFormProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'mts-surface-card rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-6 shadow-[var(--shadow)] space-y-5 min-w-0',
        className
      )}
    >
      {hasHeader && (
        <div className="space-y-1.5 pb-3 border-b border-[var(--line)]">
          <Skeleton className="h-5 w-44 max-w-full" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
      )}
      <div
        className={cn(
          'grid gap-4',
          columns === 2 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
        )}
      >
        {Array.from({ length: fields }).map((_, idx) => (
          <div key={idx} className="space-y-2 min-w-0">
            <Skeleton className="h-3 w-24 max-w-full" />
            <Skeleton className="h-10 w-full rounded-xl" />
          </div>
        ))}
      </div>
      <div className="flex justify-end gap-2 pt-2">
        <Skeleton className="h-10 w-24 rounded-xl" />
        <Skeleton className="h-10 w-32 rounded-xl" />
      </div>
    </div>
  );
}

export interface SkeletonChartProps {
  heightClassName?: string;
  barCount?: number;
  className?: string;
}

const CHART_BAR_HEIGHTS = [42, 68, 35, 86, 54, 92, 48, 74, 62, 78, 52, 82];

export function SkeletonChart({
  heightClassName = 'h-56 sm:h-60',
  barCount = 10,
  className,
}: SkeletonChartProps) {
  const safeBars = Math.max(4, Math.min(barCount, CHART_BAR_HEIGHTS.length));
  return (
    <div
      aria-hidden="true"
      className={cn(
        'mts-surface-card bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 shadow-[var(--shadow)] space-y-4 min-w-0',
        className
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-1.5 min-w-0">
          <Skeleton className="h-4 w-36 sm:w-44 max-w-full" />
          <Skeleton className="h-3 w-48 sm:w-56 max-w-full" />
        </div>
        <Skeleton className="h-6 w-20 rounded-lg shrink-0" />
      </div>
      <div className={cn('w-full flex items-end gap-2 sm:gap-2.5 pt-4', heightClassName)}>
        {Array.from({ length: safeBars }).map((_, i) => (
          <div key={i} className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full min-w-0">
            <Skeleton
              className="w-full rounded-t-md"
              style={{ height: `${CHART_BAR_HEIGHTS[i % CHART_BAR_HEIGHTS.length]}%` }}
            />
            <Skeleton className="h-2 w-4 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

export interface SkeletonListProps {
  rows?: number;
  hasHeader?: boolean;
  compact?: boolean;
  className?: string;
}

export function SkeletonList({
  rows = 4,
  hasHeader = true,
  compact = false,
  className,
}: SkeletonListProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'mts-surface-card bg-[var(--surface)] border border-[var(--line)] rounded-2xl shadow-[var(--shadow)] min-w-0',
        compact ? 'p-3 space-y-2' : 'p-4 sm:p-5 space-y-4',
        className
      )}
    >
      {hasHeader && (
        <div className="flex items-center justify-between gap-2">
          <div className="space-y-1.5 min-w-0">
            <Skeleton className="h-4 w-36 sm:w-40 max-w-full" />
            <Skeleton className="h-3 w-44 sm:w-48 max-w-full" />
          </div>
          <Skeleton className="h-7 w-20 rounded-lg shrink-0" />
        </div>
      )}
      <div className="space-y-2.5">
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className={cn(
              'flex items-center justify-between gap-3 rounded-xl bg-[var(--raised)] border border-[var(--line)] min-w-0',
              compact ? 'p-2.5' : 'p-3'
            )}
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Skeleton className={cn(compact ? 'h-7 w-7' : 'h-8 w-8', 'rounded-lg shrink-0')} />
              <div className="space-y-1.5 min-w-0 flex-1">
                <Skeleton className="h-3.5 w-36 max-w-full" />
                <Skeleton className="h-2.5 w-24 max-w-full" />
              </div>
            </div>
            <Skeleton className="h-6 w-16 rounded-md shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}

export interface SkeletonModalProps {
  rows?: number;
  hasFooter?: boolean;
  className?: string;
}

export function SkeletonModal({
  rows = 3,
  hasFooter = true,
  className,
}: SkeletonModalProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'bg-[var(--modal-surface)] rounded-2xl p-4 sm:p-5 space-y-4 min-w-0',
        className
      )}
    >
      <div className="space-y-1.5 pb-3 border-b border-[var(--line)]">
        <Skeleton className="h-5 w-44 max-w-full" />
        <Skeleton className="h-3 w-64 max-w-full" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--line)] space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <Skeleton className="h-3.5 w-28 max-w-full" />
              <Skeleton className="h-4 w-16 rounded-md shrink-0" />
            </div>
            <Skeleton className="h-3 w-full" />
          </div>
        ))}
      </div>
      {hasFooter && (
        <div className="flex justify-end gap-2 pt-3 border-t border-[var(--line)]">
          <Skeleton className="h-9 w-20 rounded-xl" />
          <Skeleton className="h-9 w-24 rounded-xl" />
        </div>
      )}
    </div>
  );
}
