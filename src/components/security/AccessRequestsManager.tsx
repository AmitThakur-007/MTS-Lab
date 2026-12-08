import React, { useState, useEffect } from 'react';
import { 
  Users, 
  ShieldCheck, 
  X, 
  Check, 
  UserMinus, 
  Loader2, 
  Calendar, 
  CheckCircle,
  HelpCircle,
  Search,
  KeyRound,
  RotateCcw,
  Wrench,
  Smartphone,
  Laptop,
  Tablet,
  Monitor,
  Trash2,
  Ban,
  ShieldAlert,
  HardDrive,
  RefreshCw,
  Radio,
  Lock,
  UserCheck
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { format, formatDistanceToNow } from 'date-fns';
import { api } from '@/services/api';
import { toast } from 'sonner';
import { Tooltip } from '@/components/ui/tooltip';
import Pagination from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, clampPage, paginateArray } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { SecurityModuleTableSkeleton } from '@/components/common/SkeletonLoaders';
import { cn } from '@/lib/utils';

const ASSIGNABLE_ROLES = [
  { value: 'RECEPTIONIST', label: 'Receptionist (Front Desk)' },
  { value: 'TECHNICIAN', label: 'Technician (Repairs & Diagnostic)' },
  { value: 'LEAD_TECHNICIAN', label: 'Lead Technician' },
  { value: 'MANAGER', label: 'Manager (Branch Operations)' },
  { value: 'INVENTORY_MANAGER', label: 'Inventory Manager' },
  { value: 'ACCOUNTANT', label: 'Accountant (Billing & Revenue)' },
  { value: 'SUPER_ADMIN', label: 'Super Admin (Restricted)' },
];

interface AccessRequestsManagerProps {
  requests: any[];
  loading: boolean;
  onRefresh: () => void;
}

