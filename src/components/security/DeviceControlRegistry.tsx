import React, { useState, useEffect } from 'react';
import { 
  Laptop, 
  Smartphone, 
  Tablet, 
  Monitor, 
  ShieldCheck, 
  ShieldAlert, 
  Search, 
  Trash2, 
  Ban, 
  CheckCircle2, 
  HardDrive, 
  Clock, 
  Info, 
  KeyRound, 
  RefreshCw,
  SlidersHorizontal,
  User,
  AlertTriangle,
  Globe,
  Radio
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { formatDistanceToNow, format } from 'date-fns';
import { toast } from 'sonner';
import { api } from '@/services/api';
import Pagination from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, clampPage, paginateArray } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { SecurityModuleTableSkeleton } from '@/components/common/SkeletonLoaders';
import { cn } from '@/lib/utils';
import { Tooltip } from '@/components/ui/tooltip';

interface DeviceItem {
  id: string;
  userId: string;
  deviceIdentifier: string;
  deviceName?: string;
  deviceType?: 'SMARTPHONE' | 'TABLET' | 'LAPTOP' | 'DESKTOP' | string;
  browser?: string;
  os?: string;
  ipAddress?: string;
  userAgent?: string;
  status: 'APPROVED' | 'PENDING' | 'REVOKED' | 'BLOCKED' | string;
  approvedBy?: string;
  approvedAt?: string;
  revokedAt?: string;
  lastUsedAt?: string;
  createdAt: string;
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    profileImage?: string;
    department?: string;
  };
}

interface DeviceControlRegistryProps {
  devices: DeviceItem[];
  loading: boolean;
  onRefresh: () => void;
  selectedUserIdFilter?: string | null;
  onClearUserFilter?: () => void;
}

