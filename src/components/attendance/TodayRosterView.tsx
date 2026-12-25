import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  UserX,
  Edit3,
  Calendar,
  Trash2,
  Lock,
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
import { normalizeRole } from '@/lib/roles';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { AttendanceRosterTableSkeleton } from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';
import type { LoadErrorState } from '@/lib/loadError';

export interface StaffRosterItem {
  userId: string;
  id: string;
  name: string;
  email: string;
  role: string;
  department?: string;
  phone?: string;
  avatarUrl?: string;
  date: string;
  status: 'PRESENT' | 'ABSENT' | 'LATE' | 'HALF_DAY' | 'PENDING' | 'NOT_MARKED';
  checkInTime?: string;
  checkOutTime?: string;
  notes?: string;
  attendanceId?: string;
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    department?: string;
    avatarUrl?: string;
  };
  attendance?: {
    id: string;
    status: string;
    checkInTime?: string;
    checkOutTime?: string;
    markedByName?: string;
    markedAt?: string;
    notes?: string;
  };
}

interface TodayRosterViewProps {
  roster: StaffRosterItem[];
  isLoading: boolean;
  selectedDate: string;
  serverDate: string;
  isManager: boolean;
  isWithinWindow: boolean;
  isAdminOrSuperAdmin: boolean;
  isSuperAdmin: boolean;
  currentUserId: string;
  onQuickMark: (userId: string, status: 'PRESENT' | 'LATE' | 'HALF_DAY' | 'ABSENT', staffName: string) => void;
  onOpenEditModal: (staff: StaffRosterItem) => void;
  onOpenStaffHistory: (userId: string, staffName: string) => void;
  onOpenPurgeModal: (userId: string, staffName: string) => void;
  hasLoaded?: boolean;
  error?: LoadErrorState | null;
  onRetry?: () => void;
}

