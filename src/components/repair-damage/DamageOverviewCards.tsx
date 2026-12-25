import React from 'react';
import { FileWarning, Calendar, Clock, DollarSign } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { DamageOverviewStats } from './types';
import { format } from 'date-fns';
import { Tooltip } from '@/components/ui/tooltip';
import { ErrorState } from '@/components/common/ErrorState';
import type { LoadErrorState } from '@/lib/loadError';

interface Props {
  stats: DamageOverviewStats | null;
  loading: boolean;
  isElevated: boolean;
  error?: LoadErrorState | null;
  onRetry?: () => void;
}

export const DamageOverviewCards: React.FC<Props> = ({ stats, loading, isElevated, error, onRetry }) => {
  const hasStats = Boolean(stats);
  return (
    <div className="space-y-3" id="damage-overview-metrics">
      {error && (
        <ErrorState
          inline
          title="Couldn't load damage totals"
          message={error.message}
          onRetry={error.forbidden ? undefined : onRetry}
        />
      )}
      <div
        role={loading ? 'status' : undefined}
        aria-label={loading ? 'Loading damage overview metrics' : undefined}
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4 motion-reduce:animate-none"
        aria-busy={loading}
      >
        {loading && <span className="sr-only">Loading damage overview metrics...</span>}
        {/* 1. Total Incidents */}
        <Card className="mts-surface-card rounded-3xl border border-[var(--line)] shadow-xs bg-[var(--surface)] overflow-hidden p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[var(--brand-soft)] border border-[var(--brand)]/30 flex items-center justify-center text-[var(--brand)] shrink-0 shadow-2xs">
            <FileWarning className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold text-[var(--ink-3)] uppercase tracking-wider whitespace-normal break-words leading-snug">
              {isElevated ? 'Total Damage Incidents' : 'My Total Incidents'}
            </p>
            <div className="text-lg sm:text-2xl font-black text-[var(--ink)] tracking-tight mt-0.5 break-words">
              {loading ? (
                <Skeleton className="h-7 w-16 rounded-lg my-0.5" />
              ) : hasStats ? (
                (stats!.totalRecords ?? 0).toLocaleString()
              ) : (
                '—'
              )}
            </div>
            <p className="text-[11px] font-medium text-[var(--ink-2)] mt-0.5 whitespace-normal break-words leading-snug">
              {isElevated ? 'Active logged incidents' : 'Associated with your repairs'}
            </p>
          </div>
        </Card>

        {/* 2. This Month */}
        <Card className="mts-surface-card rounded-3xl border border-[var(--line)] shadow-xs bg-[var(--surface)] overflow-hidden p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[var(--warn-soft)] border border-[var(--warn)]/30 flex items-center justify-center text-[var(--warn)] shrink-0 shadow-2xs">
            <Calendar className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold text-[var(--ink-3)] uppercase tracking-wider whitespace-normal break-words leading-snug">
              {isElevated ? 'This Month' : 'My Month Incidents'}
            </p>
            <div className="text-lg sm:text-2xl font-black text-[var(--ink)] tracking-tight mt-0.5 break-words">
              {loading ? (
                <Skeleton className="h-7 w-14 rounded-lg my-0.5" />
              ) : hasStats ? (
                (stats!.thisMonthRecords ?? 0).toLocaleString()
              ) : (
                '—'
              )}
            </div>
            <p className="text-[11px] font-medium text-[var(--ink-2)] mt-0.5 whitespace-normal break-words leading-snug">
              {stats?.currentMonth || format(new Date(), 'MMMM yyyy')}
            </p>
          </div>
        </Card>

        {/* 3. Today */}
        <Card className="mts-surface-card rounded-3xl border border-[var(--line)] shadow-xs bg-[var(--surface)] overflow-hidden p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[var(--bad-soft)] border border-[var(--bad)]/30 flex items-center justify-center text-[var(--bad)] shrink-0 shadow-2xs">
            <Clock className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold text-[var(--ink-3)] uppercase tracking-wider whitespace-normal break-words leading-snug">
              {isElevated ? "Today's Incidents" : "My Today Incidents"}
            </p>
            <div className="text-lg sm:text-2xl font-black text-[var(--ink)] tracking-tight mt-0.5 break-words">
              {loading ? (
                <Skeleton className="h-7 w-12 rounded-lg my-0.5" />
              ) : hasStats ? (
                (stats!.todayRecords ?? 0).toLocaleString()
              ) : (
                '—'
              )}
            </div>
            <p className="text-[11px] font-medium text-[var(--ink-2)] mt-0.5 whitespace-normal break-words leading-snug">
              Authoritative Nepal date
            </p>
          </div>
        </Card>

        {/* 4. Total Est. Cost */}
        <Card className="mts-surface-card rounded-3xl border border-[var(--line)] shadow-xs bg-[var(--surface)] overflow-hidden p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[var(--ok-soft)] border border-[var(--ok)]/30 flex items-center justify-center text-[var(--ok)] shrink-0 shadow-2xs">
            <DollarSign className="h-5 w-5 sm:h-6 sm:w-6" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold text-[var(--ink-3)] uppercase tracking-wider whitespace-normal break-words leading-snug">
              {isElevated ? 'Total Est. Value' : 'My Est. Cost'}
            </p>
            <Tooltip
              content={!loading && hasStats ? `NPR ${(stats!.totalEstimatedCost || 0).toLocaleString()}` : null}
              side="top"
            >
              <div className="text-lg sm:text-2xl font-black text-[var(--ink)] tracking-tight mt-0.5 break-words">
                {loading ? (
                  <Skeleton className="h-7 w-24 rounded-lg my-0.5" />
                ) : hasStats ? (
                  `NPR ${(stats!.totalEstimatedCost || 0).toLocaleString()}`
                ) : (
                  '—'
                )}
              </div>
            </Tooltip>
            <p className="text-[11px] font-medium text-[var(--ink-2)] mt-0.5 whitespace-normal break-words leading-snug">
              Cumulative part valuation
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
};
