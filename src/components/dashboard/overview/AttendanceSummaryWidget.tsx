import React from 'react';
import { useNavigate } from 'react-router-dom';
import { UserCheck, CheckCircle2, Clock, XCircle, AlertCircle, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StaffAttendanceSummary } from './types';

interface AttendanceSummaryWidgetProps {
  summary: StaffAttendanceSummary;
  canManage?: boolean;
}

export const AttendanceSummaryWidget: React.FC<AttendanceSummaryWidgetProps> = ({
  summary,
  canManage = false,
}) => {
  const navigate = useNavigate();

  const total = summary.totalStaff || 0;
  const present = summary.presentToday || 0;
  const late = summary.lateToday || 0;
  const absent = summary.absentToday || 0;
  const notMarked = summary.notMarkedToday || 0;

  const presentPercentage = total > 0 ? Math.round(((present + late) / total) * 100) : 0;

  return (
    <div id="attendance-summary-widget" className="min-w-0 w-full bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card flex flex-col justify-between">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-subtle)] min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-[var(--status-info-bg)] border border-[var(--status-info-border)] text-[var(--status-info)] shrink-0">
            <UserCheck className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] leading-snug tracking-tight">
              Staff Attendance Today
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Live NPT check-in roster
            </p>
          </div>
        </div>

        {canManage && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => navigate('/dashboard/attendance')}
            className="text-xs font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-light)] hover:bg-[var(--accent-subtle)] h-8 px-2.5 shrink-0 rounded-xl"
          >
            <span>Roster</span>
            <ArrowRight className="w-3.5 h-3.5 ml-1" />
          </Button>
        )}
      </div>

      <div className="space-y-4">
        {/* Metric Grid */}
        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-[var(--status-success-bg)] border border-[var(--status-success-border)] min-w-0">
            <span className="text-[11px] font-semibold text-[var(--status-success)] flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3 shrink-0" /> Present
            </span>
            <div className="text-lg font-extrabold text-[var(--text-primary)] tabular-nums mt-1">
              {present}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] min-w-0">
            <span className="text-[11px] font-semibold text-[var(--status-warning)] flex items-center gap-1">
              <Clock className="w-3 h-3 shrink-0" /> Late
            </span>
            <div className="text-lg font-extrabold text-[var(--text-primary)] tabular-nums mt-1">
              {late}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] min-w-0">
            <span className="text-[11px] font-semibold text-[var(--status-danger)] flex items-center gap-1">
              <XCircle className="w-3 h-3 shrink-0" /> Absent
            </span>
            <div className="text-lg font-extrabold text-[var(--text-primary)] tabular-nums mt-1">
              {absent}
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border-default)] min-w-0">
            <span className="text-[11px] font-semibold text-[var(--text-muted)] flex items-center gap-1">
              <AlertCircle className="w-3 h-3 shrink-0" /> Unmarked
            </span>
            <div className="text-lg font-extrabold text-[var(--text-primary)] tabular-nums mt-1">
              {notMarked}
            </div>
          </div>
        </div>

        {/* Attendance Rate Progress */}
        <div className="space-y-1.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-[var(--text-muted)]">Total Team Coverage</span>
            <span className="font-semibold text-[var(--text-primary)] font-mono tabular-nums">
              {present + late} of {total} staff ({presentPercentage}%)
            </span>
          </div>
          <div className="w-full bg-[var(--surface-secondary)] border border-[var(--border-subtle)] h-2 rounded-full overflow-hidden">
            <div
              className="bg-[var(--status-success)] h-2 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(presentPercentage, 100)}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
