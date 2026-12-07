import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Users } from 'lucide-react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { TechnicianWorkload } from './types';

interface TechnicianWorkloadWidgetProps {
  workload: TechnicianWorkload[];
}

export const TechnicianWorkloadWidget: React.FC<TechnicianWorkloadWidgetProps> = ({ workload }) => {
  const navigate = useNavigate();

  return (
    <div id="technician-workload-widget" className="min-w-0 w-full bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card">
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning)] shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] tracking-tight">
              Technician Bench Workload
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Live assignment distribution and capacity
            </p>
          </div>
        </div>
      </div>

      <div className="mts-table-scroll">
        <table className="w-full min-w-[560px] text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-[var(--border-default)] text-[var(--text-muted)] font-semibold uppercase tracking-wider text-[11px]">
              <th className="pb-2.5 pr-2 font-semibold whitespace-nowrap">Technician</th>
              <th className="pb-2.5 px-2 font-semibold text-center whitespace-nowrap">Active</th>
              <th className="pb-2.5 px-2 font-semibold text-center whitespace-nowrap">In Progress</th>
              <th className="pb-2.5 px-2 font-semibold text-center whitespace-nowrap">Pending</th>
              <th className="pb-2.5 px-2 font-semibold text-center whitespace-nowrap">Urgent</th>
              <th className="pb-2.5 pl-2 font-semibold text-right whitespace-nowrap">Today Done</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {workload.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-6 text-center text-[var(--text-muted)] text-xs">
                  No active technician accounts found.
                </td>
              </tr>
            ) : (
              workload.map((tech) => (
                <tr
                  key={tech.id}
                  onClick={() => navigate(`/dashboard/repairs?technicianId=${tech.id}`)}
                  className="hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <td className="py-3 pr-2">
                    <div className="font-semibold text-[var(--text-primary)]">
                      {tech.name}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {tech.department || 'Hardware Lab'}
                    </div>
                  </td>

                  <td className="py-3 px-2 text-center whitespace-nowrap">
                    <StatusBadge tone="accent" showIcon={false} label={String(tech.activeCount)} className="tabular-nums" />
                  </td>

                  <td className="py-3 px-2 text-center text-[var(--text-secondary)] font-semibold tabular-nums whitespace-nowrap">
                    {tech.inProgressCount}
                  </td>

                  <td className="py-3 px-2 text-center text-[var(--text-muted)] tabular-nums whitespace-nowrap">
                    {tech.pendingCount}
                  </td>

                  <td className="py-3 px-2 text-center whitespace-nowrap">
                    {tech.urgentCount > 0 ? (
                      <StatusBadge tone="danger" showIcon={false} label={String(tech.urgentCount)} className="tabular-nums" />
                    ) : (
                      <span className="text-[var(--text-disabled)]">—</span>
                    )}
                  </td>

                  <td className="py-3 pl-2 text-right font-semibold text-[var(--status-success)] font-mono tabular-nums whitespace-nowrap">
                    {tech.completedToday > 0 ? `+${tech.completedToday}` : '0'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
