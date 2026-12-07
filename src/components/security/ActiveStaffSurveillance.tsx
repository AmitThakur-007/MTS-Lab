import React, { useState, useEffect } from 'react';
import {
  Users,
  Search,
  ShieldCheck,
  ShieldAlert,
  Laptop,
  CheckCircle2,
  AlertCircle,
  Activity,
  Filter,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { formatDistanceToNow, format } from 'date-fns';
import Pagination from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, clampPage, paginateArray } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { ActiveStaffTableSkeleton } from '@/components/common/SkeletonLoaders';
import { cn } from '@/lib/utils';

export interface StaffUser {
  id: string;
  name: string;
  email: string;
  role: string;
  department?: string;
  profileImage?: string;
  accountStatus: string;
  isActive: boolean;
  twoFactorEnabled?: boolean;
  lastLoginAt?: string;
  lastActiveAt?: string;
  presenceStatus: 'ONLINE' | 'IDLE' | 'OFFLINE';
  devicesCount: number;
  activeDevicesCount: number;
  devices: any[];
  lastIpAddress?: string;
  lastKnownDevice?: string;
}

interface ActiveStaffSurveillanceProps {
  staff: StaffUser[];
  loading: boolean;
  onSelectUserForTimeline?: (userId: string) => void;
  onInspectDevices?: (userId: string) => void;
}

