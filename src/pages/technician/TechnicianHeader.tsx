import React, { useState, useEffect } from 'react';
import { Clock } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tooltip } from '@/components/ui/tooltip';
import { useRealtimeSync } from '@/services/realtime';
import { cn } from '@/lib/utils';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';

interface TechnicianHeaderProps {
  title: string;
  subtitle?: string;
  badgeText?: string;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  actions?: React.ReactNode;
}

const formatShortNptDateTime = (date: Date = new Date()) => {
  try {
    const time = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kathmandu',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(date);
    const dayMonth = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kathmandu',
      day: 'numeric',
      month: 'short',
    }).format(date);
    return `${time} · ${dayMonth}`;
  } catch {
    return '';
  }
};

export const TechnicianHeader: React.FC<TechnicianHeaderProps> = ({
  title,
  subtitle,
  badgeText,
  onRefresh,
  isRefreshing = false,
  actions,
}) => {
  const [shortNptDateTime, setShortNptDateTime] = useState(() => formatShortNptDateTime());
  const { connectionStatus } = useRealtimeSync(['*']);

  // Short Nepal time & date (Asia/Kathmandu timezone, UTC+05:45)
  useEffect(() => {
    const updateTime = () => {
      setShortNptDateTime(formatShortNptDateTime());
    };

    updateTime();
    const interval = setInterval(updateTime, 15000);
    return () => clearInterval(interval);
  }, []);

  const isConnected = connectionStatus === 'connected';
  const isConnecting = connectionStatus === 'connecting';
  const statusLabel = isConnected ? 'Live' : isConnecting ? 'Connecting' : 'Offline';
  const statusTooltip = isConnected
    ? 'Live updates connected'
    : isConnecting
    ? 'Connecting to live updates'
    : 'Offline — click Refresh to update';

  return (
    <div className="mts-surface-card w-full min-w-0 max-w-full bg-[var(--surface)] border border-[var(--line)] rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 transition-colors">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 sm:gap-3.5 min-w-0">
        {/* Title & short subtitle */}
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-[var(--ink)] tracking-tight leading-snug sm:whitespace-nowrap break-words min-w-0">
              {title}
            </h1>
            {badgeText && (
              <Badge
                variant="outline"
                className="bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)] font-semibold text-[11px] px-2 py-0.5 rounded-md tabular-nums whitespace-nowrap shrink-0"
              >
                {badgeText}
              </Badge>
            )}
          </div>
          {subtitle && (
            <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-snug break-words">
              {subtitle}
            </p>
          )}
        </div>

        {/* Right: connection status, short Nepal time, refresh & actions */}
        <div className="flex flex-col sm:flex-row sm:flex-wrap xl:flex-nowrap items-stretch sm:items-center gap-2 sm:gap-2.5 w-full lg:w-auto lg:shrink-0 sm:justify-start lg:justify-end min-w-0">
          {/* Status + Time row */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 min-w-0 shrink-0">
            <Tooltip content={statusTooltip} side="bottom" sideOffset={6}>
              <span
                aria-label={statusTooltip}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold whitespace-nowrap shrink-0 select-none',
                  isConnected
                    ? 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--line)]'
                    : isConnecting
                    ? 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--line)]'
                    : 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]'
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    'w-1.5 h-1.5 rounded-full shrink-0',
                    isConnected
                      ? 'bg-[var(--ok)]'
                      : isConnecting
                      ? 'bg-[var(--warn)]'
                      : 'bg-[var(--ink-3)]'
                  )}
                />
                {statusLabel}
              </span>
            </Tooltip>

            {shortNptDateTime && (
              <Tooltip content="Nepal time (UTC+05:45)" side="bottom" sideOffset={6}>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-2)] tabular-nums whitespace-nowrap shrink-0">
                  <Clock className="h-3.5 w-3.5 text-[var(--ink-3)] shrink-0" aria-hidden="true" />
                  <span>{shortNptDateTime}</span>
                </span>
              </Tooltip>
            )}
          </div>

          {/* Action buttons */}
          {(onRefresh || actions) && (
            <div className="flex flex-col sm:flex-row flex-wrap sm:flex-nowrap items-stretch sm:items-center gap-2 w-full sm:w-auto min-w-0">
              {onRefresh && (
                <DashboardRefreshButton
                  onRefresh={onRefresh}
                  isRefreshing={isRefreshing}
                  showLiveBadge={false}
                  showLastUpdated={false}
                  label="Refresh"
                  refreshingLabel="Refreshing..."
                  className="w-full sm:w-auto [&_button]:w-full sm:[&_button]:w-auto [&_button]:h-11 lg:[&_button]:h-10 [&_button]:min-h-[44px] lg:[&_button]:min-h-10 [@media(pointer:coarse)]:[&_button]:min-h-[44px]"
                />
              )}
              {actions && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto min-w-0 [&>*]:w-full sm:[&>*]:w-auto [&>*]:min-h-[44px] lg:[&>*]:min-h-10 [@media(pointer:coarse)]:[&>*]:min-h-[44px] [&>*]:justify-center">
                  {actions}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default TechnicianHeader;
