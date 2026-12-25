import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Clock,
  Edit3,
  Trash2,
  History,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  HelpCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { StaffRosterItem } from './TodayRosterView';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { AttendanceHistoryTableSkeleton } from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';
import type { LoadErrorState } from '@/lib/loadError';

export interface AttendanceHistoryRecord {
  id: string;
  userId: string;
  date: string;
  status: string;
  checkInTime?: string;
  checkOutTime?: string;
  markedById?: string;
  markedByName?: string;
  method?: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    department?: string;
    avatarUrl?: string;
  };
}

export interface AuditLogItem {
  id: string;
  action: string;
  targetId: string;
  targetDate: string;
  performedById: string;
  performedByName: string;
  performedByRole: string;
  timestamp: string;
  timeNPT: string;
  details: any;
}

interface AttendanceHistoryViewProps {
  records: AttendanceHistoryRecord[];
  auditLogs: AuditLogItem[];
  staffList: StaffRosterItem[];
  isLoading: boolean;
  isAdminOrSuperAdmin: boolean;
  isSuperAdmin: boolean;
  onOpenEditModal: (record: AttendanceHistoryRecord) => void;
  onDeleteRecord: (id: string) => void;
  onRefresh: () => void;
  hasLoaded?: boolean;
  error?: LoadErrorState | null;
  onRetry?: () => void;
  auditLoaded?: boolean;
  auditError?: LoadErrorState | null;
  onRetryAudit?: () => void;
}

