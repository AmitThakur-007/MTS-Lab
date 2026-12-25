import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Trash2, 
  ShieldAlert, 
  History, 
  CircleCheck as CheckCircle2, 
  Loader2, 
  Lock,
  ArrowLeft,
  AlertTriangle,
  Calendar,
  FileDown,
  Activity,
  UserX,
  FileWarning,
  Search,
  Filter,
  Shield,
  User,
  Users,
  Smartphone,
  ChevronLeft,
  ChevronRight,
  Eye,
  Info,
  CheckCircle,
  XCircle,
  Clock,
  RefreshCw,
  Palette,
  CheckSquare,
  Square
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription, 
  DialogFooter 
} from '@/components/ui/dialog';
import { 
  Tabs, 
  TabsContent, 
  TabsList, 
  TabsTrigger 
} from '@/components/ui/tabs';
import { Badge } from '@/components/ui/badge';
import { api } from '@/services/api';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { useRealtimeSync } from '@/services/realtime';
import StaffManagement from './Staff';
import PermanentDeletionHub from '@/components/admin/PermanentDeletionHub';
import ThemeController from './ThemeController';
import SlideshowManagement from './SlideshowManagement';
import { Layers } from 'lucide-react';
import { useAuthStore } from '@/store/authStore';
import { Tooltip } from '@/components/ui/tooltip';
import { useDashboardCache } from '@/store/dashboardCache';
import Pagination from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, clampPage, paginateArray } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { SuperAdminAuditTableSkeleton } from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';
import { Skeleton } from '@/components/ui/skeleton';
import { isSessionExpiredError, toLoadErrorState, type LoadErrorState } from '@/lib/loadError';

