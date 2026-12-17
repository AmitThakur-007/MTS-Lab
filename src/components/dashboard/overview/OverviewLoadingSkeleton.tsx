import React from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { normalizeRole } from '@/lib/roles';

interface OverviewLoadingSkeletonProps {
  role?: string;
}

function KpiRowSkeleton({ count = 4, cols = 'lg:grid-cols-4' }: { count?: number; cols?: string }) {
  return (
    <div className={`grid grid-cols-1 min-[420px]:grid-cols-2 ${cols} gap-3 sm:gap-4`}>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="mts-surface-card bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card shadow-xs space-y-3"
        >
          <div className="flex items-start justify-between gap-3">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-8 rounded-xl shrink-0" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-7 w-20" />
            <Skeleton className="h-3 w-28" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ChartCardSkeleton({ height = 'h-60' }: { height?: string }) {
  return (
    <div className="mts-surface-card bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-52" />
        </div>
        <Skeleton className="h-6 w-20 rounded-lg shrink-0" />
      </div>
      <div className={`w-full flex items-end gap-2.5 pt-4 ${height}`}>
        {[42, 68, 35, 86, 54, 92, 48, 74, 62, 78].map((h, i) => (
          <div key={i} className="flex-1 flex flex-col items-center justify-end gap-1.5 h-full">
            <Skeleton className="w-full rounded-t-md" style={{ height: `${h}%` }} />
            <Skeleton className="h-2 w-4 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

function ListWidgetSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="mts-surface-card bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-48" />
        </div>
        <Skeleton className="h-7 w-20 rounded-lg shrink-0" />
      </div>
      <div className="space-y-2.5">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border-subtle)]"
          >
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Skeleton className="h-8 w-8 rounded-lg shrink-0" />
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

function TableWidgetSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="mts-surface-card bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl overflow-hidden shadow-xs">
      <div className="p-4 sm:p-5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3">
        <div className="space-y-1.5">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-56" />
        </div>
        <Skeleton className="h-8 w-24 rounded-xl shrink-0" />
      </div>
      <div className="divide-y divide-[var(--border-subtle)]">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <Skeleton className="h-8 w-8 rounded-lg shrink-0" />
              <div className="space-y-1.5 min-w-0 flex-1 max-w-xs">
                <Skeleton className="h-3.5 w-36 max-w-full" />
                <Skeleton className="h-2.5 w-24 max-w-full" />
              </div>
            </div>
            <Skeleton className="h-3.5 w-28 hidden sm:block" />
            <Skeleton className="h-6 w-20 rounded-md hidden md:block" />
            <Skeleton className="h-4 w-16 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}

export const OverviewLoadingSkeleton: React.FC<OverviewLoadingSkeletonProps> = ({ role }) => {
  const normalizedRole = normalizeRole(role || 'ADMIN');

  const renderRoleBodySkeleton = () => {
    switch (normalizedRole) {
      case 'SUPER_ADMIN':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <KpiRowSkeleton count={4} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ChartCardSkeleton />
              <ChartCardSkeleton />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-1">
                <ListWidgetSkeleton rows={4} />
              </div>
              <div className="lg:col-span-2">
                <ListWidgetSkeleton rows={4} />
              </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ListWidgetSkeleton rows={3} />
              <ListWidgetSkeleton rows={3} />
            </div>
            <TableWidgetSkeleton rows={5} />
          </div>
        );

      case 'ADMIN':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <KpiRowSkeleton count={4} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ChartCardSkeleton />
              <ChartCardSkeleton />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ListWidgetSkeleton rows={4} />
              <ListWidgetSkeleton rows={4} />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ListWidgetSkeleton rows={3} />
              <ListWidgetSkeleton rows={3} />
            </div>
            <ListWidgetSkeleton rows={4} />
            <TableWidgetSkeleton rows={5} />
          </div>
        );

      case 'MANAGER':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ChartCardSkeleton />
              <ChartCardSkeleton />
            </div>
            <ListWidgetSkeleton rows={4} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ListWidgetSkeleton rows={3} />
              <ListWidgetSkeleton rows={3} />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ListWidgetSkeleton rows={3} />
              <ListWidgetSkeleton rows={3} />
            </div>
            <TableWidgetSkeleton rows={5} />
          </div>
        );

      case 'HEAD_TECHNICIAN':
      case 'LEAD_TECHNICIAN':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ChartCardSkeleton />
              <ListWidgetSkeleton rows={4} />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ListWidgetSkeleton rows={4} />
              <TableWidgetSkeleton rows={4} />
            </div>
          </div>
        );

      case 'TECHNICIAN':
      case 'TECHNICAL_ASSISTANT':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <ListWidgetSkeleton rows={4} />
          </div>
        );

      case 'RECEPTIONIST':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <KpiRowSkeleton count={3} cols="lg:grid-cols-3" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ChartCardSkeleton />
              <ListWidgetSkeleton rows={4} />
            </div>
            <TableWidgetSkeleton rows={5} />
          </div>
        );

      case 'ACCOUNTANT':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <KpiRowSkeleton count={3} cols="lg:grid-cols-3" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ChartCardSkeleton />
              <ChartCardSkeleton />
            </div>
            <TableWidgetSkeleton rows={5} />
          </div>
        );

      case 'INVENTORY_MANAGER':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <ListWidgetSkeleton rows={5} />
              </div>
              <div className="space-y-6">
                <ListWidgetSkeleton rows={4} />
                <ListWidgetSkeleton rows={2} />
              </div>
            </div>
          </div>
        );

      case 'CUSTOMER':
      case 'USER':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={3} cols="sm:grid-cols-3" />
            <ListWidgetSkeleton rows={4} />
          </div>
        );

      default:
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <ChartCardSkeleton />
              <ListWidgetSkeleton rows={4} />
            </div>
            <TableWidgetSkeleton rows={5} />
          </div>
        );
    }
  };

  return (
    <div
      id="overview-loading-skeleton"
      data-role-skeleton={normalizedRole}
      role="status"
      aria-busy="true"
      aria-label="Loading dashboard overview"
      className="space-y-6"
    >
      <span className="sr-only">Loading dashboard overview...</span>
      {/* Role Header Skeleton (matches OverviewHeader.tsx) */}
      <div className="mts-surface-card bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5 flex-wrap">
              <Skeleton className="h-7 w-52 max-w-full rounded-lg" />
              <Skeleton className="h-5 w-24 rounded-lg" />
            </div>
            <Skeleton className="h-3.5 w-72 max-w-full rounded-md" />
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <Skeleton className="h-9 w-24 rounded-xl" />
            <Skeleton className="h-9 w-28 rounded-xl" />
          </div>
        </div>
      </div>

      {renderRoleBodySkeleton()}
    </div>
  );
};