function formatRoleFallback(role: string): string {
  return role
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

export default function ActiveStaffSurveillance({
  staff,
  loading,
  onSelectUserForTimeline,
  onInspectDevices,
}: ActiveStaffSurveillanceProps) {
  const { isCollapsed } = useDashboardSidebar();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ONLINE' | 'IDLE' | 'OFFLINE'>('ALL');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [staffPage, setStaffPage] = useState(1);

  const filteredStaff = staff.filter((u) => {
    const q = searchTerm.trim().toLowerCase();
    const matchesSearch =
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.department && u.department.toLowerCase().includes(q)) ||
      (u.lastIpAddress && u.lastIpAddress.toLowerCase().includes(q));

    const matchesStatus = statusFilter === 'ALL' || u.presenceStatus === statusFilter;
    const matchesRole = roleFilter === 'ALL' || u.role === roleFilter;

    return matchesSearch && matchesStatus && matchesRole;
  });

  useEffect(() => {
    setStaffPage(1);
  }, [searchTerm, statusFilter, roleFilter]);

  useEffect(() => {
    setStaffPage((prev) => clampPage(prev, filteredStaff.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [filteredStaff.length]);

  const paginatedStaff = paginateArray(filteredStaff, staffPage, DEFAULT_DASHBOARD_PAGE_SIZE).data;

  const hasActiveFilters = searchTerm.trim().length > 0 || statusFilter !== 'ALL' || roleFilter !== 'ALL';

  const handleResetFilters = () => {
    setSearchTerm('');
    setStatusFilter('ALL');
    setRoleFilter('ALL');
  };

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'SUPER_ADMIN':
        return (
          <Badge className="bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border-purple-200 dark:border-purple-800 text-[11px] font-semibold max-w-full truncate">
            Super Admin
          </Badge>
        );
      case 'ADMIN':
        return (
          <Badge className="bg-blue-100 dark:bg-blue-950/60 text-blue-800 dark:text-blue-300 border-blue-200 dark:border-blue-800 text-[11px] font-semibold max-w-full truncate">
            Admin
          </Badge>
        );
      case 'MANAGER':
        return (
          <Badge className="bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 text-[11px] font-semibold max-w-full truncate">
            Manager
          </Badge>
        );
      case 'HEAD_TECHNICIAN':
        return (
          <Badge className="bg-cyan-100 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800 text-[11px] font-semibold max-w-full truncate">
            Head Tech
          </Badge>
        );
      case 'LEAD_TECHNICIAN':
        return (
          <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold max-w-full truncate">
            Lead Tech
          </Badge>
        );
      case 'TECHNICIAN':
        return (
          <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 text-[11px] font-semibold max-w-full truncate">
            Technician
          </Badge>
        );
      case 'TECHNICAL_ASSISTANT':
        return (
          <Badge className="bg-lime-100 dark:bg-lime-950/60 text-lime-800 dark:text-lime-300 border-lime-200 dark:border-lime-800 text-[11px] font-semibold max-w-full truncate">
            Tech Asst
          </Badge>
        );
      case 'RECEPTIONIST':
        return (
          <Badge className="bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300 border-sky-200 dark:border-sky-800 text-[11px] font-semibold max-w-full truncate">
            Receptionist
          </Badge>
        );
      case 'INVENTORY_MANAGER':
        return (
          <Badge className="bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 text-[11px] font-semibold max-w-full truncate">
            Inventory Mgr
          </Badge>
        );
      case 'ACCOUNTANT':
        return (
          <Badge className="bg-teal-100 dark:bg-teal-950/60 text-teal-800 dark:text-teal-300 border-teal-200 dark:border-teal-800 text-[11px] font-semibold max-w-full truncate">
            Accountant
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 max-w-full truncate">
            {formatRoleFallback(role)}
          </Badge>
        );
    }
  };

  const getTwoFactorBadge = (enabled?: boolean) =>
    enabled ? (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/50 px-1.5 py-0.5 rounded-sm border border-emerald-200 dark:border-emerald-800 whitespace-nowrap">
        <ShieldCheck className="w-3 h-3 shrink-0" />
        <span>2FA Active</span>
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 px-1.5 py-0.5 rounded-sm border border-amber-200 dark:border-amber-800 whitespace-nowrap">
        <ShieldAlert className="w-3 h-3 shrink-0" />
        <span>2FA Inactive</span>
      </span>
    );

  const getPresenceBadge = (presence: 'ONLINE' | 'IDLE' | 'OFFLINE') => {
    switch (presence) {
      case 'ONLINE':
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 whitespace-nowrap shrink-0">
            <span className="h-2 w-2 rounded-full bg-emerald-500 motion-safe:animate-pulse motion-reduce:animate-none shrink-0" />
            <span>Online Now</span>
          </span>
        );
      case 'IDLE':
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800 whitespace-nowrap shrink-0">
            <span className="h-2 w-2 rounded-full bg-amber-500 shrink-0" />
            <span>Idle (&lt;15m)</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 whitespace-nowrap shrink-0">
            <span className="h-2 w-2 rounded-full bg-slate-400 dark:bg-slate-500 shrink-0" />
            <span>Offline</span>
          </span>
        );
    }
  };

  const renderDevicesButton = (user: StaffUser, fullWidth = false) => {
    const blockedCount = Math.max(0, user.devicesCount - user.activeDevicesCount);
    return (
      <button
        type="button"
        id={`view-devices-btn-${user.id}`}
        onClick={() => onInspectDevices?.(user.id)}
        className={cn(
          'inline-flex flex-wrap items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:text-blue-900 dark:hover:text-blue-200 bg-blue-50/80 dark:bg-blue-950/50 hover:bg-blue-100/80 dark:hover:bg-blue-950/80 px-2 py-1 rounded-md border border-blue-200 dark:border-blue-800 transition-colors cursor-pointer max-w-full text-left',
          fullWidth && 'justify-center'
        )}
      >
        <Laptop className="w-3.5 h-3.5 shrink-0" />
        <span className="tabular-nums whitespace-nowrap">{user.activeDevicesCount} Approved</span>
        {blockedCount > 0 && (
          <span className="text-[10px] bg-rose-100 dark:bg-rose-950/70 text-rose-700 dark:text-rose-300 px-1 py-0.2 rounded-sm font-bold tabular-nums whitespace-nowrap">
            {blockedCount} Blocked
          </span>
        )}
      </button>
    );
  };

  const renderVerifiedIndicator = (user: StaffUser) => {
    const isVerified = user.accountStatus === 'ACTIVE' && user.isActive;
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <span className="inline-flex items-center shrink-0" aria-label={isVerified ? 'Account Active & Verified' : 'Account Disabled or Suspended'}>
              {isVerified ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
              )}
            </span>
          }
        />
        <TooltipContent side="top" className="text-xs font-medium">
          {isVerified ? 'Account Active & Verified' : 'Account Disabled or Suspended'}
        </TooltipContent>
      </Tooltip>
    );
  };

  const renderLastActiveBlock = (lastActiveAt?: string, alignRight = false) => {
    if (!lastActiveAt) {
      return <span className="text-xs text-slate-400 dark:text-slate-500">Never active</span>;
    }
    const dateObj = new Date(lastActiveAt);
    const relativeLabel = formatDistanceToNow(dateObj, { addSuffix: true });
    const formattedLabel = format(dateObj, 'MMM d, h:mm a');
    const fullLabel = format(dateObj, 'PPpp');

    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <div className={cn('text-xs text-slate-600 dark:text-slate-400 min-w-0', alignRight && 'text-right')}>
              <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{relativeLabel}</p>
              <p className="text-[10px] text-slate-400 dark:text-slate-500 tabular-nums truncate">{formattedLabel}</p>
            </div>
          }
        />
        <TooltipContent side="top" className="text-xs">
          Last active: {fullLabel}
        </TooltipContent>
      </Tooltip>
    );
  };

  const renderActivityButton = (user: StaffUser, fullWidth = false) => (
    <Button
      type="button"
      id={`staff-timeline-btn-${user.id}`}
      variant="outline"
      size="sm"
      onClick={() => onSelectUserForTimeline?.(user.id)}
      className={cn(
        'text-xs bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer shrink-0',
        fullWidth ? 'w-full h-9 justify-center' : 'h-7 px-2.5'
      )}
    >
      <Activity className="w-3.5 h-3.5 mr-1 shrink-0" />
      <span>Activity</span>
    </Button>
  );

  const onlineCount = staff.filter((s) => s.presenceStatus === 'ONLINE').length;
  const idleCount = staff.filter((s) => s.presenceStatus === 'IDLE').length;

  const tabletVisibility = cn('hidden md:block min-w-0', isCollapsed ? 'lg:hidden' : 'xl:hidden');
  const desktopVisibility = cn('hidden min-w-0', isCollapsed ? 'lg:block' : 'xl:block');

  return (
    <Card
      id="active-staff-surveillance-card"
      className="mts-surface-card border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 w-full min-w-0 overflow-hidden"
    >
      <CardHeader className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 pb-4 min-w-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 min-w-0">
          <div className="min-w-0 flex-1">
            <CardTitle className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2 min-w-0">
              <Users className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span className="break-words">Staff Accounts &amp; Live Presence Surveillance</span>
            </CardTitle>
            <CardDescription className="text-slate-500 dark:text-slate-400 text-xs mt-0.5 leading-relaxed break-words">
              Live heartbeat telemetry tracking staff online activity, authenticated sessions, and hardware associations.
            </CardDescription>
          </div>

          <div className="flex items-center shrink-0 max-w-full">
            <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/80 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-x-2 gap-y-1 max-w-full">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="font-medium text-slate-700 dark:text-slate-300">Online:</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">{onlineCount}</span>
              </span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">|</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="font-medium text-slate-700 dark:text-slate-300">Idle:</span>
                <span className="font-semibold text-amber-600 dark:text-amber-400 tabular-nums">{idleCount}</span>
              </span>
              <span className="text-slate-300 dark:text-slate-600" aria-hidden="true">|</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="font-medium text-slate-700 dark:text-slate-300">Total:</span>
                <span className="font-semibold text-slate-900 dark:text-white tabular-nums">{staff.length}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Responsive Search & Filter Toolbar */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-3 min-w-0">
          <div className="relative md:col-span-5 min-w-0">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400 shrink-0 pointer-events-none" />
            <Input
              id="staff-search-input"
              placeholder="Search by name, email, IP, or dept..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 text-sm h-9 w-full min-w-0 bg-slate-50/50 dark:bg-slate-800/80 dark:border-slate-700 dark:text-slate-100"
            />
          </div>

          <div
            role="group"
            aria-label="Filter staff by presence status"
            className="md:col-span-4 grid grid-cols-4 items-center gap-1 bg-slate-100/80 dark:bg-slate-800 p-1 rounded-lg min-w-0"
          >
            {(['ALL', 'ONLINE', 'IDLE', 'OFFLINE'] as const).map((status) => (
              <button
                key={status}
                type="button"
                id={`filter-presence-${status.toLowerCase()}`}
                onClick={() => setStatusFilter(status)}
                className={cn(
                  'py-1 px-1.5 text-xs font-medium rounded-md transition-all cursor-pointer truncate min-w-0 text-center',
                  statusFilter === status
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                {status === 'ALL' ? 'All' : status.charAt(0) + status.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          <div className="md:col-span-3 flex items-center gap-2 min-w-0">
            <Filter className="w-4 h-4 text-slate-400 shrink-0" />
            <select
              id="staff-role-select"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter staff by assigned role"
              className="w-full min-w-0 text-xs h-9 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-2.5 text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="ALL">All Roles</option>
              <option value="SUPER_ADMIN">Super Admin</option>
              <option value="ADMIN">Admin</option>
              <option value="MANAGER">Manager</option>
              <option value="HEAD_TECHNICIAN">Head Technician</option>
              <option value="LEAD_TECHNICIAN">Lead Technician</option>
              <option value="TECHNICIAN">Technician</option>
              <option value="TECHNICAL_ASSISTANT">Technical Assistant</option>
              <option value="RECEPTIONIST">Receptionist</option>
              <option value="INVENTORY_MANAGER">Inventory Manager</option>
              <option value="ACCOUNTANT">Accountant</option>
            </select>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0 min-w-0">
        {loading ? (
          <ActiveStaffTableSkeleton rows={6} isCollapsed={isCollapsed} />
        ) : filteredStaff.length === 0 ? (
          <div className="text-center py-12 px-4 text-slate-500 dark:text-slate-400">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              No staff members match the selected filters.
            </p>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
              Try adjusting your search query, presence filter, or role selection.
            </p>
            {hasActiveFilters && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleResetFilters}
                className="mt-3 h-8 px-3 text-xs dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
              >
                Reset Filters
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* 1. MOBILE (< 768px): Stacked Full-Width Staff Cards */}
            <div className="md:hidden p-3 space-y-3 min-w-0" data-testid="active-staff-mobile-cards">
              {paginatedStaff.map((user) => (
                <article
                  key={`mobile-${user.id}`}
                  id={`staff-card-${user.id}`}
                  className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 p-3.5 space-y-3 min-w-0"
                >
                  <div className="flex items-start justify-between gap-2.5 min-w-0">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <Avatar className="h-10 w-10 border border-slate-200 dark:border-slate-700 shrink-0">
                        <AvatarImage src={user.profileImage} alt={user.name} />
                        <AvatarFallback className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                          {user.name ? user.name.slice(0, 2).toUpperCase() : 'U'}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 break-words leading-snug">
                            {user.name}
                          </p>
                          {renderVerifiedIndicator(user)}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 break-all mt-0.5 leading-snug">
                          {user.email}
                        </p>
                        {user.department && (
                          <p className="text-[11px] text-slate-400 dark:text-slate-500 break-words mt-0.5">
                            Dept: {user.department}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="shrink-0">{getPresenceBadge(user.presenceStatus)}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {getRoleBadge(user.role)}
                    {getTwoFactorBadge(user.twoFactorEnabled)}
                    {renderDevicesButton(user)}
                  </div>

                  <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/70 text-xs min-w-0">
                    <div className="min-w-0 space-y-1">
                      {user.lastIpAddress ? (
                        <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 px-2 py-0.5 rounded-sm inline-block border border-slate-200 dark:border-slate-700 max-w-full truncate">
                          {user.lastIpAddress}
                        </span>
                      ) : (
                        <span className="text-slate-400 dark:text-slate-500 block">No IP logged</span>
                      )}
                      {user.lastKnownDevice && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words leading-snug">
                          {user.lastKnownDevice}
                        </p>
                      )}
                    </div>
                    <div className="min-w-0 min-[340px]:text-right">
                      {renderLastActiveBlock(user.lastActiveAt)}
                    </div>
                  </div>

                  <div className="pt-0.5">{renderActivityButton(user, true)}</div>
                </article>
              ))}
            </div>

            {/* 2. TABLET (768px to desktop threshold): Compact Surveillance Rows */}
            <div
              className={cn(tabletVisibility, 'divide-y divide-slate-100 dark:divide-slate-800')}
              data-testid="active-staff-tablet-rows"
            >
              {paginatedStaff.map((user) => (
                <div
                  key={`tablet-${user.id}`}
                  id={`staff-tablet-row-${user.id}`}
                  className="p-3.5 sm:p-4 hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors space-y-2.5 min-w-0"
                >
                  <div className="flex items-start justify-between gap-3 min-w-0">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Avatar className="h-9 w-9 border border-slate-200 dark:border-slate-700 shrink-0">
                        <AvatarImage src={user.profileImage} alt={user.name} />
                        <AvatarFallback className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                          {user.name ? user.name.slice(0, 2).toUpperCase() : 'U'}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {user.name}
                                </p>
                              }
                            />
                            <TooltipContent side="top" className="text-xs">
                              {user.name}
                            </TooltipContent>
                          </Tooltip>
                          {renderVerifiedIndicator(user)}
                        </div>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                {user.email}
                              </p>
                            }
                          />
                          <TooltipContent side="top" className="text-xs break-all">
                            {user.email}
                          </TooltipContent>
                        </Tooltip>
                        {user.department && (
                          <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                            Dept: {user.department}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {getPresenceBadge(user.presenceStatus)}
                      {renderActivityButton(user)}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      {getRoleBadge(user.role)}
                      {getTwoFactorBadge(user.twoFactorEnabled)}
                      {renderDevicesButton(user)}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {user.lastIpAddress ? (
                          <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 bg-slate-100/80 dark:bg-slate-800 px-2 py-0.5 rounded-sm border border-slate-200 dark:border-slate-700">
                            {user.lastIpAddress}
                          </span>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">No IP</span>
                        )}
                        {user.lastKnownDevice && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                                  {user.lastKnownDevice}
                                </span>
                              }
                            />
                            <TooltipContent side="top" className="text-xs">
                              {user.lastKnownDevice}
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>

                      <div className="shrink-0">{renderLastActiveBlock(user.lastActiveAt, true)}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* 3. DESKTOP & WIDE LAPTOP: Full 7-Column Proportional Fixed Table */}
            <div className={cn(desktopVisibility, 'mts-table-scroll')} data-testid="active-staff-desktop-table">
              <Table
                id="active-staff-surveillance-table"
                className={cn(
                  'w-full table-fixed min-w-0',
                  isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0'
                )}
              >
                <colgroup>
                  <col className="w-[23%]" />
                  <col className="w-[14%]" />
                  <col className="w-[12%]" />
                  <col className="w-[13%]" />
                  <col className="w-[15%]" />
                  <col className="w-[12%]" />
                  <col className="w-[11%]" />
                </colgroup>
                <TableHeader className="bg-slate-50/80 dark:bg-slate-800/80">
                  <TableRow className="dark:border-slate-800">
                    <TableHead className="pl-3 pr-2 py-2.5 text-xs whitespace-normal leading-tight">
                      Staff Member
                    </TableHead>
                    <TableHead className="px-2 py-2.5 text-xs whitespace-normal leading-tight">
                      Role &amp; Security
                    </TableHead>
                    <TableHead className="px-2 py-2.5 text-xs whitespace-normal leading-tight">
                      Presence Status
                    </TableHead>
                    <TableHead className="px-2 py-2.5 text-xs whitespace-normal leading-tight">
                      Hardware &amp; Devices
                    </TableHead>
                    <TableHead className="px-2 py-2.5 text-xs whitespace-normal leading-tight">
                      Connection Telemetry
                    </TableHead>
                    <TableHead className="px-2 py-2.5 text-xs whitespace-normal leading-tight">
                      Last Active
                    </TableHead>
                    <TableHead className="pl-1.5 pr-3 py-2.5 text-xs text-right whitespace-nowrap">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="dark:divide-slate-800">
                  {paginatedStaff.map((user) => (
                    <TableRow
                      key={user.id}
                      id={`staff-row-${user.id}`}
                      className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 dark:border-slate-800"
                    >
                      <TableCell className="pl-3 pr-2 py-3 whitespace-normal min-w-0">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar className="h-8 w-8 border border-slate-200 dark:border-slate-700 shrink-0">
                            <AvatarImage src={user.profileImage} alt={user.name} />
                            <AvatarFallback className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                              {user.name ? user.name.slice(0, 2).toUpperCase() : 'U'}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                                      {user.name}
                                    </p>
                                  }
                                />
                                <TooltipContent side="top" className="text-xs">
                                  {user.name}
                                </TooltipContent>
                              </Tooltip>
                              {renderVerifiedIndicator(user)}
                            </div>
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                                    {user.email}
                                  </p>
                                }
                              />
                              <TooltipContent side="top" className="text-xs break-all">
                                {user.email}
                              </TooltipContent>
                            </Tooltip>
                            {user.department && (
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                                      Dept: {user.department}
                                    </p>
                                  }
                                />
                                <TooltipContent side="top" className="text-xs">
                                  Dept: {user.department}
                                </TooltipContent>
                              </Tooltip>
                            )}
                          </div>
                        </div>
                      </TableCell>

                      <TableCell className="px-2 py-3 whitespace-normal min-w-0">
                        <div className="flex flex-col gap-1 items-start min-w-0 max-w-full">
                          {getRoleBadge(user.role)}
                          {getTwoFactorBadge(user.twoFactorEnabled)}
                        </div>
                      </TableCell>

                      <TableCell className="px-2 py-3 whitespace-normal min-w-0">
                        {getPresenceBadge(user.presenceStatus)}
                      </TableCell>

                      <TableCell className="px-2 py-3 whitespace-normal min-w-0">
                        {renderDevicesButton(user)}
                      </TableCell>

                      <TableCell className="px-2 py-3 whitespace-normal min-w-0">
                        <div className="text-xs min-w-0">
                          {user.lastIpAddress ? (
                            <div className="font-mono text-[11px] text-slate-700 dark:text-slate-300 bg-slate-100/70 dark:bg-slate-800 px-2 py-0.5 rounded-sm inline-block border border-slate-200 dark:border-slate-700 max-w-full truncate">
                              {user.lastIpAddress}
                            </div>
                          ) : (
                            <span className="text-slate-400 dark:text-slate-500">No IP logged</span>
                          )}
                          {user.lastKnownDevice && (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                                    {user.lastKnownDevice}
                                  </p>
                                }
                              />
                              <TooltipContent side="top" className="text-xs">
                                {user.lastKnownDevice}
                              </TooltipContent>
                            </Tooltip>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="px-2 py-3 whitespace-normal min-w-0">
                        {renderLastActiveBlock(user.lastActiveAt)}
                      </TableCell>

                      <TableCell className="pl-1.5 pr-3 py-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end">
                          {renderActivityButton(user)}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}

        {!loading && filteredStaff.length > 0 && (
          <Pagination
            currentPage={staffPage}
            totalItems={filteredStaff.length}
            pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
            onPageChange={(p) => setStaffPage(clampPage(p, filteredStaff.length, DEFAULT_DASHBOARD_PAGE_SIZE))}
            itemLabel="staff member"
            itemsLabel="staff members"
            hideNavigationOnSinglePage
            className="rounded-none border-x-0 border-b-0 border-t border-slate-100 dark:border-slate-800"
          />
        )}
      </CardContent>
    </Card>
  );
}

