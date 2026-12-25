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
import { ErrorState } from '@/components/common/ErrorState';
import type { LoadErrorState } from '@/lib/loadError';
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
  hasLoaded?: boolean;
  error?: LoadErrorState | null;
  onRetry?: () => void;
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
  hasLoaded = true,
  error = null,
  onRetry,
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
          <Badge className="bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30 text-[11px] font-semibold max-w-full truncate">
            Super Admin
          </Badge>
        );
      case 'ADMIN':
        return (
          <Badge className="bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30 text-[11px] font-semibold max-w-full truncate">
            Admin
          </Badge>
        );
      case 'MANAGER':
        return (
          <Badge className="bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30 text-[11px] font-semibold max-w-full truncate">
            Manager
          </Badge>
        );
      case 'HEAD_TECHNICIAN':
        return (
          <Badge className="bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30 text-[11px] font-semibold max-w-full truncate">
            Head Tech
          </Badge>
        );
      case 'LEAD_TECHNICIAN':
        return (
          <Badge className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 text-[11px] font-semibold max-w-full truncate">
            Lead Tech
          </Badge>
        );
      case 'TECHNICIAN':
        return (
          <Badge className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 text-[11px] font-semibold max-w-full truncate">
            Technician
          </Badge>
        );
      case 'TECHNICAL_ASSISTANT':
        return (
          <Badge className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 text-[11px] font-semibold max-w-full truncate">
            Tech Asst
          </Badge>
        );
      case 'RECEPTIONIST':
        return (
          <Badge className="bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30 text-[11px] font-semibold max-w-full truncate">
            Receptionist
          </Badge>
        );
      case 'INVENTORY_MANAGER':
        return (
          <Badge className="bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30 text-[11px] font-semibold max-w-full truncate">
            Inventory Mgr
          </Badge>
        );
      case 'ACCOUNTANT':
        return (
          <Badge className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 text-[11px] font-semibold max-w-full truncate">
            Accountant
          </Badge>
        );
      default:
        return (
          <Badge variant="outline" className="text-[11px] font-semibold text-[var(--ink-2)] border-[var(--line)] max-w-full truncate">
            {formatRoleFallback(role)}
          </Badge>
        );
    }
  };

  const getTwoFactorBadge = (enabled?: boolean) =>
    enabled ? (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--ok)] bg-[var(--ok-soft)] px-1.5 py-0.5 rounded-sm border border-[var(--ok)]/30 whitespace-nowrap">
        <ShieldCheck className="w-3 h-3 shrink-0" />
        <span>2FA Active</span>
      </span>
    ) : (
      <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--warn)] bg-[var(--warn-soft)] px-1.5 py-0.5 rounded-sm border border-[var(--warn)]/30 whitespace-nowrap">
        <ShieldAlert className="w-3 h-3 shrink-0" />
        <span>2FA Inactive</span>
      </span>
    );

  const getPresenceBadge = (presence: 'ONLINE' | 'IDLE' | 'OFFLINE') => {
    switch (presence) {
      case 'ONLINE':
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--ok)]/30 whitespace-nowrap shrink-0">
            <span className="h-2 w-2 rounded-full bg-[var(--ok)] motion-safe:animate-pulse motion-reduce:animate-none shrink-0" />
            <span>Online Now</span>
          </span>
        );
      case 'IDLE':
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--warn)]/30 whitespace-nowrap shrink-0">
            <span className="h-2 w-2 rounded-full bg-[var(--warn)] shrink-0" />
            <span>Idle (&lt;15m)</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)] whitespace-nowrap shrink-0">
            <span className="h-2 w-2 rounded-full bg-[var(--ink-3)] shrink-0" />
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
          'inline-flex flex-wrap items-center gap-1 text-[11px] font-medium text-[var(--info)] hover:text-[var(--info)] bg-[var(--info-soft)] hover:bg-[var(--info-soft)] px-2 py-1 rounded-md border border-[var(--info)]/30 transition-colors cursor-pointer max-w-full text-left',
          fullWidth && 'justify-center'
        )}
      >
        <Laptop className="w-3.5 h-3.5 shrink-0" />
        <span className="tabular-nums whitespace-nowrap">{user.activeDevicesCount} Approved</span>
        {blockedCount > 0 && (
          <span className="text-[10px] bg-[var(--bad-soft)] text-[var(--bad)] px-1 py-0.2 rounded-sm font-bold tabular-nums whitespace-nowrap">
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
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--ok)] shrink-0" />
              ) : (
                <AlertCircle className="w-3.5 h-3.5 text-[var(--bad)] shrink-0" />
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
      return <span className="text-xs text-[var(--ink-3)]">Never active</span>;
    }
    const dateObj = new Date(lastActiveAt);
    const relativeLabel = formatDistanceToNow(dateObj, { addSuffix: true });
    const formattedLabel = format(dateObj, 'MMM d, h:mm a');
    const fullLabel = format(dateObj, 'PPpp');

    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <div className={cn('text-xs text-[var(--ink-2)] min-w-0', alignRight && 'text-right')}>
              <p className="font-medium text-[var(--ink)] truncate">{relativeLabel}</p>
              <p className="text-[10px] text-[var(--ink-3)] tabular-nums truncate">{formattedLabel}</p>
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
        'text-xs bg-[var(--surface)] border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--raised)] hover:text-[var(--info)] cursor-pointer shrink-0',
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
      className="mts-surface-card border-[var(--line)] shadow-xs bg-[var(--surface)] w-full min-w-0 overflow-hidden"
    >
      <CardHeader className="p-4 sm:p-5 border-b border-[var(--line)] pb-4 min-w-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 min-w-0">
          <div className="min-w-0 flex-1">
            <CardTitle className="text-base sm:text-lg font-semibold text-[var(--ink)] flex items-center gap-2 min-w-0">
              <Users className="w-5 h-5 text-[var(--info)] shrink-0" />
              <span className="break-words">Staff Accounts &amp; Live Presence Surveillance</span>
            </CardTitle>
            <CardDescription className="text-[var(--ink-2)] text-xs mt-0.5 leading-relaxed break-words">
              Live heartbeat telemetry tracking staff online activity, authenticated sessions, and hardware associations.
            </CardDescription>
          </div>

          <div className="flex items-center shrink-0 max-w-full">
            <div className="text-xs text-[var(--ink-2)] bg-[var(--raised)] px-3 py-1.5 rounded-md border border-[var(--line)] flex flex-wrap items-center gap-x-2 gap-y-1 max-w-full">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="font-medium text-[var(--ink-2)]">Online:</span>
                <span className="font-semibold text-[var(--ok)] tabular-nums">{!hasLoaded && error ? '—' : onlineCount}</span>
              </span>
              <span className="text-[var(--ink-3)]" aria-hidden="true">|</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="font-medium text-[var(--ink-2)]">Idle:</span>
                <span className="font-semibold text-[var(--warn)] tabular-nums">{!hasLoaded && error ? '—' : idleCount}</span>
              </span>
              <span className="text-[var(--ink-3)]" aria-hidden="true">|</span>
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span className="font-medium text-[var(--ink-2)]">Total:</span>
                <span className="font-semibold text-[var(--ink)] tabular-nums">{!hasLoaded && error ? '—' : staff.length}</span>
              </span>
            </div>
          </div>
        </div>

        {/* Responsive Search & Filter Toolbar */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-3 min-w-0">
          <div className="relative md:col-span-5 min-w-0">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[var(--ink-3)] shrink-0 pointer-events-none" />
            <Input
              id="staff-search-input"
              placeholder="Search by name, email, IP, or dept..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 text-sm h-9 w-full min-w-0 bg-[var(--raised)]"
            />
          </div>

          <div
            role="group"
            aria-label="Filter staff by presence status"
            className="md:col-span-4 grid grid-cols-4 items-center gap-1 bg-[var(--raised)] p-1 rounded-lg min-w-0"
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
                    ? 'bg-[var(--surface)] text-[var(--ink)] shadow-xs'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                )}
              >
                {status === 'ALL' ? 'All' : status.charAt(0) + status.slice(1).toLowerCase()}
              </button>
            ))}
          </div>

          <div className="md:col-span-3 flex items-center gap-2 min-w-0">
            <Filter className="w-4 h-4 text-[var(--ink-3)] shrink-0" />
            <select
              id="staff-role-select"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              aria-label="Filter staff by assigned role"
              className="w-full min-w-0 text-xs h-9 bg-[var(--raised)] border border-[var(--line)] rounded-md px-2.5 text-[var(--ink-2)] focus:outline-none focus:ring-1 focus:ring-[var(--brand)]/30"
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
        ) : !hasLoaded && error ? (
          <div className="p-4 sm:p-6">
            <ErrorState
              compact
              title="Couldn't load staff surveillance"
              message={error.message}
              onRetry={error.forbidden ? undefined : onRetry}
            />
          </div>
        ) : filteredStaff.length === 0 ? (
          <div className="space-y-4">
            {error && (
              <div className="px-4 pt-4">
                <ErrorState
                  inline
                  title="Couldn't refresh staff surveillance"
                  message={error.message}
                  onRetry={error.forbidden ? undefined : onRetry}
                />
              </div>
            )}
            <div className="text-center py-12 px-4 text-[var(--ink-2)]">
              <p className="text-sm font-medium text-[var(--ink-2)]">
                No staff members match the selected filters.
              </p>
              <p className="text-xs text-[var(--ink-3)] mt-1">
                Try adjusting your search query, presence filter, or role selection.
              </p>
              {hasActiveFilters && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleResetFilters}
                  className="mt-3 h-8 px-3 text-xs"
                >
                  Reset Filters
                </Button>
              )}
            </div>
          </div>
        ) : (
          <>
            {error && (
              <div className="p-3 sm:p-4 border-b border-[var(--line)]">
                <ErrorState
                  inline
                  title="Couldn't refresh staff surveillance"
                  message={error.message}
                  onRetry={error.forbidden ? undefined : onRetry}
                />
              </div>
            )}
            {/* 1. MOBILE (< 768px): Stacked Full-Width Staff Cards */}
            <div className="md:hidden p-3 space-y-3 min-w-0" data-testid="active-staff-mobile-cards">
              {paginatedStaff.map((user) => (
                <article
                  key={`mobile-${user.id}`}
                  id={`staff-card-${user.id}`}
                  className="rounded-xl border border-[var(--line)] bg-[var(--raised)] p-3.5 space-y-3 min-w-0"
                >
                  <div className="flex items-start justify-between gap-2.5 min-w-0">
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <Avatar className="h-10 w-10 border border-[var(--line)] shrink-0">
                        <AvatarImage src={user.profileImage} alt={user.name} />
                        <AvatarFallback className="bg-[var(--raised)] text-[var(--ink-2)] text-xs font-semibold">
                          {user.name ? user.name.slice(0, 2).toUpperCase() : 'U'}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-sm font-semibold text-[var(--ink)] break-words leading-snug">
                            {user.name}
                          </p>
                          {renderVerifiedIndicator(user)}
                        </div>
                        <p className="text-xs text-[var(--ink-2)] break-all mt-0.5 leading-snug">
                          {user.email}
                        </p>
                        {user.department && (
                          <p className="text-[11px] text-[var(--ink-3)] break-words mt-0.5">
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

                  <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2 pt-2.5 border-t border-[var(--line)] text-xs min-w-0">
                    <div className="min-w-0 space-y-1">
                      {user.lastIpAddress ? (
                        <span className="font-mono text-[11px] text-[var(--ink-2)] bg-[var(--surface)] px-2 py-0.5 rounded-sm inline-block border border-[var(--line)] max-w-full truncate">
                          {user.lastIpAddress}
                        </span>
                      ) : (
                        <span className="text-[var(--ink-3)] block">No IP logged</span>
                      )}
                      {user.lastKnownDevice && (
                        <p className="text-[11px] text-[var(--ink-2)] break-words leading-snug">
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
              className={cn(tabletVisibility, 'divide-y divide-[var(--line)]')}
              data-testid="active-staff-tablet-rows"
            >
              {paginatedStaff.map((user) => (
                <div
                  key={`tablet-${user.id}`}
                  id={`staff-tablet-row-${user.id}`}
                  className="p-3.5 sm:p-4 hover:bg-[var(--raised)] transition-colors space-y-2.5 min-w-0"
                >
                  <div className="flex items-start justify-between gap-3 min-w-0">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Avatar className="h-9 w-9 border border-[var(--line)] shrink-0">
                        <AvatarImage src={user.profileImage} alt={user.name} />
                        <AvatarFallback className="bg-[var(--raised)] text-[var(--ink-2)] text-xs font-semibold">
                          {user.name ? user.name.slice(0, 2).toUpperCase() : 'U'}
                        </AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <p className="text-sm font-semibold text-[var(--ink)] truncate">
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
                              <p className="text-xs text-[var(--ink-2)] truncate">
                                {user.email}
                              </p>
                            }
                          />
                          <TooltipContent side="top" className="text-xs break-all">
                            {user.email}
                          </TooltipContent>
                        </Tooltip>
                        {user.department && (
                          <p className="text-[11px] text-[var(--ink-3)] truncate">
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

                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 pt-2 border-t border-[var(--line)] text-xs min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      {getRoleBadge(user.role)}
                      {getTwoFactorBadge(user.twoFactorEnabled)}
                      {renderDevicesButton(user)}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        {user.lastIpAddress ? (
                          <span className="font-mono text-[11px] text-[var(--ink-2)] bg-[var(--raised)] px-2 py-0.5 rounded-sm border border-[var(--line)]">
                            {user.lastIpAddress}
                          </span>
                        ) : (
                          <span className="text-[var(--ink-3)]">No IP</span>
                        )}
                        {user.lastKnownDevice && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <span className="text-[11px] text-[var(--ink-2)] truncate max-w-[160px]">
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
                <TableHeader className="bg-[var(--raised)]">
                  <TableRow className="">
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
                <TableBody className="">
                  {paginatedStaff.map((user) => (
                    <TableRow
                      key={user.id}
                      id={`staff-row-${user.id}`}
                      className="hover:bg-[var(--raised)]"
                    >
                      <TableCell className="pl-3 pr-2 py-3 whitespace-normal min-w-0">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Avatar className="h-8 w-8 border border-[var(--line)] shrink-0">
                            <AvatarImage src={user.profileImage} alt={user.name} />
                            <AvatarFallback className="bg-[var(--raised)] text-[var(--ink-2)] text-xs font-semibold">
                              {user.name ? user.name.slice(0, 2).toUpperCase() : 'U'}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <p className="text-sm font-semibold text-[var(--ink)] truncate">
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
                                  <p className="text-xs text-[var(--ink-2)] truncate">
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
                                    <p className="text-[11px] text-[var(--ink-3)] truncate">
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
                            <div className="font-mono text-[11px] text-[var(--ink-2)] bg-[var(--raised)] px-2 py-0.5 rounded-sm inline-block border border-[var(--line)] max-w-full truncate">
                              {user.lastIpAddress}
                            </div>
                          ) : (
                            <span className="text-[var(--ink-3)]">No IP logged</span>
                          )}
                          {user.lastKnownDevice && (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <p className="text-[11px] text-[var(--ink-2)] mt-1 truncate">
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
            className="rounded-none border-x-0 border-b-0 border-t border-[var(--line)]"
          />
        )}
      </CardContent>
    </Card>
  );
}

