import React from 'react';
import { normalizeRole } from '@/lib/roles';
import {
  SkeletonRegion,
  SkeletonHeader,
  SkeletonStatCards,
  SkeletonChart,
  SkeletonList,
  SkeletonResponsiveTable,
} from '@/components/common/SkeletonShapes';

interface OverviewLoadingSkeletonProps {
  role?: string;
}

function KpiRowSkeleton({
  count = 4,
  columnsClassName = 'grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4',
}: {
  count?: number;
  columnsClassName?: string;
}) {
  return (
    <SkeletonStatCards
      count={count}
      columnsClassName={columnsClassName}
    />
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
              <SkeletonChart />
              <SkeletonChart />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-1">
                <SkeletonList rows={4} />
              </div>
              <div className="lg:col-span-2">
                <SkeletonList rows={4} />
              </div>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SkeletonList rows={3} />
              <SkeletonList rows={3} />
            </div>
            <SkeletonResponsiveTable rows={5} columns={5} breakpoint="md" />
          </div>
        );

      case 'ADMIN':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <KpiRowSkeleton count={4} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SkeletonChart />
              <SkeletonChart />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SkeletonList rows={4} />
              <SkeletonList rows={4} />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SkeletonList rows={3} />
              <SkeletonList rows={3} />
            </div>
            <SkeletonList rows={4} />
            <SkeletonResponsiveTable rows={5} columns={5} breakpoint="md" />
          </div>
        );

      case 'MANAGER':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SkeletonChart />
              <SkeletonChart />
            </div>
            <SkeletonList rows={4} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SkeletonList rows={3} />
              <SkeletonList rows={3} />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SkeletonList rows={3} />
              <SkeletonList rows={3} />
            </div>
            <SkeletonResponsiveTable rows={5} columns={5} breakpoint="md" />
          </div>
        );

      case 'HEAD_TECHNICIAN':
      case 'LEAD_TECHNICIAN':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SkeletonChart />
              <SkeletonList rows={4} />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SkeletonList rows={4} />
              <SkeletonResponsiveTable rows={4} columns={4} breakpoint="md" />
            </div>
          </div>
        );

      case 'TECHNICIAN':
      case 'TECHNICAL_ASSISTANT':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <SkeletonList rows={4} />
          </div>
        );

      case 'RECEPTIONIST':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <KpiRowSkeleton count={3} columnsClassName="grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-3" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SkeletonChart />
              <SkeletonList rows={4} />
            </div>
            <SkeletonResponsiveTable rows={5} columns={5} breakpoint="md" />
          </div>
        );

      case 'ACCOUNTANT':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <KpiRowSkeleton count={3} columnsClassName="grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-3" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SkeletonChart />
              <SkeletonChart />
            </div>
            <SkeletonResponsiveTable rows={5} columns={5} breakpoint="md" />
          </div>
        );

      case 'INVENTORY_MANAGER':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2">
                <SkeletonList rows={5} />
              </div>
              <div className="space-y-6">
                <SkeletonList rows={4} />
                <SkeletonList rows={2} />
              </div>
            </div>
          </div>
        );

      case 'CUSTOMER':
      case 'USER':
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={3} columnsClassName="grid-cols-1 sm:grid-cols-3" />
            <SkeletonList rows={4} />
          </div>
        );

      default:
        return (
          <div className="space-y-6">
            <KpiRowSkeleton count={4} />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SkeletonChart />
              <SkeletonList rows={4} />
            </div>
            <SkeletonResponsiveTable rows={5} columns={5} breakpoint="md" />
          </div>
        );
    }
  };

  return (
    <SkeletonRegion
      id="overview-loading-skeleton"
      data-role-skeleton={normalizedRole}
      label="Loading dashboard overview..."
      ariaLabel="Loading dashboard overview"
      className="space-y-6 bg-[var(--bg)] motion-reduce:animate-none"
    >
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl overflow-hidden">
        <SkeletonHeader hasBadge actionCount={2} className="border-0 shadow-none" />
      </div>
      {renderRoleBodySkeleton()}
    </SkeletonRegion>
  );
};
