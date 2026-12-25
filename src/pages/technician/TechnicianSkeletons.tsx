import React from 'react';
import { Card, CardHeader, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

/**
 * Shared Compact Technician Header Skeleton (matches TechnicianHeader.tsx)
 */
export const TechnicianHeaderSkeleton: React.FC<{
  showBadge?: boolean;
  showAction?: boolean;
  titleWidthClass?: string;
  subtitleWidthClass?: string;
}> = ({
  showBadge = false,
  showAction = true,
  titleWidthClass = 'w-36',
  subtitleWidthClass = 'w-44',
}) => {
  return (
    <div
      aria-hidden="true"
      className="mts-surface-card w-full min-w-0 max-w-full bg-[var(--surface)] border border-[var(--line)] rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 transition-colors"
    >
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 sm:gap-3.5 min-w-0">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <Skeleton className={`h-6 ${titleWidthClass} max-w-full rounded-md`} />
            {showBadge && <Skeleton className="h-5 w-20 rounded-md" />}
          </div>
          <Skeleton className={`h-4 ${subtitleWidthClass} max-w-full rounded`} />
        </div>

        <div className="flex flex-col sm:flex-row sm:flex-wrap xl:flex-nowrap items-stretch sm:items-center gap-2 sm:gap-2.5 w-full lg:w-auto lg:shrink-0 sm:justify-start lg:justify-end min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 shrink-0">
            <Skeleton className="h-6 w-14 rounded-full" />
            <Skeleton className="h-4 w-28 rounded" />
          </div>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
            <Skeleton className="h-11 lg:h-10 w-full sm:w-24 rounded-xl" />
            {showAction && <Skeleton className="h-11 lg:h-10 w-full sm:w-32 rounded-xl" />}
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * Metric Cards Skeleton (6-card grid for Overview)
 */
export const TechnicianMetricCardsSkeleton: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4"
    >
      {[1, 2, 3, 4, 5, 6].map((i) => (
        <div
          key={i}
          className="mts-surface-card p-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] flex flex-col justify-between gap-3 shadow-xs min-h-[120px]"
        >
          <div className="flex items-center justify-between">
            <Skeleton className="w-9 h-9 rounded-xl" />
            <Skeleton className="h-5 w-16 rounded-md" />
          </div>
          <div className="space-y-1.5">
            <Skeleton className="h-7 w-12 rounded-md" />
            <Skeleton className="h-3 w-24 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
};

/**
 * Single Repair Card Skeleton matching real Card layout
 */
export const TechnicianRepairCardSkeleton: React.FC = () => {
  return (
    <Card
      aria-hidden="true"
      className="mts-surface-card rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-xs overflow-hidden flex flex-col justify-between"
    >
      <CardHeader className="p-4 pb-3 border-b border-[var(--line)] space-y-2.5 bg-[var(--raised)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-6 w-24 rounded-lg" />
            <Skeleton className="h-5 w-14 rounded-md" />
            <Skeleton className="h-5 w-12 rounded-md" />
          </div>
          <Skeleton className="h-6 w-24 rounded-md" />
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-5 space-y-3.5 flex-1 flex flex-col justify-between">
        <div className="space-y-2.5">
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-48 max-w-full rounded" />
            <Skeleton className="h-3.5 w-36 max-w-full rounded" />
          </div>

          <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--line)] space-y-1.5">
            <Skeleton className="h-2.5 w-16 rounded" />
            <Skeleton className="h-3.5 w-full rounded" />
            <Skeleton className="h-3.5 w-3/4 rounded" />
          </div>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <div className="space-y-1">
              <Skeleton className="h-2.5 w-12 rounded" />
              <Skeleton className="h-3.5 w-20 rounded" />
            </div>
            <div className="space-y-1">
              <Skeleton className="h-2.5 w-14 rounded" />
              <Skeleton className="h-3.5 w-20 rounded" />
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 pt-3 border-t border-[var(--line)]">
          <Skeleton className="h-9 flex-1 rounded-xl" />
          <Skeleton className="h-9 w-16 rounded-xl" />
          <Skeleton className="h-9 w-9 rounded-xl" />
        </div>
      </CardContent>
    </Card>
  );
};

/**
 * Repairs Bench Table Skeleton
 */
export const TechnicianTableSkeleton: React.FC = () => {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading repairs table"
      className="mts-surface-card rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden shadow-xs min-w-0 motion-reduce:animate-none"
    >
      <span className="sr-only">Loading repairs table...</span>
      <div className="mts-table-scroll" aria-hidden="true">
        <table className="w-full min-w-[820px] xl:min-w-0 text-left text-xs">
          <thead className="mts-table-header-row border-b border-[var(--line)] bg-[var(--raised)]">
            <tr>
              <th className="py-3 px-4"><Skeleton className="h-3 w-16 rounded" /></th>
              <th className="py-3 px-4"><Skeleton className="h-3 w-24 rounded" /></th>
              <th className="py-3 px-4"><Skeleton className="h-3 w-20 rounded" /></th>
              <th className="py-3 px-4"><Skeleton className="h-3 w-28 rounded" /></th>
              <th className="py-3 px-4"><Skeleton className="h-3 w-14 rounded" /></th>
              <th className="py-3 px-4"><Skeleton className="h-3 w-16 rounded" /></th>
              <th className="py-3 px-4"><Skeleton className="h-3 w-18 rounded" /></th>
              <th className="py-3 px-4 text-right"><Skeleton className="h-3 w-16 ml-auto rounded" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line)]">
            {[1, 2, 3, 4, 5, 6].map((i) => (
              <tr key={i}>
                <td className="py-4 px-4"><Skeleton className="h-4 w-20 rounded" /></td>
                <td className="py-4 px-4"><Skeleton className="h-4 w-28 rounded" /></td>
                <td className="py-4 px-4"><Skeleton className="h-4 w-24 rounded" /></td>
                <td className="py-4 px-4"><Skeleton className="h-4 w-36 rounded" /></td>
                <td className="py-4 px-4"><Skeleton className="h-5 w-14 rounded-md" /></td>
                <td className="py-4 px-4"><Skeleton className="h-5 w-20 rounded-md" /></td>
                <td className="py-4 px-4"><Skeleton className="h-4 w-16 rounded" /></td>
                <td className="py-4 px-4 text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    <Skeleton className="h-7 w-14 rounded-lg" />
                    <Skeleton className="h-7 w-7 rounded-lg" />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/**
 * Full Technician Overview Skeleton
 */
export const TechnicianOverviewSkeleton: React.FC = () => {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading technician dashboard overview"
      className="space-y-6 pb-20 w-full min-w-0 max-w-7xl mx-auto pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] overflow-x-clip motion-reduce:animate-none"
    >
      <span className="sr-only">Loading dashboard...</span>
      <TechnicianHeaderSkeleton
        titleWidthClass="w-36"
        subtitleWidthClass="w-40"
        showAction={true}
      />

      {/* 6-Metric Cards */}
      <TechnicianMetricCardsSkeleton />

      {/* Urgent Action Queue Skeleton */}
      <div
        aria-hidden="true"
        className="mts-surface-card rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-xs p-5 space-y-4"
      >
        <div className="flex items-center justify-between pb-3 border-b border-[var(--line)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <Skeleton className="w-8 h-8 rounded-xl shrink-0" />
            <div className="space-y-1 min-w-0">
              <Skeleton className="h-5 w-44 max-w-full rounded" />
              <Skeleton className="h-3.5 w-64 max-w-full rounded" />
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="mts-surface-card p-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] space-y-3">
              <div className="flex justify-between items-center">
                <Skeleton className="h-5 w-24 rounded" />
                <Skeleton className="h-5 w-14 rounded-md" />
              </div>
              <Skeleton className="h-4 w-36 max-w-full rounded" />
              <Skeleton className="h-8 w-full rounded-xl" />
              <Skeleton className="h-8 w-full rounded-xl" />
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Grid Skeleton (Performance & Attendance) */}
      <div aria-hidden="true" className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="mts-surface-card lg:col-span-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs space-y-5">
          <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--line)]">
            <Skeleton className="w-8 h-8 rounded-xl shrink-0" />
            <div className="space-y-1 min-w-0">
              <Skeleton className="h-4 w-44 max-w-full rounded" />
              <Skeleton className="h-3 w-56 max-w-full rounded" />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="p-4 rounded-2xl bg-[var(--raised)] border border-[var(--line)] space-y-2">
                <Skeleton className="h-3 w-16 rounded" />
                <Skeleton className="h-7 w-12 rounded" />
                <Skeleton className="h-2.5 w-20 rounded" />
              </div>
            ))}
          </div>
          <div className="pt-4 border-t border-[var(--line)] space-y-3">
            <div className="flex items-center justify-between">
              <Skeleton className="h-3 w-48 max-w-full rounded" />
              <Skeleton className="h-3 w-24 rounded" />
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
              {[1, 2, 3, 4, 5, 6].map((cat) => (
                <div key={cat} className="p-2.5 rounded-xl bg-[var(--raised)] border border-[var(--line)] flex flex-col items-center gap-1.5">
                  <Skeleton className="h-4 w-4 rounded" />
                  <Skeleton className="h-2.5 w-14 rounded" />
                  <Skeleton className="h-4 w-6 rounded" />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="mts-surface-card rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 shadow-xs flex flex-col justify-between space-y-4">
          <div className="flex items-center gap-2.5 pb-3 border-b border-[var(--line)]">
            <Skeleton className="w-8 h-8 rounded-xl shrink-0" />
            <div className="space-y-1 min-w-0">
              <Skeleton className="h-4 w-36 max-w-full rounded" />
              <Skeleton className="h-3 w-40 max-w-full rounded" />
            </div>
          </div>
          <div className="space-y-3 flex-1">
            <Skeleton className="h-11 w-full rounded-2xl" />
            <div className="grid grid-cols-2 gap-2">
              <Skeleton className="h-14 rounded-xl" />
              <Skeleton className="h-14 rounded-xl" />
            </div>
            <Skeleton className="h-14 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-9 w-full rounded-xl" />
        </div>
      </div>
    </div>
  );
};

/**
 * Full Technician Repairs Bench Skeleton
 */
export const TechnicianRepairsSkeleton: React.FC<{ viewMode?: 'CARDS' | 'TABLE' }> = ({ viewMode = 'CARDS' }) => {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading technician repairs bench"
      className="space-y-6 pb-24 w-full min-w-0 max-w-7xl mx-auto pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] overflow-x-clip motion-reduce:animate-none"
    >
      <span className="sr-only">Loading repairs...</span>
      <TechnicianHeaderSkeleton
        titleWidthClass="w-28"
        subtitleWidthClass="w-52"
        showBadge={true}
        showAction={false}
      />

      {/* Date Filter Bar Skeleton */}
      <div
        aria-hidden="true"
        className="mts-surface-card p-4 sm:p-5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3"
      >
        <Skeleton className="h-5 w-48 max-w-full rounded" />
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-8 w-20 rounded-xl" />
          ))}
        </div>
      </div>

      {/* Status Tabs Navigation Skeleton */}
      <div
        aria-hidden="true"
        className="mts-surface-card p-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-xs flex items-center gap-2 overflow-x-auto no-scrollbar"
      >
        {[1, 2, 3, 4, 5, 6, 7].map((i) => (
          <Skeleton key={i} className="h-8 w-28 rounded-xl shrink-0" />
        ))}
      </div>

      {/* Toolbar Skeleton */}
      <div
        aria-hidden="true"
        className="mts-surface-card p-4 sm:p-5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-xs space-y-3"
      >
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <Skeleton className="h-10 flex-1 rounded-xl" />
          <div className="flex flex-wrap gap-2">
            <Skeleton className="h-10 w-32 rounded-xl" />
            <Skeleton className="h-10 w-32 rounded-xl" />
            <Skeleton className="h-10 w-20 rounded-xl" />
          </div>
        </div>
      </div>

      {/* Grid or Table Skeleton */}
      {viewMode === 'CARDS' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <TechnicianRepairCardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <TechnicianTableSkeleton />
      )}
    </div>
  );
};