export default function AccessRequestsManager({
  requests,
  loading,
  onRefresh,
}: AccessRequestsManagerProps) {
  const { isCollapsed } = useDashboardSidebar();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'REJECTED'>('PENDING');
  const [requestsPage, setRequestsPage] = useState(1);
  const [selectedRequest, setSelectedRequest] = useState<any | null>(null);
  const [assignedRole, setAssignedRole] = useState<string>('RECEPTIONIST');
  const [isApproveDialogOpen, setIsApproveDialogOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [repairing, setRepairing] = useState(false);

  const filteredRequests = requests.filter((r) => {
    const matchesStatus = statusFilter === 'ALL' || r.status === statusFilter;
    const q = searchTerm.toLowerCase();
    const matchesSearch = 
      (r.fullName && r.fullName.toLowerCase().includes(q)) ||
      (r.email && r.email.toLowerCase().includes(q)) ||
      (r.deviceName && r.deviceName.toLowerCase().includes(q)) ||
      (r.deviceIdentifier && r.deviceIdentifier.toLowerCase().includes(q)) ||
      (r.requestedRole && r.requestedRole.toLowerCase().includes(q));

    return matchesStatus && matchesSearch;
  });

  useEffect(() => {
    setRequestsPage(1);
  }, [searchTerm, statusFilter]);

  useEffect(() => {
    setRequestsPage((prev) => clampPage(prev, filteredRequests.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [filteredRequests.length]);

  const paginatedRequests = paginateArray(filteredRequests, requestsPage, DEFAULT_DASHBOARD_PAGE_SIZE).data;

  const handleOpenApproveDialog = (req: any) => {
    setSelectedRequest(req);
    setAssignedRole(req.userRole || req.requestedRole || 'RECEPTIONIST');
    setIsApproveDialogOpen(true);
  };

  const handleApprove = async () => {
    if (!selectedRequest) return;
    setActionLoading(true);
    try {
      const res = await api.post(`/security/access-requests/${selectedRequest.id}/approve`, {
        assignedRole,
      });
      toast.success(res.message || 'Access granted and device authorized.');
      setIsApproveDialogOpen(false);
      setSelectedRequest(null);
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Failed to approve access request');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReject = async (req: any) => {
    setActionLoading(true);
    try {
      const res = await api.post(`/security/access-requests/${req.id}/reject`, {
        reason: 'Manually rejected by Administrator',
      });
      toast.success(res.message || 'Access request rejected.');
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Failed to reject access request');
    } finally {
      setActionLoading(false);
    }
  };

  const handleResetAttempts = async (req: any) => {
    setActionLoading(true);
    try {
      const res = await api.post(`/security/access-requests/${req.id}/reset-attempts`, {});
      toast.success(res.message || 'Attempts reset successfully.');
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'Failed to reset attempts');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSystemRepair = async () => {
    setRepairing(true);
    try {
      const res = await api.post('/security/access-requests/system-repair', {});
      toast.success(res.message || 'System integrity repair completed.');
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'System repair failed');
    } finally {
      setRepairing(false);
    }
  };

  return (
    <Card id="access-requests-manager-card" className="border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900">
      <CardHeader className="p-5 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <CardTitle className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Access Requests &amp; Role Provisioning</span>
            </CardTitle>
            <CardDescription className="text-slate-500 dark:text-slate-400 text-xs mt-0.5">
              Review incoming staff onboarding requests, assign authoritative RBAC roles, and authorize verified hardware.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              id="system-repair-btn"
              variant="outline"
              size="sm"
              onClick={handleSystemRepair}
              disabled={repairing}
              className="h-8 text-xs bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <Wrench className={`w-3.5 h-3.5 mr-1 shrink-0 ${repairing ? 'animate-spin' : ''}`} />
              {repairing ? 'Repairing...' : 'Auto-Repair Database'}
            </Button>

            <Button
              id="refresh-requests-btn"
              variant="outline"
              size="sm"
              onClick={onRefresh}
              className="h-8 text-xs bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1 shrink-0" /> Refresh
            </Button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-4 grid grid-cols-1 md:grid-cols-12 gap-2.5 sm:gap-3 min-w-0">
          <div className="relative md:col-span-6 min-w-0">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400 shrink-0 pointer-events-none" />
            <Input
              id="requests-search-input"
              placeholder="Search by applicant name, email, role, device, or hardware ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 text-sm h-9 w-full min-w-0 bg-slate-50/50 dark:bg-slate-800/80 dark:border-slate-700 dark:text-slate-100"
            />
          </div>

          <div className="md:col-span-6 grid grid-cols-4 items-center gap-1 bg-slate-100/70 dark:bg-slate-800 p-1 rounded-lg min-w-0">
            {(['PENDING', 'APPROVED', 'REJECTED', 'ALL'] as const).map((status) => (
              <button
                key={status}
                type="button"
                id={`filter-request-${status.toLowerCase()}`}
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
        </div>
      </CardHeader>

      <CardContent className="p-0 min-w-0">
        {loading ? (
          <SecurityModuleTableSkeleton rows={6} columns={7} isCollapsed={isCollapsed} />
        ) : filteredRequests.length === 0 ? (
          <div className="text-center py-10 px-4 text-slate-500 dark:text-slate-400">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No access requests in this category.</p>
            <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">Pending onboarding requests will show up here in real time.</p>
          </div>
        ) : (
          <>
            {/* Mobile & Tablet Cards */}
            <div className={cn(isCollapsed ? 'lg:hidden' : 'xl:hidden', 'p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0')}>
              {paginatedRequests.map((req) => {
                const isBlocked = (req.totalRequests || req.requestNumber || 1) >= 3;
                return (
                  <div
                    key={`req-card-${req.id}`}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30 p-3.5 space-y-3 min-w-0"
                  >
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <Avatar className="h-9 w-9 border border-slate-200 dark:border-slate-700 shrink-0">
                          <AvatarImage src={req.profilePhoto} alt={req.fullName} />
                          <AvatarFallback className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                            {req.fullName ? req.fullName.slice(0, 2).toUpperCase() : 'U'}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{req.fullName}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 break-all">{req.email}</p>
                        </div>
                      </div>
                      {req.status === 'PENDING' && (
                        <Badge className="bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 shrink-0">Pending</Badge>
                      )}
                      {req.status === 'APPROVED' && (
                        <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 shrink-0">Approved</Badge>
                      )}
                      {req.status === 'REJECTED' && (
                        <Badge className="bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800 shrink-0">Rejected</Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <Badge variant="outline" className="font-semibold text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 dark:border-slate-700">
                        {req.requestedRole || 'RECEPTIONIST'}
                      </Badge>
                      <span className={`text-xs font-bold tabular-nums px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 ${isBlocked ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-300'}`}>
                        Attempts: {req.totalRequests || req.requestNumber || 1} / 3
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/70 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="truncate max-w-[200px]">{req.deviceName || 'Workstation'} ({req.os || 'Unknown OS'})</span>
                      <span>{formatDistanceToNow(new Date(req.createdAt), { addSuffix: true })}</span>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                      {req.status === 'PENDING' ? (
                        <>
                          <Button
                            size="sm"
                            onClick={() => handleOpenApproveDialog(req)}
                            className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white px-2.5"
                          >
                            <Check className="w-3.5 h-3.5 mr-1 shrink-0" />
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleReject(req)}
                            className="h-8 text-xs border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40"
                          >
                            <X className="w-3.5 h-3.5 mr-1 shrink-0" />
                            Reject
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenApproveDialog(req)}
                          className="h-8 text-xs dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200"
                        >
                          Edit Role
                        </Button>
                      )}
                      {isBlocked && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleResetAttempts(req)}
                          aria-label="Reset Lockout Attempts"
                          className="h-8 w-8 p-0 text-amber-600 dark:text-amber-400"
                        >
                          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className={cn('hidden', isCollapsed ? 'lg:block' : 'xl:block', 'mts-table-scroll')}>
              <Table id="access-requests-table" className={cn('w-full table-fixed min-w-0', isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0')}>
                <colgroup>
                  <col className="w-[22%]" />
                  <col className="w-[14%]" />
                  <col className="w-[17%]" />
                  <col className="w-[11%]" />
                  <col className="w-[10%]" />
                  <col className="w-[12%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <TableHeader className="bg-slate-50/80 dark:bg-slate-800/80">
                  <TableRow className="dark:border-slate-800">
                    <TableHead className="whitespace-normal leading-tight text-xs pl-3">Applicant Identity</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">Requested Role</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">Device Profile</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">Attempts</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">Status</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">Submitted</TableHead>
                    <TableHead className="text-right whitespace-normal leading-tight text-xs pr-3">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="dark:divide-slate-800">
                  {paginatedRequests.map((req) => {
                    const isBlocked = (req.totalRequests || req.requestNumber || 1) >= 3;
                    return (
                      <TableRow key={req.id} id={`request-row-${req.id}`} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 dark:border-slate-800">
                        <TableCell className="pl-3 whitespace-normal min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <Avatar className="h-8 w-8 border border-slate-200 dark:border-slate-700 shrink-0">
                              <AvatarImage src={req.profilePhoto} alt={req.fullName} />
                              <AvatarFallback className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold">
                                {req.fullName ? req.fullName.slice(0, 2).toUpperCase() : 'U'}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <Tooltip content={req.fullName} side="top" maxWidth={260}>
                                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{req.fullName}</p>
                              </Tooltip>
                              <Tooltip content={req.email} side="bottom" maxWidth={280}>
                                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{req.email}</p>
                              </Tooltip>
                            </div>
                          </div>
                        </TableCell>

                        <TableCell className="whitespace-normal min-w-0">
                          <Badge variant="outline" className="font-semibold text-[11px] text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 dark:border-slate-700 max-w-full truncate">
                            {req.requestedRole || 'RECEPTIONIST'}
                          </Badge>
                        </TableCell>

                        <TableCell className="whitespace-normal min-w-0">
                          <div className="text-xs min-w-0">
                            <Tooltip content={req.deviceName || 'Workstation'} side="top" maxWidth={260}>
                              <p className="font-medium text-slate-800 dark:text-slate-200 truncate">{req.deviceName || 'Workstation'}</p>
                            </Tooltip>
                            <Tooltip content={`${req.browser || ''} on ${req.os || 'Unknown OS'}`} side="bottom" maxWidth={280}>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                                {req.browser || ''} on {req.os || 'Unknown OS'}
                              </p>
                            </Tooltip>
                          </div>
                        </TableCell>

                        <TableCell className="whitespace-normal min-w-0">
                          <div className="flex flex-wrap items-center gap-1">
                            <span className={`text-xs font-bold tabular-nums ${isBlocked ? 'text-rose-600 dark:text-rose-400' : 'text-slate-700 dark:text-slate-300'}`}>
                              {req.totalRequests || req.requestNumber || 1} / 3
                            </span>
                            {isBlocked && (
                              <Badge className="bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800 text-[10px] py-0">
                                Locked
                              </Badge>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="whitespace-normal min-w-0">
                          {req.status === 'PENDING' && (
                            <Badge className="bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 text-[11px]">Pending</Badge>
                          )}
                          {req.status === 'APPROVED' && (
                            <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800 text-[11px]">Approved</Badge>
                          )}
                          {req.status === 'REJECTED' && (
                            <Badge className="bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300 border-rose-200 dark:border-rose-800 text-[11px]">Rejected</Badge>
                          )}
                        </TableCell>

                        <TableCell className="whitespace-normal min-w-0">
                          <div className="text-xs text-slate-600 dark:text-slate-400 min-w-0">
                            <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              {formatDistanceToNow(new Date(req.createdAt), { addSuffix: true })}
                            </p>
                            <p className="text-[10px] text-slate-400 tabular-nums truncate">
                              {format(new Date(req.createdAt), 'MMM d, h:mm a')}
                            </p>
                          </div>
                        </TableCell>

                        <TableCell className="text-right whitespace-nowrap pr-3">
                          <div className="flex items-center justify-end gap-1">
                            {req.status === 'PENDING' ? (
                              <>
                                <Button
                                  id={`approve-req-btn-${req.id}`}
                                  size="sm"
                                  onClick={() => handleOpenApproveDialog(req)}
                                  className="h-7 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white px-2"
                                >
                                  <Check className="w-3 h-3 mr-0.5 shrink-0" />
                                  Approve
                                </Button>

                                <Button
                                  id={`reject-req-btn-${req.id}`}
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleReject(req)}
                                  className="h-7 text-[11px] border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 px-2"
                                >
                                  <X className="w-3 h-3 mr-0.5 shrink-0" />
                                  Reject
                                </Button>
                              </>
                            ) : (
                              <Button
                                id={`reapprove-req-btn-${req.id}`}
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenApproveDialog(req)}
                                className="h-7 text-xs text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-2 dark:bg-slate-800 dark:border-slate-700"
                              >
                                Edit Role
                              </Button>
                            )}

                            {isBlocked && (
                              <Tooltip content="Reset Lockout Attempts" side="top">
                                <Button
                                  id={`reset-attempts-btn-${req.id}`}
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleResetAttempts(req)}
                                  aria-label="Reset Lockout Attempts"
                                  className="h-7 w-7 p-0 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                                >
                                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                                </Button>
                              </Tooltip>
                            )}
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

        {!loading && filteredRequests.length > 0 && (
          <Pagination
            currentPage={requestsPage}
            totalItems={filteredRequests.length}
            pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
            onPageChange={(p) => setRequestsPage(clampPage(p, filteredRequests.length, DEFAULT_DASHBOARD_PAGE_SIZE))}
            itemLabel="request"
            itemsLabel="requests"
            hideNavigationOnSinglePage
            className="rounded-none border-x-0 border-b-0 border-t border-slate-100 dark:border-slate-800"
          />
        )}
      </CardContent>

      {/* Role Approval Modal */}
      <Dialog open={isApproveDialogOpen} onOpenChange={setIsApproveDialogOpen}>
        <DialogContent className="max-w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[85vh] overflow-y-auto bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900 dark:text-white">
              <UserCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Approve Access &amp; Assign Role</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
              Provision authoritative system permissions for this staff member and authorize their hardware device.
            </DialogDescription>
          </DialogHeader>

          {selectedRequest && (
            <div className="space-y-4 py-2 text-xs min-w-0">
              <div className="bg-slate-50 dark:bg-slate-800/70 p-3 rounded-lg border border-slate-200 dark:border-slate-700 space-y-1 break-words">
                <p><strong>Applicant:</strong> {selectedRequest.fullName}</p>
                <p className="break-all"><strong>Email:</strong> {selectedRequest.email}</p>
                <p><strong>Workstation:</strong> {selectedRequest.deviceName} ({selectedRequest.os})</p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="assign-role-select" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Assign System Role:
                </Label>
                <Select value={assignedRole} onValueChange={setAssignedRole}>
                  <SelectTrigger id="assign-role-select" className="h-9 text-xs dark:bg-slate-800 dark:border-slate-700">
                    <SelectValue placeholder="Select Role" />
                  </SelectTrigger>
                  <SelectContent>
                    {ASSIGNABLE_ROLES.map((r) => (
                      <SelectItem key={r.value} value={r.value} className="text-xs">
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setIsApproveDialogOpen(false)} className="text-xs dark:bg-slate-800 dark:border-slate-700 dark:text-slate-200">
              Cancel
            </Button>
            <Button
              onClick={handleApprove}
              disabled={actionLoading}
              className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {actionLoading ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Check className="w-3.5 h-3.5 mr-1" />}
              Authorize &amp; Activate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
