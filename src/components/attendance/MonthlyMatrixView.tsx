import React, { useState, useMemo, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  Award,
  TrendingUp,
  Percent,
  Eye,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { format, addMonths, subMonths } from 'date-fns';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { MonthlyMatrixTableSkeleton } from '@/components/common/SkeletonLoaders';
import { formatRoleLabel } from '@/lib/roles';

export interface MonthlyStaffReport {
  user: {
    id: string;
    name: string;
    email: string;
    role: string;
    department?: string;
    profileImage?: string;
  };
  presentDays: number;
  absentDays: number;
  lateDays?: number;
  halfDays?: number;
  pendingDays: number;
  rejectedDays: number;
  attendanceRate: number | null;
  statusTag: 'EXCELLENT' | 'GOOD' | 'AVERAGE' | 'NEEDS_ATTENTION' | 'NO_DATA';
  logs: Array<{
    id: string;
    date: string;
    status: string;
    checkInTime?: string;
    notes?: string;
  }>;
}

interface MonthlyMatrixViewProps {
  report: MonthlyStaffReport[];
  isLoading: boolean;
  selectedMonth: string; // "YYYY-MM"
  onMonthChange: (month: string) => void;
  onOpenStaffDetail: (userId: string, staffName: string) => void;
}

export const MonthlyMatrixView: React.FC<MonthlyMatrixViewProps> = ({
  report = [],
  isLoading,
  selectedMonth,
  onMonthChange,
  onOpenStaffDetail,
}) => {
  const [selectedTagFilter, setSelectedTagFilter] = useState('ALL');
  const [matrixPage, setMatrixPage] = useState(1);

  const safeReport = Array.isArray(report) ? report : [];

  const [yearNum, monthNum] = useMemo(() => {
    const parts = (selectedMonth || new Date().toISOString().slice(0, 7)).split('-').map(Number);
    return [parts[0] || new Date().getFullYear(), parts[1] || new Date().getMonth() + 1];
  }, [selectedMonth]);

  const currentDateObj = useMemo(() => new Date(yearNum, monthNum - 1, 1), [yearNum, monthNum]);
  const daysInMonth = useMemo(() => new Date(yearNum, monthNum, 0).getDate(), [yearNum, monthNum]);

  const daysArray = useMemo(() => {
    return Array.from({ length: daysInMonth }, (_, i) => i + 1);
  }, [daysInMonth]);

  const handlePrevMonth = () => {
    const prev = subMonths(currentDateObj, 1);
    onMonthChange(format(prev, 'yyyy-MM'));
  };

  const handleNextMonth = () => {
    const next = addMonths(currentDateObj, 1);
    onMonthChange(format(next, 'yyyy-MM'));
  };

  const filteredReport = useMemo(() => {
    if (selectedTagFilter === 'ALL') return safeReport;
    return safeReport.filter((r) => r.statusTag === selectedTagFilter);
  }, [safeReport, selectedTagFilter]);

  useEffect(() => {
    setMatrixPage(1);
  }, [selectedMonth, selectedTagFilter]);

  useEffect(() => {
    setMatrixPage((prev) => clampPage(prev, filteredReport.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [filteredReport.length]);

  const paginatedReport = useMemo(
    () => paginateArray(filteredReport, matrixPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [filteredReport, matrixPage]
  );

  const averageRate = useMemo(() => {
    const rated = safeReport.filter((r) => r && r.attendanceRate !== null && r.attendanceRate !== undefined);
    if (rated.length === 0) return 100;
    const total = rated.reduce((acc, curr) => acc + (curr.attendanceRate || 0), 0);
    return Math.round(total / rated.length);
  }, [safeReport]);

  const topPerformer = useMemo(() => {
    if (safeReport.length === 0) return null;
    const sorted = [...safeReport].sort((a, b) => (b.attendanceRate || 0) - (a.attendanceRate || 0));
    return sorted[0]?.attendanceRate !== null && sorted[0]?.attendanceRate !== undefined ? sorted[0] : null;
  }, [safeReport]);

  const getTagBadge = (tag: string, compact = false) => {
    const cls = compact ? 'text-[8px] 2xl:text-[9px] px-1 2xl:px-1.5 py-0.5 max-w-full truncate' : 'text-[10px] px-2 py-0.5';
    switch (tag) {
      case 'EXCELLENT':
        return <Badge className={cn('bg-emerald-500/10 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 dark:border-emerald-800/70 font-bold whitespace-nowrap', cls)}>EXCELLENT</Badge>;
      case 'GOOD':
        return <Badge className={cn('bg-teal-500/10 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-500/20 dark:border-teal-800/70 font-bold whitespace-nowrap', cls)}>GOOD</Badge>;
      case 'AVERAGE':
        return <Badge className={cn('bg-amber-500/10 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-500/20 dark:border-amber-800/70 font-bold whitespace-nowrap', cls)}>AVERAGE</Badge>;
      case 'NEEDS_ATTENTION':
        return <Badge className={cn('bg-rose-500/10 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-500/20 dark:border-rose-800/70 font-bold whitespace-nowrap', cls)}>LOW (&lt;60%)</Badge>;
      default:
        return <Badge className={cn('bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 font-bold whitespace-nowrap', cls)}>NO DATA</Badge>;
    }
  };

  const normalizeRow = (staffReport: MonthlyStaffReport) => {
    const staffAny = staffReport as any;
    const user = staffReport?.user || {
      id: staffAny?.id || 'staff-unknown',
      name: staffAny?.name || 'Staff Member',
      email: staffAny?.email || '',
      role: staffAny?.role || 'STAFF',
      department: staffAny?.department || 'Repair Lab',
      profileImage: staffAny?.profileImage || undefined,
    };

    const logMap = new Map<string, { date: string; status: string }>();
    const logs = Array.isArray(staffReport?.logs) ? staffReport.logs : [];
    logs.forEach((l) => {
      if (l && l.date) logMap.set(l.date, l);
    });

    if (logs.length === 0 && staffAny?.dailyStatus) {
      Object.entries(staffAny.dailyStatus).forEach(([date, status]) => {
        if (status && status !== 'NOT_MARKED') {
          logMap.set(date, { date, status: status as string });
        }
      });
    }

    const presentDays = staffReport?.presentDays ?? staffAny?.presentCount ?? 0;
    const absentDays = staffReport?.absentDays ?? staffAny?.absentCount ?? 0;
    const attendanceRate = staffReport?.attendanceRate ?? staffAny?.attendanceRate ?? null;
    const statusTag = staffReport?.statusTag ?? staffAny?.statusTag ?? 'NO_DATA';

    return { user, logMap, presentDays, absentDays, attendanceRate, statusTag };
  };

  return (
    <div className="space-y-4 w-full min-w-0 max-w-full">
      {/* Month Navigator Bar */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 sm:gap-4 bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs w-full min-w-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-bold text-slate-400 uppercase tracking-wider truncate">
              Monthly Attendance Performance
            </div>
            <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
              {format(currentDateObj, 'MMMM yyyy')}
            </div>
          </div>
        </div>

        {/* Standing Filter & Month Switching Controls */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0 min-w-0">
          <Select value={selectedTagFilter} onValueChange={setSelectedTagFilter}>
            <SelectTrigger aria-label="Filter by performance standing" className="h-9 w-full sm:w-44 text-xs bg-slate-50/50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 rounded-xl">
              <SelectValue placeholder="All Standings" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Standings</SelectItem>
              <SelectItem value="EXCELLENT">Excellent (90%+)</SelectItem>
              <SelectItem value="GOOD">Good (75–89%)</SelectItem>
              <SelectItem value="AVERAGE">Average (60–74%)</SelectItem>
              <SelectItem value="NEEDS_ATTENTION">Low (&lt;60%)</SelectItem>
              <SelectItem value="NO_DATA">No Data</SelectItem>
            </SelectContent>
          </Select>

          <div className="flex items-center justify-between sm:justify-end gap-1.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handlePrevMonth}
              className="h-9 px-2.5 sm:px-3 rounded-xl border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold gap-1 flex-1 sm:flex-none justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 shrink-0" />
              <span>Prev</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onMonthChange(new Date().toISOString().slice(0, 7))}
              className="h-9 px-2.5 sm:px-3 rounded-xl border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold flex-1 sm:flex-none justify-center cursor-pointer"
            >
              Current
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleNextMonth}
              className="h-9 px-2.5 sm:px-3 rounded-xl border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold gap-1 flex-1 sm:flex-none justify-center cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-4 h-4 shrink-0" />
            </Button>
          </div>
        </div>
      </div>

      {/* Monthly Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Card className="border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs rounded-xl min-w-0">
          <CardContent className="p-3.5 sm:p-4 flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <Percent className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                Average Team Attendance
              </div>
              <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
                {isLoading ? '—' : `${averageRate}%`}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs rounded-xl min-w-0">
          <CardContent className="p-3.5 sm:p-4 flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-100 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                Staff Members Tracked
              </div>
              <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
                {isLoading ? '—' : safeReport.length}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs rounded-xl min-w-0">
          <CardContent className="p-3.5 sm:p-4 flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-100 dark:border-amber-800 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] sm:text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                Top Monthly Attendee
              </div>
              <div className="text-sm font-black text-slate-900 dark:text-white truncate tabular-nums">
                {isLoading || !topPerformer
                  ? '—'
                  : `${topPerformer.user.name} (${topPerformer.attendanceRate}%)`}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Monthly Interactive Matrix / Responsive Cards */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden w-full min-w-0">
        {/* Matrix Legend Header */}
        <div className="p-3.5 sm:p-4 bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-2 sm:gap-2.5">
            <span>Legend:</span>
            <span className="flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" /> Present (P)
            </span>
            <span className="flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" /> Late (L)
            </span>
            <span className="flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-400">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0" /> Half Day (H)
            </span>
            <span className="flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-400">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" /> Absent (A)
            </span>
          </div>

          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            * Saturdays highlighted in soft amber (rest day in Nepal).
          </div>
        </div>

        {isLoading ? (
          <MonthlyMatrixTableSkeleton rows={5} />
        ) : filteredReport.length === 0 ? (
          <div className="p-8 sm:p-10 text-center text-slate-400 font-medium text-xs sm:text-sm">
            No attendance records for {format(currentDateObj, 'MMMM yyyy')}.
          </div>
        ) : (
          <>
            {/* Desktop (>= 1280px): Compact Fluid 31-Day Matrix without Horizontal Overflow */}
            <div className="hidden xl:block mts-table-scroll w-full min-w-0">
              <table className="w-full table-fixed text-left text-xs border-collapse min-w-0 xl:min-w-0">
                <colgroup>
                  <col className="w-[126px] 2xl:w-[148px]" />
                  {daysArray.map((day) => (
                    <col key={day} />
                  ))}
                  <col className="w-[30px] 2xl:w-[38px]" />
                  <col className="w-[30px] 2xl:w-[38px]" />
                  <col className="w-[42px] 2xl:w-[48px]" />
                  <col className="w-[82px] 2xl:w-[94px]" />
                  <col className="w-[34px] 2xl:w-[40px]" />
                </colgroup>
                <thead>
                  <tr className="bg-slate-100/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                    <th className="py-2.5 px-2 bg-slate-100 dark:bg-slate-800 truncate">
                      Staff Member
                    </th>
                    {daysArray.map((day) => {
                      const dayDate = new Date(yearNum, monthNum - 1, day);
                      const isSaturday = dayDate.getDay() === 6;
                      return (
                        <th
                          key={day}
                          className={cn(
                            'py-2 px-0 text-center border-r border-slate-200/60 dark:border-slate-700/60 font-mono text-[9px] 2xl:text-[10px] tabular-nums',
                            isSaturday ? 'bg-amber-100/60 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 font-black' : ''
                          )}
                          title={`${format(dayDate, 'EEEE, MMM d')}`}
                        >
                          {day}
                        </th>
                      );
                    })}
                    <th className="py-2.5 px-0.5 text-center bg-slate-100 dark:bg-slate-800 text-[10px]">P</th>
                    <th className="py-2.5 px-0.5 text-center bg-slate-100 dark:bg-slate-800 text-[10px]">A</th>
                    <th className="py-2.5 px-0.5 text-center bg-slate-100 dark:bg-slate-800 text-[10px]">Rate</th>
                    <th className="py-2.5 px-0.5 text-center bg-slate-100 dark:bg-slate-800 text-[10px]">Standing</th>
                    <th className="py-2.5 px-0.5 text-center bg-slate-100 dark:bg-slate-800 text-[10px]">View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedReport.data.map((staffReport) => {
                    const { user, logMap, presentDays, absentDays, attendanceRate, statusTag } = normalizeRow(staffReport);

                    return (
                      <tr
                        key={user.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors group cursor-pointer"
                        onClick={() => onOpenStaffDetail(user.id, user.name)}
                      >
                        <td className="py-2.5 px-2 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 transition-colors border-r border-slate-200/60 dark:border-slate-800 min-w-0">
                          <div className="flex items-center gap-1.5 2xl:gap-2 min-w-0">
                            <Avatar className="w-6 h-6 2xl:w-7 2xl:h-7 rounded-lg shrink-0 bg-indigo-50 dark:bg-indigo-950/50 border border-slate-200 dark:border-slate-700">
                              <AvatarFallback className="text-[9px] 2xl:text-[10px] font-black text-indigo-700 dark:text-indigo-300">
                                {(user.name || 'ST').slice(0, 2).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <div className="font-bold text-slate-900 dark:text-white truncate text-[11px]" title={user.name}>
                                {user.name}
                              </div>
                              <div className="text-[9px] text-slate-400 font-semibold truncate">
                                {formatRoleLabel(user.role)}
                              </div>
                            </div>
                          </div>
                        </td>

                        {daysArray.map((day) => {
                          const dateStr = `${selectedMonth}-${String(day).padStart(2, '0')}`;
                          const log = logMap.get(dateStr);
                          const dayDate = new Date(yearNum, monthNum - 1, day);
                          const isSaturday = dayDate.getDay() === 6;

                          let cellBg = isSaturday ? 'bg-amber-50/50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300' : 'text-slate-300 dark:text-slate-600';
                          let cellContent = '·';

                          if (log) {
                            if (log.status === 'PRESENT') {
                              cellBg = 'bg-emerald-500 text-white font-bold';
                              cellContent = 'P';
                            } else if (log.status === 'LATE') {
                              cellBg = 'bg-amber-500 text-white font-bold';
                              cellContent = 'L';
                            } else if (log.status === 'HALF_DAY') {
                              cellBg = 'bg-sky-500 text-white font-bold';
                              cellContent = 'H';
                            } else if (log.status === 'ABSENT') {
                              cellBg = 'bg-rose-500 text-white font-bold';
                              cellContent = 'A';
                            }
                          }

                          return (
                            <td
                              key={day}
                              className={cn(
                                'px-0 py-0.5 text-center border-r border-slate-100 dark:border-slate-800/70 font-mono text-[8px] 2xl:text-[9px]',
                                isSaturday && !log && 'bg-amber-50/50 dark:bg-amber-950/20'
                              )}
                              title={`${user.name} — ${dateStr}: ${log ? log.status : isSaturday ? 'Saturday (Off)' : 'Unmarked'}`}
                            >
                              <span
                                className={cn(
                                  'inline-flex items-center justify-center w-3.5 h-3.5 2xl:w-4 2xl:h-4 rounded-[3px] 2xl:rounded-[4px] text-[8px] 2xl:text-[9px]',
                                  cellBg
                                )}
                              >
                                {cellContent}
                              </span>
                            </td>
                          );
                        })}

                        <td className="py-2 px-0.5 text-center font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50/20 dark:bg-emerald-950/20 tabular-nums text-[11px]">
                          {presentDays}
                        </td>

                        <td className="py-2 px-0.5 text-center font-bold text-rose-700 dark:text-rose-400 bg-rose-50/20 dark:bg-rose-950/20 tabular-nums text-[11px]">
                          {absentDays}
                        </td>

                        <td className="py-2 px-0.5 text-center font-black text-slate-900 dark:text-white tabular-nums text-[11px]">
                          {attendanceRate !== null ? `${attendanceRate}%` : '—'}
                        </td>

                        <td className="py-2 px-0.5 text-center">
                          {getTagBadge(statusTag, true)}
                        </td>

                        <td className="py-2 px-0.5 text-center">
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenStaffDetail(user.id, user.name);
                                  }}
                                  className="h-7 w-7 p-0 text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer shrink-0"
                                  aria-label={`View calendar for ${user.name}`}
                                >
                                  <Eye className="w-3.5 h-3.5 shrink-0" />
                                </Button>
                              }
                            />
                            <TooltipContent side="left" className="text-xs">
                              Open Detailed Staff Calendar
                            </TooltipContent>
                          </Tooltip>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet (< 1280px): Responsive Staff Monthly Performance Cards with 7-col Calendar Grid */}
            <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 sm:p-4 min-w-0">
              {paginatedReport.data.map((staffReport) => {
                const { user, logMap, presentDays, absentDays, attendanceRate, statusTag } = normalizeRow(staffReport);

                return (
                  <div
                    key={user.id}
                    className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 space-y-3 min-w-0"
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <Avatar className="w-8 h-8 rounded-lg shrink-0 bg-indigo-50 dark:bg-indigo-950/50 border border-slate-200 dark:border-slate-700">
                          <AvatarFallback className="text-[10px] font-black text-indigo-700 dark:text-indigo-300">
                            {(user.name || 'ST').slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 dark:text-white truncate" title={user.name}>
                            {user.name}
                          </div>
                          <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold truncate">
                            {formatRoleLabel(user.role)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {getTagBadge(statusTag, true)}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onOpenStaffDetail(user.id, user.name)}
                          className="h-7 w-7 p-0 rounded-lg border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 cursor-pointer shrink-0"
                          aria-label={`View calendar for ${user.name}`}
                          title="Open Detailed Staff Calendar"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>

                    {/* Mini 3-stat summary */}
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-1.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/60">
                        <div className="text-[9px] font-bold uppercase text-emerald-700 dark:text-emerald-400">Present</div>
                        <div className="text-sm font-black text-emerald-900 dark:text-emerald-200 tabular-nums">{presentDays}</div>
                      </div>
                      <div className="p-1.5 rounded-lg bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-800/60">
                        <div className="text-[9px] font-bold uppercase text-rose-700 dark:text-rose-400">Absent</div>
                        <div className="text-sm font-black text-rose-900 dark:text-rose-200 tabular-nums">{absentDays}</div>
                      </div>
                      <div className="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700">
                        <div className="text-[9px] font-bold uppercase text-slate-500 dark:text-slate-400">Rate</div>
                        <div className="text-sm font-black text-slate-900 dark:text-white tabular-nums">
                          {attendanceRate !== null ? `${attendanceRate}%` : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Compact 31-day attendance grid */}
                    <div className="grid grid-cols-7 gap-1 pt-0.5">
                      {daysArray.map((day) => {
                        const dateStr = `${selectedMonth}-${String(day).padStart(2, '0')}`;
                        const log = logMap.get(dateStr);
                        const dayDate = new Date(yearNum, monthNum - 1, day);
                        const isSaturday = dayDate.getDay() === 6;

                        let cellCls = isSaturday
                          ? 'bg-amber-100/70 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200/70 dark:border-amber-800/60'
                          : 'bg-white dark:bg-slate-900 text-slate-400 dark:text-slate-500 border-slate-200/70 dark:border-slate-800';
                        let code = String(day);

                        if (log) {
                          if (log.status === 'PRESENT') {
                            cellCls = 'bg-emerald-500 text-white border-emerald-600 font-bold';
                            code = `${day}P`;
                          } else if (log.status === 'LATE') {
                            cellCls = 'bg-amber-500 text-white border-amber-600 font-bold';
                            code = `${day}L`;
                          } else if (log.status === 'HALF_DAY') {
                            cellCls = 'bg-sky-500 text-white border-sky-600 font-bold';
                            code = `${day}H`;
                          } else if (log.status === 'ABSENT') {
                            cellCls = 'bg-rose-500 text-white border-rose-600 font-bold';
                            code = `${day}A`;
                          }
                        }

                        return (
                          <div
                            key={day}
                            title={`${dateStr}: ${log ? log.status : isSaturday ? 'Saturday (Off)' : 'Unmarked'}`}
                            className={cn(
                              'h-6 rounded-md border flex items-center justify-center font-mono text-[10px] tabular-nums select-none',
                              cellCls
                            )}
                          >
                            {code}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {!isLoading && filteredReport.length > 0 && (
        <Pagination
          currentPage={paginatedReport.meta.page}
          totalItems={paginatedReport.meta.total}
          pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
          onPageChange={(p) =>
            setMatrixPage(clampPage(p, filteredReport.length, DEFAULT_DASHBOARD_PAGE_SIZE))
          }
          itemLabel="staff member"
          itemsLabel="staff members"
          hideNavigationOnSinglePage
        />
      )}
    </div>
  );
};