/**
 * Full Technician Transfers Skeleton
 */
export const TechnicianTransfersSkeleton: React.FC = () => {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading technician transfer requests"
      className="space-y-6 pb-24 w-full min-w-0 max-w-7xl mx-auto pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] overflow-x-clip motion-reduce:animate-none"
    >
      <span className="sr-only">Loading transfers...</span>
      <TechnicianHeaderSkeleton
        titleWidthClass="w-28"
        subtitleWidthClass="w-48"
        showBadge={false}
        showAction={true}
      />

      {/* 4 Transfer Stats Skeleton */}
      <div aria-hidden="true" className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="mts-surface-card p-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] space-y-3 min-h-[110px]">
            <div className="flex justify-between items-center">
              <Skeleton className="w-9 h-9 rounded-xl" />
              <Skeleton className="h-5 w-16 rounded-md" />
            </div>
            <div className="space-y-1">
              <Skeleton className="h-6 w-10 rounded" />
              <Skeleton className="h-3 w-24 rounded" />
            </div>
          </div>
        ))}
      </div>

      {/* Tabs and Search Toolbar Skeleton */}
      <div
        aria-hidden="true"
        className="mts-surface-card p-4 sm:p-5 rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-xs space-y-3.5"
      >
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="flex gap-2 overflow-x-auto no-scrollbar">
            <Skeleton className="h-9 w-36 rounded-xl shrink-0" />
            <Skeleton className="h-9 w-36 rounded-xl shrink-0" />
            <Skeleton className="h-9 w-36 rounded-xl shrink-0" />
          </div>
          <Skeleton className="h-9 w-full sm:w-48 rounded-xl" />
        </div>
      </div>

      {/* Transfer Cards Grid Skeleton */}
      <div aria-hidden="true" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <Card key={i} className="mts-surface-card rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 space-y-3.5">
            <div className="flex justify-between items-center pb-2 border-b border-[var(--line)]">
              <Skeleton className="h-5 w-24 rounded-lg" />
              <Skeleton className="h-5 w-16 rounded-md" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-32 max-w-full rounded" />
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-3 w-28 max-w-full rounded" />
            </div>
            <Skeleton className="h-9 w-full rounded-xl" />
          </Card>
        ))}
      </div>
    </div>
  );
};
