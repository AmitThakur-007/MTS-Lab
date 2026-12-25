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
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { format, addMonths, subMonths } from 'date-fns';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { MonthlyMatrixTableSkeleton } from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';
import type { LoadErrorState } from '@/lib/loadError';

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
  pendingDays?: number;
  rejectedDays?: number;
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
  hasLoaded?: boolean;
  error?: LoadErrorState | null;
  onRetry?: () => void;
}

export const MonthlyMatrixView: React.FC<MonthlyMatrixViewProps> = ({
  report = [],
  isLoading,
  selectedMonth,
  onMonthChange,
  onOpenStaffDetail,
  hasLoaded = true,
  error = null,
  onRetry,
}) => {
  const { isCollapsed } = useDashboardSidebar();
  const [selectedTagFilter, setSelectedTagFilter] = useState('ALL');
  const [matrixPage, setMatrixPage] = useState(1);

  const safeReport = useMemo(() => (Array.isArray(report) ? report : []), [report]);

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

  // Filtered by Standing Tag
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

  const getTagBadge = (tag: string, compact = false) => {
    switch (tag) {
      case 'EXCELLENT':
        return (
          <Badge className="bg-emerald-500/10 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 dark:border-emerald-800/70 text-[10px] font-bold whitespace-nowrap px-1.5 py-0.5">
            {compact ? 'EXCELLENT' : 'EXCELLENT (90%+)'}
          </Badge>
        );
      case 'GOOD':
        return (
          <Badge className="bg-teal-500/10 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border border-teal-500/20 dark:border-teal-800/70 text-[10px] font-bold whitespace-nowrap px-1.5 py-0.5">
            {compact ? 'GOOD' : 'GOOD (75–89%)'}
          </Badge>
        );
      case 'AVERAGE':
        return (
          <Badge className="bg-amber-500/10 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-500/20 dark:border-amber-800/70 text-[10px] font-bold whitespace-nowrap px-1.5 py-0.5">
            {compact ? 'AVERAGE' : 'AVERAGE (60–74%)'}
          </Badge>
        );
      case 'NEEDS_ATTENTION':
        return (
          <Badge className="bg-rose-500/10 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-500/20 dark:border-rose-800/70 text-[10px] font-bold whitespace-nowrap px-1.5 py-0.5">
            {compact ? 'LOW (<60%)' : 'NEEDS ATTENTION (<60%)'}
          </Badge>
        );
      default:
        return (
          <Badge className="bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 text-[10px] font-bold whitespace-nowrap px-1.5 py-0.5">
            NO DATA
          </Badge>
        );
    }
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
            <div className="text-[11px] sm:text-xs font-bold text-slate-400 dark:text-slate-400 uppercase tracking-wider truncate">
              Monthly Attendance Performance
            </div>
            <div className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2 truncate">
              {format(currentDateObj, 'MMMM yyyy')}
            </div>
          </div>
        </div>

        {/* Standing Filter & Month Switching Controls */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0 min-w-0">
          <Select value={selectedTagFilter} onValueChange={setSelectedTagFilter}>
            <SelectTrigger
              aria-label="Filter by performance standing"
              className="h-9 w-full sm:w-48 text-xs bg-slate-50/50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 rounded-xl"
            >
              <SelectValue placeholder="All Standings" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Performance Standings</SelectItem>
              <SelectItem value="EXCELLENT">Excellent (90%+)</SelectItem>
              <SelectItem value="GOOD">Good (75–89%)</SelectItem>
              <SelectItem value="AVERAGE">Average (60–74%)</SelectItem>
              <SelectItem value="NEEDS_ATTENTION">Needs Attention (&lt;60%)</SelectItem>
              <SelectItem value="NO_DATA">No Data</SelectItem>
            </SelectContent>
          </Select>

          <div className="flex items-center justify-between sm:justify-end gap-1.5 sm:gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handlePrevMonth}
              className="h-9 px-2 sm:px-3 rounded-xl border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-bold gap-1 flex-1 sm:flex-none justify-center cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4 shrink-0" />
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
              <ChevronRight className="w-4 h-4 shrink-0" />
            </Button>
          </div>
        </div>
      </div>

      {/* Monthly Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full min-w-0">
        {/* KPI 1: Average Monthly Rate */}
        <Card className="border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs rounded-xl min-w-0">
          <CardContent className="p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
              <Percent className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                Average Team Attendance
              </div>
              <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
                {isLoading || (!hasLoaded && Boolean(error)) ? '—' : `${averageRate}%`}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* KPI 2: Total Active Staff */}
        <Card className="border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs rounded-xl min-w-0">
          <CardContent className="p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-100 dark:border-emerald-800 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0">
              <TrendingUp className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                Staff Members Tracked
              </div>
              <div className="text-xl font-black text-slate-900 dark:text-white tabular-nums">
                {isLoading || (!hasLoaded && Boolean(error)) ? '—' : safeReport.length}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* KPI 3: Top Performer */}
        <Card className="border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs rounded-xl min-w-0">
          <CardContent className="p-4 flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-100 dark:border-amber-800 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider truncate">
                Top Monthly Attendee
              </div>
              <div className="text-sm font-black text-slate-900 dark:text-white truncate tabular-nums">
                {isLoading || !topPerformer || (!hasLoaded && Boolean(error))
                  ? '—'
                  : `${topPerformer.user.name} (${topPerformer.attendanceRate}%)`}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Monthly Interactive Matrix */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden w-full min-w-0">
        {/* Matrix Legend Header */}
        <div className="p-3.5 sm:p-4 bg-slate-50/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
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
            * Saturdays highlighted in soft amber (Nepal rest day).
          </div>
        </div>

        {!isLoading && error && hasLoaded && filteredReport.length > 0 && (
          <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800">
            <ErrorState
              inline
              title="Couldn't refresh monthly report"
              message={error.message}
              onRetry={error.forbidden ? undefined : onRetry}
            />
          </div>
        )}

        {isLoading ? (
          <MonthlyMatrixTableSkeleton rows={5} isCollapsed={isCollapsed} />
        ) : error && (!hasLoaded || filteredReport.length === 0) ? (
          <div className="p-4 sm:p-6">
            <ErrorState
              compact
              title="Couldn't load monthly attendance"
              message={error.message}
              onRetry={error.forbidden ? undefined : onRetry}
            />
          </div>
        ) : filteredReport.length === 0 ? (
          <div className="p-10 sm:p-12 text-center text-slate-400 font-medium text-sm">
            No attendance records matching the selected filters for {format(currentDateObj, 'MMMM yyyy')}.
          </div>
        ) : (
          <>
            {/* Desktop Compact Fixed Matrix (zero horizontal scroll; lg+ collapsed, xl+ expanded) */}
            <div
              className={cn(
                isCollapsed ? 'hidden lg:block' : 'hidden xl:block',
                'mts-table-scroll w-full'
              )}
            >
              <table
                className={cn(
                  'w-full table-fixed text-left text-xs border-collapse min-w-0',
                  isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0'
                )}
              >
                <thead>
                  <tr className="bg-slate-100/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold select-none">
                    <th className="py-2.5 pl-3 pr-2 w-[126px] text-left">Staff Member</th>
                    {daysArray.map((day) => {
                      const dayDate = new Date(yearNum, monthNum - 1, day);
                      const isSaturday = dayDate.getDay() === 6;
                      return (
                        <th
                          key={day}
                          className={cn(
                            'py-2 px-0 text-center border-r border-slate-200/60 dark:border-slate-700/60 font-mono tabular-nums text-[9px]',
                            isSaturday ? 'bg-amber-100/60 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 font-black' : ''
                          )}
                        >
                          {day}
                        </th>
                      );
                    })}
                    <th className="py-2.5 px-1 text-center w-[36px] xl:w-[42px] text-[10px]">P</th>
                    <th className="py-2.5 px-1 text-center w-[36px] xl:w-[42px] text-[10px]">A</th>
                    <th className="py-2.5 px-1 text-center w-[44px] xl:w-[50px] text-[10px]">Rate</th>
                    <th className="py-2.5 px-1 text-center w-[88px] xl:w-[100px] text-[10px]">Standing</th>
                    <th className="py-2.5 pl-1 pr-2 text-center w-[34px] xl:w-[40px] text-[10px]">View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedReport.data.map((staffReport) => {
                    const staffAny = staffReport as any;
                    const user = staffReport?.user || {
                      id: staffAny?.id || `staff-${Math.random()}`,
                      name: staffAny?.name || 'Staff Member',
                      email: staffAny?.email || '',
                      role: staffAny?.role || 'STAFF',
                      department: staffAny?.department || 'Repair Lab',
                      profileImage: staffAny?.profileImage || undefined,
                    };

                    const logMap = new Map<string, { date: string; status: string; checkInTime?: string }>();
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
                        {/* Staff Name & Role */}
                        <td className="py-2.5 pl-3 pr-2 border-r border-slate-200/60 dark:border-slate-800 min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <Avatar className="w-6 h-6 rounded-md shrink-0 bg-indigo-50 dark:bg-indigo-950/50 border border-slate-200 dark:border-slate-700">
                              <AvatarFallback className="text-[9px] font-black text-indigo-700 dark:text-indigo-300">
                                {(user.name || 'ST').slice(0, 2).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <Tooltip>
                                <TooltipTrigger render={<div className="text-[11px] font-bold text-slate-900 dark:text-white truncate" />}>
                                  {user.name}
                                </TooltipTrigger>
                                <TooltipContent side="right">{user.name}</TooltipContent>
                              </Tooltip>
                              <div className="text-[9px] text-slate-400 font-semibold truncate">
                                {user.role}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Day Cells 1 to daysInMonth */}
                        {daysArray.map((day) => {
                          const dateStr = `${selectedMonth}-${String(day).padStart(2, '0')}`;
                          const log = logMap.get(dateStr);
                          const dayDate = new Date(yearNum, monthNum - 1, day);
                          const isSaturday = dayDate.getDay() === 6;

                          let cellBg = isSaturday
                            ? 'bg-amber-50/50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
                            : 'text-slate-300 dark:text-slate-600';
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

                          const statusDesc = log
                            ? log.status
                            : isSaturday
                            ? 'Saturday (Off)'
                            : 'Unmarked';

                          return (
                            <td
                              key={day}
                              className={cn(
                                'p-0 text-center border-r border-slate-100 dark:border-slate-800/70 font-mono text-[9px]',
                                isSaturday && !log && 'bg-amber-50/40 dark:bg-amber-950/20'
                              )}
                            >
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <span
                                      className={cn(
                                        'inline-flex items-center justify-center w-4 h-4 xl:w-[18px] xl:h-[18px] rounded text-[9px]',
                                        cellBg
                                      )}
                                    />
                                  }
                                >
                                  {cellContent}
                                </TooltipTrigger>
                                <TooltipContent side="top">
                                  {user.name} — {dateStr}: {statusDesc}
                                </TooltipContent>
                              </Tooltip>
                            </td>
                          );
                        })}

                        {/* Summary Present */}
                        <td className="py-2 px-1 text-center font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50/20 dark:bg-emerald-950/20 tabular-nums text-[11px]">
                          {presentDays}
                        </td>

                        {/* Summary Absent */}
                        <td className="py-2 px-1 text-center font-bold text-rose-700 dark:text-rose-400 bg-rose-50/20 dark:bg-rose-950/20 tabular-nums text-[11px]">
                          {absentDays}
                        </td>

                        {/* Summary Rate */}
                        <td className="py-2 px-1 text-center font-black text-slate-900 dark:text-white tabular-nums text-[11px]">
                          {attendanceRate !== null ? `${attendanceRate}%` : '—'}
                        </td>

                        {/* Standing Tag */}
                        <td className="py-2 px-1 text-center">
                          {getTagBadge(statusTag, true)}
                        </td>

                        {/* Action Detail */}
                        <td className="py-2 pl-1 pr-2 text-center">
                          <Tooltip>
                            <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
                              <Button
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
                            </TooltipTrigger>
                            <TooltipContent side="left">Open Detailed Staff Calendar</TooltipContent>
                          </Tooltip>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet 2-Column Summary Card Grid (zero horizontal scroll) */}
            <div
              className={cn(
                isCollapsed ? 'lg:hidden' : 'xl:hidden',
                'grid grid-cols-1 md:grid-cols-2 gap-3 p-3.5 sm:p-4'
              )}
            >
              {paginatedReport.data.map((staffReport) => {
                const staffAny = staffReport as any;
                const user = staffReport?.user || {
                  id: staffAny?.id || `staff-${Math.random()}`,
                  name: staffAny?.name || 'Staff Member',
                  email: staffAny?.email || '',
                  role: staffAny?.role || 'STAFF',
                  department: staffAny?.department || 'Repair Lab',
                };

                const logMap = new Map<string, { date: string; status: string }>();
                const logs = Array.isArray(staffReport?.logs) ? staffReport.logs : [];
                logs.forEach((l) => {
                  if (l && l.date) logMap.set(l.date, l);
                });

                const presentDays = staffReport?.presentDays ?? staffAny?.presentCount ?? 0;
                const absentDays = staffReport?.absentDays ?? staffAny?.absentCount ?? 0;
                const attendanceRate = staffReport?.attendanceRate ?? staffAny?.attendanceRate ?? null;
                const statusTag = staffReport?.statusTag ?? staffAny?.statusTag ?? 'NO_DATA';

                return (
                  <div
                    key={user.id}
                    className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 space-y-3 min-w-0"
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <Avatar className="w-9 h-9 rounded-xl shrink-0 bg-indigo-50 dark:bg-indigo-950/50 border border-slate-200 dark:border-slate-700">
                          <AvatarFallback className="text-xs font-black text-indigo-700 dark:text-indigo-300">
                            {(user.name || 'ST').slice(0, 2).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {user.name}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {user.role} • {user.department || 'Repair Lab'}
                          </div>
                        </div>
                      </div>

                      {getTagBadge(statusTag, false)}
                    </div>

                    {/* KPI Pills */}
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="p-2 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200/60 dark:border-emerald-800/60">
                        <div className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 uppercase">Present</div>
                        <div className="text-sm font-black text-emerald-950 dark:text-emerald-100 tabular-nums">{presentDays}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200/60 dark:border-rose-800/60">
                        <div className="text-[10px] font-bold text-rose-700 dark:text-rose-400 uppercase">Absent</div>
                        <div className="text-sm font-black text-rose-950 dark:text-rose-100 tabular-nums">{absentDays}</div>
                      </div>
                      <div className="p-2 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-800/60">
                        <div className="text-[10px] font-bold text-indigo-700 dark:text-indigo-400 uppercase">Rate</div>
                        <div className="text-sm font-black text-indigo-950 dark:text-indigo-100 tabular-nums">
                          {attendanceRate !== null ? `${attendanceRate}%` : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Wrapped Day Heatmap Grid */}
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {daysArray.map((day) => {
                        const dateStr = `${selectedMonth}-${String(day).padStart(2, '0')}`;
                        const log = logMap.get(dateStr);
                        const dayDate = new Date(yearNum, monthNum - 1, day);
                        const isSaturday = dayDate.getDay() === 6;

                        let pillClass = isSaturday
                          ? 'bg-amber-100/70 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200/70 dark:border-amber-800/50'
                          : 'bg-white dark:bg-slate-900 text-slate-400 border-slate-200 dark:border-slate-700';

                        if (log?.status === 'PRESENT') {
                          pillClass = 'bg-emerald-500 text-white border-emerald-600';
                        } else if (log?.status === 'LATE') {
                          pillClass = 'bg-amber-500 text-white border-amber-600';
                        } else if (log?.status === 'HALF_DAY') {
                          pillClass = 'bg-sky-500 text-white border-sky-600';
                        } else if (log?.status === 'ABSENT') {
                          pillClass = 'bg-rose-500 text-white border-rose-600';
                        }

                        return (
                          <span
                            key={day}
                            className={cn(
                              'inline-flex items-center justify-center w-6 h-6 rounded-md border text-[10px] font-mono tabular-nums font-bold',
                              pillClass
                            )}
                          >
                            {day}
                          </span>
                        );
                      })}
                    </div>

                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onOpenStaffDetail(user.id, user.name)}
                      aria-label={`View calendar for ${user.name}`}
                      className="w-full h-8 text-xs font-bold rounded-lg gap-1.5 border-slate-200 dark:border-slate-700 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                      <span>Open Daily Calendar</span>
                    </Button>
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

