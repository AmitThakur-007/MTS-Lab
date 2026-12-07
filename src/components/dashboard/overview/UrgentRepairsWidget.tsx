import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { RepairItem } from './types';
import { formatDeviceName } from '@/lib/device';

interface UrgentRepairsWidgetProps {
  urgentRepairs: RepairItem[];
  highPriorityCount: number;
  urgentCount: number;
}

export const UrgentRepairsWidget: React.FC<UrgentRepairsWidgetProps> = ({
  urgentRepairs,
  highPriorityCount,
  urgentCount,
}) => {
  const navigate = useNavigate();

  return (
    <div id="urgent-repairs-widget" className="bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card min-w-0">
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] shrink-0">
            <ShieldAlert className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] tracking-tight flex items-center gap-2 flex-wrap">
              <span>Priority Action Queue</span>
              {(urgentCount > 0 || highPriorityCount > 0) && (
                <StatusBadge
                  tone="danger"
                  showIcon={false}
                  label={`${urgentCount + highPriorityCount} Critical`}
                />
              )}
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Repairs requiring fast turnaround and technician priority
            </p>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate('/dashboard/repairs?priority=URGENT')}
          className="text-xs font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-light)] hover:bg-[var(--accent-subtle)] h-8 px-2.5 rounded-xl shrink-0"
        >
          <span>View All</span>
          <ArrowRight className="w-3.5 h-3.5 ml-1" />
        </Button>
      </div>

      {urgentRepairs.length === 0 ? (
        <div className="py-8 text-center bg-[var(--surface-secondary)] rounded-xl border border-dashed border-[var(--border-default)]">
          <CheckCircle2 className="w-8 h-8 mx-auto text-[var(--status-success)] mb-2 opacity-90" />
          <p className="text-sm font-semibold text-[var(--text-primary)]">No urgent backlog</p>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            All high-priority jobs are currently under control or completed.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {urgentRepairs.map((repair) => (
            <div
              key={repair.id}
              onClick={() => navigate(`/dashboard/repairs?search=${repair.repairNumber}`)}
              className="p-3 sm:p-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] hover:border-[var(--accent-border)] transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="font-mono text-xs font-bold text-[var(--accent-primary)] dark:text-[var(--accent-light)]">{repair.repairNumber}</span>
                  <StatusBadge status={repair.priority} kind="priority" />
                  <StatusBadge status={repair.status} kind="repair" />
                </div>
                <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                  {formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName}
                  <span className="text-[var(--text-muted)] font-normal ml-1.5">
                    — {repair.customerName}
                  </span>
                </div>
                {repair.problemDescription && (
                  <p className="text-xs text-[var(--text-muted)] line-clamp-1 mt-0.5">
                    {repair.problemDescription}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-1 sm:pt-0 border-t sm:border-t-0 border-[var(--border-subtle)]">
                {repair.estimatedCost !== undefined && (
                  <div className="text-right">
                    <span className="text-xs text-[var(--text-muted)] block sm:hidden">Est. Cost</span>
                    <span className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] font-mono tabular-nums">
                      NPR {repair.estimatedCost.toLocaleString()}
                    </span>
                  </div>
                )}
                <Button variant="ghost" size="icon" className="h-7 w-7 text-[var(--text-muted)] hover:text-[var(--text-primary)]">
                  <ArrowRight className="w-4 h-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