export const AttendanceHistoryView: React.FC<AttendanceHistoryViewProps> = ({
  records,
  auditLogs,
  staffList,
  isLoading,
  isAdminOrSuperAdmin,
  isSuperAdmin,
  onOpenEditModal,
  onDeleteRecord,
  onRefresh,
  hasLoaded = true,
  error = null,
  onRetry,
  auditLoaded = true,
  auditError = null,
  onRetryAudit,
}) => {
  const { isCollapsed } = useDashboardSidebar();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showAuditLogs, setShowAuditLogs] = useState(false);
  const [recordsPage, setRecordsPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);

  const showActions = isAdminOrSuperAdmin || isSuperAdmin;

  // Filter records
  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      const userName = (r.user?.name || r.markedByName || '').toLowerCase();
      const userEmail = (r.user?.email || '').toLowerCase();
      const notes = (r.notes || '').toLowerCase();
      const dateStr = r.date || '';

      const matchesSearch =
        !q ||
        userName.includes(q) ||
        userEmail.includes(q) ||
        notes.includes(q) ||
        dateStr.includes(q);

      const matchesUser = selectedUser === 'ALL' || r.userId === selectedUser;
      const matchesStatus = selectedStatus === 'ALL' || r.status === selectedStatus;
      const matchesStart = !startDate || r.date >= startDate;
      const matchesEnd = !endDate || r.date <= endDate;

      return matchesSearch && matchesUser && matchesStatus && matchesStart && matchesEnd;
    });
  }, [records, searchQuery, selectedUser, selectedStatus, startDate, endDate]);

  useEffect(() => {
    setRecordsPage(1);
  }, [searchQuery, selectedUser, selectedStatus, startDate, endDate]);

  useEffect(() => {
    setRecordsPage((prev) => clampPage(prev, filteredRecords.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [filteredRecords.length]);

  useEffect(() => {
    setAuditPage((prev) => clampPage(prev, auditLogs.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [auditLogs.length]);

  // Guard audit mode if user lacks permission
  const isAuditView = showAuditLogs && isAdminOrSuperAdmin;

  const paginatedRecords = useMemo(
    () => paginateArray(filteredRecords, recordsPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [filteredRecords, recordsPage]
  );

  const paginatedAuditLogs = useMemo(
    () => paginateArray(auditLogs, auditPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [auditLogs, auditPage]
  );

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'PRESENT':
        return (
          <Badge className="bg-emerald-500/10 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 dark:border-emerald-800/70 text-[11px] font-bold gap-1 px-2 py-0.5 whitespace-nowrap shrink-0">
            <CheckCircle2 className="w-3 h-3 shrink-0" />
            PRESENT
          </Badge>
        );
      case 'LATE':
        return (
          <Badge className="bg-amber-500/10 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-500/20 dark:border-amber-800/70 text-[11px] font-bold gap-1 px-2 py-0.5 whitespace-nowrap shrink-0">
            <Clock className="w-3 h-3 shrink-0" />
            LATE
          </Badge>
        );
      case 'HALF_DAY':
        return (
          <Badge className="bg-sky-500/10 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-500/20 dark:border-sky-800/70 text-[11px] font-bold gap-1 px-2 py-0.5 whitespace-nowrap shrink-0">
            <Clock className="w-3 h-3 shrink-0" />
            HALF DAY
          </Badge>
        );
      case 'ABSENT':
        return (
          <Badge className="bg-rose-500/10 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-500/20 dark:border-rose-800/70 text-[11px] font-bold gap-1 px-2 py-0.5 whitespace-nowrap shrink-0">
            <XCircle className="w-3 h-3 shrink-0" />
            ABSENT
          </Badge>
        );
      default:
        return (
          <Badge className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[11px] font-bold gap-1 px-2 py-0.5 whitespace-nowrap shrink-0">
            <HelpCircle className="w-3 h-3 shrink-0" />
            {status}
          </Badge>
        );
    }
  };

  const renderRecordActions = (rec: AttendanceHistoryRecord, staffName: string, compact = false) => {
    if (!showActions) return null;
    return (
      <div className="inline-flex items-center justify-end gap-1 shrink-0">
        {isAdminOrSuperAdmin && (
          <Tooltip>
            <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onOpenEditModal(rec)}
                aria-label={`Edit attendance record for ${staffName}`}
                className={cn(
                  compact ? 'h-7 w-7' : 'h-8 w-8',
                  'p-0 text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg shrink-0 cursor-pointer'
                )}
              >
                <Edit3 className="w-3.5 h-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">Edit / Correct Record</TooltipContent>
          </Tooltip>
        )}
        {isSuperAdmin && (
          <Tooltip>
            <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onDeleteRecord(rec.id)}
                aria-label={`Delete attendance entry for ${staffName}`}
                className={cn(
                  compact ? 'h-7 w-7' : 'h-8 w-8',
                  'p-0 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg shrink-0 cursor-pointer'
                )}
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top">Delete this Attendance Entry</TooltipContent>
          </Tooltip>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4 w-full min-w-0 max-w-full">
      {/* Header and View Mode Switcher */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs w-full min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-100 dark:border-indigo-800 flex items-center justify-center text-indigo-600 dark:text-indigo-400 shrink-0">
            <History className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
              {isAuditView ? 'Security & Audit Changelog' : 'Complete Attendance Logs'}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {isAuditView
                ? 'Immutable record of all creations, manual edits, and status corrections'
                : 'Historical record of all staff attendances with date filters and search'}
            </div>
          </div>
        </div>

        {isAdminOrSuperAdmin && (
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant={isAuditView ? 'default' : 'outline'}
              size="sm"
              onClick={() => setShowAuditLogs(!showAuditLogs)}
              className={cn(
                'h-9 px-3 text-xs font-bold rounded-xl gap-1.5 transition-all cursor-pointer w-full sm:w-auto justify-center',
                isAuditView
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-100'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              )}
            >
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{isAuditView ? 'View Attendance Records' : 'Audit Trail'}</span>
            </Button>
          </div>
        )}
      </div>

      {!isAuditView ? (
        <>
          {/* Filter Toolbar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-3 bg-white dark:bg-slate-900 p-3 sm:p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs w-full min-w-0">
            {/* Search */}
            <div className="relative sm:col-span-2 lg:col-span-2 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 shrink-0" />
              <Input
                placeholder="Search by staff name, email, notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                aria-label="Search attendance history"
                className="pl-9 h-9 text-xs bg-slate-50/50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl w-full"
              />
            </div>

            {/* Staff Filter */}
            <div className="min-w-0">
              <Select value={selectedUser} onValueChange={setSelectedUser}>
                <SelectTrigger
                  aria-label="Filter history by staff member"
                  className="h-9 text-xs bg-slate-50/50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 rounded-xl w-full"
                >
                  <SelectValue placeholder="All Staff Members" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Staff Members</SelectItem>
                  {staffList.map((s) => (
                    <SelectItem key={s.userId || s.id} value={s.userId || s.id}>
                      {s.name} ({s.role})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Status Filter */}
            <div className="min-w-0">
              <Select value={selectedStatus} onValueChange={setSelectedStatus}>
                <SelectTrigger
                  aria-label="Filter history by attendance status"
                  className="h-9 text-xs bg-slate-50/50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl w-full"
                >
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                  <SelectItem value="PRESENT">Present</SelectItem>
                  <SelectItem value="LATE">Late</SelectItem>
                  <SelectItem value="HALF_DAY">Half Day</SelectItem>
                  <SelectItem value="ABSENT">Absent</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Date Range Clear / Reset */}
            <div className="flex items-center gap-1.5 min-w-0 w-full">
              <Input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                aria-label="Filter from date"
                className="h-9 text-xs bg-slate-50/50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl px-2 flex-1 min-w-0 tabular-nums"
              />
              <Input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                aria-label="Filter to date"
                className="h-9 text-xs bg-slate-50/50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl px-2 flex-1 min-w-0 tabular-nums"
              />
              {(startDate || endDate || selectedUser !== 'ALL' || selectedStatus !== 'ALL' || searchQuery) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setSelectedUser('ALL');
                    setSelectedStatus('ALL');
                    setStartDate('');
                    setEndDate('');
                  }}
                  className="h-9 px-2 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-xl shrink-0 cursor-pointer"
                >
                  Clear
                </Button>
              )}
            </div>
          </div>

          {/* Records Table */}
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden w-full min-w-0">
            {!isLoading && error && hasLoaded && filteredRecords.length > 0 && (
              <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800">
                <ErrorState
                  inline
                  title="Couldn't refresh attendance logs"
                  message={error.message}
                  onRetry={error.forbidden ? undefined : (onRetry || onRefresh)}
                />
              </div>
            )}
            {isLoading ? (
              <AttendanceHistoryTableSkeleton
                rows={6}
                variant="records"
                isCollapsed={isCollapsed}
                isAdminOrSuperAdmin={isAdminOrSuperAdmin}
                isSuperAdmin={isSuperAdmin}
              />
            ) : error && (!hasLoaded || filteredRecords.length === 0) ? (
              <div className="p-4 sm:p-6">
                <ErrorState
                  compact
                  title="Couldn't load attendance logs"
                  message={error.message}
                  onRetry={error.forbidden ? undefined : (onRetry || onRefresh)}
                />
              </div>
            ) : filteredRecords.length === 0 ? (
              <div className="p-10 sm:p-12 text-center text-slate-400 font-medium text-sm">
                No matching attendance history records found.
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div
                  className={cn(
                    'hidden mts-table-scroll w-full',
                    isCollapsed ? 'lg:block' : 'xl:block'
                  )}
                >
                  <table
                    className={cn(
                      'w-full table-fixed text-left border-collapse min-w-0',
                      isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0'
                    )}
                  >
                    <colgroup>
                      {showActions ? (
                        <>
                          <col className="w-[13%]" />
                          <col className="w-[23%]" />
                          <col className="w-[15%]" />
                          <col className="w-[17%]" />
                          <col className="w-[21%]" />
                          <col className="w-[11%]" />
                        </>
                      ) : (
                        <>
                          <col className="w-[14%]" />
                          <col className="w-[26%]" />
                          <col className="w-[16%]" />
                          <col className="w-[19%]" />
                          <col className="w-[25%]" />
                        </>
                      )}
                    </colgroup>
                    <thead>
                      <tr className="bg-slate-50/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 select-none">
                        <th className="py-3.5 pl-4 pr-3 min-w-0">Date</th>
                        <th className="py-3.5 px-3 min-w-0">Staff Member</th>
                        <th className="py-3.5 px-3 min-w-0">Status</th>
                        <th className="py-3.5 px-3 min-w-0">Time &amp; Method</th>
                        <th className="py-3.5 px-3 min-w-0">Recorded By / Notes</th>
                        {showActions && (
                          <th className="py-3.5 pl-3 pr-4 min-w-0 text-right">Actions</th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                      {paginatedRecords.data.map((rec) => {
                        const staffUser = rec.user;
                        const staffName = staffUser?.name || 'Staff Member';
                        return (
                          <tr
                            key={rec.id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors group"
                          >
                            {/* Date */}
                            <td className="py-3.5 pl-4 pr-3 align-middle font-mono tabular-nums font-bold text-slate-800 dark:text-slate-200 min-w-0 truncate">
                              {rec.date}
                            </td>

                            {/* Staff Member */}
                            <td className="py-3.5 px-3 align-middle min-w-0">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Avatar className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-slate-200 dark:border-slate-700 shrink-0">
                                  <AvatarImage src={staffUser?.avatarUrl} />
                                  <AvatarFallback className="text-[10px] font-black text-indigo-700 dark:text-indigo-300">
                                    {staffName.slice(0, 2).toUpperCase()}
                                  </AvatarFallback>
                                </Avatar>
                                <div className="min-w-0 flex-1">
                                  <Tooltip>
                                    <TooltipTrigger render={<div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate" />}>
                                      {staffName}
                                    </TooltipTrigger>
                                    <TooltipContent side="top">{staffName}</TooltipContent>
                                  </Tooltip>
                                  <div className="text-[10px] text-slate-400 truncate">
                                    {staffUser?.role || 'Staff'}
                                  </div>
                                </div>
                              </div>
                            </td>

                            {/* Status */}
                            <td className="py-3.5 px-3 align-middle min-w-0">
                              {getStatusBadge(rec.status)}
                            </td>

                            {/* Time & Method */}
                            <td className="py-3.5 px-3 align-middle min-w-0">
                              <div className="flex flex-col gap-0.5 min-w-0">
                                <div className="text-xs font-mono tabular-nums font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1 min-w-0">
                                  <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                  <span className="truncate">{rec.checkInTime || '—'}</span>
                                </div>
                                <div className="text-[10px] text-slate-400 uppercase font-semibold truncate">
                                  {rec.method || 'VERIFIED'}
                                </div>
                              </div>
                            </td>

                            {/* Recorded By & Notes */}
                            <td className="py-3.5 px-3 align-middle min-w-0">
                              <div className="flex flex-col gap-0.5 min-w-0">
                                <Tooltip>
                                  <TooltipTrigger render={<div className="text-xs text-slate-700 dark:text-slate-300 font-medium truncate" />}>
                                    {rec.markedByName || 'System Auto'}
                                  </TooltipTrigger>
                                  <TooltipContent side="top">{rec.markedByName || 'System Auto'}</TooltipContent>
                                </Tooltip>
                                {rec.notes && (
                                  <Tooltip>
                                    <TooltipTrigger render={<div className="text-[10px] text-slate-500 italic truncate" />}>
                                      &ldquo;{rec.notes}&rdquo;
                                    </TooltipTrigger>
                                    <TooltipContent side="bottom">{rec.notes}</TooltipContent>
                                  </Tooltip>
                                )}
                              </div>
                            </td>

                            {/* Actions */}
                            {showActions && (
                              <td className="py-3.5 pl-3 pr-4 align-middle text-right min-w-0">
                                {renderRecordActions(rec, staffName, false)}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Tablet Compact Row View */}
                <div
                  className={cn(
                    'hidden md:block mts-table-scroll divide-y divide-slate-100 dark:divide-slate-800',
                    isCollapsed ? 'lg:hidden' : 'xl:hidden'
                  )}
                >
                  {paginatedRecords.data.map((rec) => {
                    const staffUser = rec.user;
                    const staffName = staffUser?.name || 'Staff Member';
                    return (
                      <div
                        key={rec.id}
                        className="p-3.5 sm:p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors space-y-2 min-w-0"
                      >
                        <div className="flex items-center justify-between gap-3 min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <Avatar className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-slate-200 dark:border-slate-700 shrink-0">
                              <AvatarImage src={staffUser?.avatarUrl} />
                              <AvatarFallback className="text-[10px] font-black text-indigo-700 dark:text-indigo-300">
                                {staffName.slice(0, 2).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                {staffName}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {staffUser?.role || 'Staff'} •{' '}
                                <span className="font-mono tabular-nums font-bold text-slate-700 dark:text-slate-300">
                                  {rec.date}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {getStatusBadge(rec.status)}
                            {renderRecordActions(rec, staffName, true)}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pl-10 text-[11px] text-slate-500 dark:text-slate-400 min-w-0">
                          <div className="flex items-center gap-2 font-mono tabular-nums">
                            <span className="flex items-center gap-1 font-bold text-slate-700 dark:text-slate-300">
                              <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                              {rec.checkInTime || '—'}
                            </span>
                            <span className="text-[10px] uppercase font-sans font-semibold text-slate-400">
                              • {rec.method || 'VERIFIED'}
                            </span>
                          </div>
                          <div className="truncate max-w-full">
                            By <span className="font-medium text-slate-700 dark:text-slate-300">{rec.markedByName || 'System Auto'}</span>
                            {rec.notes && <span className="italic ml-1.5 text-slate-400">&ldquo;{rec.notes}&rdquo;</span>}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Mobile Cards */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedRecords.data.map((rec) => {
                    const staffUser = rec.user;
                    const staffName = staffUser?.name || 'Staff Member';
                    return (
                      <div key={rec.id} className="p-3.5 sm:p-4 space-y-2.5 bg-white dark:bg-slate-900 min-w-0">
                        <div className="flex items-start justify-between gap-2 min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0 flex-1">
                            <Avatar className="w-8 h-8 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 border border-slate-200 dark:border-slate-700 shrink-0">
                              <AvatarImage src={staffUser?.avatarUrl} />
                              <AvatarFallback className="text-[10px] font-black text-indigo-700 dark:text-indigo-300">
                                {staffName.slice(0, 2).toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                                {staffName}
                              </div>
                              <div className="text-[10px] text-slate-400 truncate">
                                {staffUser?.role || 'Staff'} • <span className="font-mono tabular-nums font-bold text-slate-600 dark:text-slate-300">{rec.date}</span>
                              </div>
                            </div>
                          </div>

                          {renderRecordActions(rec, staffName, true)}
                        </div>

                        <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700 min-w-0">
                          {getStatusBadge(rec.status)}
                          <div className="text-xs font-mono tabular-nums font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1 shrink-0">
                            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{rec.checkInTime || '—'}</span>
                          </div>
                        </div>

                        {(rec.markedByName || rec.notes) && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 space-y-0.5 min-w-0">
                            {rec.markedByName && (
                              <div className="truncate">
                                Recorded by: <span className="font-medium text-slate-700 dark:text-slate-300">{rec.markedByName}</span>
                              </div>
                            )}
                            {rec.notes && <div className="italic text-slate-400 break-words">&ldquo;{rec.notes}&rdquo;</div>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {!isLoading && filteredRecords.length > 0 && (
            <Pagination
              currentPage={paginatedRecords.meta.page}
              totalItems={paginatedRecords.meta.total}
              pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
              onPageChange={(p) =>
                setRecordsPage(clampPage(p, filteredRecords.length, DEFAULT_DASHBOARD_PAGE_SIZE))
              }
              itemLabel="attendance record"
              itemsLabel="attendance records"
              hideNavigationOnSinglePage
            />
          )}
        </>
      ) : (
        /* Audit Trail Table / Responsive Cards */
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden w-full min-w-0">
          {!isLoading && auditError && auditLoaded && auditLogs.length > 0 && (
            <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800">
              <ErrorState
                inline
                title="Couldn't refresh audit trail"
                message={auditError.message}
                onRetry={auditError.forbidden ? undefined : (onRetryAudit || onRefresh)}
              />
            </div>
          )}
          {isLoading ? (
            <AttendanceHistoryTableSkeleton
              rows={5}
              variant="audit"
              isCollapsed={isCollapsed}
              isAdminOrSuperAdmin={isAdminOrSuperAdmin}
              isSuperAdmin={isSuperAdmin}
            />
          ) : auditError && (!auditLoaded || auditLogs.length === 0) ? (
            <div className="p-4 sm:p-6">
              <ErrorState
                compact
                title="Couldn't load audit trail"
                message={auditError.message}
                onRetry={auditError.forbidden ? undefined : (onRetryAudit || onRefresh)}
              />
            </div>
          ) : auditLogs.length === 0 ? (
            <div className="p-10 sm:p-12 text-center text-slate-400 font-medium text-sm">
              No audit log entries recorded yet.
            </div>
          ) : (
            <>
              {/* Desktop Audit Table */}
              <div
                className={cn(
                  'hidden mts-table-scroll w-full',
                  isCollapsed ? 'lg:block' : 'xl:block'
                )}
              >
                <table
                  className={cn(
                    'w-full table-fixed text-left border-collapse min-w-0',
                    isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0'
                  )}
                >
                  <colgroup>
                    <col className="w-[24%]" />
                    <col className="w-[18%]" />
                    <col className="w-[22%]" />
                    <col className="w-[36%]" />
                  </colgroup>
                  <thead>
                    <tr className="bg-slate-900 dark:bg-slate-950 text-white text-[11px] font-bold uppercase tracking-wider select-none border-b dark:border-slate-800">
                      <th className="py-3.5 pl-4 pr-3 min-w-0">Timestamp (NPT)</th>
                      <th className="py-3.5 px-3 min-w-0">Action</th>
                      <th className="py-3.5 px-3 min-w-0">Modified By</th>
                      <th className="py-3.5 pl-3 pr-4 min-w-0">Audit Details / Changes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {paginatedAuditLogs.data.map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="py-3.5 pl-4 pr-3 align-top font-mono tabular-nums font-medium text-slate-600 dark:text-slate-300 min-w-0">
                          <div className="truncate">{log.timeNPT || log.timestamp}</div>
                          <div className="text-[10px] text-slate-400">Target Date: {log.targetDate}</div>
                        </td>

                        <td className="py-3.5 px-3 align-top min-w-0">
                          <Badge className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[10px] font-bold max-w-full truncate">
                            {log.action}
                          </Badge>
                        </td>

                        <td className="py-3.5 px-3 align-top min-w-0">
                          <div className="font-bold text-slate-900 dark:text-slate-100 truncate">{log.performedByName}</div>
                          <div className="text-[10px] text-slate-400 font-semibold truncate">{log.performedByRole}</div>
                        </td>

                        <td className="py-3.5 pl-3 pr-4 align-top min-w-0">
                          <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 p-2 rounded-lg border border-slate-200/60 dark:border-slate-700 break-words max-h-24 overflow-y-auto">
                            {JSON.stringify(log.details)}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Tablet & Mobile Audit Cards */}
              <div
                className={cn(
                  'mts-table-scroll divide-y divide-slate-100 dark:divide-slate-800',
                  isCollapsed ? 'lg:hidden' : 'xl:hidden'
                )}
              >
                {paginatedAuditLogs.data.map((log) => (
                  <div key={log.id} className="p-3.5 sm:p-4 space-y-2 bg-white dark:bg-slate-900 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                      <Badge className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 text-[10px] font-bold">
                        {log.action}
                      </Badge>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {log.timeNPT || log.timestamp}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs min-w-0">
                      <div>
                        <span className="font-bold text-slate-900 dark:text-slate-100">{log.performedByName}</span>{' '}
                        <span className="text-[10px] text-slate-400 font-semibold">({log.performedByRole})</span>
                      </div>
                      <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        Target: {log.targetDate}
                      </span>
                    </div>

                    <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 p-2 rounded-lg border border-slate-200/60 dark:border-slate-700 break-all max-h-24 overflow-y-auto">
                      {JSON.stringify(log.details)}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {isAuditView && !isLoading && auditLogs.length > 0 && (
        <Pagination
          currentPage={paginatedAuditLogs.meta.page}
          totalItems={paginatedAuditLogs.meta.total}
          pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
          onPageChange={(p) =>
            setAuditPage(clampPage(p, auditLogs.length, DEFAULT_DASHBOARD_PAGE_SIZE))
          }
          itemLabel="audit entry"
          itemsLabel="audit entries"
          hideNavigationOnSinglePage
        />
      )}
    </div>
  );
};

