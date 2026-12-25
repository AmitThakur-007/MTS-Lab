import React, { useState, useMemo, useEffect } from 'react';
import {
  UserCheck,
  Clock,
  CheckCircle2,
  XCircle,
  Calendar,
  Percent,
  ShieldCheck,
  UserX,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { PersonalAttendanceSkeleton } from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';
import type { LoadErrorState } from '@/lib/loadError';

export interface PersonalDailyLog {
  date: string;
  dayOfWeek: string;
  isToday: boolean;
  isFuture: boolean;
  status: 'PRESENT' | 'LATE' | 'HALF_DAY' | 'ABSENT' | 'NOT_MARKED' | 'FUTURE';
  record?: {
    id: string;
    formattedCheckInTime?: string;
    markedBy?: string;
    notes?: string;
  };
}

interface PersonalAttendanceViewProps {
  userName: string;
  userRole: string;
  serverDate: string;
  serverTime: string;
  todayRecord: any;
  monthlyStats: {
    presentCount: number;
    absentCount: number;
    pendingCount: number;
    attendanceRate: number | null;
  };
  dailyLogs: PersonalDailyLog[];
  selectedMonth: string;
  onMonthChange: (month: string) => void;
  isLoading?: boolean;
  hasLoaded?: boolean;
  error?: LoadErrorState | null;
  onRetry?: () => void;
}

export const PersonalAttendanceView: React.FC<PersonalAttendanceViewProps> = ({
  userName,
  serverDate,
  serverTime,
  todayRecord,
  monthlyStats,
  dailyLogs,
  selectedMonth,
  onMonthChange,
  isLoading = false,
  hasLoaded = true,
  error = null,
  onRetry,
}) => {
  const [logsPage, setLogsPage] = useState(1);

  useEffect(() => {
    setLogsPage(1);
  }, [selectedMonth]);

  useEffect(() => {
    setLogsPage((prev) => clampPage(prev, dailyLogs.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [dailyLogs.length]);

  const paginatedDailyLogs = useMemo(
    () => paginateArray(dailyLogs, logsPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [dailyLogs, logsPage]
  );

  if (isLoading) {
    return <PersonalAttendanceSkeleton />;
  }

  const isCheckedInToday = todayRecord && (todayRecord.status === 'PRESENT' || todayRecord.status === 'LATE' || todayRecord.status === 'HALF_DAY');
  const isAbsentToday = todayRecord && todayRecord.status === 'ABSENT';
  const todayStatus = todayRecord?.status || 'NOT_MARKED';
  const todayCheckInTime = todayRecord?.checkInTime || todayRecord?.time;
  const markedBy = todayRecord?.markedByName;
  const showUnavailable = !hasLoaded && Boolean(error);

  return (
    <div className="space-y-4 sm:space-y-6 w-full min-w-0 max-w-full">
      {/* Attendance Status Summary */}
      <div className="rounded-2xl bg-[var(--surface)] text-[var(--ink)] p-4 sm:p-6 shadow-[var(--shadow)] border border-[var(--line)] w-full min-w-0">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5 sm:gap-6 min-w-0">
          <div className="space-y-2 max-w-xl min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-1 rounded-full bg-[var(--raised)] text-[var(--ink)] text-xs font-bold border border-[var(--line)] flex items-center gap-1.5 shrink-0 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-[var(--ok)] shrink-0" />
                <span>NPT: {serverTime || '--:--:--'}</span>
              </span>
              <span className="text-xs text-[var(--ink-2)] font-mono font-bold tabular-nums">
                {serverDate}
              </span>
            </div>

            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink)] break-words leading-tight">
              Hello, {userName}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-2)] leading-relaxed font-medium">
              {showUnavailable
                ? `We couldn't load your latest attendance summary.`
                : isCheckedInToday
                ? `Your presence for today has been authoritatively verified by Lab Management.`
                : isAbsentToday
                ? `You have been recorded as Absent for today by Lab Management.`
                : `Morning attendance is recorded and verified daily by Lab Management between 10:00 AM and 10:45 AM NPT.`}
            </p>
          </div>

          {/* Verification Status Display */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0 w-full md:w-auto">
            {showUnavailable ? (
              <div className="flex items-center gap-3 sm:gap-3.5 px-4 sm:px-5 py-3.5 sm:py-4 bg-[var(--bad-soft)] border border-[var(--bad)]/30 rounded-xl w-full md:w-auto min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-[var(--bad)] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[var(--bad)] uppercase tracking-wider truncate">
                    Morning Attendance
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-[var(--ink)]">
                    Status Unavailable
                  </div>
                </div>
              </div>
            ) : isCheckedInToday ? (
              <div className="flex items-center gap-3 sm:gap-3.5 px-4 sm:px-5 py-3.5 sm:py-4 bg-[var(--ok-soft)] border border-[var(--line)] rounded-xl w-full md:w-auto min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-[var(--ok)] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[var(--ok)] uppercase tracking-wider truncate">
                    Today's Verified Presence
                  </div>
                  <div className="text-sm sm:text-base font-bold text-[var(--ink)] flex items-center gap-1.5 sm:gap-2 flex-wrap tabular-nums">
                    <span>{todayStatus}</span>
                    {todayCheckInTime && (
                      <span className="text-xs font-mono font-medium text-[var(--ink-2)]">
                        at {todayCheckInTime}
                      </span>
                    )}
                  </div>
                  {markedBy && (
                    <div className="text-[11px] text-[var(--ink-2)] truncate">
                      Verified by {markedBy}
                    </div>
                  )}
                </div>
              </div>
            ) : isAbsentToday ? (
              <div className="flex items-center gap-3 sm:gap-3.5 px-4 sm:px-5 py-3.5 sm:py-4 bg-[var(--bad-soft)] border border-[var(--line)] rounded-xl w-full md:w-auto min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-[var(--bad)] flex items-center justify-center shrink-0">
                  <XCircle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[var(--bad)] uppercase tracking-wider truncate">
                    Today's Status
                  </div>
                  <div className="text-sm sm:text-base font-bold text-[var(--ink)]">
                    ABSENT
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 sm:gap-3.5 px-4 sm:px-5 py-3.5 sm:py-4 bg-[var(--raised)] border border-[var(--line)] rounded-xl w-full md:w-auto min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-[var(--ink-2)] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[var(--ink-2)] uppercase tracking-wider truncate">
                    Morning Attendance
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-[var(--ink)]">
                    Awaiting Lab Verification
                  </div>
                  <div className="text-[11px] text-[var(--ink-2)]">
                    Window: 10:00–10:45 AM NPT
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Monthly Statistics Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 w-full min-w-0">
        {/* KPI 1: Present Days */}
        <Card className="mts-surface-card border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow)] rounded-2xl min-w-0">
          <CardContent className="p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4">
            <div className="w-11 h-11 rounded-xl bg-[var(--ok-soft)] border border-[var(--line)] flex items-center justify-center text-[var(--ok)] shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-[var(--ink-2)] uppercase tracking-wider truncate">
                Days Present ({selectedMonth})
              </div>
              <div className="text-2xl font-bold text-[var(--ink)] tabular-nums">
                {showUnavailable ? (
                  '—'
                ) : (
                  <>
                    {monthlyStats.presentCount} <span className="text-sm font-semibold text-[var(--ink-2)]">days</span>
                  </>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* KPI 2: Absent Days */}
        <Card className="mts-surface-card border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow)] rounded-2xl min-w-0">
          <CardContent className="p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4">
            <div className="w-11 h-11 rounded-xl bg-[var(--bad-soft)] border border-[var(--line)] flex items-center justify-center text-[var(--bad)] shrink-0">
              <UserX className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-[var(--ink-2)] uppercase tracking-wider truncate">
                Days Absent ({selectedMonth})
              </div>
              <div className="text-2xl font-bold text-[var(--ink)] tabular-nums">
                {showUnavailable ? (
                  '—'
                ) : (
                  <>
                    {monthlyStats.absentCount} <span className="text-sm font-semibold text-[var(--ink-2)]">days</span>
                  </>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* KPI 3: Attendance Rate */}
        <Card className="mts-surface-card border border-[var(--line)] bg-[var(--surface)] shadow-[var(--shadow)] rounded-2xl min-w-0">
          <CardContent className="p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4">
            <div className="w-11 h-11 rounded-xl bg-[var(--raised)] border border-[var(--line)] flex items-center justify-center text-[var(--ink-2)] shrink-0">
              <Percent className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-[var(--ink-2)] uppercase tracking-wider truncate">
                Monthly Attendance Rate
              </div>
              <div className="text-2xl font-bold text-[var(--ink)] tabular-nums">
                {showUnavailable
                  ? '—'
                  : monthlyStats.attendanceRate !== null
                  ? `${monthlyStats.attendanceRate}%`
                  : '100%'}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Monthly Attendance Calendar Log */}
      <div className="mts-surface-card bg-[var(--surface)] rounded-2xl border border-[var(--line)] shadow-[var(--shadow)] overflow-hidden w-full min-w-0">
        <div className="p-4 sm:p-5 border-b border-[var(--line)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4 min-w-0">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[var(--brand)] shrink-0" />
              <span>My Daily Attendance Log</span>
            </h3>
            <p className="text-xs text-[var(--ink-2)]">
              Day-by-day record of check-in times and verified statuses.
            </p>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => onMonthChange(e.target.value)}
              aria-label="Select attendance month"
              className="mts-input-surface h-9 px-3 text-xs font-bold bg-[var(--raised)] border border-[var(--line-strong)] text-[var(--ink)] rounded-xl w-full sm:w-auto min-w-0 tabular-nums"
            />
          </div>
        </div>

        {error && hasLoaded && dailyLogs.length > 0 && (
          <div className="p-3 sm:p-4 border-b border-[var(--line)]">
            <ErrorState
              inline
              title="Couldn't refresh attendance logs"
              message={error.message}
              onRetry={error.forbidden ? undefined : onRetry}
            />
          </div>
        )}

        {/* Calendar Grid */}
        <div className="divide-y divide-[var(--line)]">
          {error && (!hasLoaded || dailyLogs.length === 0) ? (
            <div className="p-4 sm:p-6">
              <ErrorState
                compact
                title="Couldn't load attendance logs"
                message={error.message}
                onRetry={error.forbidden ? undefined : onRetry}
              />
            </div>
          ) : paginatedDailyLogs.data.length === 0 ? (
            <div className="p-8 sm:p-12 text-center text-[var(--ink-2)] text-xs font-medium">
              No daily attendance logs recorded for {selectedMonth}.
            </div>
          ) : (
            paginatedDailyLogs.data.map((log) => {
              const isSaturday = log.dayOfWeek === 'Sat';

              return (
                <div
                  key={log.date}
                  className={cn(
                    'p-3.5 sm:p-4 flex items-center justify-between gap-2.5 sm:gap-4 transition-colors min-w-0',
                    log.isToday ? 'bg-[var(--brand-soft)] font-semibold' : 'hover:bg-[var(--raised)]'
                  )}
                >
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <div
                      className={cn(
                        'w-10 h-10 rounded-xl flex flex-col items-center justify-center text-xs font-bold shrink-0 tabular-nums border border-[var(--line)]',
                        log.isToday
                          ? 'bg-[var(--brand-fill)] text-[var(--on-brand)] border-transparent'
                          : isSaturday
                          ? 'bg-[var(--warn-soft)] text-[var(--warn)]'
                          : 'bg-[var(--raised)] text-[var(--ink)]'
                      )}
                    >
                      <span className="text-[11px] uppercase leading-tight font-bold">{log.dayOfWeek}</span>
                      <span className="text-xs font-mono">{log.date.split('-')[2]}</span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-[var(--ink)] flex items-center gap-1.5 sm:gap-2 flex-wrap">
                        <span className="tabular-nums">{log.date}</span>
                        {log.isToday && (
                          <Badge className="bg-[var(--brand-fill)] text-[var(--on-brand)] text-[11px] font-bold px-1.5 py-0 border-0">
                            TODAY
                          </Badge>
                        )}
                        {isSaturday && (
                          <Badge className="bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--line)] text-[11px] font-bold px-1.5 py-0">
                            SATURDAY OFF
                          </Badge>
                        )}
                      </div>
                      {log.record?.formattedCheckInTime && log.record.formattedCheckInTime !== '—' && (
                        <div className="text-[11px] font-mono tabular-nums text-[var(--ink-2)] flex items-center gap-1 mt-0.5 truncate">
                          <Clock className="w-3 h-3 text-[var(--ink-2)] shrink-0" />
                          <span>Check-in at {log.record.formattedCheckInTime}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Status Badge */}
                  <div className="shrink-0">
                    {log.status === 'PRESENT' && (
                      <Badge className="bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--line)] text-[11px] sm:text-xs font-bold gap-1 whitespace-nowrap">
                        <CheckCircle2 className="w-3 h-3 shrink-0" /> PRESENT
                      </Badge>
                    )}
                    {log.status === 'LATE' && (
                      <Badge className="bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--line)] text-[11px] sm:text-xs font-bold gap-1 whitespace-nowrap">
                        <Clock className="w-3 h-3 shrink-0" /> LATE
                      </Badge>
                    )}
                    {log.status === 'HALF_DAY' && (
                      <Badge className="bg-[var(--info-soft)] text-[var(--info)] border border-[var(--line)] text-[11px] sm:text-xs font-bold gap-1 whitespace-nowrap">
                        <Clock className="w-3 h-3 shrink-0" /> HALF DAY
                      </Badge>
                    )}
                    {log.status === 'ABSENT' && (
                      <Badge className="bg-[var(--bad-soft)] text-[var(--bad)] border border-[var(--line)] text-[11px] sm:text-xs font-bold gap-1 whitespace-nowrap">
                        <XCircle className="w-3 h-3 shrink-0" /> ABSENT
                      </Badge>
                    )}
                    {log.status === 'NOT_MARKED' && !log.isFuture && (
                      <Badge className="bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)] text-[11px] sm:text-xs font-bold whitespace-nowrap">
                        NOT MARKED
                      </Badge>
                    )}
                    {log.isFuture && (
                      <span className="text-xs text-[var(--ink-2)] font-medium">Upcoming</span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {dailyLogs.length > 0 && (
        <Pagination
          currentPage={paginatedDailyLogs.meta.page}
          totalItems={paginatedDailyLogs.meta.total}
          pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
          onPageChange={(p) => setLogsPage(clampPage(p, dailyLogs.length, DEFAULT_DASHBOARD_PAGE_SIZE))}
          itemLabel="day"
          itemsLabel="days"
          hideNavigationOnSinglePage
        />
      )}
    </div>
  );
};
