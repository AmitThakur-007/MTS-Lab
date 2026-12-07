import React from 'react';
import { Users, Radio, Smartphone, ShieldAlert, AlertTriangle } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';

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
}

export default function SecurityMetricsSummary({ stats, loading }: SecurityMetricsSummaryProps) {
  const cards = [
    {
      id: 'metric-total-staff',
      title: 'Total Staff Accounts',
      value: stats.totalStaff,
      description: 'Authorized personnel profiles',
      icon: Users,
      iconBg: 'bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400',
      borderAccent: 'border-l-4 border-l-blue-600',
    },
    {
      id: 'metric-active-staff',
      title: 'Active Staff Right Now',
      value: stats.activeStaffNow,
      description: 'Active in past 15 minutes',
      icon: Radio,
      iconBg: 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400',
      borderAccent: 'border-l-4 border-l-emerald-600',
      liveBeacon: true,
    },
    {
      id: 'metric-registered-devices',
      title: 'Total Registered Devices',
      value: stats.totalDevices,
      description: 'Enrolled workstation & mobile fingerprints',
      icon: Smartphone,
      iconBg: 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400',
      borderAccent: 'border-l-4 border-l-indigo-600',
    },
    {
      id: 'metric-blocked-devices',
      title: 'Blocked / Revoked Devices',
      value: stats.blockedDevices,
      description: 'Hardware restricted from access',
      icon: ShieldAlert,
      iconBg: 'bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400',
      borderAccent: 'border-l-4 border-l-rose-600',
      highlight: stats.blockedDevices > 0,
    },
    {
      id: 'metric-security-alerts',
      title: 'Security Alerts (24h)',
      value: stats.securityAlertsCount,
      description: 'Failed logins & policy violations',
      icon: AlertTriangle,
      iconBg: stats.securityAlertsCount > 0
        ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400'
        : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400',
      borderAccent: stats.securityAlertsCount > 0 ? 'border-l-4 border-l-amber-600' : 'border-l-4 border-l-slate-400',
      highlight: stats.securityAlertsCount > 0,
    },
  ];

  return (
    <div id="security-metrics-summary-grid" className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4 min-w-0">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Card 
            key={card.id} 
            id={card.id} 
            className={`mts-surface-card shadow-xs border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 transition-all duration-200 hover:shadow-md min-w-0 ${card.borderAccent}`}
          >
            <CardContent className="p-4 min-w-0">
              <div className="flex items-start justify-between gap-2 min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 break-words leading-snug min-w-0 flex-1">
                  {card.title}
                </p>
                <div className={`p-2 rounded-lg shrink-0 ${card.iconBg} relative`}>
                  <Icon className="w-4 h-4" />
                  {card.liveBeacon && stats.activeStaffNow > 0 && (
                    <span className="absolute -top-1 -right-1 flex h-3 w-3">
                      <span className="motion-safe:animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-2 flex flex-wrap items-baseline gap-2">
                {loading ? (
                  <Skeleton className="h-8 w-14 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                ) : (
                  <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white tabular-nums">
                    {card.value}
                  </span>
                )}
                {!loading && card.liveBeacon && stats.activeStaffNow > 0 && (
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded-sm text-[10px] font-medium bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">
                    Live
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 break-words leading-snug">
                {card.description}
              </p>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
