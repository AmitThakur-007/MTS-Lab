import React from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckCircle2, Phone, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { RepairItem } from './types';
import { formatDeviceName } from '@/lib/device';

interface ReadyForPickupWidgetProps {
  repairs: RepairItem[];
}

export const ReadyForPickupWidget: React.FC<ReadyForPickupWidgetProps> = ({ repairs }) => {
  const navigate = useNavigate();

  return (
    <div id="ready-for-pickup-widget" className="bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card min-w-0">
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-[var(--status-success-bg)] border border-[var(--status-success-border)] text-[var(--status-success)] shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)] tracking-tight truncate">
              Ready for Customer Delivery
            </h2>
            <p className="text-xs text-[var(--text-muted)] truncate">
              Completed repairs awaiting customer handover &amp; payment
            </p>
          </div>
        </div>

        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate('/dashboard/repairs?status=READY_FOR_PICKUP')}
          className="text-xs font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-light)] hover:bg-[var(--accent-subtle)] h-8 px-2.5 rounded-xl shrink-0"
        >
          <span>View All</span>
          <ArrowRight className="w-3.5 h-3.5 ml-1" />
        </Button>
      </div>

      {repairs.length === 0 ? (
        <div className="py-6 text-center bg-[var(--surface-secondary)] rounded-xl border border-dashed border-[var(--border-default)]">
          <p className="text-xs sm:text-sm font-semibold text-[var(--text-primary)]">No devices pending pickup</p>
          <p className="text-xs text-[var(--text-muted)] mt-0.5">
            All completed repairs have been handed over to customers.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {repairs.map((repair) => {
            const paid = Number(repair.totalPaid || repair.advancePaid || 0);
            const est = Number(repair.estimatedCost || 0);
            const balanceDue = Math.max(est - paid, 0);

            return (
              <div
                key={repair.id}
                onClick={() => navigate(`/dashboard/repairs?search=${repair.repairNumber}`)}
                className="p-3 rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="font-mono text-xs font-bold text-[var(--status-success)]">
                      {repair.repairNumber}
                    </span>
                    <StatusBadge tone="success" label="Ready" showIcon={false} />
                  </div>
                  <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                    {repair.customerName}
                    <span className="text-[var(--text-muted)] font-normal ml-1.5">
                      ({formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName})
                    </span>
                  </div>
                  {repair.customerPhone && (
                    <div className="text-xs text-[var(--text-muted)] flex items-center gap-1.5 mt-0.5 font-mono">
                      <Phone className="w-3 h-3 text-[var(--status-success)] shrink-0" />
                      <span>{repair.customerPhone}</span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-1.5 sm:pt-0 border-t sm:border-t-0 border-[var(--border-subtle)]">
                  <div className="text-right">
                    <span className="text-[10px] text-[var(--text-muted)] block">Balance Due</span>
                    <span className={`text-xs sm:text-sm font-bold font-mono tabular-nums ${balanceDue > 0 ? 'text-[var(--status-danger)]' : 'text-[var(--status-success)]'}`}>
                      {balanceDue > 0 ? `NPR ${balanceDue.toLocaleString()}` : 'PAID IN FULL'}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 px-2.5 text-xs rounded-xl"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigate(`/dashboard/repairs?search=${repair.repairNumber}`);
                    }}
                  >
                    <span>Handover</span>
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
