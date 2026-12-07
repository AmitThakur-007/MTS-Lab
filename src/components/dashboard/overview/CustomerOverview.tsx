import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Wrench,
  CheckCircle2,
  Clock,
  BatteryCharging,
  ArrowRight,
  ShieldCheck,
  Search
} from 'lucide-react';
import { OverviewData } from './types';
import { OverviewStatCard } from './OverviewStatCard';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { formatDeviceName } from '@/lib/device';

interface CustomerOverviewProps {
  data: OverviewData;
}

export const CustomerOverview: React.FC<CustomerOverviewProps> = ({ data }) => {
  const navigate = useNavigate();
  const customerRepairs = data.queues.customerRepairs || [];

  return (
    <div className="space-y-6" id="customer-overview-layout">
      {/* 1. Customer KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <OverviewStatCard
          title="My Active Repairs"
          value={customerRepairs.filter((r) => !['COMPLETED', 'DELIVERED'].includes((r.status || '').toUpperCase())).length}
          subtitle="Currently at MTS Lab"
          icon={Wrench}
          colorScheme="blue"
        />

        <OverviewStatCard
          title="Completed Repairs"
          value={customerRepairs.filter((r) => ['COMPLETED', 'DELIVERED'].includes((r.status || '').toUpperCase())).length}
          subtitle="Past service records"
          icon={CheckCircle2}
          colorScheme="emerald"
        />

        <OverviewStatCard
          title="Track Any Device"
          value="Live Status"
          subtitle="Look up by Repair or IMEI number"
          icon={Search}
          colorScheme="purple"
          onClick={() => navigate('/track')}
        />
      </div>

      {/* 2. Customer Repair Records List */}
      <div className="bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-5 mts-shell-card">
        <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[var(--status-info-bg)] border border-[var(--status-info-border)] text-[var(--status-info)]">
              <Wrench className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)] tracking-tight">
                My Registered Repairs
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Track status and repair milestones for your devices
              </p>
            </div>
          </div>
        </div>

        {customerRepairs.length === 0 ? (
          <div className="py-8 text-center bg-[var(--surface-secondary)] rounded-xl border border-dashed border-[var(--border-default)]">
            <p className="text-sm font-semibold text-[var(--text-primary)]">No repair tickets associated with your account</p>
            <p className="text-xs text-[var(--text-muted)] mt-1 mb-4">
              Have a repair job with us? You can track it using your repair number.
            </p>
            <Button size="sm" variant="accent" onClick={() => navigate('/track')} className="text-xs rounded-xl">
              <Search className="w-3.5 h-3.5 mr-1.5" />
              <span>Track Repair Number</span>
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            {customerRepairs.map((r) => (
              <div
                key={r.id}
                onClick={() => navigate(`/track?number=${r.repairNumber}`)}
                className="p-4 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] hover:border-[var(--accent-border)] transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <span className="font-mono text-sm font-bold text-[var(--accent-primary)] dark:text-[var(--accent-light)]">{r.repairNumber}</span>
                    <StatusBadge status={r.status} kind="repair" />
                  </div>
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    {formatDeviceName(r.deviceBrand, r.deviceModel).fullName}
                  </div>
                  {r.problemDescription && (
                    <p className="text-xs text-[var(--text-muted)] line-clamp-1 mt-0.5">
                      Issue: {r.problemDescription}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-4 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--border-subtle)]">
                  {r.paymentStatus && (
                    <div className="text-right">
                      <span className="text-xs text-[var(--text-muted)] block">Payment Status</span>
                      <StatusBadge status={r.paymentStatus} kind="payment" />
                    </div>
                  )}
                  <Button size="sm" variant="outline" className="text-xs h-8 rounded-xl">
                    <span>Track Live</span>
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
