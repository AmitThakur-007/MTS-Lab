import React from 'react';
import {
  Clock,
  Calendar,
  AlertTriangle,
  UserCheck,
  Timer,
  CheckCircle2,
  Hourglass
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  getRepairTimelineMetrics,
  RepairTimelineMetrics,
  formatElapsedDuration,
} from '@/lib/repairTimeline';
import { cn } from '@/lib/utils';
import { Tooltip } from '@/components/ui/tooltip';

interface RepairTimelineProps {
  repair: any;
  now?: Date;
  onFilterUnassigned?: () => void;
  onFilterProlonged?: () => void;
}

/**
 * Desktop Table Timeline Column Component
 * Displays Device Received, Technician Assigned, Time Since Received, Time Until Assignment,
 * Time Since Assignment, and Latency Alert Indicators.
 */
export const RepairTimelineTableCell: React.FC<RepairTimelineProps> = ({ repair, now = new Date() }) => {
  const metrics: RepairTimelineMetrics = getRepairTimelineMetrics(repair, now);
  const {
    receivedAtFormatted,
    assignedAtFormatted,
    timeSinceReceived,
    timeUntilAssignment,
    timeSinceAssignment,
    isAssigned,
    latency,
  } = metrics;

  return (
    <div className="py-1 min-w-[210px] max-w-[280px] space-y-1.5 text-xs text-[var(--ink-2)]">
      {/* 1. Device Received Row */}
      <div className="flex items-start gap-1.5">
        <Tooltip content="Device Received at Laboratory" side="top">
          <div className="p-1 rounded-md bg-[var(--info-soft)] text-[var(--info)] border border-[var(--line)] shrink-0 mt-0.5">
            <Calendar className="h-3 w-3" />
          </div>
        </Tooltip>
        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-2)]">Received</span>
            <span className="text-[11px] font-semibold text-[var(--ink-2)]">{receivedAtFormatted}</span>
          </div>
          <div className="text-[11px] font-bold text-[var(--ink)] mt-0.5 flex items-center gap-1">
            <Clock className="h-2.5 w-2.5 text-[var(--ink-2)]" />
            <span className="truncate">{timeSinceReceived}</span>
            <span className="text-[11px] font-normal text-[var(--ink-2)]">ago</span>
          </div>
        </div>
      </div>

      {/* 2. Technician Assigned & Latency Row */}
      <div className="flex items-start gap-1.5 pt-1 border-t border-[var(--line)]">
        <Tooltip content={isAssigned ? "Technician Assigned" : "Assignment Pending"} side="top">
          <div
            className={cn(
              "p-1 rounded-md border border-[var(--line)] shrink-0 mt-0.5",
              isAssigned
                ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                : (latency.isProlonged
                  ? "bg-[var(--bad-soft)] text-[var(--bad)]"
                  : "bg-[var(--warn-soft)] text-[var(--warn)]")
            )}
          >
            {isAssigned ? <UserCheck className="h-3 w-3" /> : <Hourglass className="h-3 w-3" />}
          </div>
        </Tooltip>

        <div className="min-w-0 flex-1 leading-tight">
          <div className="flex items-center justify-between gap-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-2)]">
              {isAssigned ? 'Assigned' : 'Assignment'}
            </span>
            <Badge
              variant="outline"
              className={cn("text-[11px] px-1.5 py-0 font-bold border", latency.badgeClass)}
            >
              {isAssigned ? (
                <span>To Assign: {timeUntilAssignment}</span>
              ) : (
                <span>{latency.label}</span>
              )}
            </Badge>
          </div>

          {isAssigned ? (
            <div className="text-[11px] text-[var(--ink-2)] mt-0.5 space-y-0.5">
              <div className="flex items-center justify-between text-[var(--ink-2)]">
                <span>At:</span>
                <span className="font-medium text-[var(--ink)]">{assignedAtFormatted}</span>
              </div>
              <div className="flex items-center justify-between text-[var(--ink-2)]">
                <span>Since Assign:</span>
                <span className="font-bold text-[var(--brand)]">{timeSinceAssignment}</span>
              </div>
            </div>
          ) : (
            <div className="text-[11px] font-bold text-[var(--warn)] mt-0.5 flex items-center gap-1">
              <span className="text-[var(--ink-2)] font-medium">Waiting:</span>
              <span className={cn(latency.level === 'critical' ? 'text-[var(--bad)] font-bold' : 'text-[var(--warn)]')}>
                {timeSinceReceived}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/**
 * Mobile and Tablet Card Timeline Section
 */
export const RepairTimelineCardSection: React.FC<RepairTimelineProps> = ({ repair, now = new Date() }) => {
  const metrics: RepairTimelineMetrics = getRepairTimelineMetrics(repair, now);
  const {
    receivedAtFormatted,
    assignedAtFormatted,
    timeSinceReceived,
    timeUntilAssignment,
    timeSinceAssignment,
    isAssigned,
    latency,
  } = metrics;

  return (
    <div
      className={cn(
        "rounded-2xl p-3 border transition-colors text-xs space-y-2.5",
        !isAssigned && latency.level === 'critical'
          ? "bg-[var(--bad-soft)] border-[var(--line)]"
          : (!isAssigned && latency.level === 'moderate'
            ? "bg-[var(--warn-soft)] border-[var(--line)]"
            : "mts-surface-secondary bg-[var(--raised)] border-[var(--line)]")
      )}
    >
      <div className="flex items-center justify-between border-b border-[var(--line)] pb-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ink)] uppercase tracking-wider">
          <Timer className="h-3.5 w-3.5 text-[var(--brand)]" />
          <span>Repair Timeline & Tracking</span>
        </div>
        <Badge variant="outline" className={cn("text-[11px] px-2 py-0.5 font-bold border", latency.badgeClass)}>
          {latency.label}
        </Badge>
      </div>

      <div className="grid grid-cols-2 gap-2 text-[var(--ink-2)]">
        {/* Device Received */}
        <div className="mts-surface-card bg-[var(--surface)] p-2 rounded-xl border border-[var(--line)] space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-2)] block">
            Device Received
          </span>
          <div className="font-semibold text-[11px] text-[var(--ink)] leading-tight">
            {receivedAtFormatted}
          </div>
          <div className="text-[11px] font-bold text-[var(--info)] pt-0.5 flex items-center gap-1">
            <Clock className="h-2.5 w-2.5 text-[var(--info)]" />
            <span>{timeSinceReceived} ago</span>
          </div>
        </div>

        {/* Technician Assigned */}
        <div className="mts-surface-card bg-[var(--surface)] p-2 rounded-xl border border-[var(--line)] space-y-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-2)] block">
            Technician Assigned
          </span>
          {isAssigned ? (
            <>
              <Tooltip content={assignedAtFormatted} side="top">
                <div className="font-semibold text-[11px] text-[var(--ink)] leading-tight truncate">
                  {assignedAtFormatted}
                </div>
              </Tooltip>
              <div className="text-[11px] font-bold text-[var(--brand)] pt-0.5 flex items-center gap-1">
                <CheckCircle2 className="h-2.5 w-2.5 text-[var(--brand)]" />
                <span>Assign in {timeUntilAssignment}</span>
              </div>
            </>
          ) : (
            <>
              <div className="font-bold text-[11px] text-[var(--warn)]">
                Pending Assignment
              </div>
              <div className="text-[11px] font-bold text-[var(--warn)] pt-0.5">
                Waiting: {timeSinceReceived}
              </div>
            </>
          )}
        </div>
      </div>

      {isAssigned && (
        <div className="flex items-center justify-between text-[11px] bg-[var(--brand-soft)] text-[var(--brand)] px-2.5 py-1.5 rounded-xl border border-[var(--line)]">
          <span className="text-[var(--ink-2)] font-medium">Time Since Assignment:</span>
          <span className="font-bold text-[var(--brand)]">{timeSinceAssignment}</span>
        </div>
      )}
    </div>
  );
};

interface TimelineOverviewBannerProps {
  repairs: any[];
  now: Date;
  onFilterUnassigned: () => void;
  onFilterProlonged: () => void;
  activeStatusFilter: string;
}

/**
 * Top KPI & Bottleneck Monitor Bar for Manager Dashboard
 */
export const RepairTimelineOverviewBanner: React.FC<TimelineOverviewBannerProps> = ({
  repairs,
  now,
  onFilterUnassigned,
  onFilterProlonged,
  activeStatusFilter,
}) => {
  let unassignedCount = 0;
  let prolongedModerateCount = 0; // > 2 hours
  let prolongedCriticalCount = 0; // > 24 hours
  let totalAssignedSampleCount = 0;
  let totalTimeToAssignmentMs = 0;
  let longestWaitingRepair: any = null;
  let longestWaitingMs = 0;

  (repairs || []).forEach((r) => {
    const s = (r.status || '').toUpperCase();
    if (s === 'DELIVERED' || s === 'CANCELLED') return;

    const metrics = getRepairTimelineMetrics(r, now);
    if (!metrics.isAssigned) {
      unassignedCount++;
      if (metrics.latency.level === 'critical') prolongedCriticalCount++;
      if (metrics.latency.level === 'moderate') prolongedModerateCount++;

      if (metrics.rawElapsedSinceReceivedMs > longestWaitingMs) {
        longestWaitingMs = metrics.rawElapsedSinceReceivedMs;
        longestWaitingRepair = r;
      }
    } else if (metrics.rawTimeUntilAssignmentMs > 0) {
      totalAssignedSampleCount++;
      totalTimeToAssignmentMs += metrics.rawTimeUntilAssignmentMs;
    }
  });

  const avgMinutesToAssign = totalAssignedSampleCount > 0
    ? Math.round(totalTimeToAssignmentMs / totalAssignedSampleCount / 60000)
    : 0;

  const avgAssignReadable = avgMinutesToAssign > 0
    ? (avgMinutesToAssign >= 60
      ? `${Math.floor(avgMinutesToAssign / 60)}h ${avgMinutesToAssign % 60}m`
      : `${avgMinutesToAssign}m`)
    : 'N/A';

  const hasCritical = prolongedCriticalCount > 0;
  const hasModerate = prolongedModerateCount > 0;

  return (
    <div className="bg-[var(--surface)] text-[var(--ink)] rounded-2xl p-5 sm:p-6 shadow-[var(--shadow)] border border-[var(--line)]">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        {/* Left Title & Live Indicator */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge className="bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--line)] text-[11px] font-bold px-2.5 py-0.5 rounded-lg flex items-center gap-1.5">
              <Timer className="h-3 w-3 text-[var(--brand)]" />
              <span>TIMELINE &amp; BOTTLENECK TRACKER</span>
            </Badge>
            <span className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--ok)]">
              <span className="w-2 h-2 rounded-full bg-[var(--ok)] inline-block" />
              Live Elapsed Tracking
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[var(--ink)] tracking-tight">
            Laboratory Assignment Latency &amp; Floor Time
          </h2>
          <p className="text-xs text-[var(--ink-2)] font-medium max-w-xl">
            Continuously monitors intake time, assignment latency, and device floor time across all benches in Asia/Kathmandu timezone.
          </p>
        </div>

        {/* Right Metric Highlights */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 shrink-0">
          {/* Average Assignment Speed */}
          <div className="bg-[var(--raised)] p-3 rounded-xl border border-[var(--line)] text-center">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-2)] block">
              Avg Time to Assign
            </span>
            <div className="text-lg sm:text-xl font-bold text-[var(--ok)] mt-0.5 tabular-nums">
              {avgAssignReadable}
            </div>
            <span className="text-[11px] text-[var(--ink-2)] font-medium">intake to tech</span>
          </div>

          {/* Unassigned Waiting */}
          <button
            type="button"
            onClick={onFilterUnassigned}
            className={cn(
              "p-3 rounded-xl border text-center transition-colors cursor-pointer",
              activeStatusFilter === 'UNASSIGNED'
                ? "bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]"
                : "bg-[var(--raised)] hover:border-[var(--line-strong)] border-[var(--line)] text-[var(--ink)]"
            )}
          >
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-2)] block text-center">
              Unassigned Queue
            </span>
            <div className={cn("text-lg sm:text-xl font-bold text-center mt-0.5 tabular-nums", activeStatusFilter === 'UNASSIGNED' ? 'text-[var(--warn)]' : 'text-[var(--warn)]')}>
              {unassignedCount}
            </div>
            <span className="text-[11px] text-[var(--ink-2)] font-medium block text-center">awaiting tech</span>
          </button>

          {/* Prolonged Bottleneck Alert */}
          <Tooltip content="Click to view unassigned repairs with longest delay" side="top">
            <div
              onClick={onFilterProlonged}
              className={cn(
                "col-span-2 sm:col-span-1 p-3 rounded-xl border text-center cursor-pointer transition-colors",
                hasCritical
                  ? "bg-[var(--bad-soft)] border-[var(--line)] hover:border-[var(--bad)] text-[var(--bad)]"
                  : (hasModerate
                    ? "bg-[var(--warn-soft)] border-[var(--line)] hover:border-[var(--warn)] text-[var(--warn)]"
                    : "bg-[var(--ok-soft)] border-[var(--line)] text-[var(--ok)]")
              )}
            >
              <span className="text-[11px] font-bold uppercase tracking-wider block">
                {hasCritical ? 'Critical Latency' : (hasModerate ? 'Moderate Latency' : 'Queue Health')}
              </span>
              <div className="text-lg sm:text-xl font-bold mt-0.5 flex items-center justify-center gap-1 tabular-nums">
                {hasCritical && <AlertTriangle className="h-4 w-4 text-[var(--bad)]" />}
                <span>{prolongedCriticalCount + prolongedModerateCount}</span>
                <span className="text-xs font-normal text-[var(--ink-2)]">delayed</span>
              </div>
              <span className="text-[11px] text-[var(--ink-2)] font-medium">
                {hasCritical ? `${prolongedCriticalCount} waiting >24h` : (hasModerate ? `${prolongedModerateCount} waiting >2h` : 'No bottlenecks')}
              </span>
            </div>
          </Tooltip>
        </div>
      </div>

      {/* Longest waiting device alert bar (if any unassigned device exists) */}
      {longestWaitingRepair && longestWaitingMs > 2 * 3600 * 1000 && (
        <div className="mt-3 pt-3 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-[var(--warn)]">
            <AlertTriangle className="h-4 w-4 text-[var(--warn)] shrink-0" />
            <span>
              Longest waiting unassigned: <b className="text-[var(--ink)]">#{longestWaitingRepair.repairNumber}</b> ({longestWaitingRepair.deviceBrand} {longestWaitingRepair.deviceModel})
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[var(--ink-2)]">
              Elapsed time: <b className="text-[var(--warn)]">{formatElapsedDuration(getRepairTimelineMetrics(longestWaitingRepair, now).receivedAtDate, now)}</b>
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
