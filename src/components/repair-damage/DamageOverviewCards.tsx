import React from 'react';
import { FileWarning, Calendar, Clock, DollarSign } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { DamageOverviewStats } from './types';
import { format } from 'date-fns';
import { Tooltip } from '@/components/ui/tooltip';

interface Props {
  stats: DamageOverviewStats | null;
  loading: boolean;
  isElevated: boolean;
}

export const DamageOverviewCards: React.FC<Props> = ({ stats, loading, isElevated }) => {
  return (
    <div
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5 sm:gap-4"
      id="damage-overview-metrics"
      aria-busy={loading}
    >
      {/* 1. Total Incidents */}
      <Card className="mts-surface-card rounded-3xl border border-slate-200/70 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 min-w-0">
        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-900/60 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0 shadow-2xs">
          <FileWarning className="h-5 w-5 sm:h-6 sm:w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider whitespace-normal break-words leading-snug">
            {isElevated ? 'Total Damage Incidents' : 'My Total Incidents'}
          </p>
          <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight mt-0.5 break-words">
            {loading ? (
              <Skeleton className="h-7 w-16 rounded-lg my-0.5" />
            ) : (
              (stats?.totalRecords ?? 0).toLocaleString()
            )}
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 whitespace-normal break-words leading-snug">
            {isElevated ? 'Active logged incidents' : 'Associated with your repairs'}
          </p>
        </div>
      </Card>

      {/* 2. This Month */}
      <Card className="mts-surface-card rounded-3xl border border-slate-200/70 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 min-w-0">
        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-100 dark:border-amber-900/60 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0 shadow-2xs">
          <Calendar className="h-5 w-5 sm:h-6 sm:w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider whitespace-normal break-words leading-snug">
            {isElevated ? 'This Month' : 'My Month Incidents'}
          </p>
          <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight mt-0.5 break-words">
            {loading ? (
              <Skeleton className="h-7 w-14 rounded-lg my-0.5" />
            ) : (
              (stats?.thisMonthRecords ?? 0).toLocaleString()
            )}
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 whitespace-normal break-words leading-snug">
            {stats?.currentMonth || format(new Date(), 'MMMM yyyy')}
          </p>
        </div>
      </Card>

      {/* 3. Today */}
      <Card className="mts-surface-card rounded-3xl border border-slate-200/70 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 min-w-0">
        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-100 dark:border-rose-900/60 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0 shadow-2xs">
          <Clock className="h-5 w-5 sm:h-6 sm:w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider whitespace-normal break-words leading-snug">
            {isElevated ? "Today's Incidents" : "My Today Incidents"}
          </p>
          <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight mt-0.5 break-words">
            {loading ? (
              <Skeleton className="h-7 w-12 rounded-lg my-0.5" />
            ) : (
              (stats?.todayRecords ?? 0).toLocaleString()
            )}
          </div>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 whitespace-normal break-words leading-snug">
            Authoritative Nepal date
          </p>
        </div>
      </Card>

      {/* 4. Total Est. Cost */}
      <Card className="mts-surface-card rounded-3xl border border-slate-200/70 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 min-w-0">
        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-900/60 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 shadow-2xs">
          <DollarSign className="h-5 w-5 sm:h-6 sm:w-6" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider whitespace-normal break-words leading-snug">
            {isElevated ? 'Total Est. Value' : 'My Est. Cost'}
          </p>
          <Tooltip
            content={!loading ? `NPR ${(stats?.totalEstimatedCost || 0).toLocaleString()}` : null}
            side="top"
          >
            <div className="text-lg sm:text-2xl font-black text-slate-900 dark:text-white tracking-tight mt-0.5 break-words">
              {loading ? (
                <Skeleton className="h-7 w-24 rounded-lg my-0.5" />
              ) : (
                `NPR ${(stats?.totalEstimatedCost || 0).toLocaleString()}`
              )}
            </div>
          </Tooltip>
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 whitespace-normal break-words leading-snug">
            Cumulative part valuation
          </p>
        </div>
      </Card>
    </div>
  );
};
