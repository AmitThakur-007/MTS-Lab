import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Wrench,
  Clock,
  CheckCircle2,
  AlertTriangle,
  ArrowRightLeft,
  CalendarCheck,
  ArrowRight,
  ShieldAlert,
  Layers
} from 'lucide-react';
import { OverviewData } from './types';
import { OverviewStatCard } from './OverviewStatCard';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { formatDeviceName } from '@/lib/device';

interface TechnicianOverviewProps {
  data: OverviewData;
}

export const TechnicianOverview: React.FC<TechnicianOverviewProps> = ({ data }) => {
  const navigate = useNavigate();
  const tech = data.technicianCockpit;
  const myRepairs = tech.myActiveRepairs || [];
  const incomingTransfers = tech.incomingTransfers || [];

  return (
    <div className="space-y-6 min-w-0" id="technician-overview-layout">
      {/* 1. Technician Workbench KPI Cards */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <OverviewStatCard
          title="My Active Bench"
          value={tech.assignedToMeTotal}
          subtitle={`${tech.myInProgressCount} in progress • ${tech.myWaitingPartsCount} waiting parts`}
          icon={Wrench}
          colorScheme="blue"
          badgeText={tech.myUrgentCount > 0 ? `${tech.myUrgentCount} Urgent` : undefined}
          badgeVariant="destructive"
          onClick={() => navigate('/dashboard/repairs')}
        />

        <OverviewStatCard
          title="Completed Today"
          value={`+${tech.myCompletedTodayCount}`}
          subtitle="Successfully repaired jobs"
          icon={CheckCircle2}
          colorScheme="emerald"
          badgeText="NPT Today"
          onClick={() => navigate('/dashboard/repairs')}
        />

        <OverviewStatCard
          title="Incoming Transfers"
          value={incomingTransfers.length}
          subtitle="Requests sent to your bench"
          icon={ArrowRightLeft}
          colorScheme={incomingTransfers.length > 0 ? 'purple' : 'gray'}
          badgeText={incomingTransfers.length > 0 ? 'Review' : undefined}
          onClick={() => navigate('/dashboard/repairs')}
        />

        <OverviewStatCard
          title="My Attendance Today"
          value={tech.todayAttendance?.status || 'NOT MARKED'}
          subtitle={`Monthly Attendance Rate: ${tech.attendanceRate}%`}
          icon={CalendarCheck}
          colorScheme={tech.todayAttendance?.status === 'PRESENT' ? 'teal' : 'amber'}
          onClick={() => navigate('/dashboard/attendance')}
        />
      </div>

      {/* 2. Incoming Transfer Request Banner (if any) */}
      {incomingTransfers.length > 0 && (
        <div className="p-4 rounded-2xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mts-shell-card">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-[var(--surface-primary)] border border-[var(--accent-border)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] shrink-0">
              <ArrowRightLeft className="w-4 h-4" />
            </div>
            <div>
              <div className="text-sm font-bold text-[var(--text-primary)]">
                You have {incomingTransfers.length} repair transfer request(s) awaiting response
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Another technician has requested to hand over repair responsibilities to you.
              </p>
            </div>
          </div>
          <Button
            size="sm"
            variant="accent"
            onClick={() => navigate('/dashboard/repairs')}
            className="text-xs h-8.5 px-3.5 rounded-xl shrink-0"
          >
            <span>Review Transfers</span>
            <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </Button>
        </div>
      )}

      {/* 3. My Active Repair Queue */}
      <div className="bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card">
        <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-[var(--status-info-bg)] border border-[var(--status-info-border)] text-[var(--status-info)] shrink-0">
              <Wrench className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] tracking-tight">
                My Active Repair Queue
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Devices assigned to your bench for diagnosis &amp; repair
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate('/dashboard/repairs')}
            className="text-xs font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-light)] hover:bg-[var(--accent-subtle)] h-8 px-2.5 rounded-xl shrink-0"
          >
            <span>View All</span>
            <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </Button>
        </div>

        {myRepairs.length === 0 ? (
          <div className="py-8 text-center bg-[var(--surface-secondary)] rounded-xl border border-dashed border-[var(--border-default)]">
            <CheckCircle2 className="w-8 h-8 mx-auto text-[var(--status-success)] mb-2 opacity-90" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">Your bench is all clear!</p>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              No active pending repairs assigned to you right now.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {myRepairs.map((repair) => (
              <div
                key={repair.id}
                onClick={() => navigate(`/dashboard/repairs?search=${repair.repairNumber}`)}
                className="p-3 sm:p-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] hover:border-[var(--accent-border)] transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="font-mono text-xs font-bold text-[var(--accent-primary)] dark:text-[var(--accent-light)]">{repair.repairNumber}</span>
                    {['URGENT', 'HIGH'].includes((repair.priority || '').toUpperCase()) && (
                      <StatusBadge status={repair.priority} kind="priority" />
                    )}
                    <StatusBadge status={repair.status} kind="repair" />
                  </div>
                  <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] break-words">
                    {formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName}
                    <span className="text-[var(--text-muted)] font-normal ml-1.5">
                      — {repair.customerName}
                    </span>
                  </div>
                  {repair.problemDescription && (
                    <p className="text-xs text-[var(--text-muted)] line-clamp-1 mt-0.5">
                      Problem: {repair.problemDescription}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0 pt-1.5 sm:pt-0 border-t sm:border-t-0 border-[var(--border-subtle)]">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs font-semibold rounded-xl"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/dashboard/repairs?search=${repair.repairNumber}`);
                    }}
                  >
                    <span>Work on Job</span>
                    <ArrowRight className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
