import React from 'react';
import { Users, Radio, Smartphone, ShieldAlert, AlertTriangle } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/common/ErrorState';
import type { LoadErrorState } from '@/lib/loadError';

interface SecurityMetricsSummaryProps {
  stats: {
    totalStaff: number;
    activeStaffNow: number;
    totalDevices: number;
    blockedDevices: number;
    securityAlertsCount: number;
    pendingAccessRequests: number;
  };
  loading?: boolean;
  hasLoaded?: boolean;
  error?: LoadErrorState | null;
  onRetry?: () => void;
}

export default function SecurityMetricsSummary({
  stats,
  loading,
  hasLoaded = true,
  error = null,
  onRetry,
}: SecurityMetricsSummaryProps) {
  const showUnavailable = !loading && !hasLoaded && Boolean(error);

  const cards = [
    {
      id: 'metric-total-staff',
      title: 'Total Staff Accounts',
      value: showUnavailable ? '—' : stats.totalStaff,
      description: 'Authorized personnel profiles',
      icon: Users,
      iconBg: 'bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)]',
    },
    {
      id: 'metric-active-staff',
      title: 'Active Staff Right Now',
      value: showUnavailable ? '—' : stats.activeStaffNow,
      description: 'Active in past 15 minutes',
      icon: Radio,
      iconBg:
        !showUnavailable && stats.activeStaffNow > 0
          ? 'bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--line)]'
          : 'bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)]',
      liveBeacon: !showUnavailable,
    },
    {
      id: 'metric-registered-devices',
      title: 'Total Registered Devices',
      value: showUnavailable ? '—' : stats.totalDevices,
      description: 'Enrolled workstation & mobile fingerprints',
      icon: Smartphone,
      iconBg: 'bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)]',
    },
    {
      id: 'metric-blocked-devices',
      title: 'Blocked / Revoked Devices',
      value: showUnavailable ? '—' : stats.blockedDevices,
      description: 'Hardware restricted from access',
      icon: ShieldAlert,
      iconBg:
        !showUnavailable && stats.blockedDevices > 0
          ? 'bg-[var(--bad-soft)] text-[var(--bad)] border border-[var(--line)]'
          : 'bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)]',
      highlight: !showUnavailable && stats.blockedDevices > 0,
    },
    {
      id: 'metric-security-alerts',
      title: 'Security Alerts (24h)',
      value: showUnavailable ? '—' : stats.securityAlertsCount,
      description: 'Failed logins & policy violations',
      icon: AlertTriangle,
      iconBg:
        !showUnavailable && stats.securityAlertsCount > 0
          ? 'bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--line)]'
          : 'bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)]',
      highlight: !showUnavailable && stats.securityAlertsCount > 0,
    },
  ];

  return (
    <div className="space-y-3 min-w-0">
      {!loading && error && (
        <ErrorState
          inline
          title="Couldn't load security summary"
          message={error.message}
          onRetry={error.forbidden ? undefined : onRetry}
        />
      )}
      <div
        id="security-metrics-summary-grid"
        role={loading ? 'status' : undefined}
        aria-busy={loading ? 'true' : undefined}
        aria-label={loading ? 'Loading security metrics summary' : undefined}
        className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4 min-w-0 motion-reduce:animate-none"
      >
        {loading && <span className="sr-only">Loading security metrics summary...</span>}
        {cards.map((card) => {
          const Icon = card.icon;
          return (
            <Card
              key={card.id}
              id={card.id}
              className="mts-surface-card shadow-[var(--shadow)] border border-[var(--line)] bg-[var(--surface)] transition-colors duration-150 hover:border-[var(--line-strong)] min-w-0"
            >
              <CardContent className="p-4 min-w-0">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-2)] break-words leading-snug min-w-0 flex-1">
                    {card.title}
                  </p>
                  <div className={`p-2 rounded-lg shrink-0 ${card.iconBg}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                </div>

                <div className="mt-2 flex flex-wrap items-baseline gap-2">
                  {loading ? (
                    <Skeleton className="h-8 w-14" />
                  ) : (
                    <span className="text-2xl font-bold tracking-tight text-[var(--ink)] tabular-nums">
                      {card.value}
                    </span>
                  )}
                  {!loading && card.liveBeacon && stats.activeStaffNow > 0 && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm text-[11px] font-medium bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--line)]">
                      <span className="inline-flex rounded-full h-1.5 w-1.5 bg-[var(--ok)]" />
                      Live
                    </span>
                  )}
                </div>
                <p className="text-xs text-[var(--ink-2)] mt-1 break-words leading-snug">
                  {card.description}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
