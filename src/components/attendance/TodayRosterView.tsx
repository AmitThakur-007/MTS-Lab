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
  Loader2,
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
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { AttendanceRosterTableSkeleton } from '@/components/common/SkeletonLoaders';
import { normalizeRole, formatRoleLabel } from '@/lib/roles';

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
  markingUserId?: string | null;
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
}

export const TodayRosterView: React.FC<TodayRosterViewProps> = ({
  roster,
  isLoading,
  markingUserId = null,
  selectedDate,
  serverDate,
  isManager,
  isWithinWindow,
  isAdminOrSuperAdmin,
  isSuperAdmin,
  currentUserId,
  onQuickMark,
  onOpenEditModal,
  onOpenStaffHistory,
  onOpenPurgeModal,
}) => {
  const { isCollapsed } = useDashboardSidebar();
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [rosterPage, setRosterPage] = useState(1);

  const filteredRoster = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return roster.filter((item) => {
      const normalizedItemRole = normalizeRole(item.role);
      const nameMatch = (item.name || '').toLowerCase().includes(q);
      const emailMatch = (item.email || '').toLowerCase().includes(q);
      const deptMatch = (item.department || '').toLowerCase().includes(q);
      const roleMatch =
        (item.role || '').toLowerCase().includes(q) ||
        formatRoleLabel(item.role).toLowerCase().includes(q);
      const queryMatch = !q || nameMatch || emailMatch || deptMatch || roleMatch;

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

  const getStatusBadge = (status: string, compact = false) => {
    const sizeCls = compact
      ? 'text-[11px] font-bold gap-1 px-1.5 py-0.5'
      : 'text-xs font-bold gap-1 px-2 py-0.5';

    switch (status) {
      case 'PRESENT':
        return (
          <Badge className={cn('bg-emerald-500/10 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20 dark:border-emerald-800/70 whitespace-nowrap shrink-0', sizeCls)}>
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>PRESENT</span>
          </Badge>
        );
      case 'LATE':
        return (
          <Badge className={cn('bg-amber-500/10 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-500/20 dark:border-amber-800/70 whitespace-nowrap shrink-0', sizeCls)}>
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>LATE</span>
          </Badge>
        );
      case 'HALF_DAY':
        return (
          <Badge className={cn('bg-sky-500/10 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-500/20 dark:border-sky-800/70 whitespace-nowrap shrink-0', sizeCls)}>
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span>HALF DAY</span>
          </Badge>
        );
      case 'ABSENT':
        return (
          <Badge className={cn('bg-rose-500/10 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-500/20 dark:border-rose-800/70 whitespace-nowrap shrink-0', sizeCls)}>
            <XCircle className="w-3.5 h-3.5 shrink-0" />
            <span>ABSENT</span>
          </Badge>
        );
      case 'PENDING':
        return (
          <Badge className={cn('bg-purple-500/10 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-500/20 dark:border-purple-800/70 whitespace-nowrap shrink-0', sizeCls)}>
            <HelpCircle className="w-3.5 h-3.5 shrink-0" />
            <span>PENDING</span>
          </Badge>
        );
      default:
        return (
          <Badge className={cn('bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0', sizeCls)}>
            <HelpCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span>NOT MARKED</span>
          </Badge>
        );
    }
  };

  const getRoleBadge = (rawRole: string) => {
    const normalized = normalizeRole(rawRole);
    const baseCls = 'text-[10px] font-bold px-1.5 py-0.5 max-w-full truncate whitespace-nowrap shrink-0';
    switch (normalized) {
      case 'SUPER_ADMIN':
        return <Badge className={cn('bg-purple-600 text-white', baseCls)}>SUPER ADMIN</Badge>;
      case 'ADMIN':
        return <Badge className={cn('bg-indigo-600 text-white', baseCls)}>ADMIN</Badge>;
      case 'MANAGER':
        return <Badge className={cn('bg-blue-600 text-white', baseCls)}>MANAGER</Badge>;
      case 'HEAD_TECHNICIAN':
        return <Badge className={cn('bg-teal-600 text-white', baseCls)}>HEAD TECH</Badge>;
      case 'LEAD_TECHNICIAN':
        return <Badge className={cn('bg-cyan-700 text-white', baseCls)}>LEAD TECH</Badge>;
      case 'TECHNICIAN':
        return <Badge className={cn('bg-emerald-600 text-white', baseCls)}>TECHNICIAN</Badge>;
      case 'TECHNICAL_ASSISTANT':
        return <Badge className={cn('bg-sky-600 text-white', baseCls)}>TECH ASST</Badge>;
      case 'RECEPTIONIST':
        return <Badge className={cn('bg-amber-600 text-white', baseCls)}>RECEPTIONIST</Badge>;
      case 'ACCOUNTANT':
        return <Badge className={cn('bg-violet-600 text-white', baseCls)}>ACCOUNTANT</Badge>;
      case 'INVENTORY_MANAGER':
        return <Badge className={cn('bg-orange-600 text-white', baseCls)}>INVENTORY</Badge>;
      default:
        return <Badge className={cn('bg-slate-600 text-white', baseCls)}>{formatRoleLabel(normalized) || 'STAFF'}</Badge>;
    }
  };

  const renderStaffRowData = (staff: StaffRosterItem) => {
    const initials = (staff.name || 'Staff')
      .split(' ')
      .filter(Boolean)
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

    const checkInTime = staff.checkInTime || staff.attendance?.checkInTime || null;
    const markedBy = staff.attendance?.markedByName;
    const notes = staff.notes || staff.attendance?.notes;
    const staffId = staff.userId || staff.id;
    const isSelfManager = isManager && staffId === currentUserId;
    const isMarkingThisRow = markingUserId === staffId;
    const canMarkThisStaff =
      !isMarkingThisRow &&
      (isAdminOrSuperAdmin || (isManager && isWithinWindow && !isSelfManager));

    let markTooltip = '';
    if (isMarkingThisRow) {
      markTooltip = 'Recording attendance...';
    } else if (isSelfManager) {
      markTooltip = 'Managers cannot record their own attendance. Admin/Super Admin must mark Manager attendance.';
    } else if (isManager && !isWithinWindow) {
      markTooltip = 'Attendance marking window is closed for Managers (10:00–10:45 AM NPT)';
    } else if (!isAdminOrSuperAdmin && !isManager) {
      markTooltip = 'Only Management can record attendance';
    }

    return {
      initials,
      checkInTime,
      markedBy,
      notes,
      staffId,
      isSelfManager,
      isMarkingThisRow,
      canMarkThisStaff,
      markTooltip,
    };
  };

  const renderActionButtons = (
    staff: StaffRosterItem,
    data: ReturnType<typeof renderStaffRowData>,
    variant: 'desktop' | 'tablet' | 'mobile'
  ) => {
    const { staffId, canMarkThisStaff, isMarkingThisRow, markTooltip } = data;

    const btnBase =
      variant === 'desktop'
        ? 'h-8 px-2 2xl:px-2.5 text-xs font-bold rounded-lg gap-1 shrink-0 whitespace-nowrap transition-all select-none'
        : variant === 'tablet'
        ? 'h-8 px-1 lg:px-1.5 text-[11px] font-bold rounded-lg gap-0.5 lg:gap-1 w-full justify-center min-w-0 transition-all select-none'
        : 'h-9 px-1.5 sm:px-2 text-xs font-bold rounded-xl gap-1 sm:gap-1.5 w-full justify-center min-w-0 transition-all select-none';

    const iconSize = variant === 'tablet' ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0';

    const items: Array<{
      status: 'PRESENT' | 'LATE' | 'ABSENT';
      label: string;
      icon: React.ReactNode;
      activeCls: string;
      idleCls: string;
      defaultHint: string;
    }> = [
      {
        status: 'PRESENT',
        label: 'Present',
        icon: isMarkingThisRow ? <Loader2 className={cn(iconSize, 'animate-spin')} /> : <CheckCircle2 className={iconSize} />,
        activeCls: 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs font-black border-emerald-600',
        idleCls: 'border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:border-emerald-300',
        defaultHint: 'Mark as Present',
      },
      {
        status: 'LATE',
        label: 'Late',
        icon: isMarkingThisRow ? <Loader2 className={cn(iconSize, 'animate-spin')} /> : <Clock className={iconSize} />,
        activeCls: 'bg-amber-600 hover:bg-amber-700 text-white shadow-2xs font-black border-amber-600',
        idleCls: 'border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 hover:border-amber-300',
        defaultHint: 'Mark as Late',
      },
      {
        status: 'ABSENT',
        label: 'Absent',
        icon: isMarkingThisRow ? <Loader2 className={cn(iconSize, 'animate-spin')} /> : <UserX className={iconSize} />,
        activeCls: 'bg-rose-600 hover:bg-rose-700 text-white shadow-2xs font-black border-rose-600',
        idleCls: 'border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 hover:border-rose-300',
        defaultHint: 'Mark as Absent',
      },
    ];

    return items.map((btn) => {
      const isActive = staff.status === btn.status;
      const hint = markTooltip || btn.defaultHint;

      return (
        <Tooltip key={btn.status}>
          <TooltipTrigger
            render={
              <span className={variant === 'desktop' ? 'inline-flex shrink-0' : 'flex min-w-0 w-full'}>
                <Button
                  type="button"
                  size="sm"
                  variant={isActive ? 'default' : 'outline'}
                  onClick={() => onQuickMark(staffId, btn.status, staff.name)}
                  disabled={!canMarkThisStaff}
                  aria-label={`${btn.defaultHint} for ${staff.name}`}
                  className={cn(
                    btnBase,
                    isActive ? btn.activeCls : btn.idleCls,
                    canMarkThisStaff ? 'cursor-pointer' : 'opacity-60 cursor-not-allowed'
                  )}
                >
                  {btn.icon}
                  <span className="truncate">{btn.label}</span>
                </Button>
              </span>
            }
          />
          <TooltipContent side="top" className="text-xs font-medium">
            {hint}
          </TooltipContent>
        </Tooltip>
      );
    });
  };

  const renderOptionButtons = (
    staff: StaffRosterItem,
    data: ReturnType<typeof renderStaffRowData>,
    compact = false
  ) => {
    const { staffId, isSelfManager } = data;
    const btnSize = compact ? 'h-7 w-[26px]' : 'h-8 w-8';

    return (
      <div className="inline-flex items-center justify-end gap-0.5 2xl:gap-1 shrink-0">
        <Tooltip>
          <TooltipTrigger
            render={
              <span className="inline-flex shrink-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onOpenEditModal(staff)}
                  disabled={isSelfManager}
                  className={cn(
                    btnSize,
                    'p-0 text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg shrink-0',
                    isSelfManager ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'
                  )}
                  aria-label={`Edit attendance for ${staff.name}`}
                >
                  <Edit3 className="w-3.5 h-3.5 shrink-0" />
                </Button>
              </span>
            }
          />
          <TooltipContent side="top" className="text-xs">
            {isSelfManager ? 'Managers cannot edit their own attendance records' : 'Edit / Correct Record with Notes'}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onOpenStaffHistory(staffId, staff.name)}
                className={cn(
                  btnSize,
                  'p-0 text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg shrink-0 cursor-pointer'
                )}
                aria-label={`View monthly calendar for ${staff.name}`}
              >
                <Calendar className="w-3.5 h-3.5 shrink-0" />
              </Button>
            }
          />
          <TooltipContent side="top" className="text-xs">
            View Staff Monthly Calendar & Logs
          </TooltipContent>
        </Tooltip>

        {isSuperAdmin && staffId !== currentUserId && (
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => onOpenPurgeModal(staffId, staff.name)}
                  className={cn(
                    btnSize,
                    'p-0 text-rose-500 hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg shrink-0 cursor-pointer'
                  )}
                  aria-label={`Delete staff ${staff.name}`}
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                </Button>
              }
            />
            <TooltipContent side="top" className="text-xs">
              Permanent Staff Deletion (Super Admin Only)
            </TooltipContent>
          </Tooltip>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-3 sm:space-y-4 w-full min-w-0 max-w-full">
      {/* Search and Filters Bar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 sm:gap-3 bg-white dark:bg-slate-900 p-3 sm:p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-2xs w-full min-w-0">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 shrink-0" />
          <Input
            placeholder="Search staff by name, email, department, or role..."
            aria-label="Search staff roster"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9 h-9 text-xs bg-slate-50/50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white rounded-xl w-full"
          />
        </div>

        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 md:flex md:items-center gap-2 w-full md:w-auto shrink-0">
          {/* Role Filter */}
          <Select value={roleFilter} onValueChange={setRoleFilter}>
            <SelectTrigger aria-label="Filter by role" className="h-9 w-full md:w-40 text-xs bg-slate-50/50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 rounded-xl">
              <SelectValue placeholder="All Roles" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">All Roles</SelectItem>
              <SelectItem value="SUPER_ADMIN">Super Admin</SelectItem>
              <SelectItem value="ADMIN">Admin</SelectItem>
              <SelectItem value="MANAGER">Manager</SelectItem>
              <SelectItem value="HEAD_TECHNICIAN">Head Technician</SelectItem>
              <SelectItem value="LEAD_TECHNICIAN">Lead Technician</SelectItem>
              <SelectItem value="TECHNICIAN">Technician</SelectItem>
              <SelectItem value="TECHNICAL_ASSISTANT">Technical Assistant</SelectItem>
              <SelectItem value="RECEPTIONIST">Receptionist</SelectItem>
              <SelectItem value="ACCOUNTANT">Accountant</SelectItem>
              <SelectItem value="INVENTORY_MANAGER">Inventory Manager</SelectItem>
              <SelectItem value="STAFF">General Staff</SelectItem>
            </SelectContent>
          </Select>

          {/* Status Filter */}
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger aria-label="Filter by status" className="h-9 w-full md:w-36 text-xs bg-slate-50/50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 rounded-xl">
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
        {isLoading ? (
          <AttendanceRosterTableSkeleton
            rows={6}
            isCollapsed={isCollapsed}
            isSuperAdmin={isSuperAdmin}
            showQuickActions={true}
          />
        ) : filteredRoster.length === 0 ? (
          <div className="p-8 sm:p-12 text-center text-slate-500 dark:text-slate-400">
            <UserX className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
            <div className="text-sm font-bold text-slate-800 dark:text-slate-200">No staff members found</div>
            <div className="text-xs text-slate-400 mt-1">
              Try adjusting your search query or filter selection.
            </div>
          </div>
        ) : (
          <>
            {/* Desktop & Wide Laptop (>= 1280px): Full 5-Column Fluid Table without Horizontal Scroll */}
            <div className="hidden xl:block mts-table-scroll w-full min-w-0">
              <table className={cn('w-full table-fixed text-left border-collapse min-w-0', isCollapsed ? 'lg:min-w-0 xl:min-w-0' : 'xl:min-w-0')}>
                <colgroup>
                  <col className="w-[25%]" />
                  <col className="w-[15%]" />
                  <col className="w-[18%]" />
                  <col className="w-[28%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <thead>
                  <tr className="bg-slate-50/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 select-none">
                    <th className="py-3.5 pl-4 pr-3 min-w-0">Staff Member</th>
                    <th className="py-3.5 px-3 min-w-0">Department / Role</th>
                    <th className="py-3.5 px-3 min-w-0">Status & Check-In</th>
                    <th className="py-3.5 px-2 min-w-0 text-center">Fast Attendance Action</th>
                    <th className="py-3.5 pl-2 pr-3.5 min-w-0 text-right">Options</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {paginatedRoster.data.map((staff) => {
                    const rowData = renderStaffRowData(staff);
                    const { initials, checkInTime, markedBy, notes, staffId } = rowData;

                    return (
                      <tr
                        key={staffId}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors group"
                      >
                        {/* Column 1: Staff Info */}
                        <td className="py-3.5 pl-4 pr-3 align-middle min-w-0">
                          <div className="flex items-center gap-3 min-w-0">
                            <Avatar className="w-9 h-9 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs shrink-0 bg-indigo-50 dark:bg-indigo-950/50">
                              <AvatarImage src={staff.avatarUrl || staff.user?.avatarUrl} />
                              <AvatarFallback className="text-xs font-black text-indigo-700 dark:text-indigo-300 bg-indigo-100 dark:bg-indigo-900/60 rounded-xl">
                                {initials}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <Tooltip>
                                  <TooltipTrigger
                                    render={
                                      <span className="text-sm font-bold text-slate-900 dark:text-white truncate min-w-0">
                                        {staff.name}
                                      </span>
                                    }
                                  />
                                  <TooltipContent side="top" className="text-xs">
                                    {staff.name}
                                  </TooltipContent>
                                </Tooltip>
                                {staffId === currentUserId && (
                                  <Badge className="bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[9px] font-bold px-1.5 py-0 shrink-0">
                                    YOU
                                  </Badge>
                                )}
                              </div>
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate w-full">
                                      {staff.email}
                                    </div>
                                  }
                                />
                                <TooltipContent side="bottom" className="text-xs">
                                  {staff.email}
                                </TooltipContent>
                              </Tooltip>
                            </div>
                          </div>
                        </td>

                        {/* Column 2: Department & Role */}
                        <td className="py-3.5 px-3 align-middle min-w-0">
                          <div className="flex flex-col items-start gap-1 min-w-0">
                            {getRoleBadge(staff.role)}
                            <span
                              className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate w-full"
                              title={staff.department || 'All Repair'}
                            >
                              {staff.department || 'All Repair'}
                            </span>
                          </div>
                        </td>

                        {/* Column 3: Current Status & Check-In */}
                        <td className="py-3.5 px-3 align-middle min-w-0">
                          <div className="flex flex-col items-start gap-1 min-w-0">
                            {getStatusBadge(staff.status)}
                            {checkInTime && staff.status !== 'NOT_MARKED' && (
                              <div className="text-[11px] font-mono tabular-nums font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1 max-w-full min-w-0">
                                <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="shrink-0">{checkInTime}</span>
                                {markedBy && (
                                  <span
                                    className="text-[10px] text-slate-400 font-sans truncate"
                                    title={`Marked by ${markedBy}`}
                                  >
                                    ({markedBy.split(' ')[0]})
                                  </span>
                                )}
                              </div>
                            )}
                            {notes && (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded italic truncate max-w-full">
                                      "{notes}"
                                    </div>
                                  }
                                />
                                <TooltipContent side="top" className="text-xs max-w-xs break-words">
                                  {notes}
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </div>
                        </td>

                        {/* Column 4: Quick Action Buttons */}
                        <td className="py-3.5 px-2 align-middle text-center min-w-0">
                          <div className="inline-flex items-center justify-center gap-1 2xl:gap-1.5 flex-nowrap max-w-full">
                            {renderActionButtons(staff, rowData, 'desktop')}
                          </div>
                        </td>

                        {/* Column 5: Options */}
                        <td className="py-3.5 pl-2 pr-3.5 align-middle text-right min-w-0">
                          {renderOptionButtons(staff, rowData, false)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Tablet & iPad (768px – 1279px): Compact 4-Column Fixed Table without Horizontal Scroll */}
            <div className="hidden md:block xl:hidden mts-table-scroll w-full min-w-0">
              <table className="w-full table-fixed text-left border-collapse min-w-0 lg:min-w-0">
                <colgroup>
                  <col className="w-[31%]" />
                  <col className="w-[19%]" />
                  <col className="w-[35%]" />
                  <col className="w-[15%]" />
                </colgroup>
                <thead>
                  <tr className="bg-slate-50/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 select-none">
                    <th className="py-3 pl-3.5 pr-2 min-w-0">Staff & Role</th>
                    <th className="py-3 px-1.5 min-w-0">Status & Time</th>
                    <th className="py-3 px-1.5 min-w-0 text-center">Fast Action</th>
                    <th className="py-3 pl-1 pr-2 min-w-0 text-right">Options</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {paginatedRoster.data.map((staff) => {
                    const rowData = renderStaffRowData(staff);
                    const { initials, checkInTime, markedBy, notes, staffId } = rowData;

                    return (
                      <tr
                        key={staffId}
                        className="hover:bg-slate-50/70 dark:hover:bg-slate-800/50 transition-colors"
                      >
                        {/* Col 1: Avatar + Name + Email + Role/Dept grouped cleanly */}
                        <td className="py-3 pl-3.5 pr-2 align-middle min-w-0">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <Avatar className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs shrink-0 bg-indigo-50 dark:bg-indigo-950/50 mt-0.5">
                              <AvatarImage src={staff.avatarUrl || staff.user?.avatarUrl} />
                              <AvatarFallback className="text-[11px] font-black text-indigo-700 dark:text-indigo-300 bg-indigo-100 dark:bg-indigo-900/60 rounded-xl">
                                {initials}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center gap-1 min-w-0">
                                <Tooltip>
                                  <TooltipTrigger
                                    render={
                                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate min-w-0">
                                        {staff.name}
                                      </span>
                                    }
                                  />
                                  <TooltipContent side="top" className="text-xs">{staff.name}</TooltipContent>
                                </Tooltip>
                                {staffId === currentUserId && (
                                  <Badge className="bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[9px] font-bold px-1 py-0 shrink-0">
                                    YOU
                                  </Badge>
                                )}
                              </div>
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate w-full">
                                      {staff.email}
                                    </div>
                                  }
                                />
                                <TooltipContent side="bottom" className="text-xs">{staff.email}</TooltipContent>
                              </Tooltip>
                              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                {getRoleBadge(staff.role)}
                                <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 truncate">
                                  {staff.department || 'All Repair'}
                                </span>
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Col 2: Status & Check-in */}
                        <td className="py-3 px-1.5 align-middle min-w-0">
                          <div className="flex flex-col items-start gap-1 min-w-0">
                            {getStatusBadge(staff.status, true)}
                            {checkInTime && staff.status !== 'NOT_MARKED' && (
                              <div className="text-[10px] font-mono tabular-nums font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1 max-w-full min-w-0">
                                <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                                <span className="truncate">
                                  {checkInTime}{markedBy ? ` (${markedBy.split(' ')[0]})` : ''}
                                </span>
                              </div>
                            )}
                            {notes && (
                              <div
                                className="text-[10px] text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded italic truncate max-w-full"
                                title={notes}
                              >
                                "{notes}"
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Col 3: Compact 3-button Grid */}
                        <td className="py-3 px-1.5 align-middle min-w-0">
                          <div className="grid grid-cols-3 gap-1 w-full min-w-0">
                            {renderActionButtons(staff, rowData, 'tablet')}
                          </div>
                        </td>

                        {/* Col 4: Compact Row Options */}
                        <td className="py-3 pl-1 pr-2 align-middle text-right min-w-0">
                          {renderOptionButtons(staff, rowData, true)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Layout (Screen < 768px) */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 min-w-0">
              {paginatedRoster.data.map((staff) => {
                const rowData = renderStaffRowData(staff);
                const { initials, checkInTime, markedBy, notes, staffId } = rowData;

                return (
                  <div key={staffId} className="p-3.5 sm:p-4 space-y-3 bg-white dark:bg-slate-900 min-w-0">
                    {/* Header: Avatar, Name, Email, Options */}
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                        <Avatar className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xs shrink-0 bg-indigo-50 dark:bg-indigo-950/50">
                          <AvatarImage src={staff.avatarUrl || staff.user?.avatarUrl} />
                          <AvatarFallback className="text-xs font-black text-indigo-700 dark:text-indigo-300 bg-indigo-100 dark:bg-indigo-900/60 rounded-xl">
                            {initials}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <span className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-full" title={staff.name}>
                              {staff.name}
                            </span>
                            {staffId === currentUserId && (
                              <Badge className="bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[9px] font-bold px-1.5 py-0 shrink-0">
                                YOU
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate w-full" title={staff.email}>
                            {staff.email}
                          </div>
                        </div>
                      </div>

                      {/* Options on Mobile */}
                      <div className="shrink-0">
                        {renderOptionButtons(staff, rowData, false)}
                      </div>
                    </div>

                    {/* Department, Role & Current Status Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        {getRoleBadge(staff.role)}
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate max-w-[140px]" title={staff.department || 'All Repair'}>
                          {staff.department || 'All Repair'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                        {getStatusBadge(staff.status, true)}
                        {checkInTime && staff.status !== 'NOT_MARKED' && (
                          <span className="text-[11px] font-mono tabular-nums font-bold text-slate-600 dark:text-slate-300">
                            {checkInTime}{markedBy ? ` · ${markedBy.split(' ')[0]}` : ''}
                          </span>
                        )}
                      </div>
                    </div>

                    {notes && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2.5 py-1.5 rounded-lg italic break-words">
                        "{notes}"
                      </div>
                    )}

                    {/* Fast Attendance Actions Grid */}
                    <div className="grid grid-cols-3 gap-1.5 sm:gap-2 pt-0.5 min-w-0">
                      {renderActionButtons(staff, rowData, 'mobile')}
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
