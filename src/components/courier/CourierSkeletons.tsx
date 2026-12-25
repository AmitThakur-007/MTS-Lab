import React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

export function CourierMetricsSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading courier summary metrics"
      className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 min-w-0 motion-reduce:animate-none"
    >
      <span className="sr-only">Loading courier summary metrics...</span>
      {Array.from({ length: 6 }).map((_, idx) => (
        <div
          key={idx}
          aria-hidden="true"
          className="mts-surface-card rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3.5 shadow-2xs space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <Skeleton className="h-2.5 w-16" />
            <Skeleton className="h-3.5 w-3.5 rounded" />
          </div>
          <div className="flex items-baseline gap-2">
            <Skeleton className="h-6 w-10" />
            <Skeleton className="h-2.5 w-12" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CourierRecordsSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading courier shipments"
      className="space-y-3 motion-reduce:animate-none"
    >
      <span className="sr-only">Loading courier shipments...</span>
      {/* Desktop & Small Laptop 9-Column Table Skeleton (lg+) */}
      <div
        aria-hidden="true"
        className="mts-surface-card hidden lg:block rounded-2xl border border-[var(--line)] overflow-hidden bg-[var(--surface)] shadow-2xs"
      >
        <div className="mts-table-header-row grid grid-cols-9 gap-2.5 px-3 py-2.5 bg-[var(--raised)] border-b border-[var(--line)]">
          <Skeleton className="h-3 w-4" />
          <Skeleton className="h-3 w-10" />
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-14" />
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-14" />
          <Skeleton className="h-3 w-16 ml-auto" />
        </div>
        <div className="divide-y divide-[var(--line)]">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="grid grid-cols-9 gap-2.5 items-center px-3 py-3">
              <Skeleton className="h-4 w-4 rounded" />
              <Skeleton className="h-5 w-10 rounded-full" />
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-2.5 w-20" />
              </div>
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3 w-20" />
              </div>
              <Skeleton className="h-3.5 w-16" />
              <div className="space-y-1.5">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-4 w-20 rounded" />
              </div>
              <Skeleton className="h-5 w-20 rounded-full" />
              <div className="space-y-1">
                <Skeleton className="h-3.5 w-14" />
                <Skeleton className="h-2.5 w-10" />
              </div>
              <div className="flex justify-end gap-1">
                <Skeleton className="h-7 w-14 rounded-lg" />
                <Skeleton className="h-7 w-7 rounded-lg" />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Mobile & Tablet Cards Skeleton (< lg) */}
      <div aria-hidden="true" className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3">
        {Array.from({ length: Math.min(rows, 4) }).map((_, idx) => (
          <div
            key={idx}
            className="mts-surface-card p-3.5 sm:p-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] space-y-3 shadow-2xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <Skeleton className="h-4 w-4 mt-0.5 rounded" />
                <Skeleton className="h-5 w-10 rounded-full" />
                <div className="space-y-1.5">
                  <Skeleton className="h-3.5 w-28" />
                  <Skeleton className="h-3 w-24" />
                </div>
              </div>
              <Skeleton className="h-5 w-20 rounded-full" />
            </div>
            <div className="pt-2.5 border-t border-[var(--line)] space-y-2">
              <div className="flex justify-between gap-2">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3 w-20" />
              </div>
              <Skeleton className="h-8 w-36 rounded-lg" />
              <Skeleton className={cn('h-9 w-full rounded-xl')} />
            </div>
            <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[var(--line)]">
              <Skeleton className="h-5 w-24" />
              <div className="flex items-center gap-1.5">
                <Skeleton className="h-10 w-16 rounded-lg" />
                <Skeleton className="h-10 w-10 rounded-lg" />
                <Skeleton className="h-10 w-10 rounded-lg" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
