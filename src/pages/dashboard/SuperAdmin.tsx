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
  const [auditError, setAuditError] = useState<string | null>(null);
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
    try {
      const data = await api.get('/admin/deletion-history');
      setHistory(data || []);
      useDashboardCache.getState().setSuperAdmin({ history: data || [] }, user?.id);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchShareHistory = async () => {
    try {
      const response = await api.get('/share/history');
      if (response && (response.success || Array.isArray(response) || Array.isArray(response.data))) {
        const list = Array.isArray(response) ? response : (response.data || response.items || []);
        setSharingHistory(list);
        useDashboardCache.getState().setSuperAdmin({ sharingHistory: list }, user?.id);
      }
    } catch (err: any) {
      console.error("[SHARE HISTORY LOAD ERROR]", err);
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
        setAuditError(null);
        if (targetPage === 1 && !targetSearch && targetAction === 'ALL') {
          useDashboardCache.getState().setSuperAdmin({
            auditLogs: res.logs || [],
            auditTotal: res.total ?? (res.logs?.length || 0),
            auditTotalPages: res.totalPages || Math.ceil((res.total || 0) / auditLimit) || 1,
          }, user?.id);
        }
      } else {
        throw new Error(res?.error || 'Invalid response from audit logs server');
      }
    } catch (err: any) {
      if (seq !== auditSeqRef.current) return;
      console.error("[AUDIT LOGS LOAD ERROR]", err);
      const errMsg = err?.message || 'Failed to load audit logs. Please check your connection or permissions.';
      setAuditError(errMsg);
    } finally {
      if (seq === auditSeqRef.current) {
        setAuditLoading(false);
        setHasAuditLoaded(true);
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
    fetchHistory();
    fetchShareHistory();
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
      return 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/80';
    }
    if (act.includes('FAILED') || act.includes('DELETED') || act.includes('DISABLED') || act.includes('DENIED') || act.includes('BLOCKED')) {
      return 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/80';
    }
    if (act.includes('OTP') || act.includes('PASSWORD') || act.includes('EMAIL') || act.includes('STATUS') || act.includes('ROLE')) {
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/80';
    }
    return 'bg-slate-50 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700';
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
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-white dark:bg-slate-900 p-4 sm:p-6 lg:p-7 rounded-3xl border border-slate-200/90 dark:border-slate-800 shadow-2xs min-w-0">
        <div className="space-y-2 max-w-2xl min-w-0 w-full lg:w-auto">
          <Button 
            variant="ghost" 
            size="sm" 
            className="w-fit gap-1.5 font-bold text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white rounded-xl px-2.5 h-8 cursor-pointer" 
            onClick={() => navigate(-1)}
          >
            <ArrowLeft className="h-4 w-4 shrink-0" /> Back to Dashboard
          </Button>
          <div className="flex items-start sm:items-center gap-3 sm:gap-3.5 min-w-0">
            <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-100 dark:border-rose-900/60 flex items-center justify-center text-rose-600 dark:text-rose-400 shadow-2xs shrink-0 mt-0.5 sm:mt-0">
              <ShieldAlert className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <h1 className="text-xl sm:text-2xl lg:text-3xl font-black tracking-tight text-slate-900 dark:text-white break-words">
                  Super Admin Console
                </h1>
                <Badge className="h-auto min-h-5 whitespace-normal bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400 border-rose-200 dark:border-rose-900/60 font-extrabold text-[10px]">
                  RESTRICTED PRIVILEGES
                </Badge>
              </div>
              <p className="text-slate-500 dark:text-slate-400 font-medium text-xs mt-1 leading-relaxed">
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
              await fetchHistory();
              await fetchShareHistory();
              await fetchAuditLogs();
            }}
            size="default"
            label="Refresh Hub"
          />
        </div>
      </div>

      {/* Main Tabs */}
      <Tabs defaultValue="audit-logs" className="space-y-6 min-w-0">
        <TabsList className="bg-slate-100/90 dark:bg-slate-800/90 p-1.5 rounded-2xl border border-slate-200 dark:border-slate-700 w-full max-w-full flex flex-wrap gap-1.5 h-auto">
          <TabsTrigger value="audit-logs" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-700 dark:data-[state=active]:text-white data-[state=active]:shadow-sm whitespace-normal text-left">
            <Shield className="h-4 w-4 mr-1.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Activity &amp; Security Logs</span>
            <span className="ml-1.5 text-[10px] font-mono font-black bg-slate-200/80 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-1.5 py-0.5 rounded-md tabular-nums">{auditTotal}</span>
          </TabsTrigger>
          <TabsTrigger value="theme-controller" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-700 dark:data-[state=active]:text-white data-[state=active]:shadow-sm whitespace-normal text-left">
            <Palette className="h-4 w-4 mr-1.5 text-pink-600 dark:text-pink-400 shrink-0" />
            <span>Theme Controller</span>
          </TabsTrigger>
          <TabsTrigger value="permanent-deletion" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-700 dark:data-[state=active]:text-white data-[state=active]:shadow-sm whitespace-normal text-left">
            <Trash2 className="h-4 w-4 mr-1.5 text-rose-600 dark:text-rose-400 shrink-0" />
            <span>Permanent Deletion</span>
          </TabsTrigger>
          <TabsTrigger value="staff-directory" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-700 dark:data-[state=active]:text-white data-[state=active]:shadow-sm whitespace-normal text-left">
            <Users className="h-4 w-4 mr-1.5 text-purple-600 dark:text-purple-400 shrink-0" />
            <span>Staff Directory</span>
          </TabsTrigger>
          <TabsTrigger value="slideshow-cms" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-700 dark:data-[state=active]:text-white data-[state=active]:shadow-sm whitespace-normal text-left">
            <Layers className="h-4 w-4 mr-1.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Hero Slideshow CMS</span>
          </TabsTrigger>
          <TabsTrigger value="data-wipe" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-700 dark:data-[state=active]:text-white data-[state=active]:shadow-sm whitespace-normal text-left">
            <ShieldAlert className="h-4 w-4 mr-1.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>System Data Purge</span>
          </TabsTrigger>
          <TabsTrigger value="applet-sharing" className="rounded-xl py-2 px-3 sm:px-4 font-bold text-xs data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-700 dark:data-[state=active]:text-white data-[state=active]:shadow-sm whitespace-normal text-left">
            <FileDown className="h-4 w-4 mr-1.5 text-blue-600 dark:text-blue-400 shrink-0" />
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
          <Card className="py-0 gap-0 rounded-3xl sm:rounded-[32px] border-none shadow-xl bg-white dark:bg-slate-900 overflow-hidden min-w-0">
            <CardHeader className="p-5 sm:p-7 lg:p-8 bg-slate-900 dark:bg-slate-950 text-white flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Badge className="bg-indigo-500/20 text-indigo-300 border-indigo-500/30 text-[10px] font-bold">
                    IMMUTABLE AUDIT TRAIL
                  </Badge>
                </div>
                <CardTitle className="text-xl sm:text-2xl font-black mt-2 text-white">Security &amp; Activity Surveillance</CardTitle>
                <CardDescription className="text-slate-400 text-xs font-semibold">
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
                      className="h-10 px-3.5 bg-slate-800 text-rose-300 border-rose-900/50 hover:bg-rose-950/40 hover:text-rose-200 rounded-xl text-xs font-bold gap-2 cursor-pointer transition-colors"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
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
                    className="h-10 px-3.5 bg-slate-800 text-slate-200 border-slate-700 hover:bg-slate-700 hover:text-white rounded-xl text-xs font-bold gap-2 cursor-pointer transition-colors"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${auditLoading ? 'animate-spin text-indigo-400' : 'text-slate-400'}`} />
                    <span>Sync</span>
                  </Button>
                </Tooltip>
                <div className="px-3.5 py-2 bg-slate-800/80 rounded-2xl border border-slate-700/60 text-right ml-auto sm:ml-0">
                  <div className="text-[10px] uppercase font-bold text-slate-400">Total Entries</div>
                  <div className="text-lg sm:text-xl font-black text-emerald-400 tabular-nums">{auditTotal.toLocaleString()}</div>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-4 sm:p-6 lg:p-8 space-y-5 sm:space-y-6 min-w-0">
              {/* Search & Filter Bar */}
              <div className="flex flex-col gap-3 bg-slate-50 dark:bg-slate-800/60 p-3.5 sm:p-4 rounded-2xl border border-slate-200 dark:border-slate-700 min-w-0">
                <form onSubmit={handleSearchSubmit} className="w-full flex flex-col sm:flex-row gap-2 min-w-0">
                  <div className="relative flex-1 min-w-0">
                    <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
                    <Input 
                      placeholder="Search action, email, user, IP, resource..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="w-full min-w-0 pl-10 pr-8 h-11 bg-white dark:bg-slate-900 rounded-xl border-slate-200 dark:border-slate-700 text-xs font-semibold dark:text-white"
                    />
                    {searchQuery && (
                      <Tooltip content="Clear search" side="top">
                        <button
                          type="button"
                          onClick={handleClearSearch}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-white text-xs font-bold p-1 cursor-pointer"
                          aria-label="Clear search"
                        >
                          ✕
                        </button>
                      </Tooltip>
                    )}
                  </div>
                  <Button type="submit" size="sm" className="h-11 px-5 rounded-xl bg-slate-900 dark:bg-indigo-600 hover:bg-slate-800 dark:hover:bg-indigo-700 text-white font-bold text-xs cursor-pointer shrink-0">
                    Search
                  </Button>
                </form>

                <div className="grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 items-center min-w-0">
                  {/* Action Filter */}
                  <select 
                    aria-label="Filter by action"
                    value={filterAction} 
                    onChange={(e) => { setFilterAction(e.target.value); setAuditPage(1); }}
                    className="w-full min-w-0 h-11 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none"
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
                    className="w-full min-w-0 h-11 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none"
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
                    className="w-full min-w-0 h-11 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none"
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
                    className="w-full min-w-0 h-11 px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 outline-none"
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
                  <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 h-11 min-w-0">
                    <span className="text-[10px] font-bold text-slate-400 uppercase shrink-0">From</span>
                    <input
                      aria-label="Filter start date"
                      type="date"
                      value={filterStartDate}
                      onChange={(e) => { setFilterStartDate(e.target.value); setAuditPage(1); }}
                      className="w-full min-w-0 text-xs font-bold text-slate-700 dark:text-slate-200 bg-transparent outline-none cursor-pointer"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 h-11 min-w-0">
                    <span className="text-[10px] font-bold text-slate-400 uppercase shrink-0">To</span>
                    <input
                      aria-label="Filter end date"
                      type="date"
                      value={filterEndDate}
                      onChange={(e) => { setFilterEndDate(e.target.value); setAuditPage(1); }}
                      className="w-full min-w-0 text-xs font-bold text-slate-700 dark:text-slate-200 bg-transparent outline-none cursor-pointer"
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
                      className="h-9 px-3.5 rounded-xl border-dashed border-slate-300 dark:border-slate-600 text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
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
                  className="border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden min-w-0 w-full bg-white dark:bg-slate-900"
                >
                  {auditError ? (
                    <div className="py-12 px-4 text-center text-rose-500 dark:text-rose-400">
                      <AlertTriangle className="h-8 w-8 mx-auto mb-2 text-rose-500 dark:text-rose-400 shrink-0" />
                      <p className="font-bold text-xs text-rose-700 dark:text-rose-300">{auditError}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">Unable to load audit logs from the database.</p>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => fetchAuditLogs()}
                        className="mt-3 h-8 px-4 text-xs font-bold border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        Retry
                      </Button>
                    </div>
                  ) : auditLogs.length === 0 ? (
                    <div className="py-12 px-4 text-center text-slate-400">
                      <Activity className="h-8 w-8 mx-auto mb-2 opacity-30 shrink-0" />
                      <p className="font-semibold text-xs text-slate-700 dark:text-slate-300">
                        {hasActiveFilters ? 'No audit logs matching current filter criteria' : 'No audit logs recorded in system yet'}
                      </p>
                      {hasActiveFilters && (
                        <div className="mt-2">
                          <p className="text-[11px] text-slate-400 mb-2">Try adjusting search keywords or clearing active filters.</p>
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
                      {/* Mobile & Tablet (< 1280px / xl): Structured Responsive Cards with all 7 fields */}
                      <div className="xl:hidden">
                        {isSuperAdmin && auditLogs.length > 0 && (
                          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-800">
                            <button
                              type="button"
                              onClick={handleToggleSelectAll}
                              className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer py-1 px-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-700/70 transition-colors"
                            >
                              {selectedLogIds.length === auditLogs.length ? (
                                <CheckSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                              ) : (
                                <Square className="h-4 w-4 text-slate-400 shrink-0" />
                              )}
                              <span>
                                {selectedLogIds.length === auditLogs.length
                                  ? 'Deselect all on page'
                                  : `Select all on page (${auditLogs.length})`}
                              </span>
                            </button>
                            {selectedLogIds.length > 0 && (
                              <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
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
                                    ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/40 dark:bg-indigo-950/20'
                                    : 'border-slate-200/90 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/30'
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
                                          className="h-8 w-8 -ml-1 -mt-0.5 flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg cursor-pointer transition-colors shrink-0"
                                          aria-label={`Select audit log ${log.action}`}
                                        >
                                          {isSelected ? (
                                            <CheckSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                          ) : (
                                            <Square className="h-4 w-4 text-slate-400 dark:text-slate-500 shrink-0" />
                                          )}
                                        </button>
                                      </Tooltip>
                                    )}
                                    <div className="min-w-0 space-y-0.5">
                                      <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                        Action
                                      </span>
                                      <span
                                        className={`inline-flex max-w-full items-start gap-1.5 px-2.5 py-1 rounded-xl text-[10px] font-black border leading-tight ${getActionBadgeColor(log.action)}`}
                                      >
                                        {log.status === 'SUCCESS' ? (
                                          <CheckCircle className="h-3 w-3 mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                        ) : (
                                          <XCircle className="h-3 w-3 mt-0.5 text-rose-600 dark:text-rose-400 shrink-0" />
                                        )}
                                        <span className="min-w-0 break-words [overflow-wrap:anywhere]">{log.action}</span>
                                      </span>
                                    </div>
                                  </div>

                                  <div className="text-left sm:text-right shrink-0">
                                    <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                      Timestamp
                                    </span>
                                    <span className="font-mono text-[11px] font-semibold text-slate-600 dark:text-slate-300 tabular-nums">
                                      {fullStr}
                                    </span>
                                  </div>
                                </div>

                                {/* Field 3 & 4: Actor/Role & Resource */}
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/60 min-w-0">
                                  <div className="min-w-0 space-y-1">
                                    <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                      Actor / Role
                                    </span>
                                    <div className="font-bold text-xs text-slate-900 dark:text-slate-100 leading-snug break-words [overflow-wrap:anywhere]">
                                      {actorName}
                                    </div>
                                    <div className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug break-all [overflow-wrap:anywhere]">
                                      {actorEmail}
                                    </div>
                                    {actorRole && (
                                      <div className="pt-0.5">
                                        <Badge className="h-auto min-h-5 max-w-full whitespace-normal break-words text-left text-[9px] font-black leading-tight bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 px-1.5 py-0.5 rounded-md">
                                          {actorRole}
                                        </Badge>
                                      </div>
                                    )}
                                  </div>

                                  <div className="min-w-0 space-y-1">
                                    <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                      Resource
                                    </span>
                                    <div>
                                      <Badge className="h-auto min-h-5 max-w-full whitespace-normal break-words text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 px-2 py-0.5 rounded-md">
                                        {log.resource || 'SYSTEM'}
                                      </Badge>
                                    </div>
                                    {log.resourceId && (
                                      <div className="font-mono text-[10px] leading-snug text-slate-500 dark:text-slate-400 break-all [overflow-wrap:anywhere]">
                                        ID: {log.resourceId}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Field 5: Details */}
                                <div className="p-2.5 sm:p-3 rounded-xl bg-white dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/60 space-y-1 min-w-0">
                                  <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                    Details
                                  </span>
                                  {parsedDetails.pairs ? (
                                    <div className="space-y-1 text-[11px] leading-relaxed text-slate-700 dark:text-slate-300">
                                      {parsedDetails.pairs.map((pair) => (
                                        <div key={pair.key} className="break-words [overflow-wrap:anywhere]">
                                          <span className="font-bold text-slate-800 dark:text-slate-200">{pair.key}:</span>{' '}
                                          <span>{pair.value}</span>
                                        </div>
                                      ))}
                                    </div>
                                  ) : (
                                    <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 break-words [overflow-wrap:anywhere]">
                                      {parsedDetails.text}
                                    </p>
                                  )}
                                </div>

                                {/* Field 6 & 7: IP / Device & Actions */}
                                <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200/70 dark:border-slate-700/60 min-w-0">
                                  <div className="min-w-0 flex-1 space-y-0.5">
                                    <span className="block text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                      IP / Device
                                    </span>
                                    <div className="font-mono text-[11px] font-semibold text-slate-700 dark:text-slate-200 break-words">
                                      {log.ipAddress || '127.0.0.1'}
                                    </div>
                                    <div className="text-[10px] leading-snug text-slate-500 dark:text-slate-400 break-words [overflow-wrap:anywhere]">
                                      {deviceLabel}
                                    </div>
                                  </div>

                                  <div className="flex flex-col items-end gap-0.5 shrink-0">
                                    <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                                      Actions
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      <Tooltip content="Inspect log details" side="top">
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className="h-9 w-9 p-0 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                                          onClick={() => setSelectedLog(log)}
                                          aria-label="Inspect log details"
                                        >
                                          <Eye className="h-4 w-4 text-slate-600 dark:text-slate-300 shrink-0" />
                                        </Button>
                                      </Tooltip>
                                      {isSuperAdmin && (
                                        <Tooltip content="Permanently Delete Log Record (Super Admin)" side="top" maxWidth={260}>
                                          <Button
                                            size="sm"
                                            variant="outline"
                                            className="h-9 w-9 p-0 rounded-xl border-rose-200 dark:border-rose-900/60 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/50 text-rose-600 dark:text-rose-400 cursor-pointer"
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
                            <tr className="bg-slate-100/80 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-800 font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider text-[10px]">
                              {isSuperAdmin && (
                                <th className="py-3.5 px-2 text-center">
                                  <Tooltip content={selectedLogIds.length === auditLogs.length && auditLogs.length > 0 ? 'Deselect all' : 'Select all logs on page'} side="top">
                                    <button
                                      type="button"
                                      onClick={handleToggleSelectAll}
                                      className="p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded cursor-pointer transition-colors"
                                      aria-label={selectedLogIds.length === auditLogs.length && auditLogs.length > 0 ? 'Deselect all logs on page' : 'Select all logs on page'}
                                    >
                                      {auditLogs.length > 0 && selectedLogIds.length === auditLogs.length ? (
                                        <CheckSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                      ) : (
                                        <Square className="h-4 w-4 text-slate-400 shrink-0" />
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
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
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
                                  className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors ${
                                    selectedLogIds.includes(log.id) ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''
                                  }`}
                                >
                                  {isSuperAdmin && (
                                    <td className="py-3.5 px-2 text-center align-top">
                                      <Tooltip content="Select log for deletion" side="top">
                                        <button
                                          type="button"
                                          onClick={() => handleToggleSelectLog(log.id)}
                                          className="p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded cursor-pointer transition-colors"
                                          aria-label={`Select audit log ${log.action}`}
                                        >
                                          {selectedLogIds.includes(log.id) ? (
                                            <CheckSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                                          ) : (
                                            <Square className="h-4 w-4 text-slate-300 dark:text-slate-600 shrink-0" />
                                          )}
                                        </button>
                                      </Tooltip>
                                    </td>
                                  )}

                                  {/* 1. TIMESTAMP */}
                                  <td className={`py-3.5 ${desktopEdgePad} align-top text-slate-600 dark:text-slate-300 font-mono text-[11px] tabular-nums leading-snug`}>
                                    <Tooltip content={fullStr} side="top">
                                      <div>
                                        <div className="font-semibold text-slate-800 dark:text-slate-200">{dateStr}</div>
                                        {timeStr && (
                                          <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">{timeStr}</div>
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
                                        <CheckCircle className="h-3 w-3 mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                      ) : (
                                        <XCircle className="h-3 w-3 mt-0.5 text-rose-600 dark:text-rose-400 shrink-0" />
                                      )}
                                      <span className="min-w-0 break-words [overflow-wrap:anywhere]">{log.action}</span>
                                    </span>
                                  </td>

                                  {/* 3. ACTOR / ROLE */}
                                  <td className={`py-3.5 ${desktopCellPad} align-top min-w-0`}>
                                    <Tooltip content={actorName} side="top" maxWidth={260}>
                                      <div className="font-bold text-slate-900 dark:text-slate-100 leading-snug break-words [overflow-wrap:anywhere]">
                                        {actorName}
                                      </div>
                                    </Tooltip>
                                    <Tooltip content={actorEmail} side="bottom" maxWidth={280}>
                                      <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug break-all [overflow-wrap:anywhere] mt-0.5">
                                        {actorEmail}
                                      </div>
                                    </Tooltip>
                                    {actorRole && (
                                      <div className="mt-1.5">
                                        <Badge className="h-auto min-h-5 max-w-full whitespace-normal break-words text-left text-[9px] font-black leading-tight bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700 px-1.5 py-0.5 rounded-md">
                                          {actorRole}
                                        </Badge>
                                      </div>
                                    )}
                                  </td>

                                  {/* 4. RESOURCE */}
                                  <td className={`py-3.5 ${desktopCellPad} align-top min-w-0`}>
                                    <div>
                                      <Badge className="h-auto min-h-5 max-w-full whitespace-normal break-words text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800 px-2 py-0.5 rounded-md">
                                        {log.resource || 'SYSTEM'}
                                      </Badge>
                                    </div>
                                    {log.resourceId && (
                                      <Tooltip content={`ID: ${log.resourceId}`} side="top" maxWidth={280}>
                                        <div className="font-mono text-[10px] leading-snug text-slate-500 dark:text-slate-400 break-all [overflow-wrap:anywhere] mt-1">
                                          ID: {log.resourceId}
                                        </div>
                                      </Tooltip>
                                    )}
                                  </td>

                                  {/* 5. DETAILS */}
                                  <td className={`py-3.5 ${desktopCellPad} align-top min-w-0 font-medium text-slate-700 dark:text-slate-300`}>
                                    {parsedDetails.pairs ? (
                                      <Tooltip content={parsedDetails.text} side="top" maxWidth={340}>
                                        <div className="line-clamp-3 text-[11px] leading-relaxed break-words [overflow-wrap:anywhere]">
                                          {parsedDetails.pairs.map((pair, idx) => (
                                            <span key={pair.key} className="mr-2 inline-block break-words [overflow-wrap:anywhere]">
                                              <span className="font-bold text-slate-800 dark:text-slate-200">{pair.key}:</span>{' '}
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
                                  <td className={`py-3.5 ${desktopCellPad} align-top min-w-0 text-[11px] text-slate-500 dark:text-slate-400`}>
                                    <div className="font-mono font-semibold text-slate-700 dark:text-slate-200 break-words">
                                      {log.ipAddress || '127.0.0.1'}
                                    </div>
                                    <Tooltip content={deviceLabel} side="top" maxWidth={280}>
                                      <div className="text-[10px] leading-snug text-slate-500 dark:text-slate-400 break-words [overflow-wrap:anywhere] mt-0.5">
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
                                          className="h-8 w-8 p-0 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                                          onClick={() => setSelectedLog(log)}
                                          aria-label="Inspect log details"
                                        >
                                          <Eye className="h-4 w-4 text-slate-600 dark:text-slate-300 shrink-0" />
                                        </Button>
                                      </Tooltip>
                                      {isSuperAdmin && (
                                        <Tooltip content="Permanently Delete Log Record (Super Admin)" side="top" maxWidth={260}>
                                          <Button
                                            size="sm"
                                            variant="ghost"
                                            className="h-8 w-8 p-0 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/50 text-rose-500 dark:text-rose-400 hover:text-rose-700 cursor-pointer shrink-0"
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
                  <div className="bg-slate-50 dark:bg-slate-800/60 p-3.5 sm:p-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row justify-between items-center gap-3">
                    <div className="text-xs text-slate-500 dark:text-slate-400 font-semibold tabular-nums text-center sm:text-left">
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
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: System Data Purge */}
        <TabsContent value="data-wipe" className="space-y-6 min-w-0">
          <div className="grid lg:grid-cols-3 gap-6 lg:gap-8 min-w-0">
            <div className="lg:col-span-2 space-y-6 lg:space-y-8 min-w-0">
              <Card className="py-0 gap-0 rounded-3xl sm:rounded-[32px] border-none shadow-2xl overflow-hidden bg-white dark:bg-slate-900 min-w-0">
                <CardHeader className="bg-slate-900 dark:bg-slate-950 p-5 sm:p-8 text-white">
                  <div className="flex justify-between items-center gap-3">
                    <div className="min-w-0">
                      <CardTitle className="text-xl sm:text-2xl font-black text-white">Forensic Data Management</CardTitle>
                      <CardDescription className="text-slate-400 font-bold uppercase tracking-widest text-[10px]">Select targeted deletion parameters</CardDescription>
                    </div>
                    <div className="p-2.5 sm:p-3 bg-rose-600 rounded-2xl shadow-xl shadow-rose-600/30 shrink-0">
                      <Activity className="h-5 w-5 sm:h-6 sm:w-6 text-white" />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-5 sm:p-8 min-w-0">
                  <Tabs defaultValue="ALL" onValueChange={(v) => setDeletionType(v as any)}>
                    <TabsList className="grid grid-cols-2 sm:grid-cols-5 h-auto min-h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 p-1.5 gap-1 mb-6">
                      <TabsTrigger value="ALL" className="rounded-xl font-bold uppercase text-[10px] tracking-wider py-2 data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-700 dark:data-[state=active]:text-white text-slate-600 dark:text-slate-300 data-[state=active]:shadow-sm">Global</TabsTrigger>
                      <TabsTrigger value="DATE" className="rounded-xl font-bold uppercase text-[10px] tracking-wider py-2 data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-700 dark:data-[state=active]:text-white text-slate-600 dark:text-slate-300 data-[state=active]:shadow-sm">Daily</TabsTrigger>
                      <TabsTrigger value="MONTH" className="rounded-xl font-bold uppercase text-[10px] tracking-wider py-2 data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-700 dark:data-[state=active]:text-white text-slate-600 dark:text-slate-300 data-[state=active]:shadow-sm">Monthly</TabsTrigger>
                      <TabsTrigger value="YEAR" className="rounded-xl font-bold uppercase text-[10px] tracking-wider py-2 data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-700 dark:data-[state=active]:text-white text-slate-600 dark:text-slate-300 data-[state=active]:shadow-sm">Yearly</TabsTrigger>
                      <TabsTrigger value="RANGE" className="col-span-2 sm:col-span-1 rounded-xl font-bold uppercase text-[10px] tracking-wider py-2 data-[state=active]:bg-white data-[state=active]:text-slate-900 dark:data-[state=active]:bg-slate-700 dark:data-[state=active]:text-white text-slate-600 dark:text-slate-300 data-[state=active]:shadow-sm">Range</TabsTrigger>
                    </TabsList>

                    <div className="min-h-[140px] flex items-center justify-center bg-slate-50 dark:bg-slate-800/40 rounded-2xl sm:rounded-[32px] p-5 sm:p-8 border border-dashed border-slate-200 dark:border-slate-700 min-w-0">
                      <AnimatePresence mode="wait">
                        {deletionType === 'ALL' && (
                          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} className="text-center space-y-4">
                            <FileWarning className="mx-auto h-12 w-12 text-rose-500" />
                            <div className="space-y-1">
                              <p className="font-black text-lg sm:text-xl text-slate-900 dark:text-white leading-tight">COMPLETE SYSTEM DATA WIPE</p>
                              <p className="text-slate-500 dark:text-slate-400 font-bold text-xs sm:text-sm">Targets: Every repair, customer, and transactional record.</p>
                            </div>
                          </motion.div>
                        )}
                        {deletionType === 'DATE' && (
                          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className="w-full flex flex-col items-center gap-4">
                            <Label className="text-xs font-black uppercase tracking-widest text-slate-400">Select Specific Day</Label>
                            <Input 
                              type="date" 
                              className="h-14 w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl font-bold text-base sm:text-lg text-center dark:text-white" 
                              value={selectedDate}
                              onChange={e => setSelectedDate(e.target.value)}
                            />
                          </motion.div>
                        )}
                        {deletionType === 'MONTH' && (
                          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className="w-full flex flex-col items-center gap-4">
                            <Label className="text-xs font-black uppercase tracking-widest text-slate-400">Select Month</Label>
                            <Input 
                              type="month" 
                              className="h-14 w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl font-bold text-base sm:text-lg text-center dark:text-white" 
                              value={selectedMonth}
                              onChange={e => setSelectedMonth(e.target.value)}
                            />
                          </motion.div>
                        )}
                        {deletionType === 'YEAR' && (
                          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className="w-full flex shrink-0 flex-col items-center gap-4">
                            <Label className="text-xs font-black uppercase tracking-widest text-slate-400">Select Year</Label>
                            <Input 
                              type="number" 
                              min="2020" 
                              max="2030" 
                              className="h-14 w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl font-bold text-base sm:text-lg text-center dark:text-white" 
                              value={selectedYear}
                              onChange={e => setSelectedYear(e.target.value)}
                            />
                          </motion.div>
                        )}
                        {deletionType === 'RANGE' && (
                          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 10 }} className="w-full grid grid-cols-1 sm:grid-cols-2 gap-4 min-w-0">
                            <div className="space-y-2 min-w-0">
                              <Label className="text-xs font-black uppercase tracking-widest text-slate-400">Start Date</Label>
                              <Input 
                                type="date" 
                                className="w-full h-14 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl font-bold text-sm dark:text-white" 
                                value={startDate}
                                onChange={e => setStartDate(e.target.value)}
                              />
                            </div>
                            <div className="space-y-2 min-w-0">
                              <Label className="text-xs font-black uppercase tracking-widest text-slate-400">End Date</Label>
                              <Input 
                                type="date" 
                                className="w-full h-14 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl font-bold text-sm dark:text-white" 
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
                        className="w-full sm:w-auto h-12 sm:h-14 px-6 sm:px-10 rounded-2xl sm:rounded-3xl font-black bg-rose-600 hover:bg-rose-700 shadow-2xl shadow-rose-600/30 text-sm sm:text-base transition-all active:scale-95 flex items-center justify-center gap-3 cursor-pointer"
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
              <Card className="py-0 gap-0 rounded-3xl sm:rounded-[32px] border-none shadow-2xl overflow-hidden bg-white dark:bg-slate-900 min-h-0 lg:min-h-[500px] min-w-0">
                <CardHeader className="p-5 sm:p-8 pb-4">
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-slate-100 dark:bg-slate-800 rounded-xl shrink-0">
                      <History className="h-5 w-5 text-slate-600 dark:text-slate-300" />
                    </div>
                    <CardTitle className="text-xl font-black text-slate-900 dark:text-white">Purge Audit Log</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="p-5 sm:p-8 pt-2 space-y-4 min-w-0">
                  {history.length > 0 ? (
                    <>
                      {paginatedHistory.map((event, i) => (
                        <div key={event.id || i} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700 space-y-1">
                          <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400 font-black text-xs">
                            <Trash2 className="h-4 w-4 shrink-0" /> System Purge
                          </div>
                          <p className="text-[11px] font-medium text-slate-600 dark:text-slate-300 leading-relaxed break-words [overflow-wrap:anywhere]">{event.details}</p>
                          <span className="inline-block text-[9px] font-black text-slate-400 tabular-nums">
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
                    <div className="text-center py-12 text-slate-400 italic text-xs">No purge events recorded</div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* Tab 3: Applet Sharing */}
        <TabsContent value="applet-sharing" className="space-y-6 min-w-0">
          <Card className="py-0 gap-0 rounded-3xl sm:rounded-[32px] border-none shadow-2xl overflow-hidden bg-white dark:bg-slate-900 min-w-0">
            <CardHeader className="bg-slate-900 dark:bg-slate-950 p-5 sm:p-8 text-white">
              <div className="flex justify-between items-center gap-3">
                <div className="min-w-0">
                  <CardTitle className="text-xl sm:text-2xl font-black text-white">Applet Federation &amp; Sharing</CardTitle>
                  <CardDescription className="text-slate-400 font-bold uppercase tracking-widest text-[10px]">
                    Deploy and federate MTS Lab modules across authorized workspaces
                  </CardDescription>
                </div>
                <div className="p-2.5 sm:p-3 bg-amber-500 rounded-2xl shadow-xl shadow-amber-500/30 shrink-0">
                  <FileDown className="h-5 w-5 sm:h-6 sm:w-6 text-white" />
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-5 sm:p-8 space-y-8 min-w-0">
              <form onSubmit={handleShareApplet} className="space-y-6 max-w-2xl">
                <div className="space-y-2">
                  <Label className="text-xs font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Applet Name</Label>
                  <Input 
                    value={shareForm.appletName}
                    onChange={(e) => setShareForm({ ...shareForm, appletName: e.target.value })}
                    className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 dark:text-white font-bold"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Description</Label>
                  <Input 
                    value={shareForm.description}
                    onChange={(e) => setShareForm({ ...shareForm, description: e.target.value })}
                    className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 dark:text-white font-bold"
                  />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs font-black uppercase tracking-widest text-slate-500 dark:text-slate-400">Visibility</Label>
                  <select
                    value={shareForm.visibility}
                    onChange={(e) => setShareForm({ ...shareForm, visibility: e.target.value as any })}
                    className="h-12 w-full rounded-xl bg-slate-50 dark:bg-slate-800 px-4 font-bold border border-slate-200 dark:border-slate-700 text-sm text-slate-900 dark:text-white outline-none"
                  >
                    <option value="PUBLIC">PUBLIC (All System Admins)</option>
                    <option value="SHARED">SHARED (Specific Target Recipient)</option>
                    <option value="PRIVATE">PRIVATE (Local Instance Only)</option>
                  </select>
                </div>
                <Button 
                  type="submit" 
                  disabled={shareLoading}
                  className="w-full sm:w-auto h-12 sm:h-14 px-8 rounded-2xl bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-bold cursor-pointer"
                >
                  {shareLoading ? <Loader2 className="h-5 w-5 animate-spin mr-2" /> : <FileDown className="h-4 w-4 mr-2" />}
                  Publish Applet Module
                </Button>
              </form>

              {/* Published Shares */}
              <div className="pt-6 border-t border-slate-100 dark:border-slate-800 space-y-4">
                <h3 className="text-lg font-black text-slate-900 dark:text-white uppercase">Published Applet Shares</h3>
                {sharingHistory.length > 0 ? (
                  <>
                    <div className="grid sm:grid-cols-2 gap-4">
                      {paginatedSharing.map((item, index) => (
                        <div key={item.id || index} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-2 min-w-0">
                          <div className="flex justify-between items-start gap-2">
                            <span className="font-extrabold text-slate-900 dark:text-white text-sm break-words">{item.appletName}</span>
                            <span className="text-[10px] font-black uppercase px-2 py-0.5 bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 rounded-full shrink-0">
                              {item.visibility}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 break-words [overflow-wrap:anywhere]">{item.description}</p>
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
                  <p className="text-xs text-slate-400 italic">No published applet shares recorded.</p>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Log Details Modal */}
      <Dialog open={!!selectedLog} onOpenChange={(open) => !open && setSelectedLog(null)}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-xl rounded-3xl sm:rounded-[32px] p-0 overflow-hidden border border-slate-200 dark:border-slate-800 shadow-2xl">
          <div className="bg-slate-900 p-5 sm:p-6 text-white">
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
          <div className="p-5 sm:p-6 space-y-4 max-h-[70dvh] overflow-y-auto bg-white dark:bg-slate-900 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-100 dark:border-slate-800 min-w-0">
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-slate-400">Timestamp</div>
                <div className="font-mono font-semibold text-slate-800 dark:text-slate-200 tabular-nums">
                  {selectedLog && formatAuditDateParts(selectedLog.createdAt).fullStr}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-slate-400">Resource</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200 break-all [overflow-wrap:anywhere]">
                  {selectedLog?.resource} {selectedLog?.resourceId ? `(#${selectedLog.resourceId})` : ''}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-slate-400">Actor</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200 break-words [overflow-wrap:anywhere]">
                  {selectedLog?.userName || 'System'} ({selectedLog?.userRole || 'N/A'})
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-slate-400">Actor Email</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200 break-all [overflow-wrap:anywhere]">
                  {selectedLog?.userEmail || 'N/A'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-slate-400">Client IP</div>
                <div className="font-mono font-semibold text-slate-800 dark:text-slate-200 break-words">
                  {selectedLog?.ipAddress || '127.0.0.1'}
                </div>
              </div>
              <div className="min-w-0">
                <div className="text-[10px] uppercase font-bold text-slate-400">Device Info</div>
                <div className="font-semibold text-slate-800 dark:text-slate-200 break-words [overflow-wrap:anywhere]">
                  {selectedLog?.deviceInfo || 'N/A'}
                </div>
              </div>
            </div>

            <div>
              <div className="text-[10px] uppercase font-bold text-slate-400 mb-1">Details</div>
              <div className="p-3.5 bg-slate-50 dark:bg-slate-800/60 rounded-2xl border border-slate-100 dark:border-slate-800 font-medium text-slate-800 dark:text-slate-200 leading-relaxed break-words [overflow-wrap:anywhere]">
                {selectedLog?.details || 'No details provided'}
              </div>
            </div>

            {selectedLog?.previousValue && (
              <div>
                <div className="text-[10px] uppercase font-bold text-slate-400 mb-1">Previous Value</div>
                <pre className="p-3 bg-slate-900 text-slate-100 rounded-2xl font-mono text-[11px] whitespace-pre-wrap break-words [overflow-wrap:anywhere] border border-slate-800">
                  {selectedLog.previousValue}
                </pre>
              </div>
            )}

            {selectedLog?.newValue && (
              <div>
                <div className="text-[10px] uppercase font-bold text-slate-400 mb-1">New Value</div>
                <pre className="p-3 bg-slate-900 text-slate-100 rounded-2xl font-mono text-[11px] whitespace-pre-wrap break-words [overflow-wrap:anywhere] border border-slate-800">
                  {selectedLog.newValue}
                </pre>
              </div>
            )}

            {selectedLog?.userAgent && (
              <div>
                <div className="text-[10px] uppercase font-bold text-slate-400 mb-1">User Agent</div>
                <div className="p-2.5 bg-slate-50 dark:bg-slate-800/60 rounded-xl font-mono text-[10px] text-slate-600 dark:text-slate-300 border border-slate-100 dark:border-slate-700 break-all">
                  {selectedLog.userAgent}
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="p-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-100 dark:border-slate-800">
            <Button className="rounded-xl font-bold w-full bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white cursor-pointer" onClick={() => setSelectedLog(null)}>
              Close Inspection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Deletion Dialog */}
      <Dialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-lg rounded-3xl sm:rounded-[32px] p-0 overflow-hidden border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90dvh] overflow-y-auto">
          <div className="bg-rose-600 p-6 sm:p-8 text-white relative">
            <div className="space-y-2">
               <DialogTitle className="text-xl sm:text-2xl font-black uppercase">PERMANENT SYSTEM DATA PURGE</DialogTitle>
               <DialogDescription className="text-rose-100 font-semibold text-xs leading-relaxed">
                 You are executing a permanent wipe on repair/customer records. This cannot be undone.
               </DialogDescription>
            </div>
          </div>
          <div className="p-6 sm:p-8 space-y-6 bg-white dark:bg-slate-900">
            <div className="space-y-2">
               <Label className="text-xs font-bold text-slate-600 dark:text-slate-300">Type <span className="text-rose-600 font-black">DELETE</span> to confirm:</Label>
               <Input 
                 placeholder="DELETE" 
                 className="h-12 rounded-xl text-center font-black tracking-widest bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                 value={confirmText}
                 onChange={e => setConfirmText(e.target.value.toUpperCase())}
               />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-bold text-slate-600 dark:text-slate-300">Authority Master Password:</Label>
              <Input 
                type="password" 
                placeholder="Enter password" 
                className="h-12 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
            </div>
            <DialogFooter className="grid grid-cols-2 gap-3 pt-2">
              <Button variant="ghost" className="h-12 rounded-xl font-bold dark:text-slate-300 dark:hover:text-white cursor-pointer" onClick={() => setIsDeleteDialogOpen(false)}>
                Cancel
              </Button>
              <Button 
                variant="destructive" 
                className="h-12 rounded-xl font-black bg-rose-600 hover:bg-rose-700 cursor-pointer"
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
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-3xl sm:rounded-[32px] p-0 overflow-hidden border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90dvh] overflow-y-auto">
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
          <div className="p-5 sm:p-6 space-y-4 bg-white dark:bg-slate-900">
            {targetDeleteLog && (
              <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 font-bold shrink-0">Action:</span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200 break-all text-right">{targetDeleteLog.action}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 font-bold shrink-0">Resource:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 break-all text-right">{targetDeleteLog.resource}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 font-bold shrink-0">Actor:</span>
                  <span className="font-bold text-slate-800 dark:text-slate-200 break-words text-right">{targetDeleteLog.userName || 'System'}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 font-bold shrink-0">Timestamp:</span>
                  <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums text-right">{formatAuditDateParts(targetDeleteLog.createdAt).fullStr}</span>
                </div>
              </div>
            )}
            <p className="text-xs text-rose-600 dark:text-rose-400 font-semibold leading-relaxed">
              Warning: This record will be permanently deleted from database storage. This action cannot be undone.
            </p>
            <DialogFooter className="grid grid-cols-2 gap-3 pt-2">
              <Button
                variant="ghost"
                className="h-11 rounded-xl font-bold dark:text-slate-300 cursor-pointer"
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
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-3xl sm:rounded-[32px] p-0 overflow-hidden border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90dvh] overflow-y-auto">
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
          <div className="p-5 sm:p-6 space-y-4 bg-white dark:bg-slate-900">
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-800 dark:text-rose-300">
              <p className="font-bold">You are about to delete {selectedLogIds.length} selected records.</p>
              <p className="text-[11px] text-rose-700/80 dark:text-rose-400 mt-1">
                Records will be completely purged from the primary audit table. An administrative proof-of-action entry will be safely preserved in protected compliance storage.
              </p>
            </div>
            <DialogFooter className="grid grid-cols-2 gap-3 pt-2">
              <Button
                variant="ghost"
                className="h-11 rounded-xl font-bold dark:text-slate-300 cursor-pointer"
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
        <DialogContent className="w-[calc(100vw-1.5rem)] max-w-md rounded-3xl sm:rounded-[32px] p-0 overflow-hidden border border-slate-200 dark:border-slate-800 shadow-2xl max-h-[90dvh] overflow-y-auto">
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
          <div className="p-5 sm:p-6 space-y-4 bg-white dark:bg-slate-900">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Select Category to Clear:</Label>
              <select
                value={clearCategory}
                onChange={(e) => setClearCategory(e.target.value)}
                className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none"
              >
                <option value="ALL">ALL LOGS (Entire Ordinary Audit Dataset)</option>
                <option value="AUTH">Authentication Events (Login, Logout, 2FA)</option>
                <option value="SECURITY">Security Events (Blocked devices, Policy violations)</option>
                <option value="DATA_MUTATION">Data Mutations (Create, Update, Delete events)</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Type <span className="font-mono text-rose-600 font-black">PERMANENTLY_DELETE</span> to confirm:
              </Label>
              <Input
                placeholder="PERMANENTLY_DELETE"
                value={clearConfirmPhrase}
                onChange={(e) => setClearConfirmPhrase(e.target.value.trim().toUpperCase())}
                className="h-11 rounded-xl text-center font-black tracking-wider bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white"
              />
            </div>
            <DialogFooter className="grid grid-cols-2 gap-3 pt-2">
              <Button
                variant="ghost"
                className="h-11 rounded-xl font-bold dark:text-slate-300 cursor-pointer"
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