export default function DeviceControlRegistry({
  devices,
  loading,
  onRefresh,
  selectedUserIdFilter,
  onClearUserFilter,
}: DeviceControlRegistryProps) {
  const { isCollapsed } = useDashboardSidebar();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'APPROVED' | 'PENDING' | 'REVOKED'>('ALL');
  const [devicesPage, setDevicesPage] = useState(1);
  const [inspectDevice, setInspectDevice] = useState<DeviceItem | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [confirmBlockDevice, setConfirmBlockDevice] = useState<DeviceItem | null>(null);
  const [confirmDeleteDevice, setConfirmDeleteDevice] = useState<DeviceItem | null>(null);

  const getDeviceIcon = (deviceType?: string, os?: string) => {
    const type = deviceType?.toUpperCase();
    if (type === 'SMARTPHONE') return <Smartphone className="w-4 h-4 text-sky-600" />;
    if (type === 'TABLET') return <Tablet className="w-4 h-4 text-amber-600" />;
    if (type === 'LAPTOP' || os?.includes('macOS') || os?.includes('Windows')) return <Laptop className="w-4 h-4 text-indigo-600" />;
    return <Monitor className="w-4 h-4 text-slate-700" />;
  };

  const filteredDevices = devices.filter((d) => {
    if (selectedUserIdFilter && d.userId !== selectedUserIdFilter) {
      return false;
    }

    const matchesStatus = 
      statusFilter === 'ALL' || 
      (statusFilter === 'APPROVED' && d.status === 'APPROVED') ||
      (statusFilter === 'PENDING' && d.status === 'PENDING') ||
      (statusFilter === 'REVOKED' && (d.status === 'REVOKED' || d.status === 'BLOCKED'));

    const q = searchTerm.toLowerCase();
    const matchesSearch = 
      (d.deviceName && d.deviceName.toLowerCase().includes(q)) ||
      (d.deviceIdentifier && d.deviceIdentifier.toLowerCase().includes(q)) ||
      (d.browser && d.browser.toLowerCase().includes(q)) ||
      (d.os && d.os.toLowerCase().includes(q)) ||
      (d.ipAddress && d.ipAddress.includes(q)) ||
      (d.user?.name && d.user.name.toLowerCase().includes(q)) ||
      (d.user?.email && d.user.email.toLowerCase().includes(q));

    return matchesStatus && matchesSearch;
  });

  useEffect(() => {
    setDevicesPage(1);
  }, [searchTerm, statusFilter, selectedUserIdFilter]);

  useEffect(() => {
    setDevicesPage((prev) => clampPage(prev, filteredDevices.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [filteredDevices.length]);

  const paginatedDevices = paginateArray(filteredDevices, devicesPage, DEFAULT_DASHBOARD_PAGE_SIZE).data;

  const handleRevokeDevice = async (device: DeviceItem) => {
    setActionLoadingId(device.id);
    try {
      const res = await api.post(`/security/devices/${device.id}/revoke`, {
        reason: 'Manually blocked via Security & Device Control Registry'
      });
      toast.success(res.message || 'Device access has been revoked and blocked.');
      setConfirmBlockDevice(null);
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Failed to revoke device access');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleApproveDevice = async (device: DeviceItem) => {
    setActionLoadingId(device.id);
    try {
      const res = await api.post(`/security/devices/${device.id}/approve`, {});
      toast.success(res.message || 'Device has been authorized and unblocked.');
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Failed to authorize device');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDeleteDevice = async (device: DeviceItem) => {
    setActionLoadingId(device.id);
    try {
      await api.delete(`/security/devices/${device.id}`);
      toast.success('Device record removed successfully.');
      setConfirmDeleteDevice(null);
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Failed to remove device record');
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <Card id="device-control-registry-card" className="border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900">
      <CardHeader className="p-5 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <CardTitle className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Laptop className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Hardware &amp; Device Control Registry</span>
            </CardTitle>
            <CardDescription className="text-slate-500 dark:text-slate-400 text-xs mt-0.5">
              Enforce backend device authorization, inspect hardware telemetry, and revoke compromised workstations.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {selectedUserIdFilter && (
              <Badge variant="outline" className="bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800 text-xs gap-1.5 py-1">
                <span>Filtered by Staff Member</span>
                <button
                  id="clear-user-device-filter-btn"
                  onClick={onClearUserFilter}
                  aria-label="Clear user filter"
                  className="font-bold hover:text-blue-900 dark:hover:text-blue-100 cursor-pointer"
                >
                  ✕
                </button>
              </Badge>
            )}
            <Button
              id="refresh-devices-btn"
              variant="outline"
              size="sm"
              onClick={onRefresh}
              className="h-8 text-xs bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1 shrink-0" /> Refresh
            </Button>
          </div>
        </div>

        {/* Filter controls */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-3 min-w-0">
          <div className="relative md:col-span-6 min-w-0">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400 shrink-0 pointer-events-none" />
            <Input
              id="device-search-input"
              placeholder="Search by device name, OS, browser, IP, fingerprint, or staff..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 text-sm h-9 w-full min-w-0 bg-slate-50/50 dark:bg-slate-800/80 dark:border-slate-700 dark:text-slate-100"
            />
          </div>

          <div className="md:col-span-6 grid grid-cols-4 items-center gap-1 bg-slate-100/70 dark:bg-slate-800 p-1 rounded-lg min-w-0">
            {(['ALL', 'PENDING', 'APPROVED', 'REVOKED'] as const).map((status) => (
              <button
                key={status}
                type="button"
                id={`filter-device-${status.toLowerCase()}`}
                onClick={() => setStatusFilter(status)}
                className={cn(
                  'py-1 px-1.5 text-xs font-medium rounded-md transition-all cursor-pointer truncate min-w-0 text-center',
                  statusFilter === status
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                )}
              >
                {status === 'ALL' ? 'All' : status === 'PENDING' ? 'Pending' : status === 'APPROVED' ? 'Authorized' : 'Blocked'}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0 min-w-0">
        {loading ? (
          <SecurityModuleTableSkeleton rows={6} columns={7} isCollapsed={isCollapsed} />
        ) : filteredDevices.length === 0 ? (
          <div className="text-center py-10 px-4 text-slate-500 dark:text-slate-400">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No registered devices match your criteria.</p>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">When staff log in from browsers, their workstations are registered here.</p>
          </div>
        ) : (
          <>
            {/* Mobile & Tablet Cards */}
            <div className={cn(isCollapsed ? 'lg:hidden' : 'xl:hidden', 'p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0')}>
              {paginatedDevices.map((device) => {
                const isBlocked = device.status === 'REVOKED' || device.status === 'BLOCKED';
                return (
                  <div
                    key={`card-${device.id}`}
                    className={cn(
                      'rounded-xl border p-3.5 space-y-3 min-w-0',
                      isBlocked
                        ? 'border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20'
                        : 'border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        <div className={cn('p-2 rounded-lg shrink-0', isBlocked ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300')}>
                          {getDeviceIcon(device.deviceType, device.os)}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {device.deviceName || 'Workstation Terminal'}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                            ID: {device.deviceIdentifier ? `${device.deviceIdentifier.slice(0, 12)}...` : 'Unknown'}
                          </p>
                        </div>
                      </div>
                      {device.status === 'PENDING' ? (
                        <Badge className="bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 gap-1 text-[10px] shrink-0">
                          <Clock className="w-3 h-3 shrink-0" /> Pending
                        </Badge>
                      ) : isBlocked ? (
                        <Badge className="bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800 gap-1 text-[10px] shrink-0">
                          <ShieldAlert className="w-3 h-3 shrink-0" /> Blocked
                        </Badge>
                      ) : (
                        <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 gap-1 text-[10px] shrink-0">
                          <ShieldCheck className="w-3 h-3 shrink-0" /> Authorized
                        </Badge>
                      )}
                    </div>

                    {device.user && (
                      <div className="flex items-center gap-2 min-w-0 text-xs">
                        <Avatar className="h-6 w-6 border border-slate-200 dark:border-slate-700 shrink-0">
                          <AvatarImage src={device.user.profileImage} alt={device.user.name} />
                          <AvatarFallback className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-semibold">
                            {device.user.name ? device.user.name.slice(0, 2).toUpperCase() : 'U'}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <p className="font-semibold text-slate-800 dark:text-slate-200 truncate">{device.user.name}</p>
                          <p className="text-[11px] text-slate-400 break-all">{device.user.email}</p>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px]">
                      <div className="space-y-0.5 min-w-0">
                        <p className="text-slate-700 dark:text-slate-300 font-medium">{device.os || 'Unknown OS'} · {device.browser || 'Browser'}</p>
                        <p className="font-mono text-slate-500 dark:text-slate-400">{device.ipAddress || 'No IP'}</p>
                      </div>
                      <div className="text-right text-slate-500 dark:text-slate-400">
                        {device.lastUsedAt ? formatDistanceToNow(new Date(device.lastUsedAt), { addSuffix: true }) : 'Never active'}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-1.5 pt-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setInspectDevice(device)}
                        className="h-8 text-xs px-2.5 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
                      >
                        <Info className="w-3.5 h-3.5 mr-1 shrink-0" />
                        Inspect
                      </Button>
                      {isBlocked || device.status === 'PENDING' ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleApproveDevice(device)}
                          disabled={actionLoadingId === device.id}
                          className="h-8 text-xs px-2.5 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1 shrink-0" />
                          {device.status === 'PENDING' ? 'Approve' : 'Unblock'}
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setConfirmBlockDevice(device)}
                          disabled={actionLoadingId === device.id}
                          className="h-8 text-xs px-2.5 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800"
                        >
                          <Ban className="w-3.5 h-3.5 mr-1 shrink-0" />
                          Block
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmDeleteDevice(device)}
                        aria-label="Delete Record"
                        className="h-8 w-8 p-0 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className={cn('hidden', isCollapsed ? 'lg:block' : 'xl:block', 'mts-table-scroll')}>
              <Table id="device-registry-table" className={cn('w-full table-fixed min-w-0', isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0')}>
                <colgroup>
                  <col className="w-[18%]" />
                  <col className="w-[17%]" />
                  <col className="w-[13%]" />
                  <col className="w-[13%]" />
                  <col className="w-[12%]" />
                  <col className="w-[12%]" />
                  <col className="w-[15%]" />
                </colgroup>
                <TableHeader className="bg-slate-50/80 dark:bg-slate-800/80">
                  <TableRow className="dark:border-slate-800">
                    <TableHead className="whitespace-normal leading-tight text-xs pl-3">Device / Hardware</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">Associated Staff</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">OS &amp; Browser</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">IP &amp; Type</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">Access Status</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">Last Connection</TableHead>
                    <TableHead className="text-right whitespace-normal leading-tight text-xs pr-3">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="dark:divide-slate-800">
                  {paginatedDevices.map((device) => {
                    const isBlocked = device.status === 'REVOKED' || device.status === 'BLOCKED';
                    return (
                      <TableRow key={device.id} id={`device-row-${device.id}`} className={isBlocked ? 'bg-rose-50/30 dark:bg-rose-950/20 hover:bg-rose-50/50 dark:hover:bg-rose-950/30 dark:border-slate-800' : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/40 dark:border-slate-800'}>
                        <TableCell className="pl-3 whitespace-normal min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className={`p-1.5 rounded-lg shrink-0 ${isBlocked ? 'bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300' : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'}`}>
                              {getDeviceIcon(device.deviceType, device.os)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <Tooltip content={device.deviceName || 'Workstation Terminal'} side="top" maxWidth={260}>
                                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {device.deviceName || 'Workstation Terminal'}
                                </p>
                              </Tooltip>
                              <Tooltip content={device.deviceIdentifier || 'Unknown'} side="bottom" maxWidth={300}>
                                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                                  ID: {device.deviceIdentifier ? `${device.deviceIdentifier.slice(0, 10)}...` : 'Unknown'}
                                </p>
                              </Tooltip>
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="whitespace-normal min-w-0">
                          {device.user ? (
                            <div className="flex items-center gap-2 min-w-0">
                              <Avatar className="h-7 w-7 border border-slate-200 dark:border-slate-700 shrink-0">
                                <AvatarImage src={device.user.profileImage} alt={device.user.name} />
                                <AvatarFallback className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[10px] font-semibold">
                                  {device.user.name ? device.user.name.slice(0, 2).toUpperCase() : 'U'}
                                </AvatarFallback>
                              </Avatar>
                              <div className="min-w-0 flex-1">
                                <Tooltip content={device.user.name} side="top" maxWidth={260}>
                                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200 truncate">{device.user.name}</p>
                                </Tooltip>
                                <Tooltip content={device.user.email} side="bottom" maxWidth={280}>
                                  <p className="text-[11px] text-slate-400 truncate">{device.user.email}</p>
                                </Tooltip>
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Unassigned User</span>
                          )}
                        </TableCell>

                        <TableCell className="whitespace-normal min-w-0">
                          <div className="text-xs min-w-0">
                            <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{device.os || 'Unknown OS'}</p>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{device.browser || 'Unknown Browser'}</p>
                          </div>
                        </TableCell>

                        <TableCell className="whitespace-normal min-w-0">
                          <div className="text-xs min-w-0">
                            {device.ipAddress ? (
                              <span className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded-sm border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 inline-block max-w-full truncate">
                                {device.ipAddress}
                              </span>
                            ) : (
                              <span className="text-slate-400">No IP</span>
                            )}
                            <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                              Type: {device.deviceType || 'DESKTOP'}
                            </p>
                          </div>
                        </TableCell>

                        <TableCell className="whitespace-normal min-w-0">
                          {device.status === 'PENDING' ? (
                            <Badge className="bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 gap-1 text-[10px] max-w-full truncate">
                              <Clock className="w-3 h-3 shrink-0" /> Pending
                            </Badge>
                          ) : isBlocked ? (
                            <Badge className="bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800 gap-1 text-[10px] max-w-full truncate">
                              <ShieldAlert className="w-3 h-3 shrink-0" /> Blocked
                            </Badge>
                          ) : (
                            <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 gap-1 text-[10px] max-w-full truncate">
                              <ShieldCheck className="w-3 h-3 shrink-0" /> Authorized
                            </Badge>
                          )}
                        </TableCell>

                        <TableCell className="whitespace-normal min-w-0">
                          <div className="text-xs text-slate-600 dark:text-slate-400 min-w-0">
                            {device.lastUsedAt ? (
                              <div>
                                <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                  {formatDistanceToNow(new Date(device.lastUsedAt), { addSuffix: true })}
                                </p>
                                <p className="text-[10px] text-slate-400 tabular-nums truncate">
                                  {format(new Date(device.lastUsedAt), 'MMM d, h:mm a')}
                                </p>
                              </div>
                            ) : (
                              <span className="text-slate-400">Never active</span>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="text-right whitespace-nowrap pr-3">
                          <div className="flex items-center justify-end gap-1">
                            <Tooltip content="Inspect Hardware Telemetry" side="top">
                              <Button
                                id={`inspect-device-btn-${device.id}`}
                                variant="ghost"
                                size="sm"
                                onClick={() => setInspectDevice(device)}
                                aria-label="Inspect Hardware Telemetry"
                                className="h-7 w-7 p-0 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                              >
                                <Info className="w-3.5 h-3.5 shrink-0" />
                              </Button>
                            </Tooltip>

                            {isBlocked || device.status === 'PENDING' ? (
                              <Button
                                id={`unblock-device-btn-${device.id}`}
                                size="sm"
                                variant="outline"
                                onClick={() => handleApproveDevice(device)}
                                disabled={actionLoadingId === device.id}
                                className="h-7 text-[11px] px-2 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100"
                              >
                                <CheckCircle2 className="w-3 h-3 mr-1 shrink-0" />
                                {device.status === 'PENDING' ? 'Approve' : 'Unblock'}
                              </Button>
                            ) : (
                              <Button
                                id={`block-device-btn-${device.id}`}
                                size="sm"
                                variant="outline"
                                onClick={() => setConfirmBlockDevice(device)}
                                disabled={actionLoadingId === device.id}
                                className="h-7 text-[11px] px-2 bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800 hover:bg-rose-100"
                              >
                                <Ban className="w-3 h-3 mr-1 shrink-0" />
                                Block
                              </Button>
                            )}

                            <Tooltip content="Delete Record" side="top">
                              <Button
                                id={`delete-device-btn-${device.id}`}
                                variant="ghost"
                                size="sm"
                                onClick={() => setConfirmDeleteDevice(device)}
                                aria-label="Delete Record"
                                className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              </Button>
                            </Tooltip>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </>
        )}

        {!loading && filteredDevices.length > 0 && (
          <Pagination
            currentPage={devicesPage}
            totalItems={filteredDevices.length}
            pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
            onPageChange={(p) => setDevicesPage(clampPage(p, filteredDevices.length, DEFAULT_DASHBOARD_PAGE_SIZE))}
            itemLabel="device"
            itemsLabel="devices"
            hideNavigationOnSinglePage
            className="rounded-none border-x-0 border-b-0 border-t border-slate-100 dark:border-slate-800"
          />
        )}
      </CardContent>

      {/* Inspect Device Dialog */}
      <Dialog open={!!inspectDevice} onOpenChange={(open) => !open && setInspectDevice(null)}>
        <DialogContent className="max-w-[calc(100vw-1.5rem)] sm:max-w-lg max-h-[85vh] overflow-y-auto bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900 dark:text-white">
              <Laptop className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>Hardware Telemetry &amp; Device Identity</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              Cryptographic hardware identifier and connection profile stored for security enforcement.
            </DialogDescription>
          </DialogHeader>

          {inspectDevice && (
            <div className="space-y-4 py-2 text-xs min-w-0">
              <div className="bg-slate-50 dark:bg-slate-800/70 p-3.5 rounded-lg border border-slate-200 dark:border-slate-700 space-y-2">
                <div className="flex justify-between items-center gap-2 pb-2 border-b border-slate-200 dark:border-slate-700">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Hardware Profile:</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 text-right break-words">{inspectDevice.deviceName || 'Workstation'}</span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Operating System:</span>
                  <span className="font-medium text-slate-800 dark:text-slate-200 text-right">{inspectDevice.os || 'Unknown'}</span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Browser Client:</span>
                  <span className="font-medium text-slate-800 dark:text-slate-200 text-right">{inspectDevice.browser || 'Unknown'}</span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">IP Address:</span>
                  <span className="font-mono bg-white dark:bg-slate-900 px-2 py-0.5 rounded-sm border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200">
                    {inspectDevice.ipAddress || 'Not Recorded'}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-slate-500 dark:text-slate-400 shrink-0">Authorization Status:</span>
                  <span className={`font-bold ${inspectDevice.status === 'APPROVED' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                    {inspectDevice.status}
                  </span>
                </div>
              </div>

              <div>
                <p className="font-medium text-slate-700 dark:text-slate-300 mb-1">Hardware Fingerprint Identifier:</p>
                <div className="bg-slate-900 dark:bg-slate-950 text-slate-100 p-2.5 rounded-md font-mono text-[11px] break-all select-all">
                  {inspectDevice.deviceIdentifier}
                </div>
              </div>

              {inspectDevice.userAgent && (
                <div>
                  <p className="font-medium text-slate-700 dark:text-slate-300 mb-1">Raw User-Agent String:</p>
                  <div className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 p-2 rounded-md font-mono text-[10px] break-all">
                    {inspectDevice.userAgent}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-500 dark:text-slate-400 text-[11px] pt-1">
                <div>First Registered: <span className="text-slate-800 dark:text-slate-200 font-medium">{format(new Date(inspectDevice.createdAt), 'PPpp')}</span></div>
                <div>Last Active: <span className="text-slate-800 dark:text-slate-200 font-medium">{inspectDevice.lastUsedAt ? format(new Date(inspectDevice.lastUsedAt), 'PPpp') : '—'}</span></div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setInspectDevice(null)} className="text-xs dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Block Dialog */}
      <Dialog open={!!confirmBlockDevice} onOpenChange={(open) => !open && setConfirmBlockDevice(null)}>
        <DialogContent className="max-w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[85vh] overflow-y-auto bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <Ban className="w-5 h-5 shrink-0" />
              <span>Revoke &amp; Block Device Access?</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-slate-400 mt-2">
              Blocking this device will immediately invalidate any active sessions originating from this hardware. Subsequent API requests carrying this device identifier will be denied by the security middleware.
            </DialogDescription>
          </DialogHeader>

          {confirmBlockDevice && (
            <div className="bg-rose-50 dark:bg-rose-950/40 p-3 rounded-lg border border-rose-200 dark:border-rose-900 text-xs space-y-1 text-rose-900 dark:text-rose-200 break-words">
              <p><strong>Device:</strong> {confirmBlockDevice.deviceName || confirmBlockDevice.deviceIdentifier}</p>
              <p className="break-all"><strong>Associated Staff:</strong> {confirmBlockDevice.user?.name} ({confirmBlockDevice.user?.email})</p>
              <p><strong>IP Address:</strong> {confirmBlockDevice.ipAddress || 'Unknown'}</p>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setConfirmBlockDevice(null)} className="text-xs dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => confirmBlockDevice && handleRevokeDevice(confirmBlockDevice)}
              disabled={!!actionLoadingId}
              className="text-xs bg-rose-600 hover:bg-rose-700 text-white"
            >
              Confirm Block
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Delete Dialog */}
      <Dialog open={!!confirmDeleteDevice} onOpenChange={(open) => !open && setConfirmDeleteDevice(null)}>
        <DialogContent className="max-w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[85vh] overflow-y-auto bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900 dark:text-white">
              <Trash2 className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
              <span>Remove Device Record?</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 dark:text-slate-400 mt-2">
              This will remove the device fingerprint from the registry. If the user logs in from this browser again, it will be re-registered as a new device.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setConfirmDeleteDevice(null)} className="text-xs dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200">
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => confirmDeleteDevice && handleDeleteDevice(confirmDeleteDevice)}
              disabled={!!actionLoadingId}
              className="text-xs"
            >
              Delete Record
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
