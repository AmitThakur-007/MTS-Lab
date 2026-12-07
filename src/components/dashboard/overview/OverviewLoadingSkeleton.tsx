import React from 'react';

export const OverviewLoadingSkeleton: React.FC = () => {
  return (
    <div id="overview-loading-skeleton" className="space-y-6 animate-pulse">
      {/* Header Skeleton */}
      <div className="mts-surface-card bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="h-6 w-48 bg-[var(--surface-secondary)] rounded-md" />
            <div className="h-4 w-32 bg-[var(--surface-hover)] rounded-md" />
          </div>
          <div className="flex gap-2">
            <div className="h-9 w-20 bg-[var(--surface-secondary)] rounded-xl" />
            <div className="h-9 w-28 bg-[var(--surface-secondary)] rounded-xl" />
          </div>
        </div>
      </div>

      {/* Top Stat Cards Skeleton */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="mts-surface-card bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-5 shadow-xs">
            <div className="flex justify-between items-start mb-3">
              <div className="h-4 w-20 bg-[var(--surface-secondary)] rounded-md" />
              <div className="h-8 w-8 bg-[var(--surface-hover)] rounded-lg" />
            </div>
            <div className="h-7 w-16 bg-[var(--surface-secondary)] rounded-md mb-2" />
            <div className="h-3 w-28 bg-[var(--surface-hover)] rounded-md" />
          </div>
        ))}
      </div>

      {/* Main Grid Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-5 h-72 shadow-xs">
          <div className="h-5 w-40 bg-[var(--surface-secondary)] rounded-md mb-4" />
          <div className="h-48 w-full bg-[var(--surface-hover)] rounded-xl" />
        </div>
        <div className="bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-5 h-72 shadow-xs">
          <div className="h-5 w-36 bg-[var(--surface-secondary)] rounded-md mb-4" />
          <div className="space-y-3">
            {[1, 2, 3, 4].map((j) => (
              <div key={j} className="h-8 w-full bg-[var(--surface-hover)] rounded-md" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
