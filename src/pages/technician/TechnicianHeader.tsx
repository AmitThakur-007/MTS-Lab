import React, { useState, useEffect, useMemo } from 'react';
import { Clock, Wrench } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useAuthStore } from '@/store/authStore';
import { getNepalCalendarInfo } from '@/lib/nepalDate';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';

interface TechnicianHeaderProps {
  title: string;
  subtitle?: string;
  badgeText?: string;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  actions?: React.ReactNode;
}

const formatLiveNptTime = () => {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kathmandu',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(new Date());
  } catch {
    return '';
  }
};

export const TechnicianHeader: React.FC<TechnicianHeaderProps> = ({
  title,
  subtitle,
  badgeText = 'Bench Active',
  onRefresh,
  isRefreshing = false,
  actions,
}) => {
  const { user } = useAuthStore();
  const nepalCalendar = useMemo(() => getNepalCalendarInfo(new Date()), []);
  const [liveNptTime, setLiveNptTime] = useState(() => formatLiveNptTime());

  // Live Nepal clock (Asia/Kathmandu timezone, UTC+05:45)
  useEffect(() => {
    const updateTime = () => {
      setLiveNptTime(formatLiveNptTime());
    };

    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="mts-surface-card flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-[var(--surface-primary)] p-4 sm:p-5 lg:p-6 rounded-2xl border border-[var(--border-default)] shadow-xs transition-colors w-full min-w-0">
      <div className="space-y-1.5 max-w-2xl w-full min-w-0 lg:flex-1">
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          <h1 className="text-lg sm:text-2xl font-bold text-[var(--text-primary)] tracking-tight flex items-start sm:items-center gap-2.5 min-w-0">
            <Wrench className="h-5 w-5 sm:h-6 sm:w-6 text-[var(--accent-primary)] dark:text-[var(--accent-light)] shrink-0 mt-0.5 sm:mt-0" />
            <span className="whitespace-normal break-words leading-tight">{title}</span>
          </h1>
          <Badge
            variant="outline"
            className="bg-[var(--status-success-bg)] text-[var(--status-success)] border-emerald-500/25 font-semibold text-[11px] px-2.5 py-0.5 rounded-lg flex items-center gap-1.5 shrink-0"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            {badgeText}
          </Badge>
        </div>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] font-medium break-words leading-relaxed">
          Welcome back, <strong className="text-[var(--text-primary)] font-bold">{user?.name || 'Technician'}</strong> • {subtitle || 'MTS Lab precision repair operations & quality control bench.'}
        </p>
      </div>

      {/* Right controls: Nepal Time Indicator + Refresh + Custom Actions */}
      <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full lg:w-auto shrink-0 justify-start lg:justify-end">
        {/* NPT Time Indicator */}
        <div className="mts-surface-secondary flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border-default)] text-xs shadow-2xs">
          <Clock className="h-3.5 w-3.5 text-[var(--accent-primary)] dark:text-[var(--accent-light)] shrink-0" />
          <div className="flex flex-col text-right min-w-0">
            <span className="font-mono font-bold text-[var(--text-primary)] text-[11px] truncate">
              {liveNptTime || 'Live'} NPT (UTC+05:45)
            </span>
            <span className="text-[10px] text-[var(--text-muted)] font-medium truncate">
              {nepalCalendar.todayNpt}
            </span>
          </div>
        </div>

        {onRefresh && (
          <DashboardRefreshButton
            onRefresh={onRefresh}
            isRefreshing={isRefreshing}
          />
        )}

        {actions}
      </div>
    </div>
  );
};

export default TechnicianHeader;
