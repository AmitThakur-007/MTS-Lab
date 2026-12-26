import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Plus,
  Search,
  Filter,
  MoreVertical,
  Download,
  ChevronRight,
  User,
  Smartphone,
  Tablet,
  Laptop,
  Calendar,
  Clock,
  CircleCheck as CheckCircle2,
  AlertCircle,
  Truck,
  PackageCheck,
  Zap,
  Trash2,
  FileText,
  Loader2,
  Banknote,
  Wrench,
  Edit3,
  Phone,
  Mail,
  MapPin,
  RefreshCw,
  ArrowUpDown,
  Check,
  X,
  Eye,
  Layers,
  History,
  ShieldAlert,
  Printer,
  ChevronDown,
  Minus,
  FileSpreadsheet,
  Upload,
  FileDown,
  FileCheck2,
  RotateCcw,
  MessageSquare,
  MessageCircle,
  Ban,
  AlertTriangle
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
  DropdownMenuGroup
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';
import {
  format,
} from 'date-fns';
import { Link, useNavigate } from 'react-router-dom';
import { Card } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { api } from '@/services/api';
import { enqueueExportJob } from '@/hooks/useBackgroundJobs';
import { useAuthStore } from '@/store/authStore';
import { useRepairCache } from '@/store/repairCache';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { generateRepairReport } from '@/services/reportService';
import { formatNPR, formatRepairCost } from '@/lib/format';
import {
  DEVICE_BRANDS,
  formatDeviceName,
  getDeviceCategory,
  matchesBrandFilter,
  matchesDeviceSearchQuery,
} from '@/lib/device';
import { buildCustomerContactLinks } from '@/lib/nepalPhone';
import { normalizeRole } from '@/lib/roles';
import { useRealtimeSync } from '@/services/realtime';
import {
  isPendingStatus,
  isReceivedStatus,
  isInProgressStatus,
  isRepairedOrReadyStatus,
  isDeliveredStatus,
  isReProblemStatus,
  isCancelledStatus,
  calculateRepairMetrics,
  REPAIR_STATUS_LABELS,
} from '@/lib/repairStatus';
import {
  matchesDatePreset,
  getNepalCalendarInfo,
  DateFilterPreset,
  formatNepalDate,
  formatNepalTime,
  formatNepalDateTime,
} from '@/lib/nepalDate';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import ServiceSlipModal from '@/components/repair/ServiceSlipModal';
import EditRepairModal from '@/components/repair/EditRepairModal';
import SendSmsModal from '@/components/repair/SendSmsModal';
import WorkorderDrawer from '@/components/repair/WorkorderDrawer';
import RepairPrintReportModal from '@/components/repair/RepairPrintReportModal';
import { Pagination } from '@/components/common/Pagination';
import { REPAIRS_PER_PAGE, clampPage } from '@/lib/pagination';
import { RepairsDashboardSkeleton } from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';
import { isSessionExpiredError, toLoadErrorState } from '@/lib/loadError';
import { useDashboardSidebar } from '@/context/SidebarContext';


