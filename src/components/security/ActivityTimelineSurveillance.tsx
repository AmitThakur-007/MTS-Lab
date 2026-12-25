import React, { useState, useEffect, useRef } from 'react';
import { 
  Activity, 
  Search, 
  Filter, 
  Calendar, 
  Download, 
  ChevronLeft, 
  ChevronRight, 
  User, 
  ShieldAlert, 
  ShieldCheck, 
  KeyRound, 
  Laptop, 
  Database, 
  FileText, 
  CheckCircle2, 
  XCircle, 
  Info,
  Clock,
  RefreshCw,
  Trash2,
  AlertTriangle,
  CheckSquare,
  Square,
  Loader2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/store/authStore';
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
import { format, formatDistanceToNow } from 'date-fns';
import { api } from '@/services/api';
import { toast } from 'sonner';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { SecurityModuleTableSkeleton } from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';
import { isSessionExpiredError, toLoadErrorState, type LoadErrorState } from '@/lib/loadError';
import { cn } from '@/lib/utils';
import { Tooltip } from '@/components/ui/tooltip';

interface AuditLog {
  id: string;
  userId?: string;
  userEmail?: string;
  userName?: string;
  userRole?: string;
  action: string;
  resource: string;
  resourceId?: string;
  status: string;
  ipAddress?: string;
  userAgent?: string;
  deviceInfo?: string;
  details?: string;
  previousValue?: string;
  newValue?: string;
  metadata?: string;
  createdAt: string;
}

interface ActivityTimelineSurveillanceProps {
  initialUserId?: string | null;
  staffList: any[];
}

export default function ActivityTimelineSurveillance({
  initialUserId,
  staffList,
}: ActivityTimelineSurveillanceProps) {
  const { isCollapsed } = useDashboardSidebar();
  const { user } = useAuthStore();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [limit] = useState(25);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<LoadErrorState | null>(null);
  const fetchSeqRef = useRef(0);
  const hasLoadedRef = useRef(false);
  const lastUserIdRef = useRef<string | undefined>(user?.id);

  useEffect(() => {
    hasLoadedRef.current = hasLoaded;
  }, [hasLoaded]);

  // Super Admin Log Deletion & Selection States
  const [selectedLogIds, setSelectedLogIds] = useState<string[]>([]);
  const [isSingleDeleteOpen, setIsSingleDeleteOpen] = useState(false);
  const [targetDeleteLog, setTargetDeleteLog] = useState<AuditLog | null>(null);
  const [singleDeleting, setSingleDeleting] = useState(false);

  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const [isClearLogsOpen, setIsClearLogsOpen] = useState(false);
  const [clearCategory, setClearCategory] = useState('ALL');
  const [clearConfirmPhrase, setClearConfirmPhrase] = useState('');
  const [clearDeleting, setClearDeleting] = useState(false);

  const handleToggleSelectAll = () => {
    if (selectedLogIds.length === logs.length && logs.length > 0) {
      setSelectedLogIds([]);
    } else {
      setSelectedLogIds(logs.map((l) => l.id));
    }
  };

  const handleToggleSelectLog = (id: string) => {
    setSelectedLogIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const confirmDeleteSingleLog = async () => {
    if (!targetDeleteLog) return;
    setSingleDeleting(true);
    try {
      const res: any = await api.delete(`/security/activity-timeline/${targetDeleteLog.id}`);
      if (res && (res.success || res.deletedCount)) {
        toast.success('Activity log record permanently deleted.');
        setIsSingleDeleteOpen(false);
        setTargetDeleteLog(null);
        setSelectedLogIds((prev) => prev.filter((i) => i !== targetDeleteLog.id));
        await fetchTimeline(page, { background: hasLoadedRef.current });
      } else {
        throw new Error(res?.error || res?.message || 'Failed to delete record.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete activity log.');
    } finally {
      setSingleDeleting(false);
    }
  };

  const confirmBulkDeleteLogs = async () => {
    if (selectedLogIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const res: any = await api.post('/security/activity-timeline/bulk-delete', { ids: selectedLogIds });
      if (res && (res.success || res.deletedCount !== undefined)) {
        toast.success(res.message || `Permanently deleted ${res.deletedCount} log records.`);
        setIsBulkDeleteOpen(false);
        setSelectedLogIds([]);
        await fetchTimeline(page, { background: hasLoadedRef.current });
      } else {
        throw new Error(res?.error || res?.message || 'Failed to bulk-delete records.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to bulk-delete activity records.');
    } finally {
      setBulkDeleting(false);
    }
  };

  const confirmClearLogs = async () => {
    if (clearConfirmPhrase !== 'PERMANENTLY_DELETE') {
      toast.error("Type 'PERMANENTLY_DELETE' exactly to confirm dataset purge.");
      return;
    }
    setClearDeleting(true);
    try {
      const res: any = await api.post('/security/activity-timeline/clear', {
        category: clearCategory,
        confirmPhrase: clearConfirmPhrase,
      });
      if (res && (res.success || res.deletedCount !== undefined)) {
        toast.success(res.message || `Cleared ${res.deletedCount} records.`);
        setIsClearLogsOpen(false);
        setClearConfirmPhrase('');
        setSelectedLogIds([]);
        if (page !== 1) {
          setPage(1);
        } else {
          await fetchTimeline(1, { background: hasLoadedRef.current });
        }
      } else {
        throw new Error(res?.error || res?.message || 'Failed to clear activity timeline.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to clear activity timeline.');
    } finally {
      setClearDeleting(false);
    }
  };

  // Filters
  const [selectedStaffId, setSelectedStaffId] = useState<string>(initialUserId || 'ALL');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [resourceFilter, setResourceFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);

  const hasActiveFilters =
    selectedStaffId !== 'ALL' ||
    categoryFilter !== 'ALL' ||
    resourceFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    searchQuery.trim().length > 0 ||
    Boolean(startDate) ||
    Boolean(endDate);

  const handleResetFilters = () => {
    setSelectedStaffId('ALL');
    setCategoryFilter('ALL');
    setResourceFilter('ALL');
    setStatusFilter('ALL');
    setSearchQuery('');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  useEffect(() => {
    if (initialUserId) {
      setSelectedStaffId(initialUserId);
      setPage(1);
    }
  }, [initialUserId]);

  const fetchTimeline = async (
    targetPage: number = page,
    options?: { background?: boolean }
  ) => {
    if (!useAuthStore.getState().token) return;
    const seq = ++fetchSeqRef.current;
    const safeTargetPage = Math.max(1, Math.floor(Number.isFinite(targetPage) ? targetPage : 1));
    const isBackground = Boolean(options?.background);
    if (isBackground) {
      setRefreshing(true);
    } else {
      setLoading(true);
      setError(null);
    }
    try {
      const params = new URLSearchParams({
        page: String(safeTargetPage),
        limit: String(limit),
        ...(selectedStaffId !== 'ALL' ? { userId: selectedStaffId } : {}),
        ...(categoryFilter !== 'ALL' ? { category: categoryFilter } : {}),
        ...(resourceFilter !== 'ALL' ? { resource: resourceFilter } : {}),
        ...(statusFilter !== 'ALL' ? { status: statusFilter } : {}),
        ...(searchQuery.trim() ? { search: searchQuery.trim() } : {}),
        ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
      });

      const res = await api.get(`/security/activity-timeline?${params.toString()}`);
      if (seq !== fetchSeqRef.current) return;
      if (res && (res.success || Array.isArray(res.logs))) {
        const nextTotal = res.total || 0;
        const nextTotalPages = res.totalPages || Math.ceil(nextTotal / limit) || 1;
        setLogs(res.logs || []);
        setTotal(nextTotal);
        setTotalPages(nextTotalPages);
        if (typeof res.page === 'number' && res.page >= 1 && res.page !== page) {
          setPage(res.page);
        } else if (safeTargetPage > nextTotalPages) {
          setPage(nextTotalPages);
        }
        setHasLoaded(true);
        setError(null);
      } else {
        setError(toLoadErrorState(res));
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) return;
      console.error('[ACTIVITY TIMELINE LOAD ERROR]', err);
      setError(toLoadErrorState(err));
    } finally {
      if (seq === fetchSeqRef.current) {
        if (isBackground) {
          setRefreshing(false);
        } else {
          setLoading(false);
        }
      }
    }
  };

  useEffect(() => {
    if (lastUserIdRef.current !== user?.id) {
      lastUserIdRef.current = user?.id;
      fetchSeqRef.current += 1;
      setLogs([]);
      setTotal(0);
      setTotalPages(1);
      setHasLoaded(false);
      setError(null);
      setSelectedLogIds([]);
      setSelectedLog(null);
      setRefreshing(false);
      if (page !== 1) {
        setPage(1);
      }
    }
  }, [user?.id, page]);

  useEffect(() => {
    fetchTimeline(page);
  }, [page, selectedStaffId, categoryFilter, resourceFilter, statusFilter, startDate, endDate, user?.id]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (page !== 1) {
      setPage(1);
    } else {
      fetchTimeline(1);
    }
  };

  const handleExportCSV = () => {
    if (logs.length === 0) {
      toast.error('No log records available to export.');
      return;
    }

    const escapeCsvCell = (value: unknown): string => {
      let str = value === null || value === undefined ? '' : String(value).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
      const trimmedStart = str.replace(/^[\s\uFEFF\xA0]+/, '');
      if (/^[=+\-@]/.test(trimmedStart) || /^[\t\r]/.test(str)) {
        str = `'${str}`;
      }
      return `"${str.replace(/"/g, '""')}"`;
    };

    const headers = ['Timestamp', 'Action', 'Resource', 'Resource ID', 'Status', 'Staff Name', 'Email', 'Role', 'IP Address', 'Details'];
    const rows = logs.map((l) =>
      [
        format(new Date(l.createdAt), 'yyyy-MM-dd HH:mm:ss'),
        l.action || '',
        l.resource || '',
        l.resourceId || '',
        l.status || '',
        l.userName || '',
        l.userEmail || '',
        l.userRole || '',
        l.ipAddress || '',
        l.details || '',
      ].map(escapeCsvCell)
    );

    const csvContent = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows.map((e) => e.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `MTS_Security_Audit_Log_${format(new Date(), 'yyyy-MM-dd_HHmm')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    toast.success('Security audit log exported to CSV.');
  };

  const getActionBadge = (action: string, status: string) => {
    const isFail = status === 'FAILED';
    if (isFail) {
      return (
        <Badge className="bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 gap-1 font-mono text-[10px] max-w-full truncate">
          <ShieldAlert className="w-3 h-3 shrink-0" /> <span className="truncate">{action}</span>
        </Badge>
      );
    }

    if (action.includes('LOGIN')) {
      return (
        <Badge className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 gap-1 font-mono text-[10px] max-w-full truncate">
          <KeyRound className="w-3 h-3 shrink-0" /> <span className="truncate">{action}</span>
        </Badge>
      );
    }

    if (action.includes('DEVICE') || action.includes('BLOCKED') || action.includes('REVOKE')) {
      return (
        <Badge className="bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30 gap-1 font-mono text-[10px] max-w-full truncate">
          <Laptop className="w-3 h-3 shrink-0" /> <span className="truncate">{action}</span>
        </Badge>
      );
    }

    if (action.includes('DELETE') || action.includes('PURGE')) {
      return (
        <Badge className="bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 gap-1 font-mono text-[10px] max-w-full truncate">
          <span className="truncate">{action}</span>
        </Badge>
      );
    }

    return (
      <Badge variant="outline" className="font-mono text-[10px] text-[var(--ink-2)] bg-[var(--raised)] max-w-full truncate">
        <span className="truncate">{action}</span>
      </Badge>
    );
  };

  return (
    <Card id="activity-timeline-surveillance-card" className="border-[var(--line)] shadow-xs bg-[var(--surface)]">
      <CardHeader className="p-5 border-b border-[var(--line)] pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <CardTitle className="text-lg font-semibold text-[var(--ink)] flex items-center gap-2">
              <Activity className="w-5 h-5 text-[var(--info)] shrink-0" />
              <span>System Activity &amp; Audit Surveillance Timeline</span>
            </CardTitle>
            <CardDescription className="text-[var(--ink-2)] text-xs mt-0.5">
              Authoritative, tamper-evident audit record capturing authentication, authorization, and administrative events.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isSuperAdmin && selectedLogIds.length > 0 && (
              <Tooltip content="Bulk delete selected records" side="bottom">
                <Button
                  id="bulk-delete-timeline-btn"
                  variant="destructive"
                  size="sm"
                  onClick={() => setIsBulkDeleteOpen(true)}
                  className="h-8 text-xs bg-rose-600 hover:bg-rose-700 text-white font-bold"
                >
                  <Trash2 className="w-3.5 h-3.5 mr-1 shrink-0" /> Delete Selected ({selectedLogIds.length})
                </Button>
              </Tooltip>
            )}
            {isSuperAdmin && (
              <Tooltip content="Clear activity timeline category" side="bottom">
                <Button
                  id="clear-timeline-btn"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsClearLogsOpen(true)}
                  className="h-8 text-xs bg-[var(--surface)] border-[var(--bad)]/30 text-[var(--bad)] hover:bg-[var(--bad-soft)] font-bold"
                >
                  <AlertTriangle className="w-3.5 h-3.5 mr-1 text-[var(--bad)] shrink-0" /> Clear Timeline
                </Button>
              </Tooltip>
            )}
            <Button
              id="export-audit-csv-btn"
              variant="outline"
              size="sm"
              onClick={handleExportCSV}
              className="h-8 text-xs bg-[var(--surface)] border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--raised)]"
            >
              <Download className="w-3.5 h-3.5 mr-1 shrink-0" /> Export CSV
            </Button>
            <Button
              id="refresh-timeline-btn"
              variant="outline"
              size="sm"
              disabled={loading || refreshing}
              onClick={() => fetchTimeline(page, { background: hasLoadedRef.current })}
              className="h-8 text-xs bg-[var(--surface)] border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--raised)]"
            >
              <RefreshCw className={cn('w-3.5 h-3.5 mr-1 shrink-0', (loading || refreshing) && 'animate-spin motion-reduce:animate-none')} />
              {refreshing ? 'Refreshing...' : 'Refresh'}
            </Button>
          </div>
        </div>

        {/* Multi-criteria filters */}
        <div className="mt-4 space-y-3">
          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-[var(--ink-3)] shrink-0" />
              <Input
                id="timeline-search-input"
                placeholder="Search by staff name, action, resource, IP, or payload details..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 text-sm h-9 bg-[var(--raised)]"
              />
            </div>
            <Button type="submit" size="sm" className="h-9 px-4 bg-blue-600 hover:bg-blue-700 text-white text-xs shrink-0">
              Search
            </Button>
          </form>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-2.5 text-xs">
            {/* Staff Filter */}
            <div className="min-w-0">
              <label className="block text-[11px] font-medium text-[var(--ink-2)] mb-1">Staff Member</label>
              <select
                id="timeline-staff-filter"
                value={selectedStaffId}
                onChange={(e) => {
                  setSelectedStaffId(e.target.value);
                  setPage(1);
                }}
                className="w-full h-8 bg-[var(--raised)] border border-[var(--line)] rounded-md px-2 text-xs text-[var(--ink-2)] focus:outline-none focus:ring-1 focus:ring-[var(--brand)]/30"
              >
                <option value="ALL">All Staff Personnel</option>
                {staffList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.role})
                  </option>
                ))}
              </select>
            </div>

            {/* Category Filter */}
            <div className="min-w-0">
              <label className="block text-[11px] font-medium text-[var(--ink-2)] mb-1">Action Category</label>
              <select
                id="timeline-category-filter"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full h-8 bg-[var(--raised)] border border-[var(--line)] rounded-md px-2 text-xs text-[var(--ink-2)] focus:outline-none focus:ring-1 focus:ring-[var(--brand)]/30"
              >
                <option value="ALL">All Categories</option>
                <option value="AUTH">Authentication (Login/Logout/2FA)</option>
                <option value="SECURITY">Security &amp; Device Restrictions</option>
                <option value="DATA_MUTATION">Data Mutations (Create/Update/Delete)</option>
              </select>
            </div>

            {/* Resource Filter */}
            <div className="min-w-0">
              <label className="block text-[11px] font-medium text-[var(--ink-2)] mb-1">Resource Entity</label>
              <select
                id="timeline-resource-filter"
                value={resourceFilter}
                onChange={(e) => {
                  setResourceFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full h-8 bg-[var(--raised)] border border-[var(--line)] rounded-md px-2 text-xs text-[var(--ink-2)] focus:outline-none focus:ring-1 focus:ring-[var(--brand)]/30"
              >
                <option value="ALL">All Resources</option>
                <option value="User">User Accounts</option>
                <option value="ApprovedDevice">Approved Devices</option>
                <option value="AccessRequest">Access Requests</option>
                <option value="Repair">Repairs</option>
                <option value="Customer">Customers</option>
                <option value="InventoryItem">Inventory</option>
                <option value="BatteryWarranty">Battery Warranties</option>
                <option value="Attendance">Attendance</option>
              </select>
            </div>

            {/* Date Range Start */}
            <div className="min-w-0">
              <label className="block text-[11px] font-medium text-[var(--ink-2)] mb-1">From Date</label>
              <Input
                id="timeline-start-date"
                type="date"
                value={startDate}
                onChange={(e) => {
                  setStartDate(e.target.value);
                  setPage(1);
                }}
                className="h-8 text-xs bg-[var(--raised)]"
              />
            </div>

            {/* Date Range End */}
            <div className="min-w-0">
              <label className="block text-[11px] font-medium text-[var(--ink-2)] mb-1">To Date</label>
              <Input
                id="timeline-end-date"
                type="date"
                value={endDate}
                onChange={(e) => {
                  setEndDate(e.target.value);
                  setPage(1);
                }}
                className="h-8 text-xs bg-[var(--raised)]"
              />
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0 min-w-0">
        {loading ? (
          <SecurityModuleTableSkeleton rows={6} columns={isSuperAdmin ? 7 : 6} isCollapsed={isCollapsed} />
        ) : error && logs.length === 0 ? (
          <div className="p-4 sm:p-6">
            <ErrorState
              compact
              title="Couldn't load activity logs"
              message={error.message}
              onRetry={error.forbidden ? undefined : () => fetchTimeline(page)}
              isRetrying={loading || refreshing}
            />
          </div>
        ) : logs.length === 0 ? (
          <div className="text-center py-10 px-4 text-[var(--ink-2)]">
            <p className="text-sm font-medium text-[var(--ink-2)]">
              {hasActiveFilters ? 'No activity records match your criteria.' : 'No activity records logged in system yet.'}
            </p>
            {hasActiveFilters && (
              <div className="mt-2">
                <p className="text-xs text-[var(--ink-3)] mb-2">Try broadening your date range or clearing specific filters.</p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleResetFilters}
                  className="h-8 px-3 text-xs font-bold"
                >
                  Reset Filters
                </Button>
              </div>
            )}
          </div>
        ) : (
          <>
            {error && (
              <div className="p-3 sm:p-4 border-b border-[var(--line)]">
                <ErrorState
                  inline
                  title="Couldn't refresh activity logs"
                  message={error.message}
                  onRetry={error.forbidden ? undefined : () => fetchTimeline(page, { background: true })}
                  isRetrying={refreshing}
                />
              </div>
            )}
            {/* Mobile & Tablet Timeline Cards */}
            <div className={cn(isCollapsed ? 'lg:hidden' : 'xl:hidden', 'p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0')}>
              {logs.map((log) => (
                <div
                  key={`log-card-${log.id}`}
                  className={cn(
                    'rounded-xl border p-3.5 space-y-2.5 min-w-0',
                    selectedLogIds.includes(log.id)
                      ? 'border-[var(--info)]/30 bg-[var(--info-soft)]'
                      : 'border-[var(--line)] bg-[var(--raised)]'
                  )}
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      {isSuperAdmin && (
                        <button
                          type="button"
                          onClick={() => handleToggleSelectLog(log.id)}
                          className="p-0.5 mt-0.5 hover:bg-[var(--line)] rounded cursor-pointer shrink-0"
                          aria-label={`Select activity log ${log.action}`}
                        >
                          {selectedLogIds.includes(log.id) ? (
                            <CheckSquare className="w-4 h-4 text-[var(--info)] shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-[var(--ink-3)] shrink-0" />
                          )}
                        </button>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-[var(--ink)] truncate">
                          {log.userName || log.userEmail || 'System Process'}
                        </p>
                        <p className="text-[11px] text-[var(--ink-2)] tabular-nums">
                          {format(new Date(log.createdAt), 'MMM d, yyyy · HH:mm:ss')}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 max-w-[55%]">{getActionBadge(log.action, log.status)}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-semibold text-[var(--ink-2)] bg-[var(--surface)] px-2 py-0.5 rounded border border-[var(--line)]">
                      {log.resource}{log.resourceId ? ` #${log.resourceId}` : ''}
                    </span>
                    <span className="font-mono bg-[var(--raised)] text-[var(--ink-2)] px-1.5 py-0.5 rounded-sm border border-[var(--line)]">
                      {log.ipAddress || 'Internal'}
                    </span>
                  </div>

                  {log.details && (
                    <p className="text-xs text-[var(--ink-2)] line-clamp-2 break-words">
                      {typeof log.details === 'string' ? log.details : JSON.stringify(log.details)}
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-[var(--line)]">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedLog(log)}
                      className="h-8 text-xs text-[var(--info)] border-[var(--info)]/30"
                    >
                      <Info className="w-3.5 h-3.5 mr-1 shrink-0" />
                      Details
                    </Button>
                    {isSuperAdmin && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setTargetDeleteLog(log);
                          setIsSingleDeleteOpen(true);
                        }}
                        aria-label="Permanently Delete Log Record"
                        className="h-8 w-8 p-0 text-[var(--bad)] hover:bg-[var(--bad-soft)]"
                      >
                        <Trash2 className="w-3.5 h-3.5 shrink-0" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className={cn('hidden', isCollapsed ? 'lg:block' : 'xl:block', 'mts-table-scroll')}>
              <Table id="timeline-audit-table" className={cn('w-full table-fixed min-w-0', isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0')}>
                <colgroup>
                  {isSuperAdmin && <col className="w-[40px]" />}
                  <col className="w-[13%]" />
                  <col className="w-[15%]" />
                  <col className="w-[15%]" />
                  <col className="w-[13%]" />
                  <col className="w-[12%]" />
                  <col className="w-[21%]" />
                  <col className="w-[11%]" />
                </colgroup>
                <TableHeader className="bg-[var(--raised)]">
                  <TableRow className="">
                    {isSuperAdmin && (
                      <TableHead className="w-10 text-center">
                        <Tooltip content={selectedLogIds.length === logs.length && logs.length > 0 ? "Deselect all" : "Select all logs on page"} side="top">
                          <button
                            type="button"
                            onClick={handleToggleSelectAll}
                            className="p-1 hover:bg-[var(--line)] rounded cursor-pointer"
                            aria-label={selectedLogIds.length === logs.length && logs.length > 0 ? "Deselect all logs" : "Select all logs"}
                          >
                            {logs.length > 0 && selectedLogIds.length === logs.length ? (
                              <CheckSquare className="w-4 h-4 text-[var(--info)] shrink-0" />
                            ) : (
                              <Square className="w-4 h-4 text-[var(--ink-3)] shrink-0" />
                            )}
                          </button>
                        </Tooltip>
                      </TableHead>
                    )}
                    <TableHead className="whitespace-normal leading-tight text-xs pl-3">Timestamp</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">Staff Identity</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">Action</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">Target Resource</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">Network / IP</TableHead>
                    <TableHead className="whitespace-normal leading-tight text-xs">Details Summary</TableHead>
                    <TableHead className="text-right whitespace-nowrap text-xs pr-3">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="">
                  {logs.map((log) => (
                    <TableRow key={log.id} id={`audit-log-row-${log.id}`} className={`hover:bg-[var(--raised)] ${selectedLogIds.includes(log.id) ? 'bg-[var(--info-soft)]' : ''}`}>
                      {isSuperAdmin && (
                        <TableCell className="text-center">
                          <Tooltip content="Select record for deletion" side="top">
                            <button
                              type="button"
                              onClick={() => handleToggleSelectLog(log.id)}
                              className="p-1 hover:bg-[var(--line)] rounded cursor-pointer"
                              aria-label={`Select activity log ${log.action}`}
                            >
                              {selectedLogIds.includes(log.id) ? (
                                <CheckSquare className="w-4 h-4 text-[var(--info)] shrink-0" />
                              ) : (
                                <Square className="w-4 h-4 text-[var(--ink-3)] shrink-0" />
                              )}
                            </button>
                          </Tooltip>
                        </TableCell>
                      )}
                      <TableCell className="whitespace-normal min-w-0 pl-3">
                        <div className="text-xs tabular-nums min-w-0">
                          <p className="font-semibold text-[var(--ink)] truncate">
                            {format(new Date(log.createdAt), 'MMM d, yyyy')}
                          </p>
                          <p className="text-[11px] text-[var(--ink-2)] font-mono truncate">
                            {format(new Date(log.createdAt), 'HH:mm:ss')}
                          </p>
                        </div>
                      </TableCell>

                      <TableCell className="whitespace-normal min-w-0">
                        <div className="text-xs min-w-0">
                          <Tooltip content={log.userName || log.userEmail || 'System Process'} side="top" maxWidth={260}>
                            <p className="font-medium text-[var(--ink)] truncate">
                              {log.userName || log.userEmail || 'System Process'}
                            </p>
                          </Tooltip>
                          {log.userRole && (
                            <span className="text-[10px] text-[var(--ink-3)] font-mono block truncate">{log.userRole}</span>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="whitespace-normal min-w-0">
                        {getActionBadge(log.action, log.status)}
                      </TableCell>

                      <TableCell className="whitespace-normal min-w-0">
                        <div className="text-xs min-w-0">
                          <span className="font-medium text-[var(--ink)] block truncate">{log.resource}</span>
                          {log.resourceId && (
                            <Tooltip content={`#${log.resourceId}`} side="top" maxWidth={280}>
                              <span className="text-[10px] text-[var(--ink-3)] block font-mono truncate">
                                #{log.resourceId}
                              </span>
                            </Tooltip>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="whitespace-normal min-w-0">
                        <div className="text-xs min-w-0">
                          {log.ipAddress ? (
                            <span className="font-mono text-[11px] bg-[var(--raised)] text-[var(--ink-2)] px-1.5 py-0.5 rounded-sm border border-[var(--line)] inline-block max-w-full truncate">
                              {log.ipAddress}
                            </span>
                          ) : (
                            <span className="text-[var(--ink-3)]">Internal</span>
                          )}
                        </div>
                      </TableCell>

                      <TableCell className="whitespace-normal min-w-0">
                        <Tooltip
                          content={log.details ? (typeof log.details === 'string' ? log.details : JSON.stringify(log.details)) : null}
                          side="top"
                          maxWidth={340}
                        >
                          <p className="text-xs text-[var(--ink-2)] truncate">
                            {log.details ? (typeof log.details === 'string' ? log.details : JSON.stringify(log.details)) : '—'}
                          </p>
                        </Tooltip>
                      </TableCell>

                      <TableCell className="text-right whitespace-nowrap pr-3">
                        <div className="flex items-center justify-end gap-1">
                          <Tooltip content="Inspect details" side="top">
                            <Button
                              id={`inspect-log-btn-${log.id}`}
                              variant="ghost"
                              size="sm"
                              onClick={() => setSelectedLog(log)}
                              className="h-7 text-xs text-[var(--info)] hover:text-[var(--info)] hover:bg-[var(--info-soft)] px-2"
                            >
                              <Info className="w-3.5 h-3.5 mr-1 shrink-0" />
                              Details
                            </Button>
                          </Tooltip>
                          {isSuperAdmin && (
                            <Tooltip content="Permanently Delete Log Record (Super Admin)" side="top" maxWidth={260}>
                              <Button
                                id={`delete-log-btn-${log.id}`}
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setTargetDeleteLog(log);
                                  setIsSingleDeleteOpen(true);
                                }}
                                aria-label="Permanently Delete Log Record (Super Admin)"
                                className="h-7 text-xs text-[var(--bad)] hover:text-[var(--bad)] hover:bg-[var(--bad-soft)] px-1.5"
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                              </Button>
                            </Tooltip>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}

        {/* Pagination bar */}
        {!loading && !(error && logs.length === 0) && (hasLoaded || logs.length > 0) && (
          <div className="p-4 border-t border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[var(--ink-2)] tabular-nums">
            Showing{' '}
            <span className="font-semibold text-[var(--ink)]">
              {total === 0 ? 0 : (page - 1) * limit + 1}
              {total > 0 && logs.length > 0 ? `–${Math.min((page - 1) * limit + logs.length, total)}` : ''}
            </span>{' '}
            of <span className="font-semibold text-[var(--ink)]">{total}</span> total events
            <span className="mx-1.5 text-[var(--ink-3)]" aria-hidden="true">·</span>
            <span className="font-medium text-[var(--ink-2)]">
              Page {page} of {totalPages}
            </span>
          </p>

          <div className="flex items-center gap-1.5 flex-wrap">
            <Button
              id="timeline-prev-page-btn"
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
              className="h-8 text-xs shrink-0"
            >
              <ChevronLeft className="w-3.5 h-3.5 mr-1 shrink-0" /> Prev
            </Button>

            {totalPages > 1 && (() => {
              const startPage = Math.max(1, Math.min(page - 2, totalPages - 4));
              const endPage = Math.min(totalPages, startPage + 4);
              const pageNumbers: number[] = [];
              for (let i = startPage; i <= endPage; i++) {
                pageNumbers.push(i);
              }
              return pageNumbers.map((pNum) => (
                <Button
                  key={pNum}
                  type="button"
                  variant={pNum === page ? 'default' : 'outline'}
                  size="sm"
                  disabled={loading}
                  onClick={() => setPage(pNum)}
                  className={`h-8 min-w-[32px] px-2 text-xs tabular-nums ${
                    pNum === page
                      ? 'bg-[var(--ink)] text-[var(--surface)] hover:bg-[var(--ink)]'
                      : 'text-[var(--ink-2)]'
                  }`}
                >
                  {pNum}
                </Button>
              ));
            })()}

            <Button
              id="timeline-next-page-btn"
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || loading}
              className="h-8 text-xs"
            >
              Next <ChevronRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </div>
          </div>
        )}
      </CardContent>

      {/* Log Details Inspector Modal */}
      <Dialog open={!!selectedLog} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <DialogContent className="max-w-[calc(100vw-1.5rem)] sm:max-w-xl max-h-[85vh] overflow-y-auto bg-[var(--surface)] border-[var(--line)] text-[var(--ink)]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[var(--ink)]">
              <Activity className="w-5 h-5 text-[var(--info)] shrink-0" />
              <span>Audit Event Forensics Inspector</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)] break-all">
              Complete metadata snapshot for event #{selectedLog?.id}
            </DialogDescription>
          </DialogHeader>

          {selectedLog && (
            <div className="space-y-4 py-2 text-xs min-w-0">
              <div className="bg-[var(--raised)] p-3.5 rounded-lg border border-[var(--line)] space-y-2">
                <div className="flex flex-wrap justify-between items-center gap-2 pb-2 border-b border-[var(--line)]">
                  <span className="text-[var(--ink-2)]">Action:</span>
                  <span className="font-mono font-bold text-[var(--ink)] break-all">{selectedLog.action}</span>
                </div>
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="text-[var(--ink-2)]">Resource Entity:</span>
                  <span className="font-semibold text-[var(--ink)] break-all">{selectedLog.resource} {selectedLog.resourceId && `(#${selectedLog.resourceId})`}</span>
                </div>
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="text-[var(--ink-2)]">Status:</span>
                  <span className={`font-bold ${selectedLog.status === 'SUCCESS' ? 'text-[var(--ok)]' : 'text-[var(--bad)]'}`}>
                    {selectedLog.status}
                  </span>
                </div>
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="text-[var(--ink-2)]">Staff Account:</span>
                  <span className="font-medium text-[var(--ink)] break-all">{selectedLog.userName} ({selectedLog.userEmail || 'System'})</span>
                </div>
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="text-[var(--ink-2)]">IP Address:</span>
                  <span className="font-mono bg-[var(--surface)] px-2 py-0.5 rounded-sm border border-[var(--line)] text-[var(--ink)]">
                    {selectedLog.ipAddress || 'Not recorded'}
                  </span>
                </div>
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <span className="text-[var(--ink-2)]">Timestamp:</span>
                  <span className="text-[var(--ink)] font-medium tabular-nums">{format(new Date(selectedLog.createdAt), 'PPpp')}</span>
                </div>
              </div>

              {selectedLog.details && (
                <div>
                  <p className="font-medium text-[var(--ink-2)] mb-1">Details Payload:</p>
                  <pre className="bg-slate-900 text-slate-100 p-3 rounded-md font-mono text-[11px] overflow-x-auto whitespace-pre-wrap break-words">
                    {(() => {
                      try {
                        return JSON.stringify(typeof selectedLog.details === 'string' ? JSON.parse(selectedLog.details) : selectedLog.details, null, 2);
                      } catch {
                        return selectedLog.details;
                      }
                    })()}
                  </pre>
                </div>
              )}

              {selectedLog.deviceInfo && (
                <div>
                  <p className="font-medium text-[var(--ink-2)] mb-1">Device / Hardware Context:</p>
                  <pre className="bg-[var(--raised)] text-[var(--ink)] p-2.5 rounded-md font-mono text-[10px] overflow-x-auto whitespace-pre-wrap break-words">
                    {(() => {
                      try {
                        return JSON.stringify(typeof selectedLog.deviceInfo === 'string' ? JSON.parse(selectedLog.deviceInfo) : selectedLog.deviceInfo, null, 2);
                      } catch {
                        return selectedLog.deviceInfo;
                      }
                    })()}
                  </pre>
                </div>
              )}

              {selectedLog.userAgent && (
                <div>
                  <p className="font-medium text-[var(--ink-2)] mb-1">Client User-Agent:</p>
                  <p className="bg-[var(--raised)] text-[var(--ink-2)] p-2 rounded-md font-mono text-[10px] break-all">
                    {selectedLog.userAgent}
                  </p>
                </div>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedLog(null)} className="text-xs">
              Close Inspector
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Single Activity Log Deletion Confirmation Dialog */}
      <Dialog open={isSingleDeleteOpen} onOpenChange={setIsSingleDeleteOpen}>
        <DialogContent className="rounded-2xl max-w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[85vh] overflow-y-auto p-0 border border-[var(--line)] shadow-xl bg-[var(--surface)]">
          <div className="bg-rose-600 p-5 text-white">
            <div className="flex items-center gap-2 mb-1">
              <Badge className="bg-white/20 text-white font-bold text-[10px]">
                SUPER ADMIN RESTRICTED
              </Badge>
            </div>
            <DialogTitle className="text-lg font-bold">Delete Activity Record</DialogTitle>
            <DialogDescription className="text-rose-100 text-xs mt-0.5">
              Permanently purge this activity event from the database.
            </DialogDescription>
          </div>
          <div className="p-5 space-y-4 bg-[var(--surface)]">
            {targetDeleteLog && (
              <div className="p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--line)] text-xs space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--ink-2)] font-medium">Event:</span>
                  <span className="font-mono font-bold text-[var(--ink)] break-all">{targetDeleteLog.action}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--ink-2)] font-medium">Resource:</span>
                  <span className="font-semibold text-[var(--ink)]">{targetDeleteLog.resource}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--ink-2)] font-medium">Staff:</span>
                  <span className="font-semibold text-[var(--ink)] break-all">{targetDeleteLog.userName || targetDeleteLog.userEmail || 'System'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--ink-2)] font-medium">Time:</span>
                  <span className="font-mono text-[var(--ink-2)] tabular-nums">{format(new Date(targetDeleteLog.createdAt), 'MMM d, yyyy HH:mm:ss')}</span>
                </div>
              </div>
            )}
            <p className="text-xs text-[var(--bad)] font-medium leading-relaxed">
              This log will be permanently erased. An administrative proof-of-action entry will be kept in the protected immutable audit trail.
            </p>
            <DialogFooter className="grid grid-cols-2 gap-2 pt-1">
              <Button
                variant="ghost"
                className="h-9 rounded-lg font-bold"
                onClick={() => setIsSingleDeleteOpen(false)}
                disabled={singleDeleting}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                className="h-9 rounded-lg font-bold bg-rose-600 hover:bg-rose-700 text-white"
                onClick={confirmDeleteSingleLog}
                disabled={singleDeleting}
              >
                {singleDeleting ? <Loader2 className="animate-spin h-3.5 w-3.5 mr-1" /> : <Trash2 className="h-3.5 w-3.5 mr-1" />}
                Delete Record
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Bulk Timeline Deletion Dialog */}
      <Dialog open={isBulkDeleteOpen} onOpenChange={setIsBulkDeleteOpen}>
        <DialogContent className="rounded-2xl max-w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[85vh] overflow-y-auto p-0 border border-[var(--line)] shadow-xl bg-[var(--surface)]">
          <div className="bg-rose-600 p-5 text-white">
            <div className="flex items-center gap-2 mb-1">
              <Badge className="bg-white/20 text-white font-bold text-[10px]">
                SUPER ADMIN RESTRICTED
              </Badge>
            </div>
            <DialogTitle className="text-lg font-bold">Bulk Delete Timeline Records</DialogTitle>
            <DialogDescription className="text-rose-100 text-xs mt-0.5">
              Permanently delete {selectedLogIds.length} selected timeline records.
            </DialogDescription>
          </div>
          <div className="p-5 space-y-4 bg-[var(--surface)]">
            <div className="p-3.5 rounded-xl bg-[var(--bad-soft)] border border-[var(--bad)]/30 text-xs text-[var(--bad)]">
              <p className="font-semibold">Confirm bulk deletion of {selectedLogIds.length} activity records.</p>
              <p className="text-[11px] text-[var(--bad)] mt-1">
                Selected entries will be removed from the database surveillance timeline.
              </p>
            </div>
            <DialogFooter className="grid grid-cols-2 gap-2 pt-1">
              <Button
                variant="ghost"
                className="h-9 rounded-lg font-bold"
                onClick={() => setIsBulkDeleteOpen(false)}
                disabled={bulkDeleting}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                className="h-9 rounded-lg font-bold bg-rose-600 hover:bg-rose-700 text-white"
                onClick={confirmBulkDeleteLogs}
                disabled={bulkDeleting || selectedLogIds.length === 0}
              >
                {bulkDeleting ? <Loader2 className="animate-spin h-3.5 w-3.5 mr-1" /> : <Trash2 className="h-3.5 w-3.5 mr-1" />}
                Delete {selectedLogIds.length} Records
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Clear Timeline Category Dialog */}
      <Dialog open={isClearLogsOpen} onOpenChange={setIsClearLogsOpen}>
        <DialogContent className="rounded-2xl max-w-[calc(100vw-1.5rem)] sm:max-w-md max-h-[85vh] overflow-y-auto p-0 border border-[var(--line)] shadow-xl bg-[var(--surface)]">
          <div className="bg-rose-600 p-5 text-white">
            <div className="flex items-center gap-2 mb-1">
              <Badge className="bg-white/20 text-white font-bold text-[10px]">
                SUPER ADMIN RESTRICTED
              </Badge>
            </div>
            <DialogTitle className="text-lg font-bold">Clear Timeline Dataset</DialogTitle>
            <DialogDescription className="text-rose-100 text-xs mt-0.5">
              Select category and confirm permanent deletion.
            </DialogDescription>
          </div>
          <div className="p-5 space-y-4 bg-[var(--surface)]">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[var(--ink-2)]">Select Category to Purge:</label>
              <select
                value={clearCategory}
                onChange={(e) => setClearCategory(e.target.value)}
                className="w-full h-9 px-3 rounded-lg bg-[var(--raised)] border border-[var(--line)] text-xs font-semibold text-[var(--ink)] outline-none"
              >
                <option value="ALL">ALL TIMELINE RECORDS</option>
                <option value="AUTH">Authentication Only (Logins, 2FA)</option>
                <option value="SECURITY">Security &amp; Device Policies Only</option>
                <option value="DATA_MUTATION">Data Mutation Events Only</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-[var(--ink-2)]">
                Type <span className="font-mono text-[var(--bad)] font-bold">PERMANENTLY_DELETE</span> to confirm:
              </label>
              <Input
                placeholder="PERMANENTLY_DELETE"
                value={clearConfirmPhrase}
                onChange={(e) => setClearConfirmPhrase(e.target.value.trim().toUpperCase())}
                className="h-9 rounded-lg text-center font-bold tracking-wider bg-[var(--raised)] border-[var(--line)] text-[var(--ink)]"
              />
            </div>
            <DialogFooter className="grid grid-cols-2 gap-2 pt-1">
              <Button
                variant="ghost"
                className="h-9 rounded-lg font-bold"
                onClick={() => {
                  setIsClearLogsOpen(false);
                  setClearConfirmPhrase('');
                }}
                disabled={clearDeleting}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                className="h-9 rounded-lg font-bold bg-rose-600 hover:bg-rose-700 text-white"
                onClick={confirmClearLogs}
                disabled={clearDeleting || clearConfirmPhrase !== 'PERMANENTLY_DELETE'}
              >
                {clearDeleting ? <Loader2 className="animate-spin h-3.5 w-3.5 mr-1" /> : 'Confirm Clear'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
