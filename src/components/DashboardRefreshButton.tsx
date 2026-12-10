import React, { useState, useRef, useEffect } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useRealtimeSync, realtimeService } from '@/services/realtime';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { Tooltip } from '@/components/ui/tooltip';

export interface DashboardRefreshButtonProps {
  onRefresh?: () => Promise<any> | void;
  isRefreshing?: boolean;
  lastUpdated?: Date | null;
  showLastUpdated?: boolean;
  showLiveBadge?: boolean;
  size?: 'sm' | 'default' | 'lg' | 'xs' | 'icon' | 'icon-xs' | 'icon-sm' | 'icon-lg';
  variant?: 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link';
  className?: string;
  label?: string;
  refreshingLabel?: string;
  alwaysShowLiveBadge?: boolean;
}

export const DashboardRefreshButton: React.FC<DashboardRefreshButtonProps> = ({
  onRefresh,
  isRefreshing: externalIsRefreshing,
  lastUpdated: externalLastUpdated,
  showLastUpdated = true,
  showLiveBadge = true,
  size = 'default',
  variant = 'outline',
  className,
  label = 'Refresh Data',
  refreshingLabel = 'Syncing...',
  alwaysShowLiveBadge = false,
}) => {
  const [internalRefreshing, setInternalRefreshing] = useState(false);
  const [internalLastUpdated, setInternalLastUpdated] = useState<Date>(new Date());
  const [justSynced, setJustSynced] = useState(false);
  const syncTimerRef = useRef<NodeJS.Timeout | null>(null);

  const isRefreshing = externalIsRefreshing !== undefined ? externalIsRefreshing : internalRefreshing;
  const lastUpdated = externalLastUpdated !== undefined ? externalLastUpdated : internalLastUpdated;

  // Real-time synchronization connection state (silent background updates - no UI flickering!)
  const { connectionStatus } = useRealtimeSync(['*'], () => {
    setInternalLastUpdated(new Date());
    // NOTE: Background realtime stream updates do NOT trigger justSynced.
    // justSynced is reserved strictly for user-initiated manual refreshes.
  });

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) {
        clearTimeout(syncTimerRef.current);
      }
    };
  }, []);

  const triggerSyncedState = () => {
    if (syncTimerRef.current) {
      clearTimeout(syncTimerRef.current);
    }
    setJustSynced(true);
    syncTimerRef.current = setTimeout(() => {
      setJustSynced(false);
      syncTimerRef.current = null;
    }, 1800);
  };

  const handleRefresh = async () => {
    if (isRefreshing) return;

    if (onRefresh) {
      setInternalRefreshing(true);
      try {
        await Promise.resolve(onRefresh());
        setInternalLastUpdated(new Date());
        triggerSyncedState();
      } catch (err) {
        console.error('[MANUAL REFRESH ERROR]', err);
      } finally {
        setInternalRefreshing(false);
      }
    } else {
      setInternalRefreshing(true);
      realtimeService.connect();
      window.dispatchEvent(new CustomEvent('mts-realtime-update', { 
        detail: { entity: 'sync', action: 'SYNC', timestamp: Date.now() } 
      }));
      setTimeout(() => {
        setInternalRefreshing(false);
        setInternalLastUpdated(new Date());
        triggerSyncedState();
      }, 500);
    }
  };

  const formattedTime = lastUpdated 
    ? format(lastUpdated, 'HH:mm:ss')
    : '--:--:--';

  return (
    <div className={cn("inline-flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0 max-w-full", className)}>
      {/* Live Synchronization Status Indicator */}
      {showLiveBadge && (
        <Tooltip
          content={
            isRefreshing
              ? "Syncing latest data from database..."
              : justSynced
              ? "Data successfully synchronized"
              : connectionStatus === 'connected'
              ? "Connected to MTS Central Real-time Database Hub"
              : connectionStatus === 'connecting'
              ? "Reconnecting to Central Database..."
              : "Live stream idle (Click refresh to sync)"
          }
          side="bottom"
          sideOffset={8}
        >
          <div 
            className={cn(
              alwaysShowLiveBadge ? "inline-flex" : "hidden md:inline-flex",
              "items-center gap-1.5 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-full border text-[11px] font-bold transition-all duration-300 shadow-xs select-none shrink-0 whitespace-nowrap",
              isRefreshing
                ? "bg-[var(--accent-subtle)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] border-[var(--accent-border)]"
                : justSynced
                ? "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)] ring-2 ring-[var(--status-success-border)]"
                : connectionStatus === 'connected' 
                ? "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]"
                : connectionStatus === 'connecting'
                ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]"
                : "bg-[var(--surface-secondary)] text-[var(--text-muted)] border-[var(--border-default)]"
            )}
          >
            <span 
              className={cn(
                "w-2 h-2 rounded-full transition-colors duration-300 shrink-0",
                isRefreshing
                  ? "bg-[var(--accent-primary)] animate-pulse"
                  : justSynced
                  ? "bg-[var(--status-success)]"
                  : connectionStatus === 'connected' 
                  ? "bg-[var(--status-success)]" 
                  : connectionStatus === 'connecting' 
                  ? "bg-[var(--status-warning)] animate-pulse" 
                  : "bg-[var(--text-muted)]"
              )} 
            />
            <span className="tracking-tight">
              {isRefreshing
                ? 'Syncing…'
                : justSynced 
                ? 'Data Synced' 
                : connectionStatus === 'connected' 
                ? 'Live Sync' 
                : connectionStatus === 'connecting' 
                ? 'Connecting...' 
                : 'Offline'}
            </span>
          </div>
        </Tooltip>
      )}

      {/* Modern Interactive Refresh Button */}
      <Tooltip
        content="Fetch latest database state across all users and branches"
        side="bottom"
        sideOffset={8}
      >
        <Button
          type="button"
          variant={variant}
          size={size}
          disabled={isRefreshing}
          onClick={handleRefresh}
          aria-label={isRefreshing ? refreshingLabel : label}
          className={cn(
            "rounded-xl font-semibold tracking-tight transition-all active:scale-95 shadow-xs flex items-center gap-1.5 sm:gap-2 select-none shrink-0 whitespace-nowrap cursor-pointer",
            size === 'sm' ? "h-9 px-3 text-xs" : size === 'lg' ? "h-12 sm:h-14 px-5 sm:px-6 text-sm sm:text-base" : "h-9 sm:h-10 px-3 sm:px-3.5 text-xs sm:text-sm",
            variant === 'outline' && "bg-[var(--btn-secondary-bg)] hover:bg-[var(--btn-secondary-hover)] border-[var(--border-default)] text-[var(--btn-secondary-text)] shadow-xs",
            isRefreshing && "opacity-80 cursor-not-allowed"
          )}
        >
          <RefreshCw 
            className={cn(
              "shrink-0 transition-transform duration-500",
              size === 'sm' ? "h-3.5 w-3.5" : "h-4 w-4",
              isRefreshing && "animate-spin text-[var(--accent-primary)] dark:text-[var(--accent-light)]",
              justSynced && !isRefreshing && "text-[var(--status-success)]"
            )} 
          />
          
          <span>{isRefreshing ? refreshingLabel : label}</span>

          {/* Small Timestamp Badge */}
          {showLastUpdated && lastUpdated && (
            <span className="hidden xl:inline-block text-[10px] font-medium font-mono tabular-nums text-[var(--text-muted)] border-l border-[var(--border-default)] pl-2 ml-0.5 tracking-tight">
              {formattedTime}
            </span>
          )}
        </Button>
      </Tooltip>
    </div>
  );
};

export default DashboardRefreshButton;
