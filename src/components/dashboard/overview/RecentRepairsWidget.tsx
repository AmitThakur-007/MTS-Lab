import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Wrench, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { RepairItem } from './types';
import { formatDeviceName } from '@/lib/device';

interface RecentRepairsWidgetProps {
  repairs: RepairItem[];
}

export const RecentRepairsWidget: React.FC<RecentRepairsWidgetProps> = ({ repairs }) => {
  const navigate = useNavigate();

  return (
    <div id="recent-repairs-widget" className="min-w-0 w-full bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card">
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-[var(--status-info-bg)] border border-[var(--status-info-border)] text-[var(--status-info)] shrink-0">
            <Wrench className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] tracking-tight">
              Recent Repair Records
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Live intake &amp; repair stream
            </p>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate('/dashboard/repairs')}
          className="text-xs font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-light)] hover:bg-[var(--accent-subtle)] h-8 px-2.5 rounded-xl shrink-0"
        >
          <span>All Repairs</span>
          <ArrowRight className="w-3.5 h-3.5 ml-1" />
        </Button>
      </div>

      <div className="mts-table-scroll">
        <table className="w-full min-w-[560px] text-left text-xs sm:text-sm">
          <thead>
            <tr className="border-b border-[var(--border-default)] text-[var(--text-muted)] font-semibold uppercase tracking-wider text-[11px]">
              <th className="pb-2.5 pr-2 font-semibold whitespace-nowrap">Repair #</th>
              <th className="pb-2.5 px-2 font-semibold whitespace-nowrap">Customer / Phone</th>
              <th className="pb-2.5 px-2 font-semibold whitespace-nowrap">Device Model</th>
              <th className="pb-2.5 px-2 font-semibold text-center whitespace-nowrap">Status</th>
              <th className="pb-2.5 pl-2 font-semibold text-right whitespace-nowrap">Est. Cost</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-subtle)]">
            {repairs.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-[var(--text-muted)] text-xs">
                  No repair jobs recorded yet.
                </td>
              </tr>
            ) : (
              repairs.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => navigate(`/dashboard/repairs?search=${r.repairNumber}`)}
                  className="hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
                >
                  <td className="py-3 pr-2 font-mono font-bold text-[var(--accent-primary)] dark:text-[var(--accent-light)] whitespace-nowrap">
                    {r.repairNumber}
                  </td>
                  <td className="py-3 px-2">
                    <div className="font-semibold text-[var(--text-primary)]">{r.customerName}</div>
                    {r.customerPhone && (
                      <div className="text-[11px] text-[var(--text-muted)] font-mono">{r.customerPhone}</div>
                    )}
                  </td>
                  <td className="py-3 px-2 text-[var(--text-secondary)]">
                    {formatDeviceName(r.deviceBrand, r.deviceModel).fullName}
                  </td>
                  <td className="py-3 px-2 text-center whitespace-nowrap">
                    <StatusBadge status={r.status} kind="repair" />
                  </td>
                  <td className="py-3 pl-2 text-right font-semibold text-[var(--text-primary)] font-mono tabular-nums whitespace-nowrap">
                    {r.estimatedCost ? `NPR ${r.estimatedCost.toLocaleString()}` : '—'}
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