export const TodayRosterView: React.FC<TodayRosterViewProps> = ({
  roster,
  isLoading,
  selectedDate,
  isManager,
  isWithinWindow,
  isAdminOrSuperAdmin,
  isSuperAdmin,
  currentUserId,
  onQuickMark,
  onOpenEditModal,
  onOpenStaffHistory,
  onOpenPurgeModal,
  hasLoaded = true,
  error = null,
  onRetry,
}) => {
  const { isCollapsed } = useDashboardSidebar();
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [rosterPage, setRosterPage] = useState(1);

  const showQuickActions = isAdminOrSuperAdmin || isManager;

  // Filter roster items
  const filteredRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roster.filter((item) => {
      const normalizedItemRole = normalizeRole(item.role);
      const queryMatch =
        !q ||
        (item.name || '').toLowerCase().includes(q) ||
        (item.email || '').toLowerCase().includes(q) ||
        (item.department || '').toLowerCase().includes(q) ||
        (item.role || '').toLowerCase().includes(q) ||
        normalizedItemRole.toLowerCase().includes(q);

      const matchesRole = roleFilter === 'ALL' || normalizedItemRole === roleFilter;
      const matchesStatus =
        statusFilter === 'ALL' ||
        (statusFilter === 'NOT_MARKED'
          ? item.status === 'NOT_MARKED' || item.status === 'PENDING'
          : item.status === statusFilter);

      return queryMatch && matchesRole && matchesStatus;
    });
  }, [roster, searchQuery, roleFilter, statusFilter]);

  useEffect(() => {
    setRosterPage(1);
  }, [searchQuery, roleFilter, statusFilter, selectedDate]);

  useEffect(() => {
    setRosterPage((prev) => clampPage(prev, filteredRoster.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [filteredRoster.length]);

  const paginatedRoster = useMemo(
    () => paginateArray(filteredRoster, rosterPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [filteredRoster, rosterPage]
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
      case 'PENDING':
        return (
          <Badge className="bg-purple-500/10 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-500/20 dark:border-purple-800/70 text-[11px] font-bold gap-1 px-2 py-0.5 whitespace-nowrap shrink-0">
            <HelpCircle className="w-3 h-3 shrink-0" />
            PENDING
          </Badge>
        );
      default:
        return (
          <Badge className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 text-[11px] font-bold gap-1 px-2 py-0.5 whitespace-nowrap shrink-0">
            <HelpCircle className="w-3 h-3 text-slate-400 shrink-0" />
            NOT MARKED
          </Badge>
        );
    }
  };

  const getRoleBadge = (rawRole: string) => {
    const normalized = normalizeRole(rawRole);
    switch (normalized) {
      case 'SUPER_ADMIN':
        return <Badge className="bg-purple-600 text-white text-[10px] font-bold whitespace-nowrap">SUPER ADMIN</Badge>;
      case 'ADMIN':
        return <Badge className="bg-indigo-600 text-white text-[10px] font-bold whitespace-nowrap">ADMIN</Badge>;
      case 'MANAGER':
        return <Badge className="bg-blue-600 text-white text-[10px] font-bold whitespace-nowrap">MANAGER</Badge>;
      case 'HEAD_TECHNICIAN':
        return <Badge className="bg-teal-600 text-white text-[10px] font-bold whitespace-nowrap">HEAD TECH</Badge>;
      case 'LEAD_TECHNICIAN':
        return <Badge className="bg-cyan-600 text-white text-[10px] font-bold whitespace-nowrap">LEAD TECH</Badge>;
      case 'TECHNICAL_ASSISTANT':
        return <Badge className="bg-sky-600 text-white text-[10px] font-bold whitespace-nowrap">TECH ASST</Badge>;
      case 'TECHNICIAN':
        return <Badge className="bg-emerald-600 text-white text-[10px] font-bold whitespace-nowrap">TECHNICIAN</Badge>;
      case 'RECEPTIONIST':
        return <Badge className="bg-amber-600 text-white text-[10px] font-bold whitespace-nowrap">RECEPTIONIST</Badge>;
      case 'ACCOUNTANT':
        return <Badge className="bg-violet-600 text-white text-[10px] font-bold whitespace-nowrap">ACCOUNTANT</Badge>;
      case 'INVENTORY_MANAGER':
        return <Badge className="bg-orange-600 text-white text-[10px] font-bold whitespace-nowrap">INVENTORY</Badge>;
      default:
        return <Badge className="bg-slate-600 text-white text-[10px] font-bold whitespace-nowrap">{rawRole || 'STAFF'}</Badge>;
    }
  };

  const renderActionButtons = (
    staff: StaffRosterItem,
    staffId: string,
    isSelfManager: boolean,
    canMarkThisStaff: boolean,
    markTooltip: string,
    editDisabled: boolean,
    editTooltip: string,
    compact = false
  ) => (
    <div className="inline-flex items-center justify-end gap-1 shrink-0">
      <Tooltip>
        <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onOpenEditModal(staff)}
            disabled={editDisabled}
            aria-label={`Edit attendance for ${staff.name}`}
            className={cn(
              compact ? 'h-7 w-7' : 'h-8 w-8',
              'p-0 text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg shrink-0 cursor-pointer',
              editDisabled && 'opacity-40 cursor-not-allowed'
            )}
          >
            <Edit3 className="w-3.5 h-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">{editTooltip}</TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onOpenStaffHistory(staffId, staff.name)}
            aria-label={`View attendance calendar for ${staff.name}`}
            className={cn(
              compact ? 'h-7 w-7' : 'h-8 w-8',
              'p-0 text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg shrink-0 cursor-pointer'
            )}
          >
            <Calendar className="w-3.5 h-3.5" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="top">View Staff Monthly Calendar & Logs</TooltipContent>
      </Tooltip>

      {isSuperAdmin && staffId !== currentUserId && (
        <Tooltip>
          <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onOpenPurgeModal(staffId, staff.name)}
              aria-label={`Delete staff ${staff.name}`}
              className={cn(
                compact ? 'h-7 w-7' : 'h-8 w-8',
                'p-0 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg shrink-0 cursor-pointer'
              )}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top">Permanent Staff Deletion (Super Admin Only)</TooltipContent>
        </Tooltip>
      )}
    </div>
  );

  return (
    <div className="space-y-3 sm:space-y-4 w-full min-w-0 max-w-full">
      {/* Search and Filters Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-3 bg-white dark:bg-slate-900 p-3 sm:p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs w-full min-w-0">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 shrink-0" />
          <Input
            placeholder="Search staff by name, email, department, or role..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            aria-label="Search roster staff"
            className="pl-9 h-9 text-xs bg-slate-50/50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl w-full"
          />
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
          {/* Role Filter */}
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger
              aria-label="Filter roster by role"
              className="h-9 w-full sm:w-36 text-xs bg-slate-50/50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 rounded-xl"
            >
              <SelectValue placeholder="All Roles" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Roles</SelectItem>
              <SelectItem value="SUPER_ADMIN">Super Admin</SelectItem>
              <SelectItem value="ADMIN">Admin</SelectItem>
              <SelectItem value="MANAGER">Manager</SelectItem>
              <SelectItem value="HEAD_TECHNICIAN">Head Tech</SelectItem>
              <SelectItem value="LEAD_TECHNICIAN">Lead Tech</SelectItem>
              <SelectItem value="TECHNICIAN">Technician</SelectItem>
              <SelectItem value="TECHNICAL_ASSISTANT">Tech Assistant</SelectItem>
              <SelectItem value="RECEPTIONIST">Receptionist</SelectItem>
              <SelectItem value="ACCOUNTANT">Accountant</SelectItem>
              <SelectItem value="INVENTORY_MANAGER">Inventory</SelectItem>
            </SelectContent>
          </Select>

          {/* Status Filter */}
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger
              aria-label="Filter roster by attendance status"
              className="h-9 w-full sm:w-36 text-xs bg-slate-50/50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 rounded-xl"
            >
              <SelectValue placeholder="All Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Statuses</SelectItem>
              <SelectItem value="PRESENT">Present</SelectItem>
              <SelectItem value="LATE">Late</SelectItem>
              <SelectItem value="HALF_DAY">Half Day</SelectItem>
              <SelectItem value="ABSENT">Absent</SelectItem>
              <SelectItem value="NOT_MARKED">Not Marked</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Manager Outside-Window Banner */}
      {isManager && !isWithinWindow && (
        <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 p-3 sm:p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800 rounded-xl text-amber-800 dark:text-amber-200 text-xs w-full min-w-0">
          <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
          <div className="flex-1 min-w-0 leading-relaxed">
            <strong>Attendance Window Closed:</strong> Staff marking controls are enabled exclusively between{' '}
            <span className="font-bold underline">10:00 AM and 10:45 AM NPT</span> (Asia/Kathmandu). You can still view all roster data, history, and monthly reports.
          </div>
        </div>
      )}

      {/* Roster List / Table */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs overflow-hidden w-full min-w-0">
        {!isLoading && error && hasLoaded && filteredRoster.length > 0 && (
          <div className="p-3 sm:p-4 border-b border-slate-200 dark:border-slate-800">
            <ErrorState
              inline
              title="Couldn't refresh roster"
              message={error.message}
              onRetry={error.forbidden ? undefined : onRetry}
            />
          </div>
        )}
        {isLoading ? (
          <AttendanceRosterTableSkeleton
            rows={6}
            isCollapsed={isCollapsed}
            isSuperAdmin={isSuperAdmin}
            showQuickActions={showQuickActions}
          />
        ) : error && (!hasLoaded || filteredRoster.length === 0) ? (
          <div className="p-4 sm:p-6">
            <ErrorState
              compact
              title="Couldn't load today's roster"
              message={error.message}
              onRetry={error.forbidden ? undefined : onRetry}
            />
          </div>
        ) : filteredRoster.length === 0 ? (
          <div className="p-10 sm:p-12 text-center text-slate-500 dark:text-slate-400">
            <UserX className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <div className="text-sm font-bold text-slate-800 dark:text-slate-200">No staff members found</div>
            <div className="text-xs text-slate-400 mt-1">
              Try adjusting your search query or filter selection.
            </div>
          </div>
        ) : (
          <>
            {/* Desktop Fixed Table View (zero horizontal scroll; lg+ when sidebar collapsed, xl+ when expanded) */}
            <div
              className={cn(
                isCollapsed ? 'hidden lg:block' : 'hidden xl:block',
                'mts-table-scroll w-full'
              )}
            >
              <table
                className={cn(
                  'w-full table-fixed text-left border-collapse min-w-0',
                  isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0'
                )}
              >
                <colgroup>
                  <col className="w-[26%]" />
                  <col className="w-[16%]" />
                  <col className="w-[19%]" />
                  <col className="w-[27%]" />
                  <col className="w-[12%]" />
                </colgroup>
                <thead>
                  <tr className="bg-slate-50/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 select-none">
                    <th className="py-3.5 pl-4 pr-3 min-w-0">Staff Member</th>
                    <th className="py-3.5 px-3 min-w-0">Department / Role</th>
                    <th className="py-3.5 px-3 min-w-0">Status & Check-In</th>
                    <th className="py-3.5 px-3 min-w-0 text-center">Fast Attendance Action</th>
                    <th className="py-3.5 pl-3 pr-4 min-w-0 text-right">Options</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {paginatedRoster.data.map((staff) => {
                    const initials = (staff.name || 'Staff')
                      .split(' ')
                      .map((n) => n[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase();

                    const checkInTime = staff.checkInTime || staff.attendance?.checkInTime || null;
                    const markedBy = staff.attendance?.markedByName;
                    const notes = staff.notes || staff.attendance?.notes;

                    const staffId = staff.userId || staff.id;
                    const isSelfManager = isManager && staffId === currentUserId;
                    const canMarkThisStaff = isAdminOrSuperAdmin || (isManager && isWithinWindow && !isSelfManager);
                    const editDisabled = isSelfManager || (isManager && !isWithinWindow);

                    let markTooltip = '';
                    if (isSelfManager) {
                      markTooltip = 'Managers cannot record their own attendance. Admin/Super Admin must mark Manager attendance.';
                    } else if (isManager && !isWithinWindow) {
                      markTooltip = 'Attendance marking window is closed for Managers (10:00–10:45 AM NPT)';
                    } else if (!isAdminOrSuperAdmin && !isManager) {
                      markTooltip = 'Only Management can record attendance';
                    }

                    const editTooltip = isSelfManager
                      ? 'Managers cannot edit their own attendance records'
                      : isManager && !isWithinWindow
                      ? 'Attendance editing window is closed for Managers (10:00–10:45 AM NPT)'
                      : 'Edit / Correct Record with Notes';

                    return (
                      <tr
                        key={staffId}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors group"
                      >
                        {/* Column 1: Staff Info */}
                        <td className="py-3.5 pl-4 pr-3 align-middle min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs shrink-0 bg-indigo-50 dark:bg-indigo-950/50">
                              <AvatarImage src={staff.avatarUrl || staff.user?.avatarUrl} />
                              <AvatarFallback className="text-xs font-black text-indigo-700 dark:text-indigo-300 bg-indigo-100 dark:bg-indigo-900/60 rounded-xl">
                                {initials}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <Tooltip>
                                  <TooltipTrigger render={<span className="text-sm font-bold text-slate-900 dark:text-white truncate min-w-0" />}>
                                    {staff.name}
                                  </TooltipTrigger>
                                  <TooltipContent side="top">{staff.name}</TooltipContent>
                                </Tooltip>
                                {staffId === currentUserId && (
                                  <Badge className="bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[9px] font-bold px-1.5 py-0 shrink-0">
                                    YOU
                                  </Badge>
                                )}
                              </div>
                              <Tooltip>
                                <TooltipTrigger render={<div className="text-xs text-slate-500 dark:text-slate-400 truncate" />}>
                                  {staff.email}
                                </TooltipTrigger>
                                <TooltipContent side="bottom">{staff.email}</TooltipContent>
                              </Tooltip>
                            </div>
                          </div>
                        </td>

                        {/* Column 2: Department & Role */}
                        <td className="py-3.5 px-3 align-middle min-w-0">
                          <div className="flex flex-col items-start gap-1 min-w-0">
                            {getRoleBadge(staff.role)}
                            <Tooltip>
                              <TooltipTrigger render={<span className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate max-w-full block" />}>
                                {staff.department || 'All Repair'}
                              </TooltipTrigger>
                              <TooltipContent side="bottom">{staff.department || 'All Repair'}</TooltipContent>
                            </Tooltip>
                          </div>
                        </td>

                        {/* Column 3: Current Status & Check-In */}
                        <td className="py-3.5 px-3 align-middle min-w-0">
                          <div className="flex flex-col gap-1 min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              {getStatusBadge(staff.status)}
                            </div>
                            {checkInTime && staff.status !== 'NOT_MARKED' && (
                              <div className="text-[11px] font-mono tabular-nums font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1 min-w-0">
                                <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="shrink-0">{checkInTime}</span>
                                {markedBy && (
                                  <Tooltip>
                                    <TooltipTrigger render={<span className="text-[10px] text-slate-400 font-sans truncate min-w-0" />}>
                                      ({markedBy.split(' ')[0]})
                                    </TooltipTrigger>
                                    <TooltipContent side="bottom">Marked by {markedBy}</TooltipContent>
                                  </Tooltip>
                                )}
                              </div>
                            )}
                            {notes && (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded italic truncate max-w-full" />
                                  }
                                >
                                  &ldquo;{notes}&rdquo;
                                </TooltipTrigger>
                                <TooltipContent side="bottom">{notes}</TooltipContent>
                              </Tooltip>
                            )}
                          </div>
                        </td>

                        {/* Column 4: Quick Action Buttons */}
                        <td className="py-3.5 px-2 align-middle text-center min-w-0">
                          <div className="inline-flex items-center justify-center gap-1 flex-nowrap max-w-full">
                            <Tooltip>
                              <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
                                <Button
                                  size="sm"
                                  variant={staff.status === 'PRESENT' ? 'default' : 'outline'}
                                  onClick={() => onQuickMark(staffId, 'PRESENT', staff.name)}
                                  disabled={!canMarkThisStaff}
                                  className={cn(
                                    'h-7 xl:h-8 px-1.5 xl:px-2 text-[11px] font-bold rounded-lg gap-1 shrink-0 whitespace-nowrap transition-all select-none cursor-pointer',
                                    staff.status === 'PRESENT'
                                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs font-black'
                                      : 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:border-emerald-300',
                                    !canMarkThisStaff && 'opacity-60 cursor-not-allowed'
                                  )}
                                >
                                  <CheckCircle2 className="w-3 h-3 xl:w-3.5 xl:h-3.5 shrink-0" />
                                  <span>Present</span>
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top">{markTooltip || `Mark ${staff.name} as Present`}</TooltipContent>
                            </Tooltip>

                            <Tooltip>
                              <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
                                <Button
                                  size="sm"
                                  variant={staff.status === 'LATE' ? 'default' : 'outline'}
                                  onClick={() => onQuickMark(staffId, 'LATE', staff.name)}
                                  disabled={!canMarkThisStaff}
                                  className={cn(
                                    'h-7 xl:h-8 px-1.5 xl:px-2 text-[11px] font-bold rounded-lg gap-1 shrink-0 whitespace-nowrap transition-all select-none cursor-pointer',
                                    staff.status === 'LATE'
                                      ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-2xs font-black'
                                      : 'border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 hover:border-amber-300',
                                    !canMarkThisStaff && 'opacity-60 cursor-not-allowed'
                                  )}
                                >
                                  <Clock className="w-3 h-3 xl:w-3.5 xl:h-3.5 shrink-0" />
                                  <span>Late</span>
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top">{markTooltip || `Mark ${staff.name} as Late`}</TooltipContent>
                            </Tooltip>

                            <Tooltip>
                              <TooltipTrigger render={<span className="inline-flex shrink-0" />}>
                                <Button
                                  size="sm"
                                  variant={staff.status === 'ABSENT' ? 'default' : 'outline'}
                                  onClick={() => onQuickMark(staffId, 'ABSENT', staff.name)}
                                  disabled={!canMarkThisStaff}
                                  className={cn(
                                    'h-7 xl:h-8 px-1.5 xl:px-2 text-[11px] font-bold rounded-lg gap-1 shrink-0 whitespace-nowrap transition-all select-none cursor-pointer',
                                    staff.status === 'ABSENT'
                                      ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-2xs font-black'
                                      : 'border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-300',
                                    !canMarkThisStaff && 'opacity-60 cursor-not-allowed'
                                  )}
                                >
                                  <UserX className="w-3 h-3 xl:w-3.5 xl:h-3.5 shrink-0" />
                                  <span>Absent</span>
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent side="top">{markTooltip || `Mark ${staff.name} as Absent`}</TooltipContent>
                            </Tooltip>
                          </div>
                        </td>

                        {/* Column 5: Options (Edit / History / Purge) */}
                        <td className="py-3.5 pl-2 pr-4 align-middle text-right min-w-0">
                          {renderActionButtons(
                            staff,
                            staffId,
                            isSelfManager,
                            canMarkThisStaff,
                            markTooltip,
                            editDisabled,
                            editTooltip,
                            true
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Tablet Compact Row View (768px to Desktop threshold — fits cleanly with zero horizontal scroll) */}
            <div
              className={cn(
                'hidden md:block',
                isCollapsed ? 'lg:hidden' : 'xl:hidden',
                'mts-table-scroll w-full divide-y divide-slate-100 dark:divide-slate-800'
              )}
            >
              {paginatedRoster.data.map((staff) => {
                const initials = (staff.name || 'Staff')
                  .split(' ')
                  .map((n) => n[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();

                const checkInTime = staff.checkInTime || staff.attendance?.checkInTime || null;
                const markedBy = staff.attendance?.markedByName;
                const notes = staff.notes || staff.attendance?.notes;

                const staffId = staff.userId || staff.id;
                const isSelfManager = isManager && staffId === currentUserId;
                const canMarkThisStaff = isAdminOrSuperAdmin || (isManager && isWithinWindow && !isSelfManager);
                const editDisabled = isSelfManager || (isManager && !isWithinWindow);

                let markTooltip = '';
                if (isSelfManager) {
                  markTooltip = 'Managers cannot record their own attendance. Admin/Super Admin must mark Manager attendance.';
                } else if (isManager && !isWithinWindow) {
                  markTooltip = 'Attendance marking window is closed for Managers (10:00–10:45 AM NPT)';
                } else if (!isAdminOrSuperAdmin && !isManager) {
                  markTooltip = 'Only Management can record attendance';
                }

                const editTooltip = isSelfManager
                  ? 'Managers cannot edit their own attendance records'
                  : isManager && !isWithinWindow
                  ? 'Attendance editing window is closed for Managers (10:00–10:45 AM NPT)'
                  : 'Edit / Correct Record with Notes';

                return (
                  <div
                    key={staffId}
                    className="p-3.5 sm:p-4 hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors space-y-2.5 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-3 min-w-0">
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <Avatar className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs shrink-0 bg-indigo-50 dark:bg-indigo-950/50">
                          <AvatarImage src={staff.avatarUrl || staff.user?.avatarUrl} />
                          <AvatarFallback className="text-xs font-black text-indigo-700 dark:text-indigo-300 bg-indigo-100 dark:bg-indigo-900/60 rounded-xl">
                            {initials}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-[200px]">
                              {staff.name}
                            </span>
                            {staffId === currentUserId && (
                              <Badge className="bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[9px] font-bold px-1.5 py-0 shrink-0">
                                YOU
                              </Badge>
                            )}
                            {getRoleBadge(staff.role)}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {staff.email} • <span className="font-semibold">{staff.department || 'All Repair'}</span>
                          </div>
                        </div>
                      </div>

                      {renderActionButtons(
                        staff,
                        staffId,
                        isSelfManager,
                        canMarkThisStaff,
                        markTooltip,
                        editDisabled,
                        editTooltip,
                        false
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2.5 pl-12 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        {getStatusBadge(staff.status)}
                        {checkInTime && staff.status !== 'NOT_MARKED' && (
                          <span className="text-[11px] font-mono tabular-nums font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>{checkInTime}</span>
                            {markedBy && <span className="font-sans">({markedBy.split(' ')[0]})</span>}
                          </span>
                        )}
                        {notes && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded italic truncate max-w-[220px]">
                            &ldquo;{notes}&rdquo;
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          size="sm"
                          variant={staff.status === 'PRESENT' ? 'default' : 'outline'}
                          onClick={() => onQuickMark(staffId, 'PRESENT', staff.name)}
                          disabled={!canMarkThisStaff}
                          className={cn(
                            'h-8 px-2.5 text-xs font-bold rounded-lg gap-1 shrink-0 cursor-pointer',
                            staff.status === 'PRESENT'
                              ? 'bg-emerald-600 hover:bg-emerald-700 text-white font-black'
                              : 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40',
                            !canMarkThisStaff && 'opacity-60 cursor-not-allowed'
                          )}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>Present</span>
                        </Button>

                        <Button
                          size="sm"
                          variant={staff.status === 'LATE' ? 'default' : 'outline'}
                          onClick={() => onQuickMark(staffId, 'LATE', staff.name)}
                          disabled={!canMarkThisStaff}
                          className={cn(
                            'h-8 px-2.5 text-xs font-bold rounded-lg gap-1 shrink-0 cursor-pointer',
                            staff.status === 'LATE'
                              ? 'bg-amber-600 hover:bg-amber-700 text-white font-black'
                              : 'border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40',
                            !canMarkThisStaff && 'opacity-60 cursor-not-allowed'
                          )}
                        >
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>Late</span>
                        </Button>

                        <Button
                          size="sm"
                          variant={staff.status === 'ABSENT' ? 'default' : 'outline'}
                          onClick={() => onQuickMark(staffId, 'ABSENT', staff.name)}
                          disabled={!canMarkThisStaff}
                          className={cn(
                            'h-8 px-2.5 text-xs font-bold rounded-lg gap-1 shrink-0 cursor-pointer',
                            staff.status === 'ABSENT'
                              ? 'bg-rose-600 hover:bg-rose-700 text-white font-black'
                              : 'border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40',
                            !canMarkThisStaff && 'opacity-60 cursor-not-allowed'
                          )}
                        >
                          <UserX className="w-3.5 h-3.5 shrink-0" />
                          <span>Absent</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Mobile Card Layout (Screen < 768px) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {paginatedRoster.data.map((staff) => {
                const initials = (staff.name || 'Staff')
                  .split(' ')
                  .map((n) => n[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase();

                const checkInTime = staff.checkInTime || staff.attendance?.checkInTime || null;
                const notes = staff.notes || staff.attendance?.notes;

                const staffId = staff.userId || staff.id;
                const isSelfManager = isManager && staffId === currentUserId;
                const canMarkThisStaff = isAdminOrSuperAdmin || (isManager && isWithinWindow && !isSelfManager);
                const editDisabled = isSelfManager || (isManager && !isWithinWindow);

                let markTooltip = '';
                if (isSelfManager) {
                  markTooltip = 'Managers cannot record their own attendance. Admin/Super Admin must mark Manager attendance.';
                } else if (isManager && !isWithinWindow) {
                  markTooltip = 'Attendance marking window is closed for Managers (10:00–10:45 AM NPT)';
                } else if (!isAdminOrSuperAdmin && !isManager) {
                  markTooltip = 'Only Management can record attendance';
                }

                const editTooltip = isSelfManager
                  ? 'Managers cannot edit their own attendance records'
                  : isManager && !isWithinWindow
                  ? 'Attendance editing window is closed for Managers (10:00–10:45 AM NPT)'
                  : 'Edit / Correct Record';

                return (
                  <div key={staffId} className="p-3.5 sm:p-4 space-y-3 bg-white dark:bg-slate-900 min-w-0">
                    {/* Header: Avatar, Name, Options */}
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                        <Avatar className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs shrink-0 bg-indigo-50 dark:bg-indigo-950/50">
                          <AvatarImage src={staff.avatarUrl || staff.user?.avatarUrl} />
                          <AvatarFallback className="text-xs font-black text-indigo-700 dark:text-indigo-300 bg-indigo-100 dark:bg-indigo-900/60 rounded-xl">
                            {initials}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-full">
                              {staff.name}
                            </span>
                            {staffId === currentUserId && (
                              <Badge className="bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[9px] font-bold px-1.5 py-0 shrink-0">
                                YOU
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {staff.email}
                          </div>
                        </div>
                      </div>

                      {renderActionButtons(
                        staff,
                        staffId,
                        isSelfManager,
                        canMarkThisStaff,
                        markTooltip,
                        editDisabled,
                        editTooltip,
                        false
                      )}
                    </div>

                    {/* Department & Current Status Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        {getRoleBadge(staff.role)}
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate max-w-[140px]">
                          {staff.department || 'All Repair'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {getStatusBadge(staff.status)}
                        {checkInTime && staff.status !== 'NOT_MARKED' && (
                          <span className="text-[10px] sm:text-[11px] font-mono tabular-nums font-bold text-slate-600 dark:text-slate-300">
                            {checkInTime}
                          </span>
                        )}
                      </div>
                    </div>

                    {notes && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg italic break-words">
                        &ldquo;{notes}&rdquo;
                      </div>
                    )}

                    {/* Fast Attendance Actions Grid */}
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-0.5">
                      <Button
                        size="sm"
                        variant={staff.status === 'PRESENT' ? 'default' : 'outline'}
                        onClick={() => onQuickMark(staffId, 'PRESENT', staff.name)}
                        disabled={!canMarkThisStaff}
                        className={cn(
                          'h-9 px-1.5 sm:px-2 text-xs font-bold rounded-xl gap-1 sm:gap-1.5 transition-all select-none w-full justify-center cursor-pointer',
                          staff.status === 'PRESENT'
                            ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs font-black'
                            : 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40',
                          !canMarkThisStaff && 'opacity-60 cursor-not-allowed'
                        )}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Present</span>
                      </Button>

                      <Button
                        size="sm"
                        variant={staff.status === 'LATE' ? 'default' : 'outline'}
                        onClick={() => onQuickMark(staffId, 'LATE', staff.name)}
                        disabled={!canMarkThisStaff}
                        className={cn(
                          'h-9 px-1.5 sm:px-2 text-xs font-bold rounded-xl gap-1 sm:gap-1.5 transition-all select-none w-full justify-center cursor-pointer',
                          staff.status === 'LATE'
                            ? 'bg-amber-600 hover:bg-amber-700 text-white shadow-2xs font-black'
                            : 'border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40',
                          !canMarkThisStaff && 'opacity-60 cursor-not-allowed'
                        )}
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Late</span>
                      </Button>

                      <Button
                        size="sm"
                        variant={staff.status === 'ABSENT' ? 'default' : 'outline'}
                        onClick={() => onQuickMark(staffId, 'ABSENT', staff.name)}
                        disabled={!canMarkThisStaff}
                        className={cn(
                          'h-9 px-1.5 sm:px-2 text-xs font-bold rounded-xl gap-1 sm:gap-1.5 transition-all select-none w-full justify-center cursor-pointer',
                          staff.status === 'ABSENT'
                            ? 'bg-rose-600 hover:bg-rose-700 text-white shadow-2xs font-black'
                            : 'border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40',
                          !canMarkThisStaff && 'opacity-60 cursor-not-allowed'
                        )}
                      >
                        <UserX className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Absent</span>
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {!isLoading && filteredRoster.length > 0 && (
        <Pagination
          currentPage={paginatedRoster.meta.page}
          totalItems={paginatedRoster.meta.total}
          pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
          onPageChange={(p) =>
            setRosterPage(clampPage(p, filteredRoster.length, DEFAULT_DASHBOARD_PAGE_SIZE))
          }
          itemLabel="staff member"
          itemsLabel="staff members"
          hideNavigationOnSinglePage
        />
      )}
    </div>
  );
};

