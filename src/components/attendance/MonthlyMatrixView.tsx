import React, { useState, useMemo, useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Calendar,
  Award,
  TrendingUp,
  Percent,
  CheckCircle2,
  XCircle,
  Clock,
  HelpCircle,
  Eye,
  Download,
  Filter,
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { format, addMonths, subMonths } from 'date-fns';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { TableSkeleton } from '@/components/common/SkeletonLoaders';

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

  // Parse Year and Month
  const [yearNum, monthNum] = useMemo(() => {
    const parts = (selectedMonth || new Date().toISOString().slice(0, 7)).split('-').map(Number);
    return [parts[0] || new Date().getFullYear(), parts[1] || new Date().getMonth() + 1];
  }, [selectedMonth]);

  const currentDateObj = useMemo(() => new Date(yearNum, monthNum - 1, 1), [yearNum, monthNum]);
  const daysInMonth = useMemo(() => new Date(yearNum, monthNum, 0).getDate(), [yearNum, monthNum]);

  // Generate array of day numbers: [1, 2, ..., 31]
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

  // Filtered by Tag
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

  // Executive Stats Calculation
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

  const getTagBadge = (tag: string) => {
    switch (tag) {
      case 'EXCELLENT':
        return <Badge className="bg-emerald-500/10 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 dark:border-emerald-800/70 text-[10px] font-bold whitespace-nowrap">EXCELLENT (90%+)</Badge>;
      case 'GOOD':
        return <Badge className="bg-teal-500/10 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-500/20 dark:border-teal-800/70 text-[10px] font-bold whitespace-nowrap">GOOD (75–89%)</Badge>;
      case 'AVERAGE':
        return <Badge className="bg-amber-500/10 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-500/20 dark:border-amber-800/70 text-[10px] font-bold whitespace-nowrap">AVERAGE (60–74%)</Badge>;
      case 'NEEDS_ATTENTION':
        return <Badge className="bg-rose-500/10 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-500/20 dark:border-rose-800/70 text-[10px] font-bold whitespace-nowrap">NEEDS ATTENTION (&lt;60%)</Badge>;
      default:
        return <Badge className="bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 text-[10px] font-bold whitespace-nowrap">NO DATA</Badge>;
    }
  };

  return (
    <div className="space-y-4 w-full min-w-0">
      {/* Month Navigator Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4 bg-white dark:bg-slate-900 p-3.5 sm:p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs w-full min-w-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
            <Calendar className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] sm:text-xs font-bold text-slate-400 dark:text-slate-400 uppercase tracking-wider truncate">
              Monthly Attendance Performance
            </div>
            <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2 truncate">
              {format(currentDateObj, 'MMMM yyyy')}
            </div>
          </div>
        </div>

        {/* Month Switching Controls */}
        <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrevMonth}
            className="h-9 px-2 sm:px-3 rounded-xl border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold gap-1 flex-1 sm:flex-none justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Prev</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => onMonthChange(new Date().toISOString().slice(0, 7))}
            className="h-9 px-2.5 sm:px-3 rounded-xl border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold flex-1 sm:flex-none justify-center cursor-pointer"
          >
            Current
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleNextMonth}
            className="h-9 px-2 sm:px-3 rounded-xl border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold gap-1 flex-1 sm:flex-none justify-center cursor-pointer"
          >
            <span>Next</span>
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Monthly Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {/* KPI 1: Average Monthly Rate */}
        <Card className="border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs rounded-xl">
          <CardContent className="p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <Percent className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Average Team Attendance
              </div>
              <div className="text-xl font-black text-slate-900 dark:text-white">
                {isLoading ? '—' : `${averageRate}%`}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* KPI 2: Total Active Staff */}
        <Card className="border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs rounded-xl">
          <CardContent className="p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-100 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                Staff Members Tracked
              </div>
              <div className="text-xl font-black text-slate-900 dark:text-white">
                {isLoading ? '—' : report.length}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* KPI 3: Top Performer */}
        <Card className="border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs rounded-xl">
          <CardContent className="p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-100 dark:border-amber-800 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                Top Monthly Attendee
              </div>
              <div className="text-sm font-black text-slate-900 dark:text-white truncate">
                {isLoading || !topPerformer
                  ? '—'
                  : `${topPerformer.user.name} (${topPerformer.attendanceRate}%)`}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Monthly Interactive Matrix */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden">
        {/* Matrix Legend Header */}
        <div className="p-4 bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-2.5">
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
            * Saturdays highlighted in soft amber (standard rest day in Nepal).
          </div>
        </div>

        {/* Matrix Table */}
        <div className="mts-table-scroll">
          <table className="w-full min-w-[960px] text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold">
                <th className="p-3 sticky left-0 bg-slate-100 dark:bg-slate-800 z-10 min-w-[180px] shadow-xs">
                  Staff Member
                </th>
                {daysArray.map((day) => {
                  const dayDate = new Date(yearNum, monthNum - 1, day);
                  const isSaturday = dayDate.getDay() === 6;
                  return (
                    <th
                      key={day}
                      className={cn(
                        'p-1.5 text-center min-w-[28px] border-r border-slate-200/60 dark:border-slate-700/60 font-mono text-[11px]',
                        isSaturday ? 'bg-amber-100/60 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 font-black' : ''
                      )}
                      title={`${format(dayDate, 'EEEE, MMM d')}`}
                    >
                      {day}
                    </th>
                  );
                })}
                <th className="p-3 text-center min-w-[70px] bg-slate-100 dark:bg-slate-800">Present</th>
                <th className="p-3 text-center min-w-[70px] bg-slate-100 dark:bg-slate-800">Absent</th>
                <th className="p-3 text-center min-w-[80px] bg-slate-100 dark:bg-slate-800">Rate</th>
                <th className="p-3 text-center min-w-[120px] bg-slate-100 dark:bg-slate-800">Standing</th>
                <th className="p-3 text-center min-w-[60px] bg-slate-100 dark:bg-slate-800">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {isLoading ? (
                <tr>
                  <td colSpan={daysInMonth + 6} className="p-4">
                    <TableSkeleton rows={5} columns={7} />
                  </td>
                </tr>
              ) : filteredReport.length === 0 ? (
                <tr>
                  <td colSpan={daysInMonth + 6} className="p-8 text-center text-slate-400 font-medium">
                    No attendance records for {format(currentDateObj, 'MMMM yyyy')}.
                  </td>
                </tr>
              ) : (
                paginatedReport.data.map((staffReport) => {
                  const staffAny = staffReport as any;
                  const user = staffReport?.user || {
                    id: staffAny?.id || `staff-${Math.random()}`,
                    name: staffAny?.name || 'Staff Member',
                    email: staffAny?.email || '',
                    role: staffAny?.role || 'STAFF',
                    department: staffAny?.department || 'Repair Lab',
                    profileImage: staffAny?.profileImage || undefined,
                  };

                  const logMap = new Map();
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

                  return (
                    <tr
                      key={user.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors group cursor-pointer"
                      onClick={() => onOpenStaffDetail(user.id, user.name)}
                    >
                      {/* Column 1: Staff Name & Role */}
                      <td className="p-3 sticky left-0 bg-white dark:bg-slate-900 group-hover:bg-slate-50 dark:group-hover:bg-slate-800 transition-colors z-10 shadow-xs border-r border-slate-200/60 dark:border-slate-800">
                        <div className="flex items-center gap-2">
                          <Avatar className="w-7 h-7 rounded-lg shrink-0 bg-indigo-50 dark:bg-indigo-950/50 border border-slate-200 dark:border-slate-700">
                            <AvatarFallback className="text-[10px] font-black text-indigo-700 dark:text-indigo-300">
                              {(user.name || 'ST').slice(0, 2).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 dark:text-white truncate max-w-[130px]" title={user.name}>
                              {user.name}
                            </div>
                            <div className="text-[10px] text-slate-400 dark:text-slate-400 font-semibold truncate">
                              {user.role}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Day Cells 1 to 31 */}
                      {daysArray.map((day) => {
                        const dateStr = `${selectedMonth}-${String(day).padStart(2, '0')}`;
                        const log = logMap.get(dateStr);
                        const dayDate = new Date(yearNum, monthNum - 1, day);
                        const isSaturday = dayDate.getDay() === 6;

                        let cellBg = isSaturday ? 'bg-amber-50/40 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300' : 'text-slate-300 dark:text-slate-600';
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
                              'p-1 text-center border-r border-slate-100 dark:border-slate-800/70 font-mono text-[10px]',
                              isSaturday && !log && 'bg-amber-50/50 dark:bg-amber-950/20'
                            )}
                            title={`${user.name} — ${dateStr}: ${log ? log.status : isSaturday ? 'Saturday (Off)' : 'Unmarked'}`}
                          >
                            <span
                              className={cn(
                                'inline-flex items-center justify-center w-5 h-5 rounded-md text-[10px]',
                                cellBg
                              )}
                            >
                              {cellContent}
                            </span>
                          </td>
                        );
                      })}

                      {/* Summary Present */}
                      <td className="p-2.5 text-center font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50/20 dark:bg-emerald-950/20 tabular-nums">
                        {presentDays}
                      </td>

                      {/* Summary Absent */}
                      <td className="p-2.5 text-center font-bold text-rose-700 dark:text-rose-400 bg-rose-50/20 dark:bg-rose-950/20 tabular-nums">
                        {absentDays}
                      </td>

                      {/* Summary Rate */}
                      <td className="p-2.5 text-center font-black text-slate-900 dark:text-white tabular-nums">
                        {attendanceRate !== null
                          ? `${attendanceRate}%`
                          : '—'}
                      </td>

                      {/* Standing Tag */}
                      <td className="p-2.5 text-center">
                        {getTagBadge(statusTag)}
                      </td>

                      {/* Action Detail */}
                      <td className="p-2.5 text-center">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 w-7 p-0 text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-slate-800 rounded-lg cursor-pointer shrink-0"
                          title="Open Detailed Staff Calendar"
                          aria-label={`View calendar for ${user.name}`}
                        >
                          <Eye className="w-3.5 h-3.5 shrink-0" />
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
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