export default function SuperAdmin() {
  const { isCollapsed } = useDashboardSidebar();
  const cachedSuperAdmin = useDashboardCache.getState().superAdmin;
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [deletionType, setDeletionType] = useState<'ALL' | 'DATE' | 'MONTH' | 'YEAR' | 'RANGE'>('ALL');
  const [selectedDate, setSelectedDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [selectedMonth, setSelectedMonth] = useState(format(new Date(), 'yyyy-MM'));
  const [selectedYear, setSelectedYear] = useState(format(new Date(), 'yyyy'));
  const [startDate, setStartDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [endDate, setEndDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  
  const [password, setPassword] = useState('');
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [history, setHistory] = useState<any[]>(() => cachedSuperAdmin.history || []);
  const [historyLoading, setHistoryLoading] = useState(() => (cachedSuperAdmin.history || []).length === 0);
  const [historyLoaded, setHistoryLoaded] = useState(() => (cachedSuperAdmin.history || []).length > 0);
  const [historyError, setHistoryError] = useState<LoadErrorState | null>(null);
  const [historyPage, setHistoryPage] = useState(1);
  const navigate = useNavigate();

  // Applet Sharing states
  const [shareForm, setShareForm] = useState({
    appletName: 'MTS Lab System',
    description: 'Advanced Lab & Repair Management suite with diagnostic records, invoicing, and real-time technician workspaces.',
    visibility: 'PUBLIC' as 'PUBLIC' | 'PRIVATE' | 'SHARED',
    sharingTarget: '',
    allowFork: true
  });
  const [sharingHistory, setSharingHistory] = useState<any[]>(() => cachedSuperAdmin.sharingHistory || []);
  const [sharingLoading, setSharingLoading] = useState(() => (cachedSuperAdmin.sharingHistory || []).length === 0);
  const [sharingLoaded, setSharingLoaded] = useState(() => (cachedSuperAdmin.sharingHistory || []).length > 0);
  const [sharingError, setSharingError] = useState<LoadErrorState | null>(null);
  const [sharingPage, setSharingPage] = useState(1);
  const [shareLoading, setShareLoading] = useState(false);

  const { user } = useAuthStore();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  // Super Admin Log Deletion & Selection States
  const [selectedLogIds, setSelectedLogIds] = useState<string[]>([]);
  const [isSingleDeleteOpen, setIsSingleDeleteOpen] = useState(false);
  const [targetDeleteLog, setTargetDeleteLog] = useState<any | null>(null);
  const [singleDeleting, setSingleDeleting] = useState(false);

  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const [isClearLogsOpen, setIsClearLogsOpen] = useState(false);
  const [clearCategory, setClearCategory] = useState('ALL');
  const [clearConfirmPhrase, setClearConfirmPhrase] = useState('');
  const [clearDeleting, setClearDeleting] = useState(false);

  const handleToggleSelectAll = () => {
    if (selectedLogIds.length === auditLogs.length && auditLogs.length > 0) {
      setSelectedLogIds([]);
    } else {
      setSelectedLogIds(auditLogs.map((l) => l.id));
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
      const res: any = await api.delete(`/admin/audit-logs/${targetDeleteLog.id}`);
      if (res && (res.success || res.deletedCount)) {
        toast.success('Security log record permanently deleted.');
        setIsSingleDeleteOpen(false);
        setTargetDeleteLog(null);
        setSelectedLogIds((prev) => prev.filter((i) => i !== targetDeleteLog.id));
        await fetchAuditLogs();
        fetchHistory();
      } else {
        throw new Error(res?.error || res?.message || 'Failed to delete record.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to delete log record.');
    } finally {
      setSingleDeleting(false);
    }
  };

  const confirmBulkDeleteLogs = async () => {
    if (selectedLogIds.length === 0) return;
    setBulkDeleting(true);
    try {
      const res: any = await api.post('/admin/audit-logs/bulk-delete', { ids: selectedLogIds });
      if (res && (res.success || res.deletedCount !== undefined)) {
        toast.success(res.message || `Permanently deleted ${res.deletedCount} log records.`);
        setIsBulkDeleteOpen(false);
        setSelectedLogIds([]);
        await fetchAuditLogs();
        fetchHistory();
      } else {
        throw new Error(res?.error || res?.message || 'Failed to bulk-delete records.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to bulk-delete log records.');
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
      const res: any = await api.post('/admin/audit-logs/clear', {
        category: clearCategory,
        confirmPhrase: clearConfirmPhrase,
      });
      if (res && (res.success || res.deletedCount !== undefined)) {
        toast.success(res.message || `Cleared ${res.deletedCount} records.`);
        setIsClearLogsOpen(false);
        setClearConfirmPhrase('');
        setSelectedLogIds([]);
        await fetchAuditLogs();
        fetchHistory();
      } else {
        throw new Error(res?.error || res?.message || 'Failed to clear logs.');
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to clear logs.');
    } finally {
      setClearDeleting(false);
    }
  };

  // Security Audit Logs state - prehydrated from cache if present
  const [auditLogs, setAuditLogs] = useState<any[]>(() => cachedSuperAdmin.auditLogs || []);
  const [auditTotal, setAuditTotal] = useState(() => cachedSuperAdmin.auditTotal || 0);
  const [auditPage, setAuditPage] = useState(1);
  const [auditTotalPages, setAuditTotalPages] = useState(() => cachedSuperAdmin.auditTotalPages || 1);
  const [auditLimit] = useState(15);
  const [auditLoading, setAuditLoading] = useState(false);
  const [hasAuditLoaded, setHasAuditLoaded] = useState(() => (cachedSuperAdmin.auditLogs || []).length > 0);
  const [auditError, setAuditError] = useState<LoadErrorState | null>(null);
  const auditSeqRef = useRef(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterAction, setFilterAction] = useState('ALL');
  const [filterRole, setFilterRole] = useState('ALL');
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [filterResource, setFilterResource] = useState('ALL');
  const [filterStartDate, setFilterStartDate] = useState('');
  const [filterEndDate, setFilterEndDate] = useState('');
  const [selectedLog, setSelectedLog] = useState<any | null>(null);

  const hasActiveFilters =
    filterAction !== 'ALL' ||
    filterRole !== 'ALL' ||
    filterStatus !== 'ALL' ||
    filterResource !== 'ALL' ||
    Boolean(filterStartDate) ||
    Boolean(filterEndDate) ||
    searchQuery.trim().length > 0;

  const handleResetFilters = () => {
    setFilterAction('ALL');
    setFilterRole('ALL');
    setFilterStatus('ALL');
    setFilterResource('ALL');
    setFilterStartDate('');
    setFilterEndDate('');
    setSearchQuery('');
    setAuditPage(1);
    fetchAuditLogs(1, '', 'ALL', 'ALL', 'ALL', 'ALL', '', '');
  };

  const fetchHistory = async () => {
    if (!useAuthStore.getState().token) return;
    setHistoryError(null);
    try {
      const data = await api.get('/admin/deletion-history');
      if (Array.isArray(data) || Array.isArray(data?.history)) {
        const list = Array.isArray(data) ? data : (data.history || []);
        setHistory(list);
        setHistoryLoaded(true);
        setHistoryError(null);
        useDashboardCache.getState().setSuperAdmin({ history: list }, user?.id);
      } else {
        setHistoryError(toLoadErrorState(data));
      }
    } catch (err: any) {
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) return;
      console.error(err);
      setHistoryError(toLoadErrorState(err));
    } finally {
      setHistoryLoading(false);
    }
  };

  const fetchShareHistory = async () => {
    if (!useAuthStore.getState().token) return;
    setSharingError(null);
    try {
      const response = await api.get('/share/history');
      if (response && (response.success || Array.isArray(response) || Array.isArray(response.data))) {
        const list = Array.isArray(response) ? response : (response.data || response.items || []);
        setSharingHistory(list);
        setSharingLoaded(true);
        setSharingError(null);
        useDashboardCache.getState().setSuperAdmin({ sharingHistory: list }, user?.id);
      } else {
        setSharingError(toLoadErrorState(response));
      }
    } catch (err: any) {
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) return;
      console.error("[SHARE HISTORY LOAD ERROR]", err);
      setSharingError(toLoadErrorState(err));
    } finally {
      setSharingLoading(false);
    }
  };

  const fetchAuditLogs = async (
    targetPage = auditPage,
    targetSearch = searchQuery,
    targetAction = filterAction,
    targetRole = filterRole,
    targetStatus = filterStatus,
    targetResource = filterResource,
    targetStartDate = filterStartDate,
    targetEndDate = filterEndDate
  ) => {
    if (!useAuthStore.getState().token) return;
    const seq = ++auditSeqRef.current;
    setAuditLoading(true);
    setAuditError(null);
    try {
      const params = new URLSearchParams({
        page: String(targetPage),
        limit: String(auditLimit),
        ...(targetSearch.trim() ? { search: targetSearch.trim() } : {}),
        ...(targetAction !== 'ALL' ? { action: targetAction } : {}),
        ...(targetRole !== 'ALL' ? { role: targetRole } : {}),
        ...(targetStatus !== 'ALL' ? { status: targetStatus } : {}),
        ...(targetResource !== 'ALL' ? { resource: targetResource } : {}),
        ...(targetStartDate ? { startDate: targetStartDate } : {}),
        ...(targetEndDate ? { endDate: targetEndDate } : {}),
      });

      const res: any = await api.get(`/admin/audit-logs?${params.toString()}`);
      if (seq !== auditSeqRef.current) return;
      if (res && (res.success || Array.isArray(res.logs))) {
        setAuditLogs(res.logs || []);
        setAuditTotal(res.total ?? (res.logs?.length || 0));
        setAuditTotalPages(res.totalPages || Math.ceil((res.total || 0) / auditLimit) || 1);
        if (res.page && res.page !== targetPage) {
          setAuditPage(res.page);
        }
        setHasAuditLoaded(true);
        setAuditError(null);
        if (targetPage === 1 && !targetSearch && targetAction === 'ALL') {
          useDashboardCache.getState().setSuperAdmin({
            auditLogs: res.logs || [],
            auditTotal: res.total ?? (res.logs?.length || 0),
            auditTotalPages: res.totalPages || Math.ceil((res.total || 0) / auditLimit) || 1,
          }, user?.id);
        }
      } else {
        setAuditError(toLoadErrorState(res));
      }
    } catch (err: any) {
      if (seq !== auditSeqRef.current) return;
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) return;
      console.error("[AUDIT LOGS LOAD ERROR]", err);
      setAuditError(toLoadErrorState(err));
    } finally {
      if (seq === auditSeqRef.current) {
        setAuditLoading(false);
      }
    }
  };

  const { data: paginatedHistory, meta: historyMeta } = useMemo(
    () => paginateArray(history, historyPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [history, historyPage]
  );

  const { data: paginatedSharing, meta: sharingMeta } = useMemo(
    () => paginateArray(sharingHistory, sharingPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [sharingHistory, sharingPage]
  );

  useEffect(() => {
    const clampedHistory = clampPage(historyPage, history.length, DEFAULT_DASHBOARD_PAGE_SIZE);
    if (clampedHistory !== historyPage) setHistoryPage(clampedHistory);
  }, [history.length, historyPage]);

  useEffect(() => {
    const clampedSharing = clampPage(sharingPage, sharingHistory.length, DEFAULT_DASHBOARD_PAGE_SIZE);
    if (clampedSharing !== sharingPage) setSharingPage(clampedSharing);
  }, [sharingHistory.length, sharingPage]);

  useEffect(() => {
    void Promise.allSettled([fetchHistory(), fetchShareHistory()]);
  }, []);

  useEffect(() => {
    fetchAuditLogs();
  }, [auditPage, filterAction, filterRole, filterStatus, filterResource, filterStartDate, filterEndDate]);

  // Real-time synchronization for audit logs
  useRealtimeSync(['auditLog', 'AuditLog', 'audit_log'], () => {
    fetchAuditLogs();
  });

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setAuditPage(1);
    fetchAuditLogs(1, searchQuery);
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setAuditPage(1);
    fetchAuditLogs(1, '');
  };

  const handleShareApplet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!shareForm.appletName.trim()) {
      toast.error("Applet name is required");
      return;
    }

    setShareLoading(true);
    try {
      const response = await api.post('/share/applet', shareForm);
      if (response && response.success) {
        toast.success(response.message || "Applet shared successfully!");
        fetchShareHistory();
        setShareForm({
          appletName: 'MTS Lab System',
          description: 'Advanced Lab & Repair Management suite with diagnostic records, invoicing, and real-time technician workspaces.',
          visibility: 'PUBLIC',
          sharingTarget: '',
          allowFork: true
        });
      } else {
        toast.error(response?.message || "Failed to share applet");
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred while sharing the applet");
    } finally {
      setShareLoading(false);
    }
  };

  const handleDeleteData = async () => {
    if (confirmText !== 'DELETE') {
      toast.error("Please type DELETE to confirm");
      return;
    }

    setDeleting(true);
    try {
      const res: any = await api.post('/admin/delete-data', {
        password,
        deletionType,
        selectedDate,
        selectedMonth,
        selectedYear,
        startDate,
        endDate
      });
      toast.success(res.message || 'Data deleted successfully');
      setIsDeleteDialogOpen(false);
      setPassword('');
      setConfirmText('');
      fetchHistory();
      fetchAuditLogs();
    } catch (err: any) {
      toast.error(err.message || 'Deletion failed');
    } finally {
      setDeleting(false);
    }
  };

  const getActionBadgeColor = (action: string) => {
    const act = (action || '').toUpperCase();
    if (act.includes('SUCCESS') || act.includes('CREATED') || act.includes('ENABLED')) {
      return 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30';
    }
    if (act.includes('FAILED') || act.includes('DELETED') || act.includes('DISABLED') || act.includes('DENIED') || act.includes('BLOCKED')) {
      return 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30';
    }
    if (act.includes('OTP') || act.includes('PASSWORD') || act.includes('EMAIL') || act.includes('STATUS') || act.includes('ROLE')) {
      return 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30';
    }
    return 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]';
  };

  const formatAuditDetails = (rawDetails?: string | null): { text: string; pairs: Array<{ key: string; value: string }> | null } => {
    const trimmed = typeof rawDetails === 'string' ? rawDetails.trim() : '';
    if (!trimmed) {
      return { text: 'No event description', pairs: null };
    }
    if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const entries = Object.entries(parsed);
          if (entries.length > 0) {
            const pairs = entries.slice(0, 6).map(([key, val]) => {
              const formattedVal =
                val === null || val === undefined
                  ? '—'
                  : typeof val === 'object'
                  ? JSON.stringify(val)
                  : String(val);
              return { key, value: formattedVal };
            });
            return { text: trimmed, pairs };
          }
        }
      } catch {
        // Fallback to raw text when not valid JSON
      }
    }
    return { text: trimmed, pairs: null };
  };

  const formatAuditDateParts = (dateValue: unknown) => {
    const parsed = dateValue ? new Date(dateValue as string | number | Date) : null;
    if (!parsed || Number.isNaN(parsed.getTime())) {
      return { dateStr: 'N/A', timeStr: '', fullStr: 'N/A' };
    }
    return {
      dateStr: format(parsed, 'dd MMM yyyy'),
      timeStr: format(parsed, 'HH:mm:ss'),
      fullStr: format(parsed, 'dd MMM yyyy HH:mm:ss'),
    };
  };

  const showAuditSkeleton = auditLoading && !hasAuditLoaded;
  const isAuditRefreshing = auditLoading && hasAuditLoaded;
  const desktopEdgePad = isCollapsed ? 'px-2.5 2xl:px-3.5' : 'px-2 xl:px-2.5 2xl:px-3';
  const desktopCellPad = isCollapsed ? 'px-2 2xl:px-3' : 'px-1.5 xl:px-2 2xl:px-2.5';

  return (
    <div className="flex-1 min-w-0 w-full max-w-full space-y-6 sm:space-y-8 pb-20">
      {/* Header Banner */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-[var(--surface)] p-4 sm:p-6 lg:p-7 rounded-3xl border border-[var(--line)] shadow-2xs min-w-0">
        <div className="space-y-2 max-w-2xl min-w-0 w-full lg:w-auto">
          <Button 
            variant="ghost" 
            size="sm" 
            className="w-fit gap-1.5 font-bold text-[var(--ink-2)] hover:text-[var(--ink)] rounded-xl px-2.5 h-8 cursor-pointer" 
            onClick={() => navigate(-1)}
          >
            <ArrowLeft className="h-4 w-4 shrink-0" /> Back to Dashboard
          </Button>
          <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-[var(--bad-soft)] border border-[var(--bad)]/30 flex items-center justify-center text-[var(--bad)] shadow-2xs shrink-0 mt-0.5 sm:mt-0">
              <ShieldAlert className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-[var(--ink)] break-words">
                  Super Admin Console
                </h1>
                <Badge className="h-auto min-h-5 whitespace-normal bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 font-extrabold text-[10px]">
                  RESTRICTED PRIVILEGES
                </Badge>
              </div>
              <p className="text-[var(--ink-2)] font-medium text-xs mt-1 leading-relaxed">
                Security surveillance, immutable audit logs, applet federation &amp; system data governance.
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto justify-start sm:justify-end min-w-0">
          <Button
            id="superadmin-goto-surveillance-btn"
            onClick={() => navigate('/dashboard/security-surveillance')}
            className="bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-xs cursor-pointer"
          >
            <Shield className="h-4 w-4 mr-1.5 shrink-0" />
            <span>Security &amp; Surveillance</span>
          </Button>
          <DashboardRefreshButton
            onRefresh={async () => {
              await Promise.allSettled([
                fetchHistory(),
                fetchShareHistory(),
                fetchAuditLogs(),
              ]);
            }}
            size="default"
            label="Refresh Hub"
          />
        </div>
      </div>

      {/* Main Tabs */}
      <Tabs defaultValue="audit-logs" className="space-y-6 min-w-0">
        <TabsList className="bg-[var(--raised)] p-1.5 rounded-2xl border border-[var(--line)] w-full max-w-full flex flex-wrap gap-1.5 h-auto">
          <TabsTrigger value="audit-logs" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-[var(--surface)] data-[state=active]:text-[var(--ink)] data-[state=active]:shadow-sm whitespace-normal text-left">
            <Shield className="h-4 w-4 mr-1.5 text-[var(--brand)] shrink-0" />
            <span>Activity &amp; Security Logs</span>
            <span className="ml-1.5 text-[10px] font-mono font-black bg-[var(--line)] text-[var(--ink-2)] px-1.5 py-0.5 rounded-md tabular-nums">
              {!hasAuditLoaded && auditError ? '—' : auditTotal}
            </span>
          </TabsTrigger>
          <TabsTrigger value="theme-controller" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-[var(--surface)] data-[state=active]:text-[var(--ink)] data-[state=active]:shadow-sm whitespace-normal text-left">
            <Palette className="h-4 w-4 mr-1.5 text-[var(--bad)] shrink-0" />
            <span>Theme Controller</span>
          </TabsTrigger>
          <TabsTrigger value="permanent-deletion" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-[var(--surface)] data-[state=active]:text-[var(--ink)] data-[state=active]:shadow-sm whitespace-normal text-left">
            <Trash2 className="h-4 w-4 mr-1.5 text-[var(--bad)] shrink-0" />
            <span>Permanent Deletion</span>
          </TabsTrigger>
          <TabsTrigger value="staff-directory" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-[var(--surface)] data-[state=active]:text-[var(--ink)] data-[state=active]:shadow-sm whitespace-normal text-left">
            <Users className="h-4 w-4 mr-1.5 text-[var(--brand)] shrink-0" />
            <span>Staff Directory</span>
          </TabsTrigger>
          <TabsTrigger value="slideshow-cms" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-[var(--surface)] data-[state=active]:text-[var(--ink)] data-[state=active]:shadow-sm whitespace-normal text-left">
            <Layers className="h-4 w-4 mr-1.5 text-[var(--brand)] shrink-0" />
            <span>Hero Slideshow CMS</span>
          </TabsTrigger>
          <TabsTrigger value="data-wipe" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-[var(--surface)] data-[state=active]:text-[var(--ink)] data-[state=active]:shadow-sm whitespace-normal text-left">
            <ShieldAlert className="h-4 w-4 mr-1.5 text-[var(--warn)] shrink-0" />
            <span>System Data Purge</span>
          </TabsTrigger>
          <TabsTrigger value="applet-sharing" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-[var(--surface)] data-[state=active]:text-[var(--ink)] data-[state=active]:shadow-sm whitespace-normal text-left">
            <FileDown className="h-4 w-4 mr-1.5 text-[var(--info)] shrink-0" />
            <span>Federation &amp; Sharing</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab: Slideshow CMS */}
        <TabsContent value="slideshow-cms" className="space-y-6">
          <SlideshowManagement />
        </TabsContent>

        {/* Tab: Global Theme Controller */}
        <TabsContent value="theme-controller" className="space-y-6">
          <ThemeController />
        </TabsContent>

        {/* Tab: Permanent Deletion Controls Hub */}
        <TabsContent value="permanent-deletion" className="space-y-6">
          <PermanentDeletionHub />
        </TabsContent>

        {/* Tab: Staff Directory Embedded */}
        <TabsContent value="staff-directory" className="space-y-6 min-w-0">
          <StaffManagement />
        </TabsContent>

        {/* Tab 1: Activity & Security Logs */}
        <TabsContent value="audit-logs" className="space-y-6 min-w-0">
          <Card className="py-0 gap-0 rounded-3xl sm:rounded-[32px] border border-[var(--line)] shadow-sm bg-[var(--surface)] overflow-hidden min-w-0">
            <CardHeader className="p-5 sm:p-7 lg:p-8 bg-[var(--raised)] border-b border-[var(--line)] text-[var(--ink)] flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Badge className="bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30 text-[10px] font-bold">
                    IMMUTABLE AUDIT TRAIL
                  </Badge>
                </div>
                <CardTitle className="text-xl sm:text-2xl font-black mt-2 text-[var(--ink)]">Security &amp; Activity Surveillance</CardTitle>
                <CardDescription className="text-[var(--ink-2)] text-xs font-semibold">
                  Real-time recording of logins, 2FA verifications, password updates, role mutations, and system events.
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full lg:w-auto justify-start lg:justify-end">
                {isSuperAdmin && selectedLogIds.length > 0 && (
                  <Tooltip content="Bulk delete selected log records" side="bottom">
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => setIsBulkDeleteOpen(true)}
                      className="h-10 px-3.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold gap-2 cursor-pointer shadow-lg shadow-rose-600/20"
                    >
                      <Trash2 className="h-3.5 w-3.5 shrink-0" />
                      <span>Delete Selected ({selectedLogIds.length})</span>
                    </Button>
                  </Tooltip>
                )}
                {isSuperAdmin && (
                  <Tooltip content="Safely clear logs by category" side="bottom">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setIsClearLogsOpen(true)}
                      className="h-10 px-3.5 bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 hover:opacity-90 rounded-xl text-xs font-bold gap-2 cursor-pointer transition-colors"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 text-[var(--bad)] shrink-0" />
                      <span>Clear Logs</span>
                    </Button>
                  </Tooltip>
                )}
                <Tooltip content="Synchronize audit logs from database" side="bottom">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => fetchAuditLogs()}
                    disabled={auditLoading}
                    className="h-10 px-3.5 bg-[var(--surface)] text-[var(--ink)] border-[var(--line-strong)] hover:bg-[var(--line)] rounded-xl text-xs font-bold gap-2 cursor-pointer transition-colors"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${auditLoading ? 'animate-spin text-[var(--brand)]' : 'text-[var(--ink-2)]'}`} />
                    <span>Sync</span>
                  </Button>
                </Tooltip>
                <div className="px-3.5 py-2 bg-[var(--surface)] rounded-2xl border border-[var(--line)] text-right ml-auto sm:ml-0">
                  <div className="text-[10px] uppercase font-bold text-[var(--ink-2)]">Total Entries</div>
                  <div className="text-lg sm:text-xl font-black text-[var(--ok)] tabular-nums">
                    {!hasAuditLoaded && auditError ? '—' : auditTotal.toLocaleString()}
                  </div>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-4 sm:p-6 lg:p-8 space-y-5 sm:space-y-6 min-w-0">
              {/* Search & Filter Bar */}
              <div className="flex flex-col gap-3 bg-[var(--raised)] p-3.5 sm:p-4 rounded-2xl border border-[var(--line)] min-w-0">
                <form onSubmit={handleSearchSubmit} className="w-full flex flex-col sm:flex-row gap-2 min-w-0">
                  <div className="relative flex-1 min-w-0">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-3)] pointer-events-none" />
                    <Input 
                      placeholder="Search action, email, user, IP, resource..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full min-w-0 pl-10 pr-8 h-11 bg-[var(--surface)] rounded-xl border-[var(--line)] text-xs font-semibold"
                    />
                    {searchQuery && (
                      <Tooltip content="Clear search" side="top">
                        <button
                          type="button"
                          onClick={handleClearSearch}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-3)] hover:text-[var(--ink-2)] text-xs font-bold p-1 cursor-pointer"
                          aria-label="Clear search"
                        >
                          ✕
                        </button>
                      </Tooltip>
                    )}
                  </div>
                  <Button type="submit" size="sm" className="h-11 px-5 rounded-xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold text-xs cursor-pointer shrink-0">
                    Search
                  </Button>
                </form>

                <div className="grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 items-center min-w-0">
                  {/* Action Filter */}
                  <select 
                    aria-label="Filter by action"
                    value={filterAction} 
                    onChange={(e) => { setFilterAction(e.target.value); setAuditPage(1); }}
                    className="w-full min-w-0 h-11 px-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--ink-2)] outline-none"
                  >
                    <option value="ALL">All Actions</option>
                    <option value="LOGIN_SUCCESS">Login Success</option>
                    <option value="LOGIN_FAILED">Login Failed</option>
                    <option value="OTP_REQUESTED">OTP Requested</option>
                    <option value="OTP_VERIFICATION_SUCCESS">OTP Verified</option>
                    <option value="OTP_VERIFICATION_FAILED">OTP Failed</option>
                    <option value="PASSWORD_CHANGED">Password Changed</option>
                    <option value="PASSWORD_RESET">Password Reset</option>
                    <option value="EMAIL_CHANGED">Email Changed</option>
                    <option value="USER_CREATED">User Created</option>
                    <option value="USER_UPDATED">User Updated</option>
                    <option value="USER_DELETED">User Deleted</option>
                    <option value="ROLE_CHANGED">Role Changed</option>
                    <option value="REPAIR_CREATED">Repair Created</option>
                    <option value="REPAIR_STATUS_CHANGED">Repair Status Changed</option>
                    <option value="LOGOUT">Logout</option>
                  </select>

                  {/* Role Filter */}
                  <select 
                    aria-label="Filter by role"
                    value={filterRole} 
                    onChange={(e) => { setFilterRole(e.target.value); setAuditPage(1); }}
                    className="w-full min-w-0 h-11 px-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--ink-2)] outline-none"
                  >
                    <option value="ALL">All Roles</option>
                    <option value="SUPER_ADMIN">Super Admin</option>
                    <option value="ADMIN">Admin</option>
                    <option value="MANAGER">Manager</option>
                    <option value="RECEPTIONIST">Receptionist</option>
                    <option value="LEAD_TECHNICIAN">Lead Technician</option>
                    <option value="TECHNICIAN">Technician</option>
                    <option value="TECHNICAL_ASSISTANT">Technical Assistant</option>
                    <option value="CUSTOMER">Customer</option>
                  </select>

                  {/* Status Filter */}
                  <select 
                    aria-label="Filter by status"
                    value={filterStatus} 
                    onChange={(e) => { setFilterStatus(e.target.value); setAuditPage(1); }}
                    className="w-full min-w-0 h-11 px-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--ink-2)] outline-none"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="SUCCESS">Success</option>
                    <option value="FAILED">Failed</option>
                  </select>

                  {/* Resource Filter */}
                  <select 
                    aria-label="Filter by resource"
                    value={filterResource} 
                    onChange={(e) => { setFilterResource(e.target.value); setAuditPage(1); }}
                    className="w-full min-w-0 h-11 px-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-xs font-bold text-[var(--ink-2)] outline-none"
                  >
                    <option value="ALL">All Resources</option>
                    <option value="AUTH">AUTH</option>
                    <option value="USER">USER</option>
                    <option value="REPAIR">REPAIR</option>
                    <option value="CUSTOMER">CUSTOMER</option>
                    <option value="INVENTORY">INVENTORY</option>
                    <option value="PAYMENT">PAYMENT</option>
                  </select>

                  {/* Date Range Filters */}
                  <div className="flex items-center gap-1.5 bg-[var(--surface)] border border-[var(--line)] rounded-xl px-2.5 h-11 min-w-0">
                    <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase shrink-0">From</span>
                    <input
                      aria-label="Filter start date"
                      type="date"
                      value={filterStartDate}
                      onChange={(e) => { setFilterStartDate(e.target.value); setAuditPage(1); }}
                      className="w-full min-w-0 text-xs font-bold text-[var(--ink-2)] bg-transparent outline-none cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 bg-[var(--surface)] border border-[var(--line)] rounded-xl px-2.5 h-11 min-w-0">
                    <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase shrink-0">To</span>
                    <input
                      aria-label="Filter end date"
                      type="date"
                      value={filterEndDate}
                      onChange={(e) => { setFilterEndDate(e.target.value); setAuditPage(1); }}
                      className="w-full min-w-0 text-xs font-bold text-[var(--ink-2)] bg-transparent outline-none cursor-pointer"
                    />
                  </div>
                </div>

                {hasActiveFilters && (
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleResetFilters}
                      className="h-9 px-3.5 rounded-xl border-dashed border-[var(--line-strong)] text-xs font-bold text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] cursor-pointer"
                    >
                      Reset Filters
                    </Button>
                  </div>
                )}
              </div>

              {/* Audit Logs Data Container: Skeleton on initial load; retained rows during refresh */}
              {showAuditSkeleton ? (
                <SuperAdminAuditTableSkeleton
                  rows={6}
                  isSuperAdmin={isSuperAdmin}
                  isCollapsed={isCollapsed}
                />
              ) : (
                <div
                  aria-busy={isAuditRefreshing}
                  className="border border-[var(--line)] rounded-2xl overflow-hidden min-w-0 w-full bg-[var(--surface)]"
                >
                  {auditError && auditLogs.length === 0 ? (
                    <div className="p-4 sm:p-6">
                      <ErrorState
                        compact
                        title="Couldn't load audit logs"
                        message={auditError.message}
                        onRetry={auditError.forbidden ? undefined : () => fetchAuditLogs()}
                      />
                    </div>
                  ) : auditLogs.length === 0 ? (
                    <div className="py-12 px-4 text-center text-[var(--ink-3)]">
                      <Activity className="h-8 w-8 mx-auto mb-2 opacity-30 shrink-0" />
                      <p className="font-semibold text-xs text-[var(--ink-2)]">
                        {hasActiveFilters ? 'No audit logs matching current filter criteria' : 'No audit logs recorded in system yet'}
                      </p>
                      {hasActiveFilters && (
                        <div className="mt-2">
                          <p className="text-[11px] text-[var(--ink-3)] mb-2">Try adjusting search keywords or clearing active filters.</p>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={handleResetFilters}
                            className="h-8 px-3 text-xs font-bold cursor-pointer"
                          >
                            Reset All Filters
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className={isAuditRefreshing ? 'opacity-65 transition-opacity pointer-events-none' : 'transition-opacity'}>
                      {auditError && (
                        <div className="p-3 sm:p-4 border-b border-[var(--line)]">
                          <ErrorState
                            inline
                            title="Couldn't refresh audit logs"
                            message={auditError.message}
                            onRetry={auditError.forbidden ? undefined : () => fetchAuditLogs()}
                          />
                        </div>
                      )}
                      {/* Mobile & Tablet (< 1280px / xl): Structured Responsive Cards with all 7 fields */}
                      <div className="xl:hidden">
                        {isSuperAdmin && auditLogs.length > 0 && (
                          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-[var(--raised)] border-b border-[var(--line)]">
                            <button
                              type="button"
                              onClick={handleToggleSelectAll}
                              className="inline-flex items-center gap-2 text-xs font-bold text-[var(--ink-2)] cursor-pointer py-1 px-1.5 rounded-lg hover:bg-[var(--line)] transition-colors"
                            >
                              {selectedLogIds.length === auditLogs.length ? (
                                <CheckSquare className="h-4 w-4 text-[var(--brand)] shrink-0" />
                              ) : (
                                <Square className="h-4 w-4 text-[var(--ink-3)] shrink-0" />
                              )}
                              <span>
                                {selectedLogIds.length === auditLogs.length
                                  ? 'Deselect all on page'
                                  : `Select all on page (${auditLogs.length})`}
                              </span>
                            </button>
                            {selectedLogIds.length > 0 && (
                              <span className="text-[11px] font-bold text-[var(--brand)] tabular-nums">
                                {selectedLogIds.length} selected
                              </span>
                            )}
                          </div>
                        )}

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 min-w-0">
                          {auditLogs.map((log) => {
                            const { fullStr } = formatAuditDateParts(log.createdAt);
                            const parsedDetails = formatAuditDetails(log.details);
                            const actorName = log.userName || log.user?.name || 'System';
                            const actorEmail = log.userEmail || log.user?.email || 'N/A';
                            const actorRole = log.userRole || log.user?.role;
                            const deviceLabel = log.deviceInfo || log.userAgent || 'Terminal';
                            const isSelected = selectedLogIds.includes(log.id);

                            return (
                              <article
                                key={log.id}
                                className={`rounded-2xl border p-3.5 sm:p-4 space-y-3 min-w-0 transition-colors ${
                                  isSelected
                                    ? 'border-[var(--brand)]/30 bg-[var(--brand-soft)]'
                                    : 'border-[var(--line)] bg-[var(--raised)]'
                                }`}
                              >
                                {/* Field 1 & 2: Action & Timestamp */}
                                <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                                  <div className="flex items-start gap-2 min-w-0 flex-1">
                                    {isSuperAdmin && (
                                      <Tooltip content="Select log for deletion" side="top">
                                        <button
                                          type="button"
                                          onClick={() => handleToggleSelectLog(log.id)}
                                          className="h-8 w-8 -ml-1 -mt-0.5 flex items-center justify-center hover:bg-[var(--line)] rounded-lg cursor-pointer transition-colors shrink-0"
                                          aria-label={`Select audit log ${log.action}`}
                                        >
                                          {isSelected ? (
                                            <CheckSquare className="h-4 w-4 text-[var(--brand)] shrink-0" />
                                          ) : (
                                            <Square className="h-4 w-4 text-[var(--ink-3)] shrink-0" />
                                          )}
                                        </button>
                                      </Tooltip>
                                    )}
                                    <div className="min-w-0 space-y-0.5">
                                      <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--ink-3)]">
                                        Action
                                      </span>
                                      <span
                                        className={`inline-flex max-w-full items-start gap-1.5 px-2.5 py-1 rounded-xl text-[10px] font-black border leading-tight ${getActionBadgeColor(log.action)}`}
                                      >
                                        {log.status === 'SUCCESS' ? (
                                          <CheckCircle className="h-3 w-3 mt-0.5 text-[var(--ok)] shrink-0" />
                                        ) : (
                                          <XCircle className="h-3 w-3 mt-0.5 text-[var(--bad)] shrink-0" />
                                        )}
                                        <span className="min-w-0 break-words [overflow-wrap:anywhere]">{log.action}</span>
                                      </span>
                                    </div>
                                  </div>

                                  <div className="text-left sm:text-right shrink-0">
                                    <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--ink-3)]">
                                      Timestamp
                                    </span>
                                    <span className="font-mono text-[11px] font-semibold text-[var(--ink-2)] tabular-nums">
                                      {fullStr}
                                    </span>
                                  </div>
                                </div>

                                {/* Field 3 & 4: Actor/Role & Resource */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-[var(--line)] min-w-0">
                                  <div className="min-w-0 space-y-1">
                                    <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--ink-3)]">
                                      Actor / Role
                                    </span>
                                    <div className="font-bold text-xs text-[var(--ink)] leading-snug break-words [overflow-wrap:anywhere]">
                                      {actorName}
                                    </div>
                                    <div className="text-[11px] text-[var(--ink-2)] leading-snug break-all [overflow-wrap:anywhere]">
                                      {actorEmail}
                                    </div>
                                    {actorRole && (
                                      <div className="pt-0.5">
                                        <Badge className="h-auto min-h-5 max-w-full whitespace-normal break-words text-left text-[9px] font-black leading-tight bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)] px-1.5 py-0.5 rounded-md">
                                          {actorRole}
                                        </Badge>
                                      </div>
                                    )}
                                  </div>

                                  <div className="min-w-0 space-y-1">
                                    <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--ink-3)]">
                                      Resource
                                    </span>
                                    <div>
                                      <Badge className="h-auto min-h-5 max-w-full whitespace-normal break-words text-[10px] font-bold bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30 px-2 py-0.5 rounded-md">
                                        {log.resource || 'SYSTEM'}
                                      </Badge>
                                    </div>
                                    {log.resourceId && (
                                      <div className="font-mono text-[10px] leading-snug text-[var(--ink-2)] break-all [overflow-wrap:anywhere]">
                                        ID: {log.resourceId}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Field 5: Details */}
                                <div className="p-2.5 sm:p-3 rounded-xl bg-[var(--surface)] border border-[var(--line)] space-y-1 min-w-0">
                                  <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--ink-3)]">
                                    Details
                                  </span>
                                  {parsedDetails.pairs ? (
                                    <div className="space-y-1 text-[11px] leading-relaxed text-[var(--ink-2)]">
                                      {parsedDetails.pairs.map((pair) => (
                                        <div key={pair.key} className="break-words [overflow-wrap:anywhere]">
                                          <span className="font-bold text-[var(--ink)]">{pair.key}:</span>{' '}
                                          <span>{pair.value}</span>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <p className="text-xs leading-relaxed text-[var(--ink-2)] break-words [overflow-wrap:anywhere]">
                                      {parsedDetails.text}
                                    </p>
                                  )}
                                </div>

                                {/* Field 6 & 7: IP / Device & Actions */}
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[var(--line)] min-w-0">
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--ink-3)]">
                                      IP / Device
                                    </span>
                                    <div className="font-mono text-[11px] font-semibold text-[var(--ink-2)] break-words">
                                      {log.ipAddress || '127.0.0.1'}
                                    </div>
                                    <div className="text-[10px] leading-snug text-[var(--ink-2)] break-words [overflow-wrap:anywhere]">
                                      {deviceLabel}
                                    </div>
                                  </div>

                                  <div className="flex flex-col items-end gap-0.5 shrink-0">
                                    <span className="text-[9px] font-bold uppercase tracking-wider text-[var(--ink-3)]">
                                      Actions
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <Tooltip content="Inspect log details" side="top">
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className="h-9 w-9 p-0 rounded-xl border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--raised)] cursor-pointer"
                                          onClick={() => setSelectedLog(log)}
                                          aria-label="Inspect log details"
                                        >
                                          <Eye className="h-4 w-4 text-[var(--ink-2)] shrink-0" />
                                        </Button>
                                      </Tooltip>
                                      {isSuperAdmin && (
                                        <Tooltip content="Permanently Delete Log Record (Super Admin)" side="top" maxWidth={260}>
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            className="h-9 w-9 p-0 rounded-xl border-[var(--bad)]/30 bg-[var(--surface)] hover:bg-[var(--bad-soft)] text-[var(--bad)] cursor-pointer"
                                            onClick={() => {
                                              setTargetDeleteLog(log);
                                              setIsSingleDeleteOpen(true);
                                            }}
                                            aria-label="Delete audit log record"
                                          >
                                            <Trash2 className="h-4 w-4 shrink-0" />
                                          </Button>
                                        </Tooltip>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      </div>

                      {/* Laptop & Desktop (>= 1280px / xl): Fixed 7-Column Full-Width Table with Zero Horizontal Scroll */}
                      <div className="hidden xl:block mts-table-scroll min-w-0 w-full">
                        <table className="w-full min-w-0 xl:min-w-0 table-fixed text-left text-xs border-collapse">
                          <colgroup>
                            {isSuperAdmin ? (
                              <>
                                <col className="w-[4%]" />
                                <col className="w-[11%]" />
                                <col className="w-[14%]" />
                                <col className="w-[17%]" />
                                <col className="w-[12%]" />
                                <col className="w-[21.5%]" />
                                <col className="w-[11%]" />
                                <col className="w-[9.5%]" />
                              </>
                            ) : (
                              <>
                                <col className="w-[11.5%]" />
                                <col className="w-[14.5%]" />
                                <col className="w-[17.5%]" />
                                <col className="w-[12.5%]" />
                                <col className="w-[23%]" />
                                <col className="w-[11.5%]" />
                                <col className="w-[9.5%]" />
                              </>
                            )}
                          </colgroup>
                          <thead>
                            <tr className="bg-[var(--raised)] border-b border-[var(--line)] font-bold text-[var(--ink-2)] uppercase tracking-wider text-[10px]">
                              {isSuperAdmin && (
                                <th className="py-3.5 px-2 text-center">
                                  <Tooltip content={selectedLogIds.length === auditLogs.length && auditLogs.length > 0 ? 'Deselect all' : 'Select all logs on page'} side="top">
                                    <button
                                      type="button"
                                      onClick={handleToggleSelectAll}
                                      className="p-1 hover:bg-[var(--line)] rounded cursor-pointer transition-colors"
                                      aria-label={selectedLogIds.length === auditLogs.length && auditLogs.length > 0 ? 'Deselect all logs on page' : 'Select all logs on page'}
                                    >
                                      {auditLogs.length > 0 && selectedLogIds.length === auditLogs.length ? (
                                        <CheckSquare className="h-4 w-4 text-[var(--brand)] shrink-0" />
                                      ) : (
                                        <Square className="h-4 w-4 text-[var(--ink-3)] shrink-0" />
                                      )}
                                    </button>
                                  </Tooltip>
                                </th>
                              )}
                              <th className={`py-3.5 ${desktopEdgePad} leading-tight`}>Timestamp</th>
                              <th className={`py-3.5 ${desktopCellPad} leading-tight`}>Action</th>
                              <th className={`py-3.5 ${desktopCellPad} leading-tight`}>Actor / Role</th>
                              <th className={`py-3.5 ${desktopCellPad} leading-tight`}>Resource</th>
                              <th className={`py-3.5 ${desktopCellPad} leading-tight`}>Details</th>
                              <th className={`py-3.5 ${desktopCellPad} leading-tight`}>IP / Device</th>
                              <th className={`py-3.5 ${desktopEdgePad} text-center leading-tight`}>Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--line)]">
                            {auditLogs.map((log) => {
                              const { dateStr, timeStr, fullStr } = formatAuditDateParts(log.createdAt);
                              const parsedDetails = formatAuditDetails(log.details);
                              const actorName = log.userName || log.user?.name || 'System';
                              const actorEmail = log.userEmail || log.user?.email || 'N/A';
                              const actorRole = log.userRole || log.user?.role;
                              const deviceLabel = log.deviceInfo || log.userAgent || 'Terminal';

                              return (
                                <tr
                                  key={log.id}
                                  className={`hover:bg-[var(--raised)] transition-colors ${
                                    selectedLogIds.includes(log.id) ? 'bg-[var(--brand-soft)]' : ''
                                  }`}
                                >
                                  {isSuperAdmin && (
                                    <td className="py-3.5 px-2 text-center align-top">
                                      <Tooltip content="Select log for deletion" side="top">
                                        <button
                                          type="button"
                                          onClick={() => handleToggleSelectLog(log.id)}
                                          className="p-1 hover:bg-[var(--line)] rounded cursor-pointer transition-colors"
                                          aria-label={`Select audit log ${log.action}`}
                                        >
                                          {selectedLogIds.includes(log.id) ? (
                                            <CheckSquare className="h-4 w-4 text-[var(--brand)] shrink-0" />
                                          ) : (
                                            <Square className="h-4 w-4 text-[var(--ink-3)] shrink-0" />
                                          )}
                                        </button>
                                      </Tooltip>
                                    </td>
                                  )}

                                  {/* 1. TIMESTAMP */}
                                  <td className={`py-3.5 ${desktopEdgePad} align-top text-[var(--ink-2)] font-mono text-[11px] tabular-nums leading-snug`}>
                                    <Tooltip content={fullStr} side="top">
                                      <div>
                                        <div className="font-semibold text-[var(--ink)]">{dateStr}</div>
                                        {timeStr && (
                                          <div className="text-[10px] text-[var(--ink-2)] mt-0.5">{timeStr}</div>
                                        )}
                                      </div>
                                    </Tooltip>
                                  </td>

                                  {/* 2. ACTION */}
                                  <td className={`py-3.5 ${desktopCellPad} align-top min-w-0`}>
                                    <span
                                      className={`inline-flex max-w-full items-start gap-1.5 px-2 py-1 rounded-xl text-[10px] font-black border leading-tight text-left ${getActionBadgeColor(log.action)}`}
                                    >
                                      {log.status === 'SUCCESS' ? (
                                        <CheckCircle className="h-3 w-3 mt-0.5 text-[var(--ok)] shrink-0" />
                                      ) : (
                                        <XCircle className="h-3 w-3 mt-0.5 text-[var(--bad)] shrink-0" />
                                      )}
                                      <span className="min-w-0 break-words [overflow-wrap:anywhere]">{log.action}</span>
                                    </span>
                                  </td>

                                  {/* 3. ACTOR / ROLE */}
                                  <td className={`py-3.5 ${desktopCellPad} align-top min-w-0`}>
                                    <Tooltip content={actorName} side="top" maxWidth={260}>
                                      <div className="font-bold text-[var(--ink)] leading-snug break-words [overflow-wrap:anywhere]">
                                        {actorName}
                                      </div>
                                    </Tooltip>
                                    <Tooltip content={actorEmail} side="bottom" maxWidth={280}>
                                      <div className="text-[10px] text-[var(--ink-2)] leading-snug break-all [overflow-wrap:anywhere] mt-0.5">
                                        {actorEmail}
                                      </div>
                                    </Tooltip>
                                    {actorRole && (
                                      <div className="mt-1.5">
                                        <Badge className="h-auto min-h-5 max-w-full whitespace-normal break-words text-left text-[9px] font-black leading-tight bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)] px-1.5 py-0.5 rounded-md">
                                          {actorRole}
                                        </Badge>
                                      </div>
                                    )}
                                  </td>

                                  {/* 4. RESOURCE */}
                                  <td className={`py-3.5 ${desktopCellPad} align-top min-w-0`}>
                                    <div>
                                      <Badge className="h-auto min-h-5 max-w-full whitespace-normal break-words text-[10px] font-bold bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30 px-2 py-0.5 rounded-md">
                                        {log.resource || 'SYSTEM'}
                                      </Badge>
                                    </div>
                                    {log.resourceId && (
                                      <Tooltip content={`ID: ${log.resourceId}`} side="top" maxWidth={280}>
                                        <div className="font-mono text-[10px] leading-snug text-[var(--ink-2)] break-all [overflow-wrap:anywhere] mt-1">
                                          ID: {log.resourceId}
                                        </div>
                                      </Tooltip>
                                    )}
                                  </td>

                                  {/* 5. DETAILS */}
                                  <td className={`py-3.5 ${desktopCellPad} align-top min-w-0 font-medium text-[var(--ink-2)]`}>
                                    {parsedDetails.pairs ? (
                                      <Tooltip content={parsedDetails.text} side="top" maxWidth={340}>
                                        <div className="line-clamp-3 text-[11px] leading-relaxed break-words [overflow-wrap:anywhere]">
                                          {parsedDetails.pairs.map((pair, idx) => (
                                            <span key={pair.key} className="mr-2 inline-block break-words [overflow-wrap:anywhere]">
                                              <span className="font-bold text-[var(--ink)]">{pair.key}:</span>{' '}
                                              <span>{pair.value}</span>
                                              {idx < parsedDetails.pairs!.length - 1 ? ' •' : ''}
                                            </span>
                                          ))}
                                        </div>
                                      </Tooltip>
                                    ) : (
                                      <Tooltip content={parsedDetails.text} side="top" maxWidth={340}>
                                        <p className="line-clamp-3 text-xs leading-relaxed break-words [overflow-wrap:anywhere]">
                                          {parsedDetails.text}
                                        </p>
                                      </Tooltip>
                                    )}
                                  </td>

                                  {/* 6. IP / DEVICE */}
                                  <td className={`py-3.5 ${desktopCellPad} align-top min-w-0 text-[11px] text-[var(--ink-2)]`}>
                                    <div className="font-mono font-semibold text-[var(--ink-2)] break-words">
                                      {log.ipAddress || '127.0.0.1'}
                                    </div>
                                    <Tooltip content={deviceLabel} side="top" maxWidth={280}>
                                      <div className="text-[10px] leading-snug text-[var(--ink-2)] break-words [overflow-wrap:anywhere] mt-0.5">
                                        {deviceLabel}
                                      </div>
                                    </Tooltip>
                                  </td>

                                  {/* 7. ACTIONS */}
                                  <td className={`py-3.5 ${desktopEdgePad} align-top text-center`}>
                                    <div className="flex items-center justify-center gap-1">
                                      <Tooltip content="Inspect log details" side="top">
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          className="h-8 w-8 p-0 rounded-lg hover:bg-[var(--line)] cursor-pointer shrink-0"
                                          onClick={() => setSelectedLog(log)}
                                          aria-label="Inspect log details"
                                        >
                                          <Eye className="h-4 w-4 text-[var(--ink-2)] shrink-0" />
                                        </Button>
                                      </Tooltip>
                                      {isSuperAdmin && (
                                        <Tooltip content="Permanently Delete Log Record (Super Admin)" side="top" maxWidth={260}>
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            className="h-8 w-8 p-0 rounded-lg hover:bg-[var(--bad-soft)] text-[var(--bad)] hover:text-[var(--bad)] cursor-pointer shrink-0"
                                            onClick={() => {
                                              setTargetDeleteLog(log);
                                              setIsSingleDeleteOpen(true);
                                            }}
                                            aria-label="Delete audit log record"
                                          >
                                            <Trash2 className="h-4 w-4 shrink-0" />
                                          </Button>
                                        </Tooltip>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Pagination footer */}
                  {!(auditError && auditLogs.length === 0) && (
                    <div className="bg-[var(--raised)] p-3.5 sm:p-4 border-t border-[var(--line)] flex flex-col sm:flex-row justify-between items-center gap-3">
                      <div className="text-xs text-[var(--ink-2)] font-semibold tabular-nums text-center sm:text-left">
                        Page <b>{auditPage}</b> of <b>{auditTotalPages}</b> &bull; Showing{' '}
                        <b>{auditTotal === 0 ? 0 : (auditPage - 1) * auditLimit + 1}</b>–<b>{Math.min(auditPage * auditLimit, auditTotal)}</b> of{' '}
                        <b>{auditTotal}</b> logs
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={auditPage <= 1 || auditLoading}
                          onClick={() => setAuditPage(p => Math.max(1, p - 1))}
                          className="h-9 px-3 rounded-xl font-bold text-xs shrink-0 cursor-pointer"
                        >
                          <ChevronLeft className="h-4 w-4 mr-1 shrink-0" /> Previous
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={auditPage >= auditTotalPages || auditLoading}
                          onClick={() => setAuditPage(p => Math.min(auditTotalPages, p + 1))}
                          className="h-9 px-3 rounded-xl font-bold text-xs shrink-0 cursor-pointer"
                        >
                          Next <ChevronRight className="h-4 w-4 ml-1 shrink-0" />
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: System Data Purge */}
        <TabsContent value="data-wipe" className="space-y-6 min-w-0">
          <div className="grid lg:grid-cols-3 gap-6 lg:gap-8 min-w-0">
            <div className="lg:col-span-2 space-y-6 lg:space-y-8 min-w-0">
              <Card className="py-0 gap-0 rounded-3xl sm:rounded-[32px] border border-[var(--line)] shadow-sm overflow-hidden bg-[var(--surface)] min-w-0">
                <CardHeader className="bg-[var(--raised)] border-b border-[var(--line)] p-5 sm:p-8 text-[var(--ink)]">
                  <div className="flex justify-between items-center gap-3">
                    <div className="min-w-0">
                      <CardTitle className="text-xl sm:text-2xl font-black text-[var(--ink)]">Forensic Data Management</CardTitle>
                      <CardDescription className="text-[var(--ink-2)] font-bold uppercase tracking-widest text-[10px]">Select targeted deletion parameters</CardDescription>
                    </div>
                    <div className="p-2.5 sm:p-3 bg-[var(--bad-soft)] border border-[var(--bad)]/30 rounded-2xl shrink-0">
                      <Activity className="h-5 w-5 sm:h-6 sm:w-6 text-[var(--bad)]" />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-5 sm:p-8 min-w-0">
                  <Tabs defaultValue="ALL" onValueChange={(v) => setDeletionType(v as any)}>
                    <TabsList className="grid grid-cols-2 sm:grid-cols-5 h-auto min-h-12 rounded-2xl bg-[var(--raised)] p-1.5 gap-1 mb-6">
                      <TabsTrigger value="ALL" className="rounded-xl font-bold uppercase text-[10px] tracking-wider py-2 data-[state=active]:bg-[var(--surface)] data-[state=active]:text-[var(--ink)] text-[var(--ink-2)] data-[state=active]:shadow-sm">Global</TabsTrigger>
                      <TabsTrigger value="DATE" className="rounded-xl font-bold uppercase text-[10px] tracking-wider py-2 data-[state=active]:bg-[var(--surface)] data-[state=active]:text-[var(--ink)] text-[var(--ink-2)] data-[state=active]:shadow-sm">Daily</TabsTrigger>
                      <TabsTrigger value="MONTH" className="rounded-xl font-bold uppercase text-[10px] tracking-wider py-2 data-[state=active]:bg-[var(--surface)] data-[state=active]:text-[var(--ink)] text-[var(--ink-2)] data-[state=active]:shadow-sm">Monthly</TabsTrigger>
                      <TabsTrigger value="YEAR" className="rounded-xl font-bold uppercase text-[10px] tracking-wider py-2 data-[state=active]:bg-[var(--surface)] data-[state=active]:text-[var(--ink)] text-[var(--ink-2)] data-[state=active]:shadow-sm">Yearly</TabsTrigger>
                      <TabsTrigger value="RANGE" className="col-span-2 sm:col-span-1 rounded-xl font-bold uppercase text-[10px] tracking-wider py-2 data-[state=active]:bg-[var(--surface)] data-[state=active]:text-[var(--ink)] text-[var(--ink-2)] data-[state=active]:shadow-sm">Range</TabsTrigger>
                    </TabsList>

                    <div className="min-h-[140px] flex items-center justify-center bg-[var(--raised)] rounded-2xl sm:rounded-[32px] p-5 sm:p-8 border border-dashed border-[var(--line)] min-w-0">
                      <AnimatePresence mode="wait">
                        {deletionType === 'ALL' && (
                          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="text-center space-y-4">
                            <FileWarning className="mx-auto h-12 w-12 text-[var(--bad)]" />
                            <div className="space-y-1">
                              <p className="font-black text-lg sm:text-xl text-[var(--ink)] leading-tight">COMPLETE SYSTEM DATA WIPE</p>
                              <p className="text-[var(--ink-2)] font-bold text-xs sm:text-sm">Targets: Every repair, customer, and transactional record.</p>
                            </div>
                          </motion.div>
                        )}
                        {deletionType === 'DATE' && (
                          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className="w-full flex flex-col items-center gap-4">
                            <Label className="text-xs font-black uppercase tracking-widest text-[var(--ink-3)]">Select Specific Day</Label>
                            <Input 
                              type="date" 
                              className="h-14 w-full max-w-sm rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-xl font-bold text-base sm:text-lg text-center" 
                              value={selectedDate}
                              onChange={e => setSelectedDate(e.target.value)}
                            />
                          </motion.div>
                        )}
                        {deletionType === 'MONTH' && (
                          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className="w-full flex flex-col items-center gap-4">
                            <Label className="text-xs font-black uppercase tracking-widest text-[var(--ink-3)]">Select Month</Label>
                            <Input 
                              type="month" 
                              className="h-14 w-full max-w-sm rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-xl font-bold text-base sm:text-lg text-center" 
                              value={selectedMonth}
                              onChange={e => setSelectedMonth(e.target.value)}
                            />
                          </motion.div>
                        )}
                        {deletionType === 'YEAR' && (
                          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className="w-full flex shrink-0 flex-col items-center gap-4">
                            <Label className="text-xs font-black uppercase tracking-widest text-[var(--ink-3)]">Select Year</Label>
                            <Input 
                              type="number" 
                              min="2020" 
                              max="2030" 
                              className="h-14 w-full max-w-sm rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-xl font-bold text-base sm:text-lg text-center" 
                              value={selectedYear}
                              onChange={e => setSelectedYear(e.target.value)}
                            />
                          </motion.div>
                        )}
                        {deletionType === 'RANGE' && (
                          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className="w-full grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
                            <div className="space-y-2 min-w-0">
                              <Label className="text-xs font-black uppercase tracking-widest text-[var(--ink-3)]">Start Date</Label>
                              <Input 
                                type="date" 
                                className="w-full h-14 rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-xl font-bold text-sm" 
                                value={startDate}
                                onChange={e => setStartDate(e.target.value)}
                              />
                            </div>
                            <div className="space-y-2 min-w-0">
                              <Label className="text-xs font-black uppercase tracking-widest text-[var(--ink-3)]">End Date</Label>
                              <Input 
                                type="date" 
                                className="w-full h-14 rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-xl font-bold text-sm" 
                                value={endDate}
                                onChange={e => setEndDate(e.target.value)}
                              />
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    <div className="mt-6 sm:mt-8 flex justify-end">
                      <Button 
                        variant="destructive" 
                        className="w-full sm:w-auto h-12 sm:h-14 px-6 sm:px-10 rounded-2xl sm:rounded-3xl font-black bg-[var(--bad)] hover:bg-rose-700 shadow-2xl shadow-rose-600/30 text-sm sm:text-base transition-all active:scale-95 flex items-center justify-center gap-3 cursor-pointer"
                        onClick={() => setIsDeleteDialogOpen(true)}
                      >
                        <Trash2 className="h-5 w-5 shrink-0" /> Execute System Purge
                      </Button>
                    </div>
                  </Tabs>
                </CardContent>
              </Card>
            </div>

            {/* Deletion Audit History */}
            <div className="space-y-6 lg:space-y-8 min-w-0">
              <Card className="py-0 gap-0 rounded-3xl sm:rounded-[32px] border-none shadow-2xl overflow-hidden bg-[var(--surface)] min-h-0 lg:min-h-[500px] min-w-0">
                <CardHeader className="p-5 sm:p-8 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-[var(--raised)] rounded-xl shrink-0">
                      <History className="h-5 w-5 text-[var(--ink-2)]" />
                    </div>
                    <CardTitle className="text-xl font-black text-[var(--ink)]">Purge Audit Log</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="p-5 sm:p-8 pt-2 space-y-4 min-w-0">
                  {historyLoading && !historyLoaded ? (
                    <div role="status" aria-label="Loading purge history" className="space-y-3">
                      <span className="sr-only">Loading purge history</span>
                      <Skeleton className="h-20 w-full rounded-2xl" />
                      <Skeleton className="h-20 w-full rounded-2xl" />
                    </div>
                  ) : !historyLoaded && historyError ? (
                    <ErrorState
                      compact
                      title="Couldn't load purge history"
                      message={historyError.message}
                      onRetry={historyError.forbidden ? undefined : () => { setHistoryLoading(true); fetchHistory(); }}
                    />
                  ) : history.length > 0 ? (
                    <>
                      {historyError && (
                        <ErrorState
                          inline
                          title="Couldn't refresh purge history"
                          message={historyError.message}
                          onRetry={historyError.forbidden ? undefined : () => fetchHistory()}
                        />
                      )}
                      {paginatedHistory.map((event, i) => (
                        <div key={event.id || i} className="p-4 rounded-2xl bg-[var(--raised)] border border-[var(--line)] space-y-1">
                          <div className="flex items-center gap-2 text-[var(--bad)] font-black text-xs">
                            <Trash2 className="h-4 w-4 shrink-0" /> System Purge
                          </div>
                          <p className="text-[11px] font-medium text-[var(--ink-2)] leading-relaxed break-words [overflow-wrap:anywhere]">{event.details}</p>
                          <span className="inline-block text-[9px] font-black text-[var(--ink-3)] tabular-nums">
                            {formatAuditDateParts(event.createdAt).dateStr} &bull; {formatAuditDateParts(event.createdAt).timeStr}
                          </span>
                        </div>
                      ))}
                      <Pagination
                        currentPage={historyMeta.page}
                        totalItems={historyMeta.total}
                        pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                        onPageChange={setHistoryPage}
                        itemLabel="purge event"
                        itemsLabel="purge events"
                        compact
                        hideNavigationOnSinglePage
                      />
                    </>
                  ) : (
                    <div className="text-center py-12 text-[var(--ink-3)] italic text-xs">No purge events recorded</div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* Tab 3: Applet Sharing */}
        <TabsContent value="applet-sharing" className="space-y-6 min-w-0">
          <Card className="py-0 gap-0 rounded-3xl sm:rounded-[32px] border border-[var(--line)] shadow-sm overflow-hidden bg-[var(--surface)] min-w-0">
            <CardHeader className="bg-[var(--raised)] border-b border-[var(--line)] p-5 sm:p-8 text-[var(--ink)]">
              <div className="flex justify-between items-center gap-3">
                <div className="min-w-0">
                  <CardTitle className="text-xl sm:text-2xl font-black text-[var(--ink)]">Applet Federation &amp; Sharing</CardTitle>
                  <CardDescription className="text-[var(--ink-2)] font-bold uppercase tracking-widest text-[10px]">
                    Deploy and federate MTS Lab modules across authorized workspaces
                  </CardDescription>
                </div>
                <div className="p-2.5 sm:p-3 bg-[var(--warn-soft)] border border-[var(--warn)]/30 rounded-2xl shrink-0">
                  <FileDown className="h-5 w-5 sm:h-6 sm:w-6 text-[var(--warn)]" />
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-5 sm:p-8 space-y-8 min-w-0">
              <form onSubmit={handleShareApplet} className="space-y-6 max-w-2xl">
                <div className="space-y-2">
                  <Label className="text-xs font-black uppercase tracking-widest text-[var(--ink-2)]">Applet Name</Label>
                  <Input 
                    value={shareForm.appletName}
                    onChange={(e) => setShareForm({ ...shareForm, appletName: e.target.value })}
                    className="h-12 rounded-xl bg-[var(--raised)] border-[var(--line)] font-bold"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-black uppercase tracking-widest text-[var(--ink-2)]">Description</Label>
                  <Input 
                    value={shareForm.description}
                    onChange={(e) => setShareForm({ ...shareForm, description: e.target.value })}
                    className="h-12 rounded-xl bg-[var(--raised)] border-[var(--line)] font-bold"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-black uppercase tracking-widest text-[var(--ink-2)]">Visibility</Label>
                  <select
                    value={shareForm.visibility}
                    onChange={(e) => setShareForm({ ...shareForm, visibility: e.target.value as any })}
                    className="h-12 w-full rounded-xl bg-[var(--raised)] px-4 font-bold border border-[var(--line)] text-sm text-[var(--ink)] outline-none"
                  >
                    <option value="PUBLIC">PUBLIC (All System Admins)</option>
                    <option value="SHARED">SHARED (Specific Target Recipient)</option>
                    <option value="PRIVATE">PRIVATE (Local Instance Only)</option>
                  </select>
                </div>
                <Button 
                  type="submit" 
                  disabled={shareLoading}
                  className="w-full sm:w-auto h-12 sm:h-14 px-8 rounded-2xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold cursor-pointer"
                >
                  {shareLoading ? <Loader2 className="h-5 w-5 animate-spin mr-2" /> : <FileDown className="h-4 w-4 mr-2" />}
                  Publish Applet Module
                </Button>
              </form>

              {/* Published Shares */}
              <div className="pt-6 border-t border-[var(--line)] space-y-4">
                <h3 className="text-lg font-black text-[var(--ink)] uppercase">Published Applet Shares</h3>
                {sharingLoading && !sharingLoaded ? (
                  <div role="status" aria-label="Loading published shares" className="grid sm:grid-cols-2 gap-4">
                    <span className="sr-only">Loading published shares</span>
                    <Skeleton className="h-24 w-full rounded-2xl" />
                    <Skeleton className="h-24 w-full rounded-2xl" />
                  </div>
                ) : !sharingLoaded && sharingError ? (
                  <ErrorState
                    compact
                    title="Couldn't load published shares"
                    message={sharingError.message}
                    onRetry={sharingError.forbidden ? undefined : () => { setSharingLoading(true); fetchShareHistory(); }}
                  />
                ) : sharingHistory.length > 0 ? (
                  <>
                    {sharingError && (
                      <ErrorState
                        inline
                        title="Couldn't refresh published shares"
                        message={sharingError.message}
                        onRetry={sharingError.forbidden ? undefined : () => fetchShareHistory()}
                      />
                    )}
                    <div className="grid sm:grid-cols-2 gap-4">
                      {paginatedSharing.map((item, index) => (
                        <div key={item.id || index} className="p-4 rounded-2xl bg-[var(--raised)] border border-[var(--line)] space-y-2 min-w-0">
                          <div className="flex justify-between items-start gap-2">
                            <span className="font-extrabold text-[var(--ink)] text-sm break-words">{item.appletName}</span>
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-[var(--brand-soft)] text-[var(--brand)] rounded-full shrink-0">
                              {item.visibility}
                            </span>
                          </div>
                          <p className="text-xs text-[var(--ink-2)] break-words [overflow-wrap:anywhere]">{item.description}</p>
                        </div>
                      ))}
                    </div>
                    <Pagination
                      currentPage={sharingMeta.page}
                      totalItems={sharingMeta.total}
                      pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                      onPageChange={setSharingPage}
                      itemLabel="share"
                      itemsLabel="shares"
                      compact
                      hideNavigationOnSinglePage
                    />
                  </>
                ) : (
                  <p className="text-xs text-[var(--ink-3)] italic">No published applet shares recorded.</p>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Log Details Modal */}
      <Dialog open={!!selectedLog} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-xl rounded-3xl sm:rounded-[32px] p-0 overflow-hidden border border-[var(--line)] shadow-2xl">
          <div className="bg-[var(--brand-fill)] p-5 sm:p-6 text-[var(--on-brand)]">
            <div className="flex flex-wrap justify-between items-start gap-2">
              <div className="min-w-0 flex-1">
                <span className="text-[10px] font-black tracking-widest text-indigo-400 uppercase">AUDIT EVENT INSPECTION</span>
                <DialogTitle className="text-lg sm:text-xl font-black mt-1 break-words [overflow-wrap:anywhere]">{selectedLog?.action}</DialogTitle>
              </div>
              <Badge className={`text-xs font-black shrink-0 ${selectedLog?.status === 'SUCCESS' ? 'bg-emerald-500 text-white' : 'bg-rose-500 text-white'}`}>
                {selectedLog?.status}
              </Badge>
            </div>
          </div>
          <div className="p-5 sm:p-6 space-y-4 max-h-[70dvh] overflow-y-auto bg-[var(--surface)] text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-[var(--raised)] rounded-2xl border border-[var(--line)] min-w-0">
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-[var(--ink-3)]">Timestamp</div>
                <div className="font-mono font-semibold text-[var(--ink)] tabular-nums">
                  {selectedLog && formatAuditDateParts(selectedLog.createdAt).fullStr}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-[var(--ink-3)]">Resource</div>
                <div className="font-semibold text-[var(--ink)] break-all [overflow-wrap:anywhere]">
                  {selectedLog?.resource} {selectedLog?.resourceId ? `(#${selectedLog.resourceId})` : ''}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-[var(--ink-3)]">Actor</div>
                <div className="font-semibold text-[var(--ink)] break-words [overflow-wrap:anywhere]">
                  {selectedLog?.userName || 'System'} ({selectedLog?.userRole || 'N/A'})
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-[var(--ink-3)]">Actor Email</div>
                <div className="font-semibold text-[var(--ink)] break-all [overflow-wrap:anywhere]">
                  {selectedLog?.userEmail || 'N/A'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-[var(--ink-3)]">Client IP</div>
                <div className="font-mono font-semibold text-[var(--ink)] break-words">
                  {selectedLog?.ipAddress || '127.0.0.1'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-[var(--ink-3)]">Device Info</div>
                <div className="font-semibold text-[var(--ink)] break-words [overflow-wrap:anywhere]">
                  {selectedLog?.deviceInfo || 'N/A'}
                </div>
              </div>
            </div>

            <div>
              <div className="text-[10px] uppercase font-bold text-[var(--ink-3)] mb-1">Details</div>
              <div className="p-3.5 bg-[var(--raised)] rounded-2xl border border-[var(--line)] font-medium text-[var(--ink)] leading-relaxed break-words [overflow-wrap:anywhere]">
                {selectedLog?.details || 'No details provided'}
              </div>
            </div>

            {selectedLog?.previousValue && (
              <div>
                <div className="text-[10px] uppercase font-bold text-[var(--ink-3)] mb-1">Previous Value</div>
                <pre className="p-3 bg-[var(--raised)] text-[var(--ink)] rounded-2xl font-mono text-[11px] whitespace-pre-wrap break-words [overflow-wrap:anywhere] border border-[var(--line)]">
                  {selectedLog.previousValue}
                </pre>
              </div>
            )}

            {selectedLog?.newValue && (
              <div>
                <div className="text-[10px] uppercase font-bold text-[var(--ink-3)] mb-1">New Value</div>
                <pre className="p-3 bg-[var(--raised)] text-[var(--ink)] rounded-2xl font-mono text-[11px] whitespace-pre-wrap break-words [overflow-wrap:anywhere] border border-[var(--line)]">
                  {selectedLog.newValue}
                </pre>
              </div>
            )}

            {selectedLog?.userAgent && (
              <div>
                <div className="text-[10px] uppercase font-bold text-[var(--ink-3)] mb-1">User Agent</div>
                <div className="p-2.5 bg-[var(--raised)] rounded-xl font-mono text-[10px] text-[var(--ink-2)] border border-[var(--line)] break-all">
                  {selectedLog.userAgent}
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="p-4 bg-[var(--raised)] border-t border-[var(--line)]">
            <Button className="rounded-xl font-bold w-full bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] cursor-pointer" onClick={() => setSelectedLog(null)}>
              Close Inspection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deletion Dialog */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-lg rounded-3xl sm:rounded-[32px] p-0 overflow-hidden border border-[var(--line)] shadow-2xl max-h-[90dvh] overflow-y-auto">
          <div className="bg-rose-600 p-6 sm:p-8 text-white relative">
            <div className="space-y-2">
               <DialogTitle className="text-xl sm:text-2xl font-black uppercase">PERMANENT SYSTEM DATA PURGE</DialogTitle>
               <DialogDescription className="text-rose-100 font-semibold text-xs leading-relaxed">
                 You are executing a permanent wipe on repair/customer records. This cannot be undone.
               </DialogDescription>
            </div>
          </div>
          <div className="p-6 sm:p-8 space-y-6 bg-[var(--surface)]">
            <div className="space-y-2">
               <Label className="text-xs font-bold text-[var(--ink-2)]">Type <span className="text-[var(--bad)] font-black">DELETE</span> to confirm:</Label>
               <Input 
                 placeholder="DELETE" 
                 className="h-12 rounded-xl text-center font-black tracking-widest bg-[var(--raised)] border-[var(--line)] text-[var(--ink)]"
                 value={confirmText}
                 onChange={e => setConfirmText(e.target.value.toUpperCase())}
               />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Authority Master Password:</Label>
              <Input 
                type="password" 
                placeholder="Enter password" 
                className="h-12 rounded-xl bg-[var(--raised)] border-[var(--line)] text-[var(--ink)]"
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
            </div>
            <DialogFooter className="grid grid-cols-2 gap-3 pt-2">
              <Button variant="ghost" className="h-12 rounded-xl font-bold cursor-pointer" onClick={() => setIsDeleteDialogOpen(false)}>
                Cancel
              </Button>
              <Button 
                variant="destructive" 
                className="h-12 rounded-xl font-black bg-[var(--bad)] hover:bg-rose-700 cursor-pointer"
                onClick={handleDeleteData}
                disabled={deleting || confirmText !== 'DELETE' || !password}
              >
                {deleting ? <Loader2 className="animate-spin h-5 w-5" /> : 'Confirm Purge'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Single Log Deletion Confirmation Dialog */}
      <Dialog open={isSingleDeleteOpen} onOpenChange={setIsSingleDeleteOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-3xl sm:rounded-[32px] p-0 overflow-hidden border border-[var(--line)] shadow-2xl max-h-[90dvh] overflow-y-auto">
          <div className="bg-rose-600 p-5 sm:p-6 text-white">
            <div className="flex items-center gap-2 mb-1">
              <Badge className="bg-white/20 text-white font-bold text-[10px]">
                SUPER ADMIN AUTHORIZATION
              </Badge>
            </div>
            <DialogTitle className="text-xl font-black">PERMANENT LOG DELETION</DialogTitle>
            <DialogDescription className="text-rose-100 text-xs mt-1">
              Are you sure you want to permanently delete this security log record?
            </DialogDescription>
          </div>
          <div className="p-5 sm:p-6 space-y-4 bg-[var(--surface)]">
            {targetDeleteLog && (
              <div className="p-4 rounded-2xl bg-[var(--raised)] border border-[var(--line)] text-xs space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--ink-2)] font-bold shrink-0">Action:</span>
                  <span className="font-mono font-bold text-[var(--ink)] break-all text-right">{targetDeleteLog.action}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--ink-2)] font-bold shrink-0">Resource:</span>
                  <span className="font-bold text-[var(--ink)] break-all text-right">{targetDeleteLog.resource}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--ink-2)] font-bold shrink-0">Actor:</span>
                  <span className="font-bold text-[var(--ink)] break-words text-right">{targetDeleteLog.userName || 'System'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-[var(--ink-2)] font-bold shrink-0">Timestamp:</span>
                  <span className="font-mono text-[var(--ink-2)] tabular-nums text-right">{formatAuditDateParts(targetDeleteLog.createdAt).fullStr}</span>
                </div>
              </div>
            )}
            <p className="text-xs text-[var(--bad)] font-semibold leading-relaxed">
              Warning: This record will be permanently deleted from database storage. This action cannot be undone.
            </p>
            <DialogFooter className="grid grid-cols-2 gap-3 pt-2">
              <Button
                variant="ghost"
                className="h-11 rounded-xl font-bold cursor-pointer"
                onClick={() => setIsSingleDeleteOpen(false)}
                disabled={singleDeleting}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                className="h-11 rounded-xl font-black bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                onClick={confirmDeleteSingleLog}
                disabled={singleDeleting}
              >
                {singleDeleting ? <Loader2 className="animate-spin h-4 w-4 mr-2" /> : <Trash2 className="h-4 w-4 mr-2" />}
                Delete Record
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Bulk Log Deletion Dialog */}
      <Dialog open={isBulkDeleteOpen} onOpenChange={setIsBulkDeleteOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-3xl sm:rounded-[32px] p-0 overflow-hidden border border-[var(--line)] shadow-2xl max-h-[90dvh] overflow-y-auto">
          <div className="bg-rose-600 p-5 sm:p-6 text-white">
            <div className="flex items-center gap-2 mb-1">
              <Badge className="bg-white/20 text-white font-bold text-[10px]">
                SUPER ADMIN AUTHORIZATION
              </Badge>
            </div>
            <DialogTitle className="text-xl font-black">BULK PERMANENT DELETION</DialogTitle>
            <DialogDescription className="text-rose-100 text-xs mt-1">
              Permanently delete {selectedLogIds.length} selected security audit logs.
            </DialogDescription>
          </div>
          <div className="p-5 sm:p-6 space-y-4 bg-[var(--surface)]">
            <div className="p-4 rounded-2xl bg-[var(--bad-soft)] border border-[var(--bad)]/30 text-xs text-[var(--bad)]">
              <p className="font-bold">You are about to delete {selectedLogIds.length} selected records.</p>
              <p className="text-[11px] text-[var(--bad)] mt-1">
                Records will be completely purged from the primary audit table. An administrative proof-of-action entry will be safely preserved in protected compliance storage.
              </p>
            </div>
            <DialogFooter className="grid grid-cols-2 gap-3 pt-2">
              <Button
                variant="ghost"
                className="h-11 rounded-xl font-bold cursor-pointer"
                onClick={() => setIsBulkDeleteOpen(false)}
                disabled={bulkDeleting}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                className="h-11 rounded-xl font-black bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                onClick={confirmBulkDeleteLogs}
                disabled={bulkDeleting || selectedLogIds.length === 0}
              >
                {bulkDeleting ? <Loader2 className="animate-spin h-4 w-4 mr-2" /> : <Trash2 className="h-4 w-4 mr-2" />}
                Delete {selectedLogIds.length} Logs
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* Clear Logs / Category Purge Dialog */}
      <Dialog open={isClearLogsOpen} onOpenChange={setIsClearLogsOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-3xl sm:rounded-[32px] p-0 overflow-hidden border border-[var(--line)] shadow-2xl max-h-[90dvh] overflow-y-auto">
          <div className="bg-rose-600 p-5 sm:p-6 text-white">
            <div className="flex items-center gap-2 mb-1">
              <Badge className="bg-white/20 text-white font-bold text-[10px]">
                SUPER ADMIN RESTRICTED
              </Badge>
            </div>
            <DialogTitle className="text-xl font-black">CLEAR LOG CATEGORY</DialogTitle>
            <DialogDescription className="text-rose-100 text-xs mt-1">
              Select category and confirm permanent deletion.
            </DialogDescription>
          </div>
          <div className="p-5 sm:p-6 space-y-4 bg-[var(--surface)]">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Select Category to Clear:</Label>
              <select
                value={clearCategory}
                onChange={(e) => setClearCategory(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-[var(--raised)] border border-[var(--line)] text-xs font-bold text-[var(--ink)] outline-none"
              >
                <option value="ALL">ALL LOGS (Entire Ordinary Audit Dataset)</option>
                <option value="AUTH">Authentication Events (Login, Logout, 2FA)</option>
                <option value="SECURITY">Security Events (Blocked devices, Policy violations)</option>
                <option value="DATA_MUTATION">Data Mutations (Create, Update, Delete events)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">
                Type <span className="font-mono text-[var(--bad)] font-black">PERMANENTLY_DELETE</span> to confirm:
              </Label>
              <Input
                placeholder="PERMANENTLY_DELETE"
                value={clearConfirmPhrase}
                onChange={(e) => setClearConfirmPhrase(e.target.value.trim().toUpperCase())}
                className="h-11 rounded-xl text-center font-black tracking-wider bg-[var(--raised)] border-[var(--line)] text-[var(--ink)]"
              />
            </div>
            <DialogFooter className="grid grid-cols-2 gap-3 pt-2">
              <Button
                variant="ghost"
                className="h-11 rounded-xl font-bold cursor-pointer"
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
                className="h-11 rounded-xl font-black bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                onClick={confirmClearLogs}
                disabled={clearDeleting || clearConfirmPhrase !== 'PERMANENTLY_DELETE'}
              >
                {clearDeleting ? <Loader2 className="animate-spin h-4 w-4 mr-2" /> : 'Confirm Clear'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
