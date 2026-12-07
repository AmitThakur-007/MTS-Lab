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
import { formatRoleLabel } from '@/lib/roles';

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
}

export const PersonalAttendanceView: React.FC<PersonalAttendanceViewProps> = ({
  userName,
  userRole,
  serverDate,
  serverTime,
  todayRecord,
  monthlyStats,
  dailyLogs,
  selectedMonth,
  onMonthChange,
  isLoading = false,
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

  if (isLoading && dailyLogs.length === 0) {
    return <PersonalAttendanceSkeleton />;
  }

  const isCheckedInToday =
    todayRecord &&
    (todayRecord.status === 'PRESENT' ||
      todayRecord.status === 'LATE' ||
      todayRecord.status === 'HALF_DAY');
  const isAbsentToday = todayRecord && todayRecord.status === 'ABSENT';
  const todayStatus = todayRecord?.status || 'NOT_MARKED';
  const todayCheckInTime = todayRecord?.checkInTime || todayRecord?.time;
  const markedBy = todayRecord?.markedByName;
  const formattedRole = formatRoleLabel(userRole);

  return (
    <div className="space-y-4 sm:space-y-6 w-full min-w-0 max-w-full">
      {/* Hero Attendance Status Banner */}
      <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white p-4 sm:p-6 md:p-8 shadow-xl border border-indigo-900/40 w-full min-w-0">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 sm:gap-6 min-w-0">
          <div className="space-y-2 max-w-xl min-w-0">
            <div className="flex items-center gap-2 flex-wrap text-xs text-slate-300">
              <span className="font-mono tabular-nums font-bold text-emerald-300 flex items-center gap-1.5 shrink-0">
                <Clock className="w-3.5 h-3.5 text-emerald-400 motion-safe:animate-pulse motion-reduce:animate-none shrink-0" />
                NPT {serverTime || '--:--:--'}
              </span>
              <span aria-hidden="true" className="text-slate-500">·</span>
              <span className="font-mono tabular-nums font-bold text-slate-300">
                {serverDate}
              </span>
              {formattedRole && (
                <>
                  <span aria-hidden="true" className="text-slate-500">·</span>
                  <span className="font-semibold text-indigo-200">{formattedRole}</span>
                </>
              )}
            </div>

            <h2 className="text-xl sm:text-2xl md:text-3xl font-black tracking-tight text-white break-words leading-tight">
              Hello, {userName}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed font-medium">
              {isCheckedInToday
                ? `Your presence for today has been authoritatively verified by Lab Management.`
                : isAbsentToday
                ? `You have been recorded as Absent for today by Lab Management.`
                : `Morning attendance is recorded and verified daily by Lab Management between 10:00 AM and 10:45 AM NPT.`}
            </p>
          </div>

          {/* Verification Status Display */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0 w-full lg:w-auto">
            {isCheckedInToday ? (
              <div className="flex items-center gap-3 sm:gap-3.5 px-4 sm:px-5 py-3.5 sm:py-4 bg-emerald-500/15 border border-emerald-500/30 rounded-2xl w-full lg:w-auto min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-500/30 shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] sm:text-xs font-bold text-emerald-300 uppercase tracking-wider truncate">
                    Today's Verified Presence
                  </div>
                  <div className="text-sm sm:text-base font-black text-white flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    <span>{todayStatus}</span>
                    {todayCheckInTime && (
                      <span className="text-[11px] sm:text-xs font-mono tabular-nums font-normal text-emerald-200">
                        at {todayCheckInTime}
                      </span>
                    )}
                  </div>
                  {markedBy && (
                    <div className="text-[10px] text-emerald-200/80 truncate">
                      Verified by {markedBy}
                    </div>
                  )}
                </div>
              </div>
            ) : isAbsentToday ? (
              <div className="flex items-center gap-3 sm:gap-3.5 px-4 sm:px-5 py-3.5 sm:py-4 bg-rose-500/15 border border-rose-500/30 rounded-2xl w-full lg:w-auto min-w-0">
                <div className="w-10 h-10 rounded-xl bg-rose-500 text-white flex items-center justify-center shadow-lg shadow-rose-500/30 shrink-0">
                  <XCircle className="w-6 h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] sm:text-xs font-bold text-rose-300 uppercase tracking-wider truncate">
                    Today's Status
                  </div>
                  <div className="text-sm sm:text-base font-black text-white">
                    ABSENT
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 sm:gap-3.5 px-4 sm:px-5 py-3.5 sm:py-4 bg-slate-800/80 border border-slate-700 rounded-2xl w-full lg:w-auto min-w-0">
                <div className="w-10 h-10 rounded-xl bg-slate-700 text-slate-300 flex items-center justify-center shadow-inner shrink-0">
                  <ShieldCheck className="w-5 h-5 text-indigo-400" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider truncate">
                    Morning Attendance
                  </div>
                  <div className="text-xs sm:text-sm font-bold text-slate-200">
                    Awaiting Lab Verification
                  </div>
                  <div className="text-[10px] text-slate-400">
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
        <Card className="mts-surface-card border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs rounded-2xl min-w-0">
          <CardContent className="p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 min-w-0">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <UserCheck className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                Days Present ({selectedMonth})
              </div>
              <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tabular-nums">
                {monthlyStats.presentCount}{' '}
                <span className="text-xs sm:text-sm font-semibold text-slate-400">days</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="mts-surface-card border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs rounded-2xl min-w-0">
          <CardContent className="p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 min-w-0">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-100 dark:border-rose-800 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0">
              <UserX className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                Days Absent ({selectedMonth})
              </div>
              <div className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tabular-nums">
                {monthlyStats.absentCount}{' '}
                <span className="text-xs sm:text-sm font-semibold text-slate-400">days</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="mts-surface-card border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs rounded-2xl min-w-0">
          <CardContent className="p-4 sm:p-5 flex items-center gap-3.5 sm:gap-4 min-w-0">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-100 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <Percent className="w-5 h-5 sm:w-6 sm:h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                Monthly Attendance Rate
              </div>
              <div className="text-xl sm:text-2xl font-black text-indigo-950 dark:text-indigo-300 tabular-nums">
                {monthlyStats.attendanceRate !== null ? `${monthlyStats.attendanceRate}%` : '100%'}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Monthly Attendance Calendar Log */}
      <div className="mts-surface-card bg-white dark:bg-slate-900 rounded-2xl sm:rounded-3xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden w-full min-w-0">
        <div className="p-3.5 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="truncate">My Daily Attendance Log</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Day-by-day record of check-in times and verified statuses.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              type="month"
              aria-label="Select attendance month"
              value={selectedMonth}
              onChange={(e) => onMonthChange(e.target.value)}
              className="mts-input-surface h-9 px-3 text-xs font-bold bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl w-full sm:w-auto"
            />
          </div>
        </div>

        {/* Calendar Rows */}
        {dailyLogs.length === 0 ? (
          <div className="p-8 sm:p-10 text-center text-xs text-slate-400 font-medium">
            No daily attendance logs recorded for {selectedMonth}.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {paginatedDailyLogs.data.map((log) => {
              const isSaturday = log.dayOfWeek === 'Sat';

              return (
                <div
                  key={log.date}
                  className={cn(
                    'p-3.5 sm:p-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-4 transition-colors min-w-0',
                    log.isToday
                      ? 'bg-indigo-50/40 dark:bg-indigo-950/20 font-semibold'
                      : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/50'
                  )}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div
                      className={cn(
                        'w-10 h-10 rounded-xl flex flex-col items-center justify-center text-xs font-bold shrink-0',
                        log.isToday
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : isSaturday
                          ? 'bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                      )}
                    >
                      <span className="text-[9px] uppercase leading-tight font-black">{log.dayOfWeek}</span>
                      <span className="text-xs font-mono tabular-nums">{log.date.split('-')[2]}</span>
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono tabular-nums">{log.date}</span>
                        {log.isToday && (
                          <Badge className="bg-indigo-600 text-white text-[9px] font-bold px-1.5 py-0">
                            TODAY
                          </Badge>
                        )}
                        {isSaturday && (
                          <Badge className="bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 text-[9px] font-bold px-1.5 py-0">
                            SATURDAY OFF
                          </Badge>
                        )}
                      </div>
                      {log.record?.formattedCheckInTime && log.record.formattedCheckInTime !== '—' && (
                        <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5 truncate">
                          <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>Check-in at {log.record.formattedCheckInTime}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Status Badge */}
                  <div className="shrink-0">
                    {log.status === 'PRESENT' && (
                      <Badge className="bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20 text-xs font-bold gap-1 whitespace-nowrap">
                        <CheckCircle2 className="w-3 h-3 shrink-0" /> PRESENT
                      </Badge>
                    )}
                    {log.status === 'LATE' && (
                      <Badge className="bg-amber-500/10 dark:bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/20 text-xs font-bold gap-1 whitespace-nowrap">
                        <Clock className="w-3 h-3 shrink-0" /> LATE
                      </Badge>
                    )}
                    {log.status === 'HALF_DAY' && (
                      <Badge className="bg-sky-500/10 dark:bg-sky-500/20 text-sky-700 dark:text-sky-400 border border-sky-500/20 text-xs font-bold gap-1 whitespace-nowrap">
                        <Clock className="w-3 h-3 shrink-0" /> HALF DAY
                      </Badge>
                    )}
                    {log.status === 'ABSENT' && (
                      <Badge className="bg-rose-500/10 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400 border border-rose-500/20 text-xs font-bold gap-1 whitespace-nowrap">
                        <XCircle className="w-3 h-3 shrink-0" /> ABSENT
                      </Badge>
                    )}
                    {log.status === 'NOT_MARKED' && !log.isFuture && (
                      <Badge className="bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 text-xs font-bold whitespace-nowrap">
                        NOT MARKED
                      </Badge>
                    )}
                    {log.isFuture && (
                      <span className="text-xs text-slate-400 font-medium italic">Upcoming</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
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