// Status badge styling (High-contrast Light + Dark modes)
const statusConfig: Record<string, { label: string; badgeClass: string; bgSoft: string; textClass: string }> = {
  PENDING: { label: REPAIR_STATUS_LABELS.PENDING, badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line-strong)]', bgSoft: 'bg-[var(--raised)]', textClass: 'text-[var(--ink-2)]' },
  RECEIVED: { label: 'Received', badgeClass: 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30', bgSoft: 'bg-[var(--warn-soft)]', textClass: 'text-[var(--warn)]' },
  DIAGNOSING: { label: REPAIR_STATUS_LABELS.DIAGNOSING, badgeClass: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30', bgSoft: 'bg-[var(--info-soft)]', textClass: 'text-[var(--info)]' },
  IN_PROCESS: { label: REPAIR_STATUS_LABELS.IN_PROCESS, badgeClass: 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30', bgSoft: 'bg-[var(--brand-soft)]', textClass: 'text-[var(--brand)]' },
  WAITING_FOR_PARTS: { label: REPAIR_STATUS_LABELS.WAITING_FOR_PARTS, badgeClass: 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30', bgSoft: 'bg-[var(--brand-soft)]', textClass: 'text-[var(--brand)]' },
  TESTING: { label: REPAIR_STATUS_LABELS.TESTING, badgeClass: 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30', bgSoft: 'bg-[var(--warn-soft)]', textClass: 'text-[var(--warn)]' },
  REPAIRED: { label: REPAIR_STATUS_LABELS.REPAIRED, badgeClass: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30', bgSoft: 'bg-[var(--ok-soft)]', textClass: 'text-[var(--ok)]' },
  REPROBLEM_FIXED: { label: REPAIR_STATUS_LABELS.REPROBLEM_FIXED, badgeClass: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30', bgSoft: 'bg-[var(--ok-soft)]', textClass: 'text-[var(--ok)]' },
  READY_FOR_PICKUP: { label: 'Ready for Pickup', badgeClass: 'bg-emerald-600 text-white border-transparent', bgSoft: 'bg-[var(--ok-soft)]', textClass: 'text-[var(--ok)]' },
  DELIVERED: { label: 'Delivered', badgeClass: 'bg-[var(--line)] text-[var(--ink)] border-[var(--line-strong)]', bgSoft: 'bg-[var(--raised)]', textClass: 'text-[var(--ink)]' },
  RE_PROBLEM: { label: 'Re-Problem (Warranty)', badgeClass: 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 font-bold', bgSoft: 'bg-[var(--bad-soft)]', textClass: 'text-[var(--bad)]' },
  REPROBLEM: { label: 'Re-Problem (Warranty)', badgeClass: 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 font-bold', bgSoft: 'bg-[var(--bad-soft)]', textClass: 'text-[var(--bad)]' },
  CANNOT_REPAIR: { label: REPAIR_STATUS_LABELS.CANNOT_REPAIR, badgeClass: 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30', bgSoft: 'bg-[var(--bad-soft)]', textClass: 'text-[var(--bad)]' },
  CANCELLED: { label: 'Cancelled', badgeClass: 'bg-[var(--line)] text-[var(--ink-2)] border-[var(--line-strong)] font-bold', bgSoft: 'bg-[var(--raised)]', textClass: 'text-[var(--ink-2)]' }
};

type StatusTabKey = 'ALL' | 'PENDING' | 'RECEIVED' | 'IN_PROGRESS' | 'REPAIRED' | 'DELIVERED' | 'RE_PROBLEM' | 'CANCELLED';

export default function Repairs() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const { isCollapsed } = useDashboardSidebar();

  const cachedUserId = useRepairCache((state) => state.userId);
  const cachedRepairs = useRepairCache((state) => state.repairs);
  const cachedStaffList = useRepairCache((state) => state.staffList);
  const cachedFilters = useRepairCache((state) => state.filters);
  const setCachedRepairs = useRepairCache((state) => state.setRepairs);
  const setCachedStaffList = useRepairCache((state) => state.setStaffList);
  const setCachedFilters = useRepairCache((state) => state.setFilters);
  const isCacheStale = useRepairCache((state) => state.isStale);

  const isCacheValidForUser = Boolean(
    user?.id && cachedUserId === user.id && cachedRepairs && cachedRepairs.length > 0
  );

  const [repairs, setRepairs] = useState<any[]>(() => {
    return isCacheValidForUser ? cachedRepairs : [];
  });
  const [staffList, setStaffList] = useState<any[]>(() => {
    return isCacheValidForUser && cachedStaffList ? cachedStaffList : [];
  });
  const [loading, setLoading] = useState(() => {
    return !isCacheValidForUser;
  });

  // Filters state - preserve previous page state across navigation
  const [search, setSearch] = useState(() => (isCacheValidForUser ? cachedFilters.search : ''));
  const [activeStatusTab, setActiveStatusTab] = useState<StatusTabKey>(() =>
    isCacheValidForUser ? (cachedFilters.activeStatusTab as StatusTabKey) : 'ALL'
  );
  const [dateFilterPreset, setDateFilterPreset] = useState<DateFilterPreset>(() =>
    isCacheValidForUser ? (cachedFilters.dateFilterPreset as DateFilterPreset) : 'ALL'
  );
  const [customStartDate, setCustomStartDate] = useState(() =>
    isCacheValidForUser ? cachedFilters.customStartDate : ''
  );
  const [customEndDate, setCustomEndDate] = useState(() =>
    isCacheValidForUser ? cachedFilters.customEndDate : ''
  );
  const [selectedTechnicianFilter, setSelectedTechnicianFilter] = useState(() =>
    isCacheValidForUser ? cachedFilters.selectedTechnicianFilter : 'ALL'
  );
  const [selectedBrandFilter, setSelectedBrandFilter] = useState(() =>
    isCacheValidForUser ? cachedFilters.selectedBrandFilter || 'ALL' : 'ALL'
  );
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'updated' | 'repairNumber' | 'customerName' | 'status'>(() =>
    isCacheValidForUser ? (cachedFilters.sortBy as any) : 'newest'
  );

  // Authoritative 40-record page state
  const [currentPage, setCurrentPage] = useState(() => (isCacheValidForUser ? cachedFilters.currentPage || 1 : 1));

  // Sync active filters to cache
  useEffect(() => {
    setCachedFilters({
      search,
      activeStatusTab,
      dateFilterPreset,
      customStartDate,
      customEndDate,
      selectedTechnicianFilter,
      selectedBrandFilter,
      sortBy,
      currentPage,
    });
  }, [
    search,
    activeStatusTab,
    dateFilterPreset,
    customStartDate,
    customEndDate,
    selectedTechnicianFilter,
    selectedBrandFilter,
    sortBy,
    currentPage,
    setCachedFilters,
  ]);

  // Reset pagination to page 1 ONLY when user actively changes filter or search (skip on initial mount)
  const isInitialFilterMount = React.useRef(true);
  useEffect(() => {
    if (isInitialFilterMount.current) {
      isInitialFilterMount.current = false;
      return;
    }
    setCurrentPage(1);
  }, [activeStatusTab, selectedTechnicianFilter, selectedBrandFilter, dateFilterPreset, customStartDate, customEndDate, search, sortBy]);

  // Navigate to repair details while preserving scroll position
  const navigateToRepair = (repairId: string) => {
    useRepairCache.getState().setScrollY(window.scrollY);
    navigate(`/dashboard/repairs/${repairId}`);
  };

  // Selection & Bulk Actions State
  const [selectedRepairIds, setSelectedRepairIds] = useState<Set<string>>(new Set());
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [bulkDeleteLoading, setBulkDeleteLoading] = useState(false);

  // Modal states
  const [deleteRepairData, setDeleteRepairData] = useState<any | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [statusModalRepair, setStatusModalRepair] = useState<any | null>(null);
  const [newStatusValue, setNewStatusValue] = useState('');
  const [statusUpdateNote, setStatusUpdateNote] = useState('');
  const [statusUpdateLoading, setStatusUpdateLoading] = useState(false);

  const [assignModalRepair, setAssignModalRepair] = useState<any | null>(null);
  const [selectedTechId, setSelectedTechId] = useState('');
  const [assignLoading, setAssignLoading] = useState(false);

  const [quickEditRepair, setQuickEditRepair] = useState<any | null>(null);
  const [editFormData, setEditFormData] = useState<any>({});
  const [editLoading, setEditLoading] = useState(false);

  const [drawerRepair, setDrawerRepair] = useState<any | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isPrintReportOpen, setIsPrintReportOpen] = useState(false);
  const [selectedSlipRepair, setSelectedSlipRepair] = useState<any | null>(null);
  const [isSlipModalOpen, setIsSlipModalOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadErrorForbidden, setLoadErrorForbidden] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(() => (isCacheValidForUser ? new Date() : null));
  const fetchInFlightRef = useRef(false);
  const fetchSeqRef = useRef(0);
  const lastUserIdRef = useRef<string | undefined>(user?.id);

  // Courier Dispatch & Re-Problem Modal States
  const [courierDispatchModalRepair, setCourierDispatchModalRepair] = useState<any | null>(null);
  const [courierDispatchForm, setCourierDispatchForm] = useState<any>({
    returnCourierCompany: 'Nepal Can Move (NCM)',
    customCourierCompany: '',
    returnCourierTrackingNumber: '',
    returnCourierDispatchDate: format(new Date(), 'yyyy-MM-dd'),
    destinationDistrict: 'Kathmandu',
    destinationAddress: '',
    receiverName: '',
    receiverPhone: '',
    returnCourierNotes: ''
  });
  const [courierDispatchLoading, setCourierDispatchLoading] = useState(false);

  const [reProblemModalRepair, setReProblemModalRepair] = useState<any | null>(null);
  const [reProblemReason, setReProblemReason] = useState('Customer reported recurring fault');
  const [reProblemDescription, setReProblemDescription] = useState('');
  const [reProblemLoading, setReProblemLoading] = useState(false);

  // Role permissions - Permanent deletion strictly restricted to SUPER_ADMIN ONLY
  const normalizedUserRole = normalizeRole(user?.role);
  const isSuperAdmin = normalizedUserRole === 'SUPER_ADMIN';
  const isAdmin = normalizedUserRole === 'ADMIN' || isSuperAdmin;
  const isManager = normalizedUserRole === 'MANAGER';
  const isReceptionist = normalizedUserRole === 'RECEPTIONIST';
  const isRestrictedBasicTech = ['TECHNICIAN', 'TECHNICAL_ASSISTANT'].includes(normalizedUserRole);
  const canDelete = isSuperAdmin;
  const canAssign = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'HEAD_TECHNICIAN', 'LEAD_TECHNICIAN'].includes(normalizedUserRole);
  const canEdit = isSuperAdmin || isAdmin || isManager || isReceptionist;
  const canCreate = isSuperAdmin || isAdmin || isManager || isReceptionist;
  const canManageExcel = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'].includes(normalizedUserRole);
  const canSendSms = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'].includes(normalizedUserRole);
  const canCancel = isSuperAdmin || isAdmin || isManager || isReceptionist;

  // Cancellation Modal state
  const [cancelModalRepair, setCancelModalRepair] = useState<any | null>(null);
  const [cancellationReasonPreset, setCancellationReasonPreset] = useState('Customer cancelled / withdrew repair');
  const [cancellationCustomNotes, setCancellationCustomNotes] = useState('');
  const [cancellationLoading, setCancellationLoading] = useState(false);

  // Send Customer SMS Modal (Google Messages for Web)
  const [smsModalRepair, setSmsModalRepair] = useState<any | null>(null);
  const [isSmsModalOpen, setIsSmsModalOpen] = useState(false);

  // Instant update handler for SMS status without needing page reload
  const handleSmsSuccess = (record?: any) => {
    if (!record) {
      fetchData(true);
      return;
    }
    const repairId = record.repairId;
    const repairNum = record.repairNumber;
    setRepairs((prev) =>
      prev.map((r) => {
        if (r.id === repairId || r.repairNumber === repairNum) {
          const prevSummary = r.smsSummary || { count: 0, totalAttempts: 0 };
          const isSent = record.status === 'SENT';
          const newSentCount = isSent
            ? (prevSummary.status === 'SENT' ? (prevSummary.count || 0) : (prevSummary.count || 0) + 1)
            : (prevSummary.count || 0);

          return {
            ...r,
            smsSummary: {
              ...prevSummary,
              repairId: r.id,
              repairNumber: r.repairNumber,
              status: isSent ? 'SENT' : (prevSummary.status === 'SENT' ? 'SENT' : 'INITIATED'),
              count: newSentCount,
              totalAttempts: (prevSummary.totalAttempts || 0) + 1,
              lastSentAt: record.sentAt || record.confirmedAt || record.createdAt || new Date().toISOString(),
              lastChannel: record.channel,
              lastStaffName: record.senderStaffName,
              lastRecordId: record.id,
            },
          };
        }
        return r;
      })
    );
  };

  // Excel Import / Export state
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<any | null>(null);
  const [confirmingImport, setConfirmingImport] = useState(false);

  // Technicians list for assignment (includes all active technical bench roles)
  const technicians = useMemo(() => {
    const TECH_ROLES = new Set(['TECHNICIAN', 'LEAD_TECHNICIAN', 'HEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT', 'TECH']);
    return staffList.filter((s: any) => TECH_ROLES.has(normalizeRole(s.role)) && s.isActive !== false);
  }, [staffList]);

  const handleOpenWorkorderDrawer = (repair: any) => {
    setDrawerRepair(repair);
    setIsDrawerOpen(true);
  };

  const handleRepairRecordUpdated = useCallback((updated: any) => {
    if (!updated?.id) return;
    setRepairs((prev) => prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)));
    setDrawerRepair((prev: any) => (prev?.id === updated.id ? { ...prev, ...updated } : prev));
    useRepairCache.getState().updateRepair(updated.id, updated);
  }, []);

  // Export Repairs Excel Handler
  const handleExportExcel = async () => {
    if (!canManageExcel) {
      toast.error("You are not authorized to export repair records.");
      return;
    }

    setExportingExcel(true);
    try {
      const exportParams: Record<string, string> = {};
      if (search.trim()) exportParams.search = search.trim();
      if (activeStatusTab !== 'ALL') exportParams.status = activeStatusTab;
      if (selectedTechnicianFilter !== 'ALL') exportParams.technicianId = selectedTechnicianFilter;
      if (selectedBrandFilter !== 'ALL') exportParams.brand = selectedBrandFilter;
      if (dateFilterPreset !== 'ALL') {
        exportParams.preset = dateFilterPreset;
        if (dateFilterPreset === 'CUSTOM') {
          if (customStartDate) exportParams.startDate = customStartDate;
          if (customEndDate) exportParams.endDate = customEndDate;
        }
      }

      if (totalFilteredCount > 250) {
        await enqueueExportJob('REPAIRS_EXPORT', exportParams);
        return;
      }

      const params = new URLSearchParams(exportParams);
      const filename = `MTS_Lab_Repairs_${format(new Date(), 'yyyy-MM-dd')}.xlsx`;
      await api.download(`/repairs/export?${params.toString()}`, filename);

      toast.success("Excel repair records exported successfully.");
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to export repair records.");
    } finally {
      setExportingExcel(false);
    }
  };

  // Download Template Handler
  const handleDownloadTemplate = async () => {
    if (!canManageExcel) {
      toast.error("You are not authorized to download repair template.");
      return;
    }

    setDownloadingTemplate(true);
    try {
      await api.download('/repairs/import/template', 'MTS_Lab_Repair_Import_Template.xlsx');
      toast.success("Blank repair Excel template downloaded.");
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to download repair template.");
    } finally {
      setDownloadingTemplate(false);
    }
  };

  // File Select and Generate Preview Handler
  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.endsWith('.xlsx') && !file.name.endsWith('.xls')) {
      toast.error("Please upload a valid Excel (.xlsx) file.");
      return;
    }

    setImportFile(file);
    await handleGeneratePreview(file);
  };

  const handleGeneratePreview = async (file: File) => {
    setPreviewLoading(true);
    setPreviewData(null);
    try {
      const formData = new FormData();
      formData.append('file', file);

      const res: any = await api.post('/repairs/import/preview', formData);
      if (!res || (!res.success && !res.items)) {
        throw new Error(res?.error || 'Failed to analyze Excel file');
      }

      setPreviewData(res);
      toast.info(`Analyzed ${res.totalRows} rows: ${res.validRows} valid, ${res.invalidRows} invalid, ${res.duplicateRows} duplicate.`);
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to analyze Excel file.");
    } finally {
      setPreviewLoading(false);
    }
  };

  // Confirm and Execute Import Handler
  const handleExecuteConfirmImport = async () => {
    if (!previewData || !previewData.items || previewData.validRows === 0) {
      toast.error("No valid records available to import.");
      return;
    }

    const validItems = previewData.items.filter((i: any) => i.status === 'VALID');
    if (validItems.length === 0) {
      toast.error("No valid records to import.");
      return;
    }

    setConfirmingImport(true);
    try {
      const res: any = await api.post('/repairs/import/confirm', {
        items: validItems
      });

      toast.success(res.message || `Successfully imported ${res.importedCount} repair records.`);
      setIsImportModalOpen(false);
      setImportFile(null);
      setPreviewData(null);
      await fetchData(true);
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to import repair records.");
    } finally {
      setConfirmingImport(false);
    }
  };

  const repairsLenRef = useRef(repairs.length);
  repairsLenRef.current = repairs.length;
  const lastInitialFetchUserRef = useRef<string | null | undefined>(undefined);

  // Fetch all repair records and staff from the real database with SWR, sequence & in-flight guard
  const fetchData = useCallback(async (isBackground = false) => {
    if (fetchInFlightRef.current && isBackground) return;
    fetchInFlightRef.current = true;
    const seq = ++fetchSeqRef.current;
    const cacheState = useRepairCache.getState();
    const hasValidCache = Boolean(
      user?.id && cacheState.userId === user.id && cacheState.repairs && cacheState.repairs.length > 0
    );
    const hasExisting =
      hasValidCache ||
      (cacheState.repairs && cacheState.repairs.length > 0) ||
      repairsLenRef.current > 0;
    if (!isBackground && !hasExisting) {
      setLoading(true);
      setLoadError(null);
      setLoadErrorForbidden(false);
    } else {
      setIsRefreshing(true);
      if (!isBackground) {
        setLoadError(null);
        setLoadErrorForbidden(false);
      }
    }
    try {
      const [repairRes, staffRes] = await Promise.all([
        api.get('/repairs'),
        api.get('/staff').catch(() => [])
      ]);
      if (seq !== fetchSeqRef.current) return;
      const repairList = Array.isArray(repairRes) ? repairRes : (Array.isArray(repairRes?.repairs) ? repairRes.repairs : []);
      const staffListData = Array.isArray(staffRes) ? staffRes : [];
      setRepairs((prev) => (prev.length === 0 && repairList.length === 0 ? prev : repairList));
      setStaffList((prev) => (prev.length === 0 && staffListData.length === 0 ? prev : staffListData));
      setLoadError(null);
      setLoadErrorForbidden(false);
      setCachedRepairs(repairList, user?.id || null);
      setCachedStaffList(staffListData);
      setLastSyncedAt(new Date());
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) return;
      const loadErr = toLoadErrorState(err);
      setLoadError(loadErr.message);
      setLoadErrorForbidden(Boolean(loadErr.forbidden));
      if (!hasExisting) {
        toast.error(loadErr.message);
      }
      console.error(err);
    } finally {
      if (seq === fetchSeqRef.current) {
        fetchInFlightRef.current = false;
        setLoading(false);
        setIsRefreshing(false);
      }
    }
  }, [setCachedRepairs, setCachedStaffList, user?.id]);

  // Clear stale rows and bump sequence guard on account switch
  useEffect(() => {
    if (lastUserIdRef.current !== user?.id) {
      lastUserIdRef.current = user?.id;
      lastInitialFetchUserRef.current = user?.id;
      fetchSeqRef.current += 1;
      fetchInFlightRef.current = false;
      setRepairs([]);
      setStaffList([]);
      setLoadError(null);
      setLoadErrorForbidden(false);
      setSelectedRepairIds(new Set());
      setCurrentPage(1);
      setLoading(true);
      fetchData(false);
    }
  }, [user?.id, fetchData]);

  useEffect(() => {
    if (lastInitialFetchUserRef.current === user?.id) return;
    lastInitialFetchUserRef.current = user?.id;
    const cacheState = useRepairCache.getState();
    const hasValidCache = Boolean(
      user?.id && cacheState.userId === user.id && cacheState.repairs && cacheState.repairs.length > 0
    );
    if (!hasValidCache) {
      fetchData(false);
    } else if (isCacheStale(user?.id, 3 * 60 * 1000)) {
      fetchData(true);
    }
  }, [fetchData, isCacheStale, user?.id]);

  // Real-Time Event Sync across all user roles via singleton realtime hook
  useRealtimeSync(
    ['repair', 'repairs', 'repairlog', 'techniciannote', 'payment', 'repairtransferrequest'],
    () => {
      fetchData(true);
    }
  );

  // Authoritative Nepal Standard Time (Asia/Kathmandu) calendar bounds
  const nepalCalInfo = useMemo(() => getNepalCalendarInfo(), []);

  // Validation for custom date range
  const customRangeError = useMemo(() => {
    if (dateFilterPreset !== 'CUSTOM') return null;
    if (customStartDate && customEndDate && customStartDate > customEndDate) {
      return `Start date (${customStartDate}) cannot be after end date (${customEndDate}). Please adjust your date range.`;
    }
    return null;
  }, [dateFilterPreset, customStartDate, customEndDate]);

  // Date filtering logic strictly calculated using Nepal Standard Time (Asia/Kathmandu)
  const dateFilteredRepairs = useMemo(() => {
    if (customRangeError) return [];
    if (dateFilterPreset === 'ALL') return repairs;
    return repairs.filter(r => matchesDatePreset(r.createdAt, dateFilterPreset, customStartDate, customEndDate, nepalCalInfo));
  }, [repairs, dateFilterPreset, customStartDate, customEndDate, nepalCalInfo, customRangeError]);

  // Summary Metrics strictly derived from the currently active date filter
  const metrics = useMemo(() => {
    return calculateRepairMetrics(dateFilteredRepairs);
  }, [dateFilteredRepairs]);

  // Status Tab filtering logic (All Jobs strictly matches total authorized records)
  const statusFilteredRepairs = useMemo(() => {
    if (activeStatusTab === 'ALL') {
      return dateFilteredRepairs;
    }
    if (activeStatusTab === 'PENDING') {
      return dateFilteredRepairs.filter(r => isPendingStatus(r.status));
    }
    if (activeStatusTab === 'RECEIVED') {
      return dateFilteredRepairs.filter(r => isReceivedStatus(r.status));
    }
    if (activeStatusTab === 'IN_PROGRESS') {
      return dateFilteredRepairs.filter(r => isInProgressStatus(r.status));
    }
    if (activeStatusTab === 'REPAIRED') {
      return dateFilteredRepairs.filter(r => isRepairedOrReadyStatus(r.status));
    }
    if (activeStatusTab === 'DELIVERED') {
      return dateFilteredRepairs.filter(r => isDeliveredStatus(r.status));
    }
    if (activeStatusTab === 'RE_PROBLEM') {
      return dateFilteredRepairs.filter(r => isReProblemStatus(r.status));
    }
    if (activeStatusTab === 'CANCELLED') {
      return dateFilteredRepairs.filter(r => isCancelledStatus(r.status));
    }
    return dateFilteredRepairs;
  }, [dateFilteredRepairs, activeStatusTab]);

  // Technician filtering logic
  const technicianFilteredRepairs = useMemo(() => {
    if (selectedTechnicianFilter === 'ALL') return statusFilteredRepairs;
    if (selectedTechnicianFilter === 'UNASSIGNED') {
      return statusFilteredRepairs.filter(r => !r.technicianId && !r.technician);
    }
    return statusFilteredRepairs.filter(r => r.technicianId === selectedTechnicianFilter || r.technician?.id === selectedTechnicianFilter);
  }, [statusFilteredRepairs, selectedTechnicianFilter]);

  // Brand filtering logic (supports standardized brand + historical aliases)
  const brandFilteredRepairs = useMemo(() => {
    if (selectedBrandFilter === 'ALL') return technicianFilteredRepairs;
    return technicianFilteredRepairs.filter((r) =>
      matchesBrandFilter(r.deviceBrand, selectedBrandFilter)
    );
  }, [technicianFilteredRepairs, selectedBrandFilter]);

  // Search & Sorting filter
  const finalFilteredRepairs = useMemo(() => {
    let result = [...brandFilteredRepairs];

    // Fast search across repair number, customer name, phone, device model, brand (incl. legacy aliases), problem, technician
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(r =>
        (r.repairNumber && String(r.repairNumber).toLowerCase().includes(q)) ||
        (r.customerId && String(r.customerId).toLowerCase().includes(q)) ||
        (r.customer?.customerId && String(r.customer.customerId).toLowerCase().includes(q)) ||
        (r.customerName && r.customerName.toLowerCase().includes(q)) ||
        (r.customerPhone && r.customerPhone.includes(q)) ||
        (r.customerEmail && r.customerEmail.toLowerCase().includes(q)) ||
        matchesDeviceSearchQuery(r.deviceBrand, r.deviceModel, search) ||
        (r.problemDescription && r.problemDescription.toLowerCase().includes(q)) ||
        (r.technician?.name && r.technician.name.toLowerCase().includes(q))
      );
    }

    // Sort order
    result.sort((a, b) => {
      if (sortBy === 'newest') {
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }
      if (sortBy === 'oldest') {
        return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      }
      if (sortBy === 'updated') {
        return new Date(b.updatedAt || b.createdAt || 0).getTime() - new Date(a.updatedAt || a.createdAt || 0).getTime();
      }
      if (sortBy === 'repairNumber') {
        return String(b.repairNumber || '').localeCompare(String(a.repairNumber || ''), undefined, { numeric: true });
      }
      if (sortBy === 'customerName') {
        return (a.customerName || '').localeCompare(b.customerName || '');
      }
      if (sortBy === 'status') {
        return (a.status || '').localeCompare(b.status || '');
      }
      return 0;
    });

    return result;
  }, [brandFilteredRepairs, search, sortBy]);

  // Global 40-record page bounds calculation
  const totalFilteredCount = finalFilteredRepairs.length;
  const totalPages = Math.max(1, Math.ceil(totalFilteredCount / REPAIRS_PER_PAGE));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  useEffect(() => {
    setCurrentPage((prev) => clampPage(prev, totalFilteredCount, REPAIRS_PER_PAGE));
  }, [totalFilteredCount]);

  const paginatedRepairs = useMemo(() => {
    const start = (safeCurrentPage - 1) * REPAIRS_PER_PAGE;
    return finalFilteredRepairs.slice(start, start + REPAIRS_PER_PAGE);
  }, [finalFilteredRepairs, safeCurrentPage]);

  // Visible / displayed repair IDs on the currently active page
  const visibleRepairIds = useMemo(() => paginatedRepairs.map(r => r.id), [paginatedRepairs]);
  const isAllVisibleSelected = visibleRepairIds.length > 0 && visibleRepairIds.every(id => selectedRepairIds.has(id));
  const isSomeVisibleSelected = visibleRepairIds.some(id => selectedRepairIds.has(id));

  // Selected repairs list for confirmation modal display
  const selectedRepairsList = useMemo(() => {
    return repairs.filter(r => selectedRepairIds.has(r.id));
  }, [repairs, selectedRepairIds]);


  // Selection Handlers
  const handleToggleSelectRepair = (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedRepairIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (isAllVisibleSelected) {
      setSelectedRepairIds(prev => {
        const next = new Set(prev);
        visibleRepairIds.forEach(id => next.delete(id));
        return next;
      });
    } else {
      setSelectedRepairIds(prev => {
        const next = new Set(prev);
        visibleRepairIds.forEach(id => next.add(id));
        return next;
      });
    }
  };

  const handleClearSelection = () => {
    setSelectedRepairIds(new Set());
  };

  // Handlers for Modals & Actions

  // 1. Single Delete Repair (Authorized for SUPER_ADMIN, ADMIN & RECEPTIONIST)
  const handleDeleteRepair = async () => {
    if (!deleteRepairData || !canDelete) return;
    setDeleteLoading(true);
    try {
      await api.delete(`/repairs/${deleteRepairData.id}`);
      toast.success(`Repair #${deleteRepairData.repairNumber} deleted successfully.`);
      setRepairs(prev => prev.filter(r => r.id !== deleteRepairData.id));
      setSelectedRepairIds(prev => {
        const next = new Set(prev);
        next.delete(deleteRepairData.id);
        return next;
      });
      setDeleteRepairData(null);
    } catch (err: any) {
      console.error('[DELETE ERROR]', err);
      toast.error(err.message || 'Unable to delete the selected repair. Please try again.');
    } finally {
      setDeleteLoading(false);
    }
  };

  // 2. Bulk Delete Execution (Authorized for SUPER_ADMIN, ADMIN & RECEPTIONIST)
  const handleBulkDeleteRepairs = async () => {
    if (selectedRepairIds.size === 0 || !canDelete) return;
    setBulkDeleteLoading(true);
    const idsToDelete = Array.from(selectedRepairIds);

    try {
      const res = await api.post('/repairs/bulk-delete', { ids: idsToDelete });

      toast.success(res?.message || `Successfully deleted ${idsToDelete.length} repair record(s).`);
      setRepairs(prev => prev.filter(r => !selectedRepairIds.has(r.id)));
      setSelectedRepairIds(new Set());
      setIsBulkDeleteModalOpen(false);
    } catch (err: any) {
      console.error('[BULK DELETE ERROR]', err);
      toast.error(err?.message || 'Unable to delete the selected repair(s). Please try again.');
    } finally {
      setBulkDeleteLoading(false);
    }
  };

  // 2. Status Update
  const handleOpenStatusModal = (repair: any) => {
    setStatusModalRepair(repair);
    setNewStatusValue(repair.status || 'RECEIVED');
    setStatusUpdateNote('');
  };

  const handleOpenCancelModal = (repair: any) => {
    setCancelModalRepair(repair);
    setCancellationReasonPreset('Customer cancelled / withdrew repair');
    setCancellationCustomNotes('');
  };

  const handleConfirmCancellation = async () => {
    if (!cancelModalRepair) return;
    setCancellationLoading(true);
    try {
      const response: any = await api.post(`/repairs/${cancelModalRepair.id}/cancel`, {
        reason: cancellationReasonPreset,
        remarks: cancellationCustomNotes.trim()
      });

      const updated = response?.repair || response;
      toast.success(`Repair #${cancelModalRepair.repairNumber} marked as Cancelled`);
      setRepairs(prev => prev.map(r => r.id === cancelModalRepair.id ? { ...r, ...updated, status: 'CANCELLED' } : r));
      setCancelModalRepair(null);
    } catch (err: any) {
      console.error('[CANCEL REPAIR ERROR]', err);
      toast.error(err?.message || 'Failed to cancel repair');
    } finally {
      setCancellationLoading(false);
    }
  };

  const handleReopenCancelledRepair = async (repair: any) => {
    try {
      const response: any = await api.post(`/repairs/${repair.id}/reopen`, {
        targetStatus: 'PENDING',
        note: 'Restored from Cancelled list'
      });
      const updated = response?.repair || response;
      toast.success(`Repair #${repair.repairNumber} restored to Pending`);
      setRepairs(prev => prev.map(r => r.id === repair.id ? { ...r, ...updated, status: 'PENDING' } : r));
    } catch (err: any) {
      toast.error(err?.message || 'Failed to restore repair');
    }
  };

  const handleSaveStatusUpdate = async () => {
    if (!statusModalRepair || !newStatusValue) return;

    // Intercept CANCELLED to invoke the professional cancellation dialog
    if (newStatusValue === 'CANCELLED') {
      const targetRepair = statusModalRepair;
      setStatusModalRepair(null);
      handleOpenCancelModal(targetRepair);
      return;
    }

    const targetId = statusModalRepair.id;
    const previousRepairs = repairs;

    // Apply optimistic update immediately
    setRepairs(prev => prev.map(r => r.id === targetId ? { ...r, status: newStatusValue } : r));
    setStatusModalRepair(null);
    setStatusUpdateLoading(true);

    try {
      const payload: any = { status: newStatusValue };
      if (statusUpdateNote.trim()) {
        payload.note = statusUpdateNote.trim();
      }
      const updated = await api.patch(`/repairs/${targetId}`, payload);
      toast.success(`Status updated to ${newStatusValue.replace(/_/g, ' ')}`);
      setRepairs(prev => prev.map(r => r.id === targetId ? { ...r, ...updated } : r));
    } catch (err: any) {
      // Rollback to previous state on failure
      setRepairs(previousRepairs);
      toast.error(err.message || 'Failed to update repair status. Reverted change.');
    } finally {
      setStatusUpdateLoading(false);
    }
  };

  // 3. Assign / Reassign Technician
  const handleOpenAssignModal = (repair: any) => {
    setAssignModalRepair(repair);
    setSelectedTechId(repair.technicianId || repair.technician?.id || 'UNASSIGNED');
  };

  const handleSaveTechnicianAssignment = async () => {
    if (!assignModalRepair) return;
    const targetId = assignModalRepair.id;
    const techId = selectedTechId === 'UNASSIGNED' ? null : selectedTechId;
    const assignedTech = technicians.find(t => t.id === techId);
    const previousRepairs = repairs;

    // Apply optimistic update immediately
    setRepairs(prev => prev.map(r => r.id === targetId ? {
      ...r,
      technicianId: techId,
      technician: assignedTech ? { id: assignedTech.id, name: assignedTech.name } : null
    } : r));
    setAssignModalRepair(null);
    setAssignLoading(true);

    try {
      const updated = await api.post(`/repairs/${targetId}/assign`, { technicianId: techId });
      toast.success(techId ? 'Technician assigned successfully' : 'Technician unassigned');
      setRepairs(prev => prev.map(r => r.id === targetId ? { ...r, ...updated } : r));
    } catch (err: any) {
      // Rollback to previous state on failure
      setRepairs(previousRepairs);
      toast.error(err.message || 'Failed to assign technician. Reverted change.');
    } finally {
      setAssignLoading(false);
    }
  };

  // 4. Quick Edit Repair Modal
  const handleOpenQuickEdit = (repair: any) => {
    setQuickEditRepair(repair);
  };

  // 5. Courier Return Dispatch Handlers
  const handleOpenCourierDispatch = (repair: any) => {
    setCourierDispatchModalRepair(repair);
    setCourierDispatchForm({
      returnCourierCompany: repair.returnCourierCompany || repair.courierCompany || 'Sundar Courier',
      customCourierCompany: '',
      returnCourierTrackingNumber: repair.returnCourierTrackingNumber || '',
      returnCourierDispatchDate: format(new Date(), 'yyyy-MM-dd'),
      destinationDistrict: repair.destinationDistrict || repair.originDistrict || repair.customer?.district || 'Kathmandu',
      destinationAddress: repair.destinationAddress || repair.originAddress || repair.customerAddress || '',
      receiverName: repair.receiverName || repair.senderName || repair.customerName || '',
      receiverPhone: repair.receiverPhone || repair.senderPhone || repair.customerPhone || '',
      returnCourierNotes: repair.returnCourierNotes || ''
    });
  };

  const handleSaveCourierDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!courierDispatchModalRepair) return;

    const company = courierDispatchForm.returnCourierCompany === 'Other Courier'
      ? courierDispatchForm.customCourierCompany
      : courierDispatchForm.returnCourierCompany;

    if (!company?.trim()) {
      toast.error('Courier Company is required');
      return;
    }
    if (!courierDispatchForm.returnCourierTrackingNumber?.trim()) {
      toast.error('Consignment / Tracking Number is required');
      return;
    }

    setCourierDispatchLoading(true);
    try {
      const res = await api.post(`/repairs/${courierDispatchModalRepair.id}/courier-dispatch`, {
        returnCourierCompany: company.trim(),
        returnCourierTrackingNumber: courierDispatchForm.returnCourierTrackingNumber.trim(),
        returnCourierDispatchDate: courierDispatchForm.returnCourierDispatchDate,
        destinationDistrict: courierDispatchForm.destinationDistrict.trim(),
        destinationAddress: courierDispatchForm.destinationAddress.trim(),
        receiverName: courierDispatchForm.receiverName.trim(),
        receiverPhone: courierDispatchForm.receiverPhone.trim(),
        returnCourierNotes: courierDispatchForm.returnCourierNotes.trim()
      });

      const updated = res.repair || res;
      toast.success(`Repaired device dispatched via ${company} (Tracking #${courierDispatchForm.returnCourierTrackingNumber.trim()})`);
      setRepairs(prev => prev.map(r => r.id === courierDispatchModalRepair.id ? { ...r, ...updated } : r));
      setCourierDispatchModalRepair(null);
    } catch (err: any) {
      toast.error(err.message || 'Failed to dispatch courier return');
    } finally {
      setCourierDispatchLoading(false);
    }
  };

  // 6. Re-Problem Intake Handlers
  const handleOpenReProblem = (repair: any) => {
    setReProblemModalRepair(repair);
    setReProblemReason('Customer reported recurring fault');
    setReProblemDescription('');
  };

  const handleSaveReProblem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reProblemModalRepair) return;

    setReProblemLoading(true);
    try {
      const res = await api.post(`/repairs/${reProblemModalRepair.id}/re-problem`, {
        problemReason: reProblemReason.trim(),
        description: reProblemDescription.trim()
      });

      const updated = res.repair || res;
      toast.success(`Re-Problem recorded for Repair #${reProblemModalRepair.repairNumber}. Status updated to RE_PROBLEM.`);
      setRepairs(prev => prev.map(r => r.id === reProblemModalRepair.id ? { ...r, ...updated } : r));
      setReProblemModalRepair(null);
    } catch (err: any) {
      toast.error(err.message || 'Failed to record re-problem');
    } finally {
      setReProblemLoading(false);
    }
  };

  // Helper to format dates
  const formatDateSafe = (dateString?: string, formatStr = 'MMM dd, yyyy') => {
    if (!dateString) return '—';
    try {
      const d = new Date(dateString);
      return isNaN(d.getTime()) ? '—' : format(d, formatStr);
    } catch {
      return '—';
    }
  };

  return (
    <div className="space-y-6 pb-28 min-w-0 w-full">
      {/* Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--ink)] break-words">Repair Management</h1>
            <Badge variant="outline" className="font-semibold text-xs border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-2)] shrink-0">
              {user?.role?.replace(/_/g, ' ')}
            </Badge>
          </div>
          <p className="text-[var(--ink-2)] text-xs sm:text-sm mt-1 leading-relaxed break-words">
            Real-time multi-brand repair records, instant assignment, status transitions, and payments.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full lg:w-auto min-w-0">
          <DashboardRefreshButton
            onRefresh={() => fetchData(false)}
            isRefreshing={isRefreshing}
            lastUpdated={lastSyncedAt}
            size="default"
            label="Refresh"
          />

          <Button
            variant="outline"
            onClick={() => setIsPrintReportOpen(true)}
            className="mts-btn-secondary h-10 rounded-xl border-[var(--line)] bg-[var(--surface)] font-semibold gap-2 shadow-sm text-[var(--ink-2)] hover:bg-[var(--raised)] cursor-pointer shrink-0"
          >
            <Printer className="h-4 w-4 shrink-0" /> Print Report
          </Button>

          {canManageExcel && (
            <>
              <Tooltip content="Download blank standard Excel template for repairs" side="top">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadTemplate}
                  disabled={downloadingTemplate}
                  className="mts-btn-secondary h-10 rounded-xl border-[var(--line)] bg-[var(--surface)] font-semibold text-[var(--ink-2)] hover:bg-[var(--raised)] gap-2 shadow-sm text-xs cursor-pointer shrink-0"
                >
                  {downloadingTemplate ? <Loader2 className="h-4 w-4 animate-spin shrink-0" /> : <FileDown className="h-4 w-4 text-[var(--ink-2)] shrink-0" />}
                  <span className="hidden sm:inline">Download</span> Template
                </Button>
              </Tooltip>

              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setImportFile(null);
                  setPreviewData(null);
                  setIsImportModalOpen(true);
                }}
                className="mts-btn-secondary h-10 rounded-xl border-[var(--line)] bg-[var(--surface)] font-semibold text-[var(--ink-2)] hover:bg-[var(--raised)] gap-2 shadow-sm text-xs cursor-pointer shrink-0"
              >
                <Upload className="h-4 w-4 text-[var(--brand)] shrink-0" />
                Import Excel
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={handleExportExcel}
                disabled={exportingExcel || repairs.length === 0}
                className="h-10 rounded-xl border-[var(--ok)]/30 bg-[var(--ok-soft)] text-[var(--ok)] hover:bg-[var(--ok-soft)] font-semibold gap-2 shadow-sm text-xs cursor-pointer shrink-0"
              >
                {exportingExcel ? <Loader2 className="h-4 w-4 animate-spin shrink-0" /> : <FileSpreadsheet className="h-4 w-4 text-[var(--ok)] shrink-0" />}
                Export Excel
              </Button>
            </>
          )}

          {canCreate && (
            <Link to="/dashboard/repairs/new" className="shrink-0">
              <Button className="mts-btn-primary h-10 rounded-xl font-semibold shadow-md gap-2 px-4 cursor-pointer shrink-0">
                <Plus className="h-4 w-4 shrink-0" /> Register Repair
              </Button>
            </Link>
          )}
        </div>
      </div>

      {loading && repairs.length === 0 ? (
        <RepairsDashboardSkeleton
          rows={6}
          canDelete={canDelete}
          isRestrictedBasicTech={isRestrictedBasicTech}
          isCollapsed={isCollapsed}
          canSendSms={canSendSms}
          showCustomDateRow={dateFilterPreset === 'CUSTOM'}
        />
      ) : loadError && repairs.length === 0 ? (
        <ErrorState
          title="Unable to load repair records"
          message={loadError}
          onRetry={loadErrorForbidden ? undefined : () => fetchData(false)}
          isRetrying={isRefreshing}
        />
      ) : (
        <>
      {loadError && repairs.length > 0 && (
        <ErrorState
          inline
          title="Couldn't refresh repair records"
          message={loadError}
          onRetry={loadErrorForbidden ? undefined : () => fetchData(true)}
          isRetrying={isRefreshing}
        />
      )}
      {/* 1. Dashboard Summary Cards */}
      <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 min-w-0">
        {/* Total Repairs */}
        <Card
          onClick={() => setActiveStatusTab('ALL')}
          className={`cursor-pointer transition-all duration-200 border rounded-2xl p-4 shadow-sm hover:shadow-md ${activeStatusTab === 'ALL' ? 'border-[var(--line-strong)] bg-[var(--brand-fill)] text-[var(--on-brand)]' : 'mts-surface-card border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
            }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold uppercase tracking-wider ${activeStatusTab === 'ALL' ? 'text-[var(--ink-3)]' : 'text-[var(--ink-2)]'}`}>
              Total Repairs
            </span>
            <Layers className={`h-4 w-4 ${activeStatusTab === 'ALL' ? 'text-[var(--ink-3)]' : 'text-[var(--ink-3)]'}`} />
          </div>
          <div className="mt-2 text-2xl font-black tabular-nums">{metrics.total}</div>
          {!isRestrictedBasicTech ? (
            <div className={`text-[11px] mt-1 font-medium tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5 ${activeStatusTab === 'ALL' ? 'text-[var(--ink-3)]' : 'text-[var(--ink-2)]'}`}>
              <span>Est. {formatNPR(metrics.estimatedTotalSum)}</span>
              <span className="opacity-50">·</span>
              <span>Paid {formatNPR(metrics.totalPaidSum)}</span>
            </div>
          ) : (
            <div className={`text-[11px] mt-1 font-medium ${activeStatusTab === 'ALL' ? 'text-[var(--ink-3)]' : 'text-[var(--ink-3)]'}`}>
              Active bench &amp; history
            </div>
          )}
        </Card>

        {/* Pending */}
        <Card
          onClick={() => setActiveStatusTab('PENDING')}
          className={`cursor-pointer transition-all duration-200 border rounded-2xl p-4 shadow-sm hover:shadow-md ${activeStatusTab === 'PENDING' ? 'border-[var(--warn)]/50 bg-amber-500 text-white' : 'mts-surface-card border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
            }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold uppercase tracking-wider ${activeStatusTab === 'PENDING' ? 'text-amber-100' : 'text-[var(--warn)]'}`}>
              Pending
            </span>
            <AlertCircle className={`h-4 w-4 ${activeStatusTab === 'PENDING' ? 'text-amber-100' : 'text-[var(--warn)]'}`} />
          </div>
          <div className="mt-2 text-2xl font-black">{metrics.pending}</div>
          <div className={`text-[11px] mt-1 font-medium ${activeStatusTab === 'PENDING' ? 'text-amber-100' : 'text-[var(--ink-3)]'}`}>
            Awaiting triage
          </div>
        </Card>

        {/* Received */}
        <Card
          onClick={() => setActiveStatusTab('RECEIVED')}
          className={`cursor-pointer transition-all duration-200 border rounded-2xl p-4 shadow-sm hover:shadow-md ${activeStatusTab === 'RECEIVED' ? 'border-sky-600 bg-sky-600 text-white' : 'mts-surface-card border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
            }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold uppercase tracking-wider ${activeStatusTab === 'RECEIVED' ? 'text-sky-100' : 'text-[var(--info)]'}`}>
              Received
            </span>
            <Smartphone className={`h-4 w-4 ${activeStatusTab === 'RECEIVED' ? 'text-sky-100' : 'text-[var(--info)]'}`} />
          </div>
          <div className="mt-2 text-2xl font-black">{metrics.received}</div>
          <div className={`text-[11px] mt-1 font-medium ${activeStatusTab === 'RECEIVED' ? 'text-sky-100' : 'text-[var(--ink-3)]'}`}>
            Checked in at desk
          </div>
        </Card>

        {/* In Progress */}
        <Card
          onClick={() => setActiveStatusTab('IN_PROGRESS')}
          className={`cursor-pointer transition-all duration-200 border rounded-2xl p-4 shadow-sm hover:shadow-md ${activeStatusTab === 'IN_PROGRESS' ? 'border-indigo-600 bg-indigo-600 text-white' : 'mts-surface-card border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
            }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold uppercase tracking-wider ${activeStatusTab === 'IN_PROGRESS' ? 'text-indigo-100' : 'text-[var(--brand)]'}`}>
              In Progress
            </span>
            <Wrench className={`h-4 w-4 ${activeStatusTab === 'IN_PROGRESS' ? 'text-indigo-100' : 'text-[var(--brand)]'}`} />
          </div>
          <div className="mt-2 text-2xl font-black">{metrics.inProgress}</div>
          <div className={`text-[11px] mt-1 font-medium ${activeStatusTab === 'IN_PROGRESS' ? 'text-indigo-100' : 'text-[var(--ink-3)]'}`}>
            On bench / Diagnosing
          </div>
        </Card>

        {/* Repaired */}
        <Card
          onClick={() => setActiveStatusTab('REPAIRED')}
          className={`cursor-pointer transition-all duration-200 border rounded-2xl p-4 shadow-sm hover:shadow-md col-span-1 min-[380px]:col-span-2 sm:col-span-1 ${activeStatusTab === 'REPAIRED' ? 'border-emerald-600 bg-emerald-600 text-white' : 'mts-surface-card border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]'
            }`}
        >
          <div className="flex items-center justify-between">
            <span className={`text-xs font-bold uppercase tracking-wider ${activeStatusTab === 'REPAIRED' ? 'text-emerald-100' : 'text-[var(--ok)]'}`}>
              Repaired / Ready
            </span>
            <CheckCircle2 className={`h-4 w-4 ${activeStatusTab === 'REPAIRED' ? 'text-emerald-100' : 'text-[var(--ok)]'}`} />
          </div>
          <div className="mt-2 text-2xl font-black">{metrics.repaired}</div>
          <div className={`text-[11px] mt-1 font-medium ${activeStatusTab === 'REPAIRED' ? 'text-emerald-100' : 'text-[var(--ink-3)]'}`}>
            Ready for customer
          </div>
        </Card>
      </div>

      {/* 2. Filter Toolbar: Date Filter & Status Views */}
      <div className="mts-surface-card bg-[var(--surface)] border border-[var(--line)] rounded-3xl p-4 sm:p-5 shadow-sm space-y-4">
        {/* Status Tabs Navigation */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] pb-3">
          {[
            { key: 'ALL', label: 'All Jobs', count: metrics.total },
            { key: 'PENDING', label: 'Pending', count: metrics.pending },
            { key: 'RECEIVED', label: 'Received', count: metrics.received },
            { key: 'IN_PROGRESS', label: 'In Progress', count: metrics.inProgress },
            { key: 'REPAIRED', label: 'Repaired', count: metrics.repaired },
            { key: 'DELIVERED', label: 'Delivered', count: metrics.delivered },
            { key: 'RE_PROBLEM', label: 'Re-Problem', count: metrics.reProblem },
            { key: 'CANCELLED', label: 'Cancelled', count: metrics.cancelled },
          ].map((tab) => {
            const isActive = activeStatusTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveStatusTab(tab.key as StatusTabKey)}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xl font-bold text-xs transition-all cursor-pointer ${isActive
                  ? 'mts-btn-primary shadow-sm'
                  : 'mts-surface-secondary bg-[var(--raised)] hover:bg-[var(--line)] text-[var(--ink-2)]'
                  }`}
              >
                <span>{tab.label}</span>
                <span className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${isActive ? 'bg-black/20 text-white' : 'bg-[var(--line)] text-[var(--ink-2)]'
                  }`}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Date Filter & Search Controls */}
        <div className="flex flex-col gap-3 min-w-0">
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2.5 min-w-0">
            {/* Search Box */}
            <div className="relative flex-1 min-w-0 sm:min-w-[220px]">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-3)] shrink-0" />
              <Input
                placeholder="Search repair #, customer, phone, model, tech..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="mts-input-surface h-10 pl-9 pr-8 rounded-xl border-[var(--line)] bg-[var(--raised)] focus:bg-[var(--surface)] text-sm text-[var(--ink)]"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ink-3)] hover:text-[var(--ink-2)] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5 shrink-0" />
                </button>
              )}
            </div>

            {/* Sort, Brand & Technician Filter Dropdowns */}
            <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:flex sm:items-center gap-2 shrink-0 min-w-0">
              <Select value={selectedBrandFilter} onValueChange={setSelectedBrandFilter}>
                <SelectTrigger className="mts-input-surface h-10 rounded-xl border-[var(--line)] bg-[var(--raised)] text-xs font-medium text-[var(--ink)] w-full sm:w-36 min-w-0">
                  <SelectValue placeholder="All Brands" />
                </SelectTrigger>
                <SelectContent className="mts-modal-surface rounded-xl max-h-72">
                  <SelectItem value="ALL">All Brands</SelectItem>
                  {DEVICE_BRANDS.map((brand) => (
                    <SelectItem key={brand.value} value={brand.value}>{brand.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={selectedTechnicianFilter} onValueChange={setSelectedTechnicianFilter}>
                <SelectTrigger className="mts-input-surface h-10 rounded-xl border-[var(--line)] bg-[var(--raised)] text-xs font-medium text-[var(--ink)] w-full sm:w-40 min-w-0">
                  <SelectValue placeholder="Technician" />
                </SelectTrigger>
                <SelectContent className="mts-modal-surface rounded-xl">
                  <SelectItem value="ALL">All Technicians</SelectItem>
                  <SelectItem value="UNASSIGNED">Unassigned</SelectItem>
                  {technicians.map((t: any) => (
                    <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={sortBy} onValueChange={(val: any) => setSortBy(val)}>
                <SelectTrigger className="mts-input-surface h-10 rounded-xl border-[var(--line)] bg-[var(--raised)] text-xs font-medium text-[var(--ink)] w-full sm:w-36 min-w-0">
                  <SelectValue placeholder="Sort" />
                </SelectTrigger>
                <SelectContent className="mts-modal-surface rounded-xl">
                  <SelectItem value="newest">Newest First</SelectItem>
                  <SelectItem value="oldest">Oldest First</SelectItem>
                  <SelectItem value="updated">Recently Updated</SelectItem>
                  <SelectItem value="repairNumber">Job Number</SelectItem>
                  <SelectItem value="customerName">Customer (A-Z)</SelectItem>
                  <SelectItem value="status">Status</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Date Filter Presets */}
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <div className="flex items-center gap-1 mr-1 shrink-0">
              <span className="text-[11px] font-bold text-[var(--ink-3)] uppercase tracking-wider">Date:</span>
              <Tooltip content="All filters calibrated to Nepal Standard Time (UTC+5:45)" side="top" maxWidth={260}>
                <span className="mts-surface-secondary text-[10px] font-medium text-[var(--ink-3)] bg-[var(--raised)] px-1.5 py-0.5 rounded">NPT</span>
              </Tooltip>
            </div>
            {[
              { key: 'ALL', label: 'All' },
              { key: 'TODAY', label: 'Today' },
              { key: 'YESTERDAY', label: 'Yesterday' },
              { key: 'THIS_WEEK', label: 'This Week' },
              { key: 'THIS_MONTH', label: 'This Month' },
              { key: 'CUSTOM', label: 'Custom' }
            ].map(preset => {
              const isSelected = dateFilterPreset === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => setDateFilterPreset(preset.key as DateFilterPreset)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer shrink-0 ${isSelected
                    ? 'mts-btn-primary bg-[var(--brand)] shadow-xs'
                    : 'mts-surface-secondary bg-[var(--raised)] hover:bg-[var(--line)] text-[var(--ink-2)]'
                    }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Date Range Picker (shown when CUSTOM preset selected) */}
        {dateFilterPreset === 'CUSTOM' && (
          <div className="flex flex-col gap-2 pt-3 border-t border-[var(--line)]">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Label className="text-xs font-semibold text-[var(--ink-2)]">From:</Label>
                <Input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="mts-input-surface h-9 w-40 rounded-xl border-[var(--line)] bg-[var(--raised)] text-xs text-[var(--ink)]"
                />
              </div>
              <div className="flex items-center gap-2">
                <Label className="text-xs font-semibold text-[var(--ink-2)]">To:</Label>
                <Input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="mts-input-surface h-9 w-40 rounded-xl border-[var(--line)] bg-[var(--raised)] text-xs text-[var(--ink)]"
                />
              </div>
              {(customStartDate || customEndDate) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setCustomStartDate('');
                    setCustomEndDate('');
                  }}
                  className="h-9 text-xs text-[var(--ink-2)] hover:text-[var(--ink)] rounded-xl cursor-pointer"
                >
                  Clear Range
                </Button>
              )}
            </div>

            {customRangeError && (
              <div className="flex items-center gap-2 p-2.5 rounded-xl bg-[var(--bad-soft)] border border-[var(--bad)]/30 text-[var(--bad)] text-xs font-medium">
                <AlertCircle className="h-4 w-4 shrink-0 text-[var(--bad)]" />
                <span>{customRangeError}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. Professional Repair Table & Responsive Cards */}
      {finalFilteredRepairs.length === 0 ? (
        <div className="mts-surface-card text-center py-24 bg-[var(--surface)] rounded-3xl border border-dashed border-[var(--line-strong)]">
          <div className="mts-surface-secondary w-16 h-16 bg-[var(--raised)] rounded-2xl flex items-center justify-center mx-auto mb-4">
            <Smartphone className="h-8 w-8 text-[var(--ink-3)]" />
          </div>
          <h3 className="text-lg font-bold text-[var(--ink)]">
            {customRangeError
              ? "Invalid Date Range"
              : dateFilteredRepairs.length === 0 && dateFilterPreset !== 'ALL'
                ? `No repairs found for ${dateFilterPreset.replace('_', ' ')}`
                : "No repair records found"}
          </h3>
          <p className="text-[var(--ink-2)] text-sm max-w-sm mx-auto mt-1">
            {customRangeError
              ? "The selected start date is after the end date. Please adjust your dates."
              : dateFilteredRepairs.length === 0 && dateFilterPreset !== 'ALL'
                ? `There are 0 repair tickets recorded for the selected date window in Nepal time (UTC+5:45).`
                : "Try adjusting your search criteria, date filter, or status tab."}
          </p>
          <div className="flex items-center justify-center gap-2 mt-4">
            {dateFilterPreset !== 'ALL' && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setDateFilterPreset('ALL');
                  setCustomStartDate('');
                  setCustomEndDate('');
                }}
                className="mts-btn-secondary rounded-xl border-[var(--line-strong)] text-[var(--ink-2)] hover:bg-[var(--raised)] text-xs font-medium cursor-pointer"
              >
                Show All Repairs
              </Button>
            )}
            {canCreate && (
              <Link to="/dashboard/repairs/new">
                <Button size="sm" className="mts-btn-primary rounded-xl font-semibold cursor-pointer">
                  <Plus className="h-4 w-4 mr-1" /> Register New Repair
                </Button>
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Sticky Bulk Action Bar */}
          {canDelete && selectedRepairIds.size > 0 && (
            <div className="sticky top-20 z-30 bg-[var(--surface)] text-[var(--ink)] px-4 sm:px-6 py-3 rounded-2xl shadow-[var(--shadow)] flex flex-wrap items-center justify-between gap-3 border border-[var(--line-strong)] animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="flex items-center gap-3">
                <Tooltip content={isAllVisibleSelected ? "Deselect all visible repairs" : "Select all visible repairs"} side="right">
                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    aria-label={isAllVisibleSelected ? "Deselect all visible repairs" : "Select all visible repairs"}
                    className={`w-5 h-5 rounded-md border flex items-center justify-center transition-colors cursor-pointer ${isAllVisibleSelected
                      ? 'bg-[var(--brand-fill)] border-[var(--brand-fill)] text-[var(--on-brand)]'
                      : isSomeVisibleSelected
                        ? 'bg-[var(--brand-soft)] border-[var(--brand)] text-[var(--brand)]'
                        : 'border-[var(--line-strong)] bg-[var(--raised)] text-[var(--ink)] hover:border-[var(--brand)]'
                      }`}
                  >
                    {isAllVisibleSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                    {!isAllVisibleSelected && isSomeVisibleSelected && <Minus className="w-3.5 h-3.5 stroke-[3]" />}
                  </button>
                </Tooltip>

                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-[var(--ink)]">
                    {selectedRepairIds.size} {selectedRepairIds.size === 1 ? 'Repair' : 'Repairs'} Selected
                  </span>
                  <span className="text-xs text-[var(--ink-2)] hidden sm:inline">
                    (out of {finalFilteredRepairs.length} displayed)
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClearSelection}
                  className="h-8 px-3 rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] text-xs font-semibold cursor-pointer"
                >
                  Clear Selection
                </Button>

                <Button
                  type="button"
                  onClick={() => setIsBulkDeleteModalOpen(true)}
                  className="h-8 px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-md shadow-rose-600/20 cursor-pointer flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Selected ({selectedRepairIds.size})</span>
                </Button>
              </div>
            </div>
          )}

          {/* Desktop (Zero Horizontal Page Scroll) & Tablet Table View */}
            <div className="mts-surface-card hidden md:block min-w-0 w-full bg-[var(--surface)] rounded-3xl border border-[var(--line)] shadow-sm overflow-hidden">
              <div className="mts-table-scroll">
                <table
                  className={`w-full lg:table-fixed text-left text-xs xl:text-sm text-[var(--ink-2)] border-collapse ${
                    isCollapsed ? 'min-w-[820px] lg:min-w-0' : 'min-w-[860px] xl:min-w-0'
                  }`}
                >
                  <thead className="mts-table-header-row bg-[var(--raised)] border-b border-[var(--line)] text-[var(--ink-2)] text-[10px] xl:text-[11px] font-bold uppercase tracking-wider">
                    <tr>
                      {canDelete && (
                        <th className="py-3 pl-2.5 pr-1 lg:px-1.5 w-[36px] text-center">
                          <Tooltip content={isAllVisibleSelected ? "Deselect all visible repairs" : "Select all visible repairs"} side="top">
                            <button
                              type="button"
                              onClick={handleToggleSelectAll}
                              className={`w-4 h-4 rounded border flex items-center justify-center transition-colors cursor-pointer mx-auto shrink-0 ${isAllVisibleSelected
                                ? 'bg-[var(--brand-fill)] border-[var(--line-strong)] text-[var(--on-brand)]'
                                : isSomeVisibleSelected
                                  ? 'bg-[var(--line)] border-[var(--line-strong)] text-[var(--ink)]'
                                  : 'border-[var(--line-strong)] bg-[var(--surface)] hover:border-[var(--line-strong)]'
                                }`}
                              aria-label={isAllVisibleSelected ? "Deselect all visible repairs" : "Select all visible repairs"}
                            >
                              {isAllVisibleSelected && <Check className="w-3 h-3 stroke-[3] shrink-0" />}
                              {!isAllVisibleSelected && isSomeVisibleSelected && <Minus className="w-3 h-3 stroke-[3] shrink-0" />}
                            </button>
                          </Tooltip>
                        </th>
                      )}
                      <th className="py-3 px-2 lg:px-2.5 w-[16%]">Repair # / Date</th>
                      <th className="py-3 px-2 lg:px-2.5 w-[17%]">Customer</th>
                      <th className="py-3 px-2 lg:px-2.5">Device / Model</th>
                      <th className="py-3 px-2 lg:px-2.5">Problem</th>
                      <th className="py-3 px-2 lg:px-2.5 w-[11%]">Technician</th>
                      <th className="py-3 px-2 lg:px-2.5 w-[11%]">Status</th>
                      {!isRestrictedBasicTech && (
                        <th className="py-3 px-2 lg:px-2.5 w-[9%]">Payment</th>
                      )}
                      <th className="mts-table-header-row py-3 px-2 lg:px-2.5 text-right w-[116px] xl:w-[124px] md:max-lg:sticky md:max-lg:right-0 md:max-lg:z-10 md:max-lg:bg-[var(--raised)]">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)] font-medium">
                    {paginatedRepairs.map((repair) => {
                      const statusInfo = statusConfig[repair.status] || {
                        label: repair.status?.replace(/_/g, ' ') || 'Unknown',
                        badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
                        bgSoft: 'bg-[var(--raised)]',
                        textClass: 'text-[var(--ink-2)]'
                      };

                      const smsSummary = repair.smsSummary || {
                        status: 'NOT_SENT',
                        smsStatus: 'NOT_SENT',
                        whatsappStatus: 'NOT_SENT',
                        count: 0,
                        totalAttempts: 0,
                        lastSentAt: null,
                      };

                      const formattedDevice = formatDeviceName(repair.deviceBrand, repair.deviceModel);
                      const deviceCat = getDeviceCategory(formattedDevice.brand, formattedDevice.model);
                      const DeviceIcon = deviceCat === 'TABLET' ? Tablet : deviceCat === 'LAPTOP' ? Laptop : Smartphone;
                      const contact = buildCustomerContactLinks({
                        phone: repair.customerPhone,
                        customerName: repair.customerName,
                        deviceName: formattedDevice.fullName,
                        repairNumber: repair.repairNumber,
                        status: statusInfo.label,
                      });

                      const isPartial = repair.paymentStatus === 'PARTIAL';
                      const isPaid = repair.paymentStatus === 'PAID';
                      const isSelected = selectedRepairIds.has(repair.id);
                      const createdNptDate = formatNepalDate(repair.createdAt);
                      const createdNptTime = formatNepalTime(repair.createdAt);

                      return (
                        <tr
                          key={repair.id}
                          className={`mts-table-body-row group hover:bg-[var(--raised)] transition-colors ${isSelected ? 'bg-[var(--brand-soft)]' : ''}`}
                        >
                          {/* Row Selection Checkbox */}
                          {canDelete && (
                            <td className="py-3 pl-2.5 pr-1 lg:px-1.5 text-center align-middle" onClick={(e) => e.stopPropagation()}>
                              <button
                                type="button"
                                onClick={(e) => handleToggleSelectRepair(repair.id, e)}
                                className={`w-4 h-4 rounded border flex items-center justify-center transition-colors cursor-pointer mx-auto shrink-0 ${isSelected
                                  ? 'bg-[var(--brand-fill)] border-[var(--line-strong)] text-[var(--on-brand)] shadow-2xs'
                                  : 'border-[var(--line-strong)] bg-[var(--surface)] hover:border-[var(--line-strong)]'
                                  }`}
                                aria-label={`Select repair #${repair.repairNumber}`}
                              >
                                {isSelected && <Check className="w-3 h-3 stroke-[3] shrink-0" />}
                              </button>
                            </td>
                          )}

                          {/* Stacked Repair # + Date (NPT) */}
                          <td className="py-3 px-2 lg:px-2.5 align-middle min-w-0">
                            <div className="flex flex-wrap items-center gap-1 min-w-0">
                              <button
                                type="button"
                                onClick={() => handleOpenWorkorderDrawer(repair)}
                                className="font-mono font-bold text-xs xl:text-[13px] text-[var(--brand)] hover:underline cursor-pointer text-left whitespace-nowrap shrink-0"
                              >
                                #{repair.repairNumber}
                              </button>
                              {(repair.receivingMethod === 'COURIER' || repair.isCourierIn) && (
                                <Badge className="bg-amber-500 text-white font-bold text-[9px] px-1 py-0 shadow-2xs shrink-0">
                                  <Truck className="w-2.5 h-2.5 mr-0.5 shrink-0" />
                                  CR
                                </Badge>
                              )}
                              {repair.priority === 'URGENT' && (
                                <Badge className="bg-rose-600 text-white font-black text-[9px] px-1 py-0 animate-pulse shrink-0">
                                  URGENT
                                </Badge>
                              )}
                              {repair.priority === 'HIGH' && (
                                <Badge className="bg-amber-500 text-white font-bold text-[9px] px-1 py-0 shrink-0">
                                  HIGH
                                </Badge>
                              )}
                            </div>
                            <Tooltip content={`${createdNptDate} · ${createdNptTime} NPT`} side="top">
                              <div className="text-[11px] text-[var(--ink-2)] mt-0.5 truncate">
                                {createdNptDate} · {createdNptTime}
                              </div>
                            </Tooltip>
                          </td>

                          {/* Customer + Call & WhatsApp Icons */}
                          <td className="py-3 px-2 lg:px-2.5 align-middle min-w-0">
                            <Tooltip content={repair.customerName} side="top" maxWidth={240}>
                              <div className="font-semibold text-xs xl:text-[13px] text-[var(--ink)] truncate">
                                {repair.customerName || 'Walk-in'}
                              </div>
                            </Tooltip>
                            <div className="flex items-center gap-1 mt-0.5 min-w-0">
                              <span className="text-[11px] text-[var(--ink-2)] font-mono truncate">
                                {contact.displayPhone}
                              </span>
                              {contact.isCallable && (
                                <Tooltip>
                                  <TooltipTrigger
                                    render={
                                      <a
                                        href={contact.telHref}
                                        onClick={(e) => e.stopPropagation()}
                                        aria-label={`Call ${repair.customerName || 'Customer'}`}
                                        className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--ok)] hover:text-[var(--ok)] hover:bg-[var(--ok-soft)] transition-colors shrink-0"
                                      >
                                        <Phone className="w-3.5 h-3.5" />
                                      </a>
                                    }
                                  />
                                  <TooltipContent>Call Customer</TooltipContent>
                                </Tooltip>
                              )}
                              {contact.hasWhatsApp && (
                                <Tooltip>
                                  <TooltipTrigger
                                    render={
                                      <a
                                        href={contact.whatsappHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={(e) => e.stopPropagation()}
                                        aria-label={`WhatsApp ${repair.customerName || 'Customer'}`}
                                        className="inline-flex items-center justify-center w-6 h-6 rounded-md text-[var(--ok)] hover:bg-[var(--ok-soft)] transition-colors shrink-0"
                                      >
                                        <MessageCircle className="w-3.5 h-3.5" />
                                      </a>
                                    }
                                  />
                                  <TooltipContent>Message on WhatsApp</TooltipContent>
                                </Tooltip>
                              )}
                            </div>
                          </td>

                          {/* Formatted Device / Model */}
                          <td className="py-3 px-2 lg:px-2.5 align-middle min-w-0">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <DeviceIcon className="w-3.5 h-3.5 text-[var(--ink-3)] shrink-0" />
                              <Tooltip content={formattedDevice.fullName} side="top" maxWidth={260}>
                                <span className="font-semibold text-xs xl:text-[13px] text-[var(--ink)] truncate">
                                  {formattedDevice.fullName}
                                </span>
                              </Tooltip>
                            </div>
                            {repair.imeiNumber && (
                              <div className="text-[10px] text-[var(--ink-3)] font-mono truncate mt-0.5">
                                IMEI: {repair.imeiNumber}
                              </div>
                            )}
                          </td>

                          {/* 1-Line Truncated Problem with Accessible Tooltip */}
                          <td className="py-3 px-2 lg:px-2.5 align-middle min-w-0">
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <button
                                    type="button"
                                    onClick={() => handleOpenWorkorderDrawer(repair)}
                                    className="w-full text-left text-xs text-[var(--ink-2)] hover:text-[var(--brand)] truncate block cursor-pointer"
                                  >
                                    {repair.problemDescription || 'No description'}
                                  </button>
                                }
                              />
                              <TooltipContent className="max-w-xs whitespace-normal break-words text-xs">
                                {repair.problemDescription || 'No description provided'}
                              </TooltipContent>
                            </Tooltip>
                          </td>

                          {/* Technician */}
                          <td className="py-3 px-2 lg:px-2.5 align-middle min-w-0">
                            {repair.technician?.name ? (
                              <div className="flex items-center gap-1.5 min-w-0">
                                <div className="w-5 h-5 xl:w-6 xl:h-6 rounded-full bg-[var(--brand-fill)] text-[var(--on-brand)] flex items-center justify-center text-[10px] font-bold uppercase shrink-0">
                                  {repair.technician.name.charAt(0)}
                                </div>
                                <Tooltip content={repair.technician.name} side="top" maxWidth={220}>
                                  <span className="text-xs font-semibold text-[var(--ink)] truncate">
                                    {repair.technician.name}
                                  </span>
                                </Tooltip>
                              </div>
                            ) : canAssign ? (
                              <button
                                type="button"
                                onClick={() => handleOpenAssignModal(repair)}
                                className="text-[11px] font-semibold text-[var(--warn)] bg-[var(--warn-soft)] hover:bg-[var(--warn-soft)] px-2 py-1 rounded-lg border border-[var(--warn)]/30 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <User className="h-3 w-3 shrink-0" /> Assign
                              </button>
                            ) : (
                              <span className="text-xs text-[var(--ink-3)]">Unassigned</span>
                            )}
                          </td>

                          {/* Status (+ compact inline SMS/WA status indicator when Repaired) */}
                          <td className="py-3 px-2 lg:px-2.5 align-middle min-w-0">
                            <div className="flex flex-col items-start gap-1 min-w-0">
                              <Tooltip content={`Update status (${statusInfo.label})`} side="top">
                                <Badge
                                  onClick={() => handleOpenStatusModal(repair)}
                                  className={`cursor-pointer font-bold text-[10px] xl:text-[11px] px-1.5 xl:px-2 py-0.5 rounded-lg border shadow-none max-w-full truncate ${statusInfo.badgeClass}`}
                                >
                                  {statusInfo.label}
                                </Badge>
                              </Tooltip>

                              {isRepairedOrReadyStatus(repair.status) && (
                                <Tooltip
                                  content={`SMS: ${smsSummary.smsStatus || 'NOT_SENT'} | WhatsApp: ${smsSummary.whatsappStatus || 'NOT_SENT'}`}
                                  side="top"
                                >
                                  <span
                                    className={`text-[9px] font-bold px-1.5 py-0.2 rounded border max-w-full truncate ${
                                      smsSummary.smsStatus === 'SENT' || smsSummary.whatsappStatus === 'SENT'
                                        ? 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30'
                                        : 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]'
                                    }`}
                                  >
                                    {smsSummary.smsStatus === 'SENT'
                                      ? 'SMS Sent'
                                      : smsSummary.whatsappStatus === 'SENT'
                                        ? 'WA Sent'
                                        : 'Not Notified'}
                                  </span>
                                </Tooltip>
                              )}
                            </div>
                          </td>

                          {/* Payment */}
                          {!isRestrictedBasicTech && (
                            <td className="py-3 px-2 lg:px-2.5 align-middle whitespace-nowrap min-w-0">
                              <div className="font-mono text-xs font-bold tabular-nums text-[var(--ink)] truncate">
                                {formatRepairCost(repair.estimatedCost ?? repair.totalCost)}
                              </div>
                              <Badge
                                variant="secondary"
                                className={`text-[9px] font-bold uppercase px-1.5 py-0 rounded ${isPaid ? 'bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--ok)]/30' :
                                  isPartial ? 'bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--warn)]/30' :
                                    'bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)]'
                                  }`}
                              >
                                {repair.paymentStatus || 'UNPAID'}
                              </Badge>
                            </td>
                          )}

                          {/* Actions */}
                          <td className="py-3 px-1.5 xl:px-2.5 text-right align-middle whitespace-nowrap md:max-lg:sticky md:max-lg:right-0 md:max-lg:z-10 md:max-lg:bg-[var(--surface)] md:max-lg:shadow-[-6px_0_12px_-6px_rgba(0,0,0,0.08)]">
                            <div className="flex items-center justify-end gap-0.5 xl:gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleOpenWorkorderDrawer(repair)}
                                className="h-7 xl:h-8 px-1.5 xl:px-2 rounded-lg text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] text-[11px] xl:text-xs font-semibold cursor-pointer shrink-0"
                              >
                                <Eye className="h-3.5 w-3.5 mr-1 shrink-0" /> View
                              </Button>

                              {canSendSms && isRepairedOrReadyStatus(repair.status) && (
                                <Tooltip>
                                  <TooltipTrigger
                                    render={
                                      <Button
                                        type="button"
                                        variant="outline"
                                        size="icon"
                                        onClick={() => {
                                          setSmsModalRepair(repair);
                                          setIsSmsModalOpen(true);
                                        }}
                                        aria-label="Send Customer SMS"
                                        className={`h-7 w-7 xl:h-8 xl:w-8 rounded-lg cursor-pointer shrink-0 ${
                                          smsSummary.status === 'SENT'
                                            ? 'border-[var(--ok)]/30 bg-[var(--ok-soft)] text-[var(--ok)]'
                                            : 'border-[var(--ok)]/30 bg-[var(--ok-soft)] text-[var(--ok)]'
                                        }`}
                                      >
                                        <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                                      </Button>
                                    }
                                  />
                                  <TooltipContent>
                                    {smsSummary.status === 'SENT' ? 'Send SMS Again' : 'Send Ready SMS'}
                                  </TooltipContent>
                                </Tooltip>
                              )}

                              <DropdownMenu>
                                <Tooltip content="More actions" side="top">
                                  <DropdownMenuTrigger render={
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      aria-label={`More actions for #${repair.repairNumber}`}
                                      className="h-7 w-7 xl:h-8 xl:w-8 rounded-lg text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] cursor-pointer shrink-0"
                                    />
                                  }>
                                    <MoreVertical className="h-4 w-4 shrink-0" />
                                  </DropdownMenuTrigger>
                                </Tooltip>
                                <DropdownMenuContent align="end" className="rounded-2xl w-52 shadow-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] p-1.5">
                                  <DropdownMenuItem
                                    onClick={() => handleOpenWorkorderDrawer(repair)}
                                    className="h-9 px-3 rounded-xl font-semibold text-xs cursor-pointer gap-2 text-[var(--brand)]"
                                  >
                                    <Eye className="h-3.5 w-3.5" /> Quick Workorder Drawer
                                  </DropdownMenuItem>

                                  <DropdownMenuItem
                                    onClick={() => navigateToRepair(repair.id)}
                                    className="h-9 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2"
                                  >
                                    <ChevronRight className="h-3.5 w-3.5" /> Full Details Page
                                  </DropdownMenuItem>

                                  {canEdit && (
                                    <DropdownMenuItem
                                      onClick={() => handleOpenQuickEdit(repair)}
                                      className="h-9 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2"
                                    >
                                      <Edit3 className="h-3.5 w-3.5" /> Edit Repair Info
                                    </DropdownMenuItem>
                                  )}

                                  <DropdownMenuItem
                                    onClick={() => handleOpenStatusModal(repair)}
                                    className="h-9 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2"
                                  >
                                    <PackageCheck className="h-3.5 w-3.5" /> Update Status
                                  </DropdownMenuItem>

                                  {canAssign && (
                                    <DropdownMenuItem
                                      onClick={() => handleOpenAssignModal(repair)}
                                      className="h-9 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2"
                                    >
                                      <User className="h-3.5 w-3.5" /> Assign Specialist
                                    </DropdownMenuItem>
                                  )}

                                  <DropdownMenuItem
                                    onClick={() => {
                                      setSelectedSlipRepair(repair);
                                      setIsSlipModalOpen(true);
                                    }}
                                    className="h-9 px-3 rounded-xl font-semibold text-xs cursor-pointer gap-2"
                                  >
                                    <FileText className="h-3.5 w-3.5 text-[var(--ok)]" /> Print A4 Service Slip
                                  </DropdownMenuItem>

                                  <DropdownMenuItem
                                    onClick={() => {
                                      void generateRepairReport(
                                        [repair],
                                        `REPAIR JOB #${repair.repairNumber}`,
                                        { hideFinancials: isRestrictedBasicTech }
                                      ).catch((err) => {
                                        console.error('[REPAIR PDF EXPORT ERROR]', err);
                                      });
                                    }}
                                    className="h-9 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2"
                                  >
                                    <Printer className="h-3.5 w-3.5" /> Download Job PDF
                                  </DropdownMenuItem>

                                  {canSendSms && isRepairedOrReadyStatus(repair.status) && (
                                    <DropdownMenuItem
                                      onClick={() => {
                                        setSmsModalRepair(repair);
                                        setIsSmsModalOpen(true);
                                      }}
                                      className="h-9 px-3 rounded-xl font-bold text-xs cursor-pointer gap-2 text-[var(--ok)]"
                                    >
                                      <MessageSquare className="h-3.5 w-3.5 text-[var(--ok)]" /> Send Customer SMS
                                    </DropdownMenuItem>
                                  )}

                                  {['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'].includes(normalizedUserRole) && (
                                    <DropdownMenuItem
                                      onClick={() => handleOpenCourierDispatch(repair)}
                                      className="h-9 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2 text-[var(--info)]"
                                    >
                                      <Truck className="h-3.5 w-3.5 text-[var(--info)]" /> Dispatch Courier Return
                                    </DropdownMenuItem>
                                  )}

                                  <DropdownMenuItem
                                    onClick={() => handleOpenReProblem(repair)}
                                    className="h-9 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2 text-[var(--bad)]"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5 text-[var(--bad)]" /> Report Re-Problem
                                  </DropdownMenuItem>

                                  {canCancel && !isCancelledStatus(repair.status) && (
                                    <DropdownMenuItem
                                      onClick={() => handleOpenCancelModal(repair)}
                                      className="h-9 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2 text-[var(--bad)]"
                                    >
                                      <Ban className="h-3.5 w-3.5 text-[var(--bad)]" /> Cancel Device / Repair
                                    </DropdownMenuItem>
                                  )}

                                  {canCancel && isCancelledStatus(repair.status) && (
                                    <DropdownMenuItem
                                      onClick={() => handleReopenCancelledRepair(repair)}
                                      className="h-9 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2 text-[var(--brand)]"
                                    >
                                      <RotateCcw className="h-3.5 w-3.5 text-[var(--brand)]" /> Re-open / Restore
                                    </DropdownMenuItem>
                                  )}

                                  {canDelete && (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        onClick={() => setDeleteRepairData(repair)}
                                        className="h-9 px-3 rounded-xl font-semibold text-xs text-[var(--bad)] cursor-pointer gap-2"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" /> Delete Record
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

          {/* Dedicated Mobile Workorder Cards (<768px / Smartphones) */}
          <div className="grid grid-cols-1 gap-3 md:hidden min-w-0">
            {paginatedRepairs.map((repair) => {
              const statusInfo = statusConfig[repair.status] || {
                label: repair.status?.replace(/_/g, ' ') || 'Unknown',
                badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
                bgSoft: 'bg-[var(--raised)]',
                textClass: 'text-[var(--ink-2)]'
              };
              const smsSummary = repair.smsSummary || {
                status: 'NOT_SENT',
                smsStatus: 'NOT_SENT',
                whatsappStatus: 'NOT_SENT',
                count: 0,
                totalAttempts: 0,
                lastSentAt: null,
              };
              const isSelected = selectedRepairIds.has(repair.id);
              const formattedDevice = formatDeviceName(repair.deviceBrand, repair.deviceModel);
              const contact = buildCustomerContactLinks({
                phone: repair.customerPhone,
                customerName: repair.customerName,
                deviceName: formattedDevice.fullName,
                repairNumber: repair.repairNumber,
                status: statusInfo.label,
              });
              const isPaid = repair.paymentStatus === 'PAID';
              const isPartial = repair.paymentStatus === 'PARTIAL';

              return (
                <Card
                  key={repair.id}
                  className={`mts-surface-card rounded-2xl border bg-[var(--surface)] p-3.5 shadow-sm space-y-3 transition-all min-w-0 ${isSelected ? 'border-[var(--brand)]/50 bg-[var(--brand-soft)] ring-1 ring-[var(--brand)]/30' : 'border-[var(--line)]'
                    }`}
                >
                  {/* Card Top Bar */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      {canDelete && (
                        <button
                          type="button"
                          onClick={(e) => handleToggleSelectRepair(repair.id, e)}
                          className={`w-6 h-6 rounded-md border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${isSelected
                            ? 'bg-[var(--brand-fill)] border-[var(--line-strong)] text-[var(--on-brand)] shadow-2xs'
                            : 'border-[var(--line-strong)] bg-[var(--surface)]'
                            }`}
                          aria-label={`Select repair #${repair.repairNumber}`}
                        >
                          {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenWorkorderDrawer(repair)}
                        className="font-mono font-bold text-sm text-[var(--brand)] hover:underline cursor-pointer"
                      >
                        #{repair.repairNumber}
                      </button>
                      {(repair.receivingMethod === 'COURIER' || repair.isCourierIn) && (
                        <Badge className="bg-amber-500 text-white font-bold text-[9px] px-1.5 py-0.5">
                          COURIER
                        </Badge>
                      )}
                      {repair.priority === 'URGENT' && (
                        <Badge className="bg-rose-600 text-white font-black text-[9px] px-1.5 py-0.5 animate-pulse">
                          URGENT
                        </Badge>
                      )}
                      <Badge
                        onClick={() => handleOpenStatusModal(repair)}
                        className={`font-bold text-[10px] px-2 py-0.5 rounded-md cursor-pointer ${statusInfo.badgeClass}`}
                      >
                        {statusInfo.label}
                      </Badge>
                    </div>

                    <DropdownMenu>
                      <DropdownMenuTrigger render={
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Actions for #${repair.repairNumber}`}
                          className="h-11 w-11 -mr-2 -mt-2 rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] shrink-0"
                        />
                      }>
                        <MoreVertical className="h-4 w-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="mts-modal-surface rounded-2xl w-52 shadow-xl border-[var(--line)] bg-[var(--surface)] p-1.5">
                        <DropdownMenuItem onClick={() => handleOpenWorkorderDrawer(repair)} className="h-10 px-3 rounded-xl font-semibold text-xs cursor-pointer gap-2 text-[var(--brand)]">
                          <Eye className="h-3.5 w-3.5" /> Quick Workorder Drawer
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => navigateToRepair(repair.id)} className="h-10 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2">
                          <ChevronRight className="h-3.5 w-3.5" /> Full Details Page
                        </DropdownMenuItem>
                        {canEdit && (
                          <DropdownMenuItem onClick={() => handleOpenQuickEdit(repair)} className="h-10 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2">
                            <Edit3 className="h-3.5 w-3.5" /> Edit Info
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => handleOpenStatusModal(repair)} className="h-10 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2">
                          <PackageCheck className="h-3.5 w-3.5" /> Update Status
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => {
                            setSelectedSlipRepair(repair);
                            setIsSlipModalOpen(true);
                          }}
                          className="h-10 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2"
                        >
                          <FileText className="h-3.5 w-3.5 text-[var(--ok)]" /> A4 Service Slip
                        </DropdownMenuItem>
                        {canSendSms && isRepairedOrReadyStatus(repair.status) && (
                          <DropdownMenuItem
                            onClick={() => {
                              setSmsModalRepair(repair);
                              setIsSmsModalOpen(true);
                            }}
                            className="h-10 px-3 rounded-xl font-bold text-xs cursor-pointer gap-2 text-[var(--ok)]"
                          >
                            <MessageSquare className="h-3.5 w-3.5" /> Send Customer SMS
                          </DropdownMenuItem>
                        )}
                        {['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'].includes(normalizedUserRole) && (
                          <DropdownMenuItem onClick={() => handleOpenCourierDispatch(repair)} className="h-10 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2 text-[var(--info)]">
                            <Truck className="h-3.5 w-3.5" /> Dispatch Courier
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem onClick={() => handleOpenReProblem(repair)} className="h-10 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2 text-[var(--bad)]">
                          <RotateCcw className="h-3.5 w-3.5" /> Re-Problem Intake
                        </DropdownMenuItem>
                        {canCancel && !isCancelledStatus(repair.status) && (
                          <DropdownMenuItem onClick={() => handleOpenCancelModal(repair)} className="h-10 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2 text-[var(--bad)]">
                            <Ban className="h-3.5 w-3.5" /> Cancel Repair
                          </DropdownMenuItem>
                        )}
                        {canCancel && isCancelledStatus(repair.status) && (
                          <DropdownMenuItem onClick={() => handleReopenCancelledRepair(repair)} className="h-10 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2 text-[var(--brand)]">
                            <RotateCcw className="h-3.5 w-3.5" /> Restore Repair
                          </DropdownMenuItem>
                        )}
                        {canAssign && (
                          <DropdownMenuItem onClick={() => handleOpenAssignModal(repair)} className="h-10 px-3 rounded-xl font-medium text-xs cursor-pointer gap-2">
                            <User className="h-3.5 w-3.5" /> Assign Tech
                          </DropdownMenuItem>
                        )}
                        {canDelete && (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onClick={() => setDeleteRepairData(repair)} className="h-10 px-3 rounded-xl font-semibold text-xs text-[var(--bad)] cursor-pointer gap-2">
                              <Trash2 className="h-3.5 w-3.5" /> Delete
                            </DropdownMenuItem>
                          </>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>

                  {/* Device + Problem + NPT Time */}
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-bold text-[var(--ink)] text-sm truncate">
                        {formattedDevice.fullName}
                      </h4>
                      <span className="text-[11px] text-[var(--ink-2)] shrink-0">
                        {formatNepalDateTime(repair.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--ink-2)] line-clamp-2 break-words">
                      {repair.problemDescription || 'No description provided'}
                    </p>
                  </div>

                  {/* Customer + Direct Call & WhatsApp Buttons + Technician */}
                  <div className="pt-2.5 border-t border-[var(--line)] space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <span className="text-[10px] text-[var(--ink-3)] font-bold uppercase block">Customer</span>
                        <span className="font-semibold text-[var(--ink)] block truncate">
                          {repair.customerName || 'Walk-in'}
                        </span>
                        <span className="text-[var(--ink-2)] font-mono text-[11px]">{contact.displayPhone}</span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {contact.isCallable && (
                          <a
                            href={contact.telHref}
                            aria-label="Call Customer"
                            className="inline-flex items-center justify-center h-11 min-w-[44px] px-3 rounded-xl bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--ok)]/30 font-semibold text-xs gap-1.5"
                          >
                            <Phone className="w-4 h-4" />
                            <span>Call</span>
                          </a>
                        )}
                        {contact.hasWhatsApp && (
                          <a
                            href={contact.whatsappHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Message on WhatsApp"
                            className="inline-flex items-center justify-center h-11 min-w-[44px] px-2.5 rounded-xl bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--line)] font-semibold text-xs"
                          >
                            <MessageCircle className="w-4 h-4" />
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="text-[var(--ink-2)]">
                        Tech:{' '}
                        {repair.technician?.name ? (
                          <strong className="text-[var(--ink)]">{repair.technician.name}</strong>
                        ) : canAssign ? (
                          <button
                            type="button"
                            onClick={() => handleOpenAssignModal(repair)}
                            className="font-semibold text-[var(--warn)] underline"
                          >
                            Assign
                          </button>
                        ) : (
                          <span>Unassigned</span>
                        )}
                      </span>

                      {!isRestrictedBasicTech && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono font-bold tabular-nums text-[var(--ink)]">
                            {formatRepairCost(repair.estimatedCost ?? repair.totalCost)}
                          </span>
                          <Badge
                            variant="secondary"
                            className={`text-[9px] font-bold uppercase px-1.5 py-0 rounded ${isPaid ? 'bg-[var(--ok-soft)] text-[var(--ok)]' :
                              isPartial ? 'bg-[var(--warn-soft)] text-[var(--warn)]' :
                                'bg-[var(--raised)] text-[var(--ink-2)]'
                              }`}
                          >
                            {repair.paymentStatus || 'UNPAID'}
                          </Badge>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--line)]">
                    {isRepairedOrReadyStatus(repair.status) ? (
                      <span
                        className={`text-[10px] font-bold px-2 py-1 rounded-lg border ${
                          smsSummary.smsStatus === 'SENT' || smsSummary.whatsappStatus === 'SENT'
                            ? 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30'
                            : 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]'
                        }`}
                      >
                        {smsSummary.smsStatus === 'SENT'
                          ? 'SMS Sent'
                          : smsSummary.whatsappStatus === 'SENT'
                            ? 'WA Sent'
                            : 'Notify Pending'}
                      </span>
                    ) : (
                      <span className="text-[11px] text-[var(--ink-3)] font-mono">
                        {repair.imeiNumber ? `IMEI ${repair.imeiNumber}` : 'Ready to inspect'}
                      </span>
                    )}

                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleOpenWorkorderDrawer(repair)}
                      className="mts-btn-primary min-h-[44px] rounded-xl text-xs font-semibold px-4 ml-auto"
                    >
                      <Eye className="h-3.5 w-3.5 mr-1.5" />
                      View Workorder
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Global 40-item Repair Pagination Control */}
          <Pagination
            currentPage={safeCurrentPage}
            totalItems={totalFilteredCount}
            pageSize={REPAIRS_PER_PAGE}
            onPageChange={setCurrentPage}
            className="mt-6"
            itemLabel="repair"
            itemsLabel="repairs"
          />
        </div>
      )}
        </>
      )}


      {/* ========================================================================= */}
      {/* MODAL 1: SINGLE DELETE CONFIRMATION (SUPER_ADMIN, ADMIN & RECEPTIONIST)   */}
      {/* ========================================================================= */}
      <Dialog open={!!deleteRepairData} onOpenChange={(open) => !open && setDeleteRepairData(null)}>
        <DialogContent className="mts-modal-surface rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-2xl p-6 sm:p-8 max-w-md">
          <DialogHeader className="pr-8">
            <div className="w-14 h-14 bg-[var(--bad-soft)] rounded-2xl flex items-center justify-center mb-4 mx-auto sm:mx-0">
              <Trash2 className="h-7 w-7 text-[var(--bad)]" />
            </div>
            <DialogTitle className="text-2xl font-extrabold text-[var(--ink)]">
              Delete Repair Record?
            </DialogTitle>
            <DialogDescription className="text-[var(--ink-2)] text-sm pt-2 leading-relaxed">
              Are you sure you want to delete this repair record? This action will permanently remove its associated logs, notes, and payment records. Customer accounts will not be affected.
            </DialogDescription>
          </DialogHeader>

          {deleteRepairData && (
            <div className="mts-surface-secondary p-3 bg-[var(--raised)] rounded-xl border border-[var(--line)] text-xs space-y-1 my-2">
              <div className="flex justify-between">
                <span className="text-[var(--ink-2)] font-medium">Job Number:</span>
                <span className="font-mono font-bold text-[var(--ink)]">#{deleteRepairData.repairNumber}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ink-2)] font-medium">Customer:</span>
                <span className="font-bold text-[var(--ink)]">{deleteRepairData.customerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--ink-2)] font-medium">Device:</span>
                <span className="font-semibold text-[var(--ink)]">{formatDeviceName(deleteRepairData.deviceBrand, deleteRepairData.deviceModel).fullName}</span>
              </div>
            </div>
          )}

          <DialogFooter className="mt-4 gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setDeleteRepairData(null)}
              disabled={deleteLoading}
              className="mts-btn-secondary h-11 rounded-xl border-[var(--line)] font-bold"
            >
              Cancel
            </Button>
            <Button
              onClick={handleDeleteRepair}
              disabled={deleteLoading}
              className="h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold px-6 shadow-sm"
            >
              {deleteLoading ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deleting...
                </span>
              ) : 'Confirm Delete'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 1B: BULK DELETE CONFIRMATION (SUPER_ADMIN, ADMIN & RECEPTIONIST)    */}
      {/* ========================================================================= */}
      <Dialog open={isBulkDeleteModalOpen} onOpenChange={setIsBulkDeleteModalOpen}>
        <DialogContent className="mts-modal-surface rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-2xl p-6 sm:p-8 max-w-md">
          <DialogHeader className="pr-8">
            <div className="w-14 h-14 bg-[var(--bad-soft)] rounded-2xl flex items-center justify-center mb-4 mx-auto sm:mx-0">
              <Trash2 className="h-7 w-7 text-[var(--bad)]" />
            </div>
            <DialogTitle className="text-2xl font-extrabold text-[var(--ink)]">
              Delete Selected Repairs?
            </DialogTitle>
            <DialogDescription className="text-[var(--ink-2)] text-sm pt-2 leading-relaxed">
              You are about to permanently delete <strong>{selectedRepairIds.size}</strong> repair record(s). This action will remove all associated logs, notes, and payment records. Customer accounts will not be affected.
            </DialogDescription>
          </DialogHeader>

          {selectedRepairsList.length > 0 && (
            <div className="mts-surface-secondary max-h-44 overflow-y-auto p-3 bg-[var(--raised)] rounded-2xl border border-[var(--line)] space-y-1.5 my-2">
              <div className="text-[11px] font-bold text-[var(--ink-2)] uppercase tracking-wider mb-1">
                Selected Repairs ({selectedRepairsList.length}):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {selectedRepairsList.map(rep => (
                  <Badge key={rep.id} variant="secondary" className="mts-surface-card bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)] font-mono text-xs py-0.5 px-2 font-bold shadow-2xs">
                    #{rep.repairNumber} — {formatDeviceName(rep.deviceBrand, rep.deviceModel).fullName}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          <DialogFooter className="mt-4 gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsBulkDeleteModalOpen(false)}
              disabled={bulkDeleteLoading}
              className="mts-btn-secondary h-11 rounded-xl border-[var(--line)] font-bold"
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleBulkDeleteRepairs}
              disabled={bulkDeleteLoading}
              className="h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold px-6 shadow-sm"
            >
              {bulkDeleteLoading ? (
                <span className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Deleting...
                </span>
              ) : (
                `Delete Repairs (${selectedRepairIds.size})`
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 2: UPDATE STATUS MODAL                                              */}
      {/* ========================================================================= */}
      <Dialog open={!!statusModalRepair} onOpenChange={(open) => !open && setStatusModalRepair(null)}>
        <DialogContent className="mts-modal-surface rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-2xl p-6 sm:p-8 max-w-md">
          <DialogHeader className="pr-8">
            <div className="w-12 h-12 bg-[var(--brand-soft)] rounded-2xl flex items-center justify-center mb-3">
              <PackageCheck className="h-6 w-6 text-[var(--brand)]" />
            </div>
            <DialogTitle className="text-xl font-extrabold text-[var(--ink)]">
              Update Repair Status
            </DialogTitle>
            <DialogDescription className="text-[var(--ink-2)] text-xs">
              Job #{statusModalRepair?.repairNumber} — {formatDeviceName(statusModalRepair?.deviceBrand, statusModalRepair?.deviceModel).fullName}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 my-3">
            <div className="space-y-2">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Select New Status</Label>
              <Select value={newStatusValue} onValueChange={setNewStatusValue}>
                <SelectTrigger className="mts-input-surface h-11 rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] text-sm font-semibold">
                  <SelectValue placeholder="Select status" />
                </SelectTrigger>
                <SelectContent className="mts-modal-surface rounded-xl border-[var(--line)] bg-[var(--surface)]">
                  {Object.keys(statusConfig).map((stKey) => (
                    <SelectItem key={stKey} value={stKey} className="text-[var(--ink)] focus:bg-[var(--raised)]">
                      {statusConfig[stKey].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Status Update Note (Optional)</Label>
              <Textarea
                placeholder="Reason or technical remarks for this status transition..."
                value={statusUpdateNote}
                onChange={(e) => setStatusUpdateNote(e.target.value)}
                className="mts-input-surface rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] text-xs min-h-[80px]"
              />
            </div>
          </div>

          <DialogFooter className="mt-4 gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setStatusModalRepair(null)}
              disabled={statusUpdateLoading}
              className="mts-btn-secondary h-10 rounded-xl border-[var(--line)] font-bold text-xs"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveStatusUpdate}
              disabled={statusUpdateLoading}
              className="mts-btn-primary h-10 rounded-xl font-bold text-xs px-5 shadow-sm"
            >
              {statusUpdateLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save Status'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 3: ASSIGN / REASSIGN TECHNICIAN                                     */}
      {/* ========================================================================= */}
      <Dialog open={!!assignModalRepair} onOpenChange={(open) => !open && setAssignModalRepair(null)}>
        <DialogContent className="mts-modal-surface rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-2xl p-6 sm:p-8 max-w-md">
          <DialogHeader className="pr-8">
            <div className="w-12 h-12 bg-[var(--warn-soft)] rounded-2xl flex items-center justify-center mb-3">
              <User className="h-6 w-6 text-[var(--warn)]" />
            </div>
            <DialogTitle className="text-xl font-extrabold text-[var(--ink)]">
              Assign Repair Specialist
            </DialogTitle>
            <DialogDescription className="text-[var(--ink-2)] text-xs">
              Job #{assignModalRepair?.repairNumber} ({assignModalRepair?.customerName})
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 my-3">
            <Label className="text-xs font-bold text-[var(--ink-2)]">Choose Specialist</Label>
            <Select value={selectedTechId} onValueChange={setSelectedTechId}>
              <SelectTrigger className="mts-input-surface h-11 rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] text-sm font-medium">
                <SelectValue placeholder="Select technician" />
              </SelectTrigger>
              <SelectContent className="mts-modal-surface rounded-xl border-[var(--line)] bg-[var(--surface)]">
                <SelectItem value="UNASSIGNED" className="text-[var(--ink)] focus:bg-[var(--raised)]">— Unassigned —</SelectItem>
                {technicians.map((tech: any) => (
                  <SelectItem key={tech.id} value={tech.id} className="text-[var(--ink)] focus:bg-[var(--raised)]">
                    {tech.name} ({tech.email || 'Technician'})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter className="mt-4 gap-2 sm:gap-0">
            <Button
              variant="outline"
              onClick={() => setAssignModalRepair(null)}
              disabled={assignLoading}
              className="mts-btn-secondary h-10 rounded-xl border-[var(--line)] font-bold text-xs"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveTechnicianAssignment}
              disabled={assignLoading}
              className="mts-btn-primary h-10 rounded-xl font-bold text-xs px-5 shadow-sm"
            >
              {assignLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirm Assignment'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 4: EDIT REPAIR INFORMATION                                          */}
      {/* ========================================================================= */}
      {quickEditRepair && (
        <EditRepairModal
          open={!!quickEditRepair}
          onOpenChange={(open) => !open && setQuickEditRepair(null)}
          repair={quickEditRepair}
          onSaved={(updated) => {
            setRepairs(prev => prev.map(r => r.id === updated.id ? { ...r, ...updated } : r));
            setQuickEditRepair(null);
          }}
        />
      )}

      {/* Service Slip Modal */}
      {selectedSlipRepair && (
        <ServiceSlipModal
          open={isSlipModalOpen}
          onOpenChange={setIsSlipModalOpen}
          repairs={[selectedSlipRepair]}
          customer={selectedSlipRepair.customer || {
            name: selectedSlipRepair.customerName,
            phone: selectedSlipRepair.customerPhone,
            email: selectedSlipRepair.customerEmail,
            address: selectedSlipRepair.customerAddress
          }}
        />
      )}

      {/* Excel Import & Preview Modal */}
      <Dialog open={isImportModalOpen} onOpenChange={setIsImportModalOpen}>
        <DialogContent className="mts-modal-surface max-w-4xl max-h-[90dvh] overflow-y-auto rounded-3xl p-6 bg-[var(--surface)] border border-[var(--line)] text-[var(--ink)] shadow-2xl">
          <DialogHeader className="pr-8">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-[var(--brand-soft)] flex items-center justify-center text-[var(--brand)]">
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-xl font-black text-[var(--ink)]">
                  Import Repair Records (Excel .xlsx)
                </DialogTitle>
                <DialogDescription className="text-xs text-[var(--ink-2)] mt-0.5">
                  Upload standard spreadsheet data to bulk register repairs. Existing customers are matched automatically.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-5 my-2">
            {/* File Upload Box */}
            <div className="mts-surface-secondary border-2 border-dashed border-[var(--line)] hover:border-[var(--brand)]/50 bg-[var(--raised)] rounded-2xl p-6 text-center transition-all">
              <input
                type="file"
                id="repair-excel-upload"
                accept=".xlsx, .xls"
                className="hidden"
                onChange={handleFileSelect}
                disabled={previewLoading || confirmingImport}
              />
              <label
                htmlFor="repair-excel-upload"
                className="cursor-pointer flex flex-col items-center justify-center gap-2"
              >
                <div className="mts-surface-card w-12 h-12 rounded-2xl bg-[var(--surface)] shadow-sm flex items-center justify-center text-[var(--brand)] border border-[var(--line)]">
                  {previewLoading ? (
                    <Loader2 className="h-6 w-6 animate-spin" />
                  ) : (
                    <Upload className="h-6 w-6" />
                  )}
                </div>
                <div className="text-sm font-bold text-[var(--ink)]">
                  {importFile ? importFile.name : "Click to choose or drag & drop Excel (.xlsx) file"}
                </div>
                <div className="text-xs text-[var(--ink-2)]">
                  Compatible with Microsoft Excel, Apple Numbers, LibreOffice & Google Sheets export
                </div>
              </label>

              <div className="mt-4 pt-3 border-t border-[var(--line)] flex items-center justify-center gap-2 text-xs text-[var(--ink-2)]">
                <span>Need the official template?</span>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  disabled={downloadingTemplate}
                  className="font-bold text-[var(--brand)] hover:text-[var(--brand)] underline flex items-center gap-1"
                >
                  <FileDown className="h-3.5 w-3.5" /> Download Blank Template
                </button>
              </div>
            </div>

            {/* Preview Statistics & Results */}
            {previewData && (
              <div className="space-y-4">
                {/* Stats row */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="mts-surface-secondary bg-[var(--raised)] rounded-2xl p-3 text-center border border-[var(--line)]">
                    <div className="text-xs font-bold text-[var(--ink-2)] uppercase">Total Rows</div>
                    <div className="text-2xl font-black text-[var(--ink)]">{previewData.totalRows}</div>
                  </div>
                  <div className="bg-[var(--ok-soft)] border border-[var(--ok)]/30 rounded-2xl p-3 text-center">
                    <div className="text-xs font-bold text-[var(--ok)] uppercase">Valid to Import</div>
                    <div className="text-2xl font-black text-[var(--ok)]">{previewData.validRows}</div>
                  </div>
                  <div className="bg-[var(--warn-soft)] border border-[var(--warn)]/30 rounded-2xl p-3 text-center">
                    <div className="text-xs font-bold text-[var(--warn)] uppercase">Duplicates (Skipped)</div>
                    <div className="text-2xl font-black text-[var(--warn)]">{previewData.duplicateRows}</div>
                  </div>
                  <div className="bg-[var(--bad-soft)] border border-[var(--bad)]/30 rounded-2xl p-3 text-center">
                    <div className="text-xs font-bold text-[var(--bad)] uppercase">Invalid Rows</div>
                    <div className="text-2xl font-black text-[var(--bad)]">{previewData.invalidRows}</div>
                  </div>
                </div>

                {/* Items Preview Table */}
                <div className="border border-[var(--line)] rounded-2xl overflow-hidden">
                  <div className="mts-table-header-row bg-[var(--raised)] px-4 py-2.5 font-bold text-xs text-[var(--ink-2)] flex items-center justify-between border-b border-[var(--line)]">
                    <span>Spreadsheet Row Analysis</span>
                    <span className="text-[11px] text-[var(--ink-2)] font-normal">
                      Showing {previewData.items?.length || 0} parsed records
                    </span>
                  </div>

                  <div className="max-h-64 overflow-y-auto divide-y divide-[var(--line)] text-xs">
                    {previewData.items?.map((item: any, idx: number) => (
                      <div
                        key={idx}
                        className={`p-3 transition-colors ${item.status === 'VALID'
                          ? 'mts-surface-card bg-[var(--surface)] hover:bg-[var(--raised)]'
                          : item.status === 'DUPLICATE'
                            ? 'bg-[var(--warn-soft)] hover:bg-[var(--warn-soft)]'
                            : 'bg-[var(--bad-soft)] hover:bg-[var(--bad-soft)]'
                          }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[var(--ink-3)] font-bold">Row {item.rowNumber}</span>
                            {item.status === 'VALID' && (
                              <Badge className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 text-[10px]">
                                READY TO IMPORT
                              </Badge>
                            )}
                            {item.status === 'DUPLICATE' && (
                              <Badge className="bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30 text-[10px]">
                                DUPLICATE REPAIR
                              </Badge>
                            )}
                            {item.status === 'INVALID' && (
                              <Badge className="bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 text-[10px]">
                                INVALID DATA
                              </Badge>
                            )}
                            <span className="font-bold text-[var(--ink)]">
                              {item.data?.customerName || 'No Name'}
                            </span>
                            <span className="text-[var(--ink-2)] font-mono">
                              ({item.data?.customerPhone || 'No Phone'})
                            </span>
                          </div>

                          <div className="flex items-center gap-2 text-[var(--ink-2)]">
                            <span className="font-semibold text-[var(--ink)]">
                              {formatDeviceName(item.data?.deviceBrand, item.data?.deviceModel).fullName}
                            </span>
                            <Badge variant="outline" className="text-[10px] font-mono border-[var(--line)] text-[var(--ink-2)]">
                              {item.data?.status || 'PENDING'}
                            </Badge>
                          </div>
                        </div>

                        <div className="mt-1.5 flex flex-wrap items-center justify-between text-[11px] text-[var(--ink-2)] gap-2">
                          <div>
                            <span className="font-medium text-[var(--ink-2)]">Problem:</span> {item.data?.problemDescription || '—'}
                          </div>
                          <div>
                            <span className="font-medium text-[var(--ink-2)]">Est. Cost:</span> {formatNPR(item.data?.estimatedCost || 0)}
                          </div>
                        </div>

                        {/* Error & Warning Messages */}
                        {item.errors && item.errors.length > 0 && (
                          <div className="mt-2 text-[var(--bad)] font-medium space-y-0.5 text-[11px] bg-[var(--bad-soft)] p-2 rounded-xl border border-[var(--bad)]/30">
                            {item.errors.map((err: string, eIdx: number) => (
                              <div key={eIdx} className="flex items-center gap-1.5">
                                <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
                                <span>{err}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {item.warnings && item.warnings.length > 0 && (
                          <div className="mt-1.5 text-[var(--warn)] font-medium space-y-0.5 text-[11px] bg-[var(--warn-soft)] p-1.5 rounded-xl border border-[var(--warn)]/30">
                            {item.warnings.map((warn: string, wIdx: number) => (
                              <div key={wIdx} className="flex items-center gap-1.5">
                                <AlertCircle className="h-3.5 w-3.5 flex-shrink-0" />
                                <span>{warn}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="mt-4 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsImportModalOpen(false);
                setImportFile(null);
                setPreviewData(null);
              }}
              disabled={confirmingImport}
              className="mts-btn-secondary rounded-xl border-[var(--line)] font-bold text-xs"
            >
              Cancel
            </Button>

            <Button
              type="button"
              onClick={handleExecuteConfirmImport}
              disabled={confirmingImport || !previewData || previewData.validRows === 0}
              className="mts-btn-primary rounded-xl font-bold text-xs px-6 shadow-md gap-2"
            >
              {confirmingImport ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Importing Records...
                </>
              ) : (
                <>
                  <FileCheck2 className="h-4 w-4" />
                  Confirm & Import ({previewData?.validRows || 0} Records)
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 6: COURIER RETURN DISPATCH MODAL                                    */}
      {/* ========================================================================= */}
      <Dialog open={!!courierDispatchModalRepair} onOpenChange={(open) => !open && setCourierDispatchModalRepair(null)}>
        <DialogContent className="mts-modal-surface rounded-3xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl p-6 sm:p-8 max-w-lg">
          <form onSubmit={handleSaveCourierDispatch}>
            <DialogHeader className="pr-8">
              <div className="w-12 h-12 bg-[var(--info-soft)] text-[var(--info)] rounded-2xl flex items-center justify-center mb-3">
                <Truck className="h-6 w-6" />
              </div>
              <DialogTitle className="text-xl font-bold text-[var(--ink)]">
                Dispatch Repaired Device via Courier
              </DialogTitle>
              <DialogDescription className="text-[var(--ink-2)] text-xs">
                Hand over job <strong>#{courierDispatchModalRepair?.repairNumber}</strong> ({formatDeviceName(courierDispatchModalRepair?.deviceBrand, courierDispatchModalRepair?.deviceModel).fullName}) to courier logistics for return delivery.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 my-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">

                {/* Courier Partner */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Courier Partner *</Label>
                  <Select
                    value={courierDispatchForm.returnCourierCompany}
                    onValueChange={(v) => setCourierDispatchForm((prev: any) => ({ ...prev, returnCourierCompany: v }))}
                  >
                    <SelectTrigger className="h-10 rounded-xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-semibold">
                      <SelectValue placeholder="Select Courier" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-[var(--line)] bg-[var(--surface)] shadow-xl">
                      {[
                        "Nepal Can Move (NCM)",
                        "Sundar Courier",
                        "Nepal Post / GPO",
                        "Pathao Logistics",
                        "Aramex Nepal",
                        "DHL Express",
                        "FedEx / TNT",
                        "Gorkha Express",
                        "Gaura Courier",
                        "Other Courier"
                      ].map(c => (
                        <SelectItem key={c} value={c} className="text-[var(--ink)] focus:bg-[var(--raised)]">{c}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {courierDispatchForm.returnCourierCompany === 'Other Courier' && (
                    <Input
                      placeholder="Specify Courier Name"
                      value={courierDispatchForm.customCourierCompany}
                      onChange={(e) => setCourierDispatchForm((prev: any) => ({ ...prev, customCourierCompany: e.target.value }))}
                      className="h-9 rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] text-xs mt-1"
                      required
                    />
                  )}
                </div>

                {/* Tracking / Consignment Number */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Tracking / Consignment # *</Label>
                  <Input
                    placeholder="e.g. SCN-982341, TRK-10293"
                    value={courierDispatchForm.returnCourierTrackingNumber}
                    onChange={(e) => setCourierDispatchForm((prev: any) => ({ ...prev, returnCourierTrackingNumber: e.target.value }))}
                    className="h-10 rounded-xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] font-mono text-xs font-bold"
                    required
                  />
                </div>

                {/* Dispatch Date */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Dispatch Date *</Label>
                  <Input
                    type="date"
                    value={courierDispatchForm.returnCourierDispatchDate}
                    onChange={(e) => setCourierDispatchForm((prev: any) => ({ ...prev, returnCourierDispatchDate: e.target.value }))}
                    className="h-10 rounded-xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs"
                    required
                  />
                </div>

                {/* Destination District */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Destination District</Label>
                  <Input
                    placeholder="e.g. Pokhara, Morang"
                    value={courierDispatchForm.destinationDistrict}
                    onChange={(e) => setCourierDispatchForm((prev: any) => ({ ...prev, destinationDistrict: e.target.value }))}
                    className="h-10 rounded-xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs"
                  />
                </div>

                {/* Receiver Name */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Receiver Name</Label>
                  <Input
                    placeholder="Receiver Full Name"
                    value={courierDispatchForm.receiverName}
                    onChange={(e) => setCourierDispatchForm((prev: any) => ({ ...prev, receiverName: e.target.value }))}
                    className="h-10 rounded-xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs"
                  />
                </div>

                {/* Receiver Phone */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Receiver Phone</Label>
                  <Input
                    placeholder="Receiver Phone Number"
                    value={courierDispatchForm.receiverPhone}
                    onChange={(e) => setCourierDispatchForm((prev: any) => ({ ...prev, receiverPhone: e.target.value }))}
                    className="h-10 rounded-xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-mono"
                  />
                </div>

              </div>

              {/* Destination Address */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-[var(--ink-2)]">Delivery Address</Label>
                <Input
                  placeholder="Full delivery location / address"
                  value={courierDispatchForm.destinationAddress}
                  onChange={(e) => setCourierDispatchForm((prev: any) => ({ ...prev, destinationAddress: e.target.value }))}
                  className="h-10 rounded-xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs"
                />
              </div>

              {/* Courier Notes */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-[var(--ink-2)]">Courier Return Notes</Label>
                <Textarea
                  rows={2}
                  placeholder="e.g. Fragile glass sticker attached, bubble wrap 3-layers"
                  value={courierDispatchForm.returnCourierNotes}
                  onChange={(e) => setCourierDispatchForm((prev: any) => ({ ...prev, returnCourierNotes: e.target.value }))}
                  className="rounded-xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-medium"
                />
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCourierDispatchModalRepair(null)}
                disabled={courierDispatchLoading}
                className="mts-btn-secondary h-10 rounded-xl border-[var(--line)] text-xs font-bold"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={courierDispatchLoading}
                className="h-10 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs px-5 shadow-sm flex items-center gap-1.5"
              >
                {courierDispatchLoading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Dispatching...</span>
                  </>
                ) : (
                  <>
                    <Truck className="h-3.5 w-3.5" />
                    <span>Confirm Courier Dispatch</span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 7: RE-PROBLEM / WARRANTY INTAKE MODAL                                 */}
      {/* ========================================================================= */}
      <Dialog open={!!reProblemModalRepair} onOpenChange={(open) => !open && setReProblemModalRepair(null)}>
        <DialogContent className="mts-modal-surface rounded-3xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl p-6 sm:p-8 max-w-md">
          <form onSubmit={handleSaveReProblem}>
            <DialogHeader className="pr-8">
              <div className="w-12 h-12 bg-[var(--bad-soft)] text-[var(--bad)] rounded-2xl flex items-center justify-center mb-3">
                <RotateCcw className="h-6 w-6" />
              </div>
              <DialogTitle className="text-xl font-bold text-[var(--ink)]">
                Log Re-Problem / Warranty Intake
              </DialogTitle>
              <DialogDescription className="text-[var(--ink-2)] text-xs">
                Reopen job <strong>#{reProblemModalRepair?.repairNumber}</strong> ({formatDeviceName(reProblemModalRepair?.deviceBrand, reProblemModalRepair?.deviceModel).fullName}) for priority warranty re-inspection.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3.5 my-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-[var(--ink-2)]">Problem Category / Reason *</Label>
                <Input
                  placeholder="e.g. Touch stopped working after 4 days"
                  value={reProblemReason}
                  onChange={(e) => setReProblemReason(e.target.value)}
                  className="mts-input-surface h-10 rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] text-xs font-medium"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-[var(--ink-2)]">Diagnostic Details & Customer Description</Label>
                <Textarea
                  rows={3}
                  placeholder="Describe the issue reported by the customer for priority engineering review..."
                  value={reProblemDescription}
                  onChange={(e) => setReProblemDescription(e.target.value)}
                  className="mts-input-surface rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] text-xs font-medium"
                />
              </div>

              <div className="p-3 bg-[var(--bad-soft)] border border-[var(--bad)]/30 rounded-xl text-xs text-[var(--bad)] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-[var(--bad)] shrink-0 mt-0.5" />
                <span>
                  This will reopen the repair with <strong>HIGH PRIORITY</strong> and update the customer tracking timeline for warranty inspection.
                </span>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setReProblemModalRepair(null)}
                disabled={reProblemLoading}
                className="h-10 rounded-xl border-[var(--line)] text-xs font-bold"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={reProblemLoading}
                className="h-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-5 shadow-sm flex items-center gap-1.5"
              >
                {reProblemLoading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Logging...</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Submit Re-Problem Intake</span>
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* MODAL 7: SEND CUSTOMER SMS MODAL (GOOGLE MESSAGES FOR WEB)                */}
      {/* ========================================================================= */}
      {smsModalRepair && (
        <SendSmsModal
          open={isSmsModalOpen}
          onOpenChange={setIsSmsModalOpen}
          repair={smsModalRepair}
          onSuccess={() => {
            fetchData(true);
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL 8: CANCEL REPAIR CONFIRMATION MODAL                                  */}
      {/* ========================================================================= */}
      <Dialog open={!!cancelModalRepair} onOpenChange={(open) => !open && setCancelModalRepair(null)}>
        <DialogContent className="mts-modal-surface rounded-3xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] shadow-2xl p-6 sm:p-8 max-w-lg">
          <DialogHeader className="pr-8">
            <div className="w-12 h-12 bg-[var(--bad-soft)] border border-[var(--bad)]/30 rounded-2xl flex items-center justify-center mb-3">
              <Ban className="h-6 w-6 text-[var(--bad)]" />
            </div>
            <DialogTitle className="text-xl font-black text-[var(--ink)]">
              Cancel Repair Service?
            </DialogTitle>
            <DialogDescription className="text-[var(--ink-2)] text-xs mt-1">
              Job #{cancelModalRepair?.repairNumber} — {formatDeviceName(cancelModalRepair?.deviceBrand, cancelModalRepair?.deviceModel).fullName} ({cancelModalRepair?.customerName || 'Customer'})
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 my-3">
            <div className="p-3.5 bg-[var(--warn-soft)] border border-[var(--warn)]/30 rounded-2xl text-xs text-[var(--warn)] flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-[var(--warn)] shrink-0 mt-0.5" />
              <div className="space-y-1 leading-relaxed">
                <p className="font-bold text-[var(--warn)]">Active Queue Removal</p>
                <p>
                  This repair ticket will be marked as <strong>CANCELLED</strong> and removed from active repair queues and technician benches. Customer history, hardware notes, and diagnostic records remain securely preserved in the database.
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Reason for Cancellation</Label>
              <Select value={cancellationReasonPreset} onValueChange={setCancellationReasonPreset}>
                <SelectTrigger className="mts-input-surface h-11 rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] text-xs font-semibold">
                  <SelectValue placeholder="Select reason" />
                </SelectTrigger>
                <SelectContent className="mts-modal-surface rounded-xl border-[var(--line)] bg-[var(--surface)]">
                  <SelectItem value="Customer cancelled / withdrew repair" className="text-[var(--ink)] focus:bg-[var(--raised)]">Customer cancelled / withdrew repair</SelectItem>
                  <SelectItem value="Customer did not approve estimate / quote" className="text-[var(--ink)] focus:bg-[var(--raised)]">Customer did not approve estimate / quote</SelectItem>
                  <SelectItem value="Device collected unrepaired" className="text-[var(--ink)] focus:bg-[var(--raised)]">Device collected unrepaired</SelectItem>
                  <SelectItem value="Duplicate repair entry" className="text-[var(--ink)] focus:bg-[var(--raised)]">Duplicate repair entry</SelectItem>
                  <SelectItem value="Parts unavailable / repair unfeasible" className="text-[var(--ink)] focus:bg-[var(--raised)]">Parts unavailable / repair unfeasible</SelectItem>
                  <SelectItem value="Incorrect entry / wrong ticket" className="text-[var(--ink)] focus:bg-[var(--raised)]">Incorrect entry / wrong ticket</SelectItem>
                  <SelectItem value="Other reason" className="text-[var(--ink)] focus:bg-[var(--raised)]">Other reason</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Additional Remarks & Explanation (Optional)</Label>
              <Textarea
                rows={3}
                placeholder="Specific customer feedback, parts context, or cancellation details..."
                value={cancellationCustomNotes}
                onChange={(e) => setCancellationCustomNotes(e.target.value)}
                className="mts-input-surface rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] text-xs font-medium"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0 mt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setCancelModalRepair(null)}
              disabled={cancellationLoading}
              className="mts-btn-secondary h-10 rounded-xl border-[var(--line)] text-xs font-bold"
            >
              Cancel Action
            </Button>
            <Button
              type="button"
              onClick={handleConfirmCancellation}
              disabled={cancellationLoading}
              className="h-10 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs px-5 shadow-sm flex items-center gap-1.5"
            >
              {cancellationLoading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Processing...</span>
                </>
              ) : (
                <>
                  <Ban className="h-3.5 w-3.5" />
                  <span>Confirm Cancellation</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* WORKORDER QUICK DRAWER / MODAL                                            */}
      {/* ========================================================================= */}
      <WorkorderDrawer
        open={isDrawerOpen}
        onOpenChange={setIsDrawerOpen}
        repair={drawerRepair}
        technicians={technicians}
        userRole={user?.role || ''}
        onRepairUpdated={handleRepairRecordUpdated}
        onOpenEditModal={(r) => handleOpenQuickEdit(r)}
        onOpenServiceSlip={(r) => {
          setSelectedSlipRepair(r);
          setIsSlipModalOpen(true);
        }}
        onOpenSmsModal={(r) => {
          setSmsModalRepair(r);
          setIsSmsModalOpen(true);
        }}
        onOpenCancelModal={(r) => handleOpenCancelModal(r)}
      />

      {/* ========================================================================= */}
      {/* A4 PRINT REPORT PREVIEW & PDF EXPORT MODAL                                */}
      {/* ========================================================================= */}
      <RepairPrintReportModal
        open={isPrintReportOpen}
        onOpenChange={setIsPrintReportOpen}
        currentPageRepairs={paginatedRepairs}
        allFilteredRepairsLocal={finalFilteredRepairs}
        totalFilteredCount={totalFilteredCount}
        activeStatusTab={activeStatusTab}
        datePreset={dateFilterPreset}
        customStartDate={customStartDate}
        customEndDate={customEndDate}
        selectedTechId={selectedTechnicianFilter}
        selectedTechLabel={
          selectedTechnicianFilter === 'UNASSIGNED'
            ? 'Unassigned'
            : technicians.find((t: any) => t.id === selectedTechnicianFilter)?.name
        }
        selectedBrandFilter={selectedBrandFilter}
        searchQuery={search}
        hideFinancials={isRestrictedBasicTech}
      />
    </div>
  );
}