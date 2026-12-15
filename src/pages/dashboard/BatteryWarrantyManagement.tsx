import { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  ShieldAlert,
  BatteryCharging,
  Search,
  Filter,
  Download,
  Mail,
  Share2,
  Clock,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  Plus,
  History,
  Phone,
  Smartphone,
  FileText,
  Calendar,
  ExternalLink,
  ChevronRight,
  Loader2,
  RefreshCw,
  X,
  Send,
  MessageCircle,
  Eye,
  Wrench,
  UserCheck,
  Trash2,
  KeyRound,
  CheckSquare,
  Square,
  FileSpreadsheet,
  Upload,
  FileDown,
  FileCheck2,
  Cloud,
  MoreVertical
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/services/api';
import { enqueueExportJob } from '@/hooks/useBackgroundJobs';
import { toast } from 'sonner';
import { format, formatDistanceToNow, isPast, isFuture, addDays } from 'date-fns';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import {
  downloadWarrantyCertificatePdf,
  getWarrantyWhatsAppShareUrl,
  uploadWarrantyCertificateToCloudinary,
  BatteryWarrantyData
} from '@/services/warrantyCertificateService';
import {
  BatteryWarrantyMetricSkeleton,
  BatteryWarrantyRecordsSkeleton
} from '@/components/common/SkeletonLoaders';
import { cn } from '@/lib/utils';
import { motion } from 'motion/react';
import { Pagination } from '@/components/common/Pagination';
import { BATTERY_WARRANTIES_PER_PAGE, clampPage } from '@/lib/pagination';
import { formatDeviceName } from '@/lib/device';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { Tooltip } from '@/components/ui/tooltip';

export default function BatteryWarrantyManagement() {
  const { user } = useAuthStore();
  const { isCollapsed } = useDashboardSidebar();
  const navigate = useNavigate();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const canManageExcel = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'].includes(user?.role || '');

  // Excel Import / Export State
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState<any | null>(null);
  const [confirmingImport, setConfirmingImport] = useState(false);

  const [warranties, setWarranties] = useState<any[]>([]);
  const [summary, setSummary] = useState<{
    total: number;
    active: number;
    expiringSoon: number;
    expired: number;
    claims: number;
    twoYears?: number;
  }>({
    total: 0,
    active: 0,
    expiringSoon: 0,
    expired: 0,
    claims: 0,
    twoYears: undefined,
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Pagination & Search/Filters
  const [currentPage, setCurrentPage] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [periodFilter, setPeriodFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState<'ALL' | 'TODAY' | 'YESTERDAY' | 'CUSTOM'>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Multi-Selection State for Super Admin Permanent Deletion
  const [selectedWarrantyIds, setSelectedWarrantyIds] = useState<string[]>([]);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletingWarranties, setDeletingWarranties] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [maskedEmail, setMaskedEmail] = useState('');
  const [targetDeleteWarranties, setTargetDeleteWarranties] = useState<any[]>([]);
  const [mfaTicket, setMfaTicket] = useState<string>('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Modals
  const [selectedWarranty, setSelectedWarranty] = useState<any | null>(null);
  const [isCertificateModalOpen, setIsCertificateModalOpen] = useState(false);
  const [isClaimModalOpen, setIsClaimModalOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);

  // Claim Form State
  const [claimIssue, setClaimIssue] = useState('');
  const [claimAction, setClaimAction] = useState('BATTERY_REPLACED');
  const [claimNotes, setClaimNotes] = useState('');
  const [createRepairFromClaim, setCreateRepairFromClaim] = useState(false);
  const [submittingClaim, setSubmittingClaim] = useState(false);

  // Email Send State
  const [emailInput, setEmailInput] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [archivingCertificate, setArchivingCertificate] = useState(false);
  const [archivedCertUrl, setArchivedCertUrl] = useState<string | null>(null);
  const [certStorageProvider, setCertStorageProvider] = useState<string | null>(null);

  // Standalone Warranty Creation Form State
  const [allRepairs, setAllRepairs] = useState<any[]>([]);
  const [selectedRepairId, setSelectedRepairId] = useState('');
  const [newWarrantyPeriod, setNewWarrantyPeriod] = useState<'6_MONTHS' | '1_YEAR' | '2_YEARS'>('6_MONTHS');
  const [newBatteryType, setNewBatteryType] = useState('Original Replacement Battery');
  const [creatingWarranty, setCreatingWarranty] = useState(false);

  const recordsCardRef = useRef<HTMLDivElement | null>(null);
  const fetchSeqRef = useRef(0);
  const skipNextFetchEffectRef = useRef(false);

  const fetchWarranties = async (
    silent = false,
    pageOverride?: number,
    searchOverride?: string
  ) => {
    const seq = ++fetchSeqRef.current;
    const requestedPage = Math.max(1, pageOverride ?? currentPage);
    const activeSearch = (searchOverride !== undefined ? searchOverride : appliedSearch).trim();

    setFetchError(null);
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams();
      params.append('page', String(requestedPage));
      params.append('limit', String(BATTERY_WARRANTIES_PER_PAGE));
      if (activeSearch) params.append('search', activeSearch);
      if (statusFilter !== 'ALL') params.append('status', statusFilter);
      if (periodFilter !== 'ALL') params.append('period', periodFilter);
      if (dateFilter !== 'ALL') params.append('dateFilter', dateFilter);
      if (dateFilter === 'CUSTOM') {
        if (startDate) params.append('startDate', startDate);
        if (endDate) params.append('endDate', endDate);
      }

      const res: any = await api.get(`/battery-warranties?${params.toString()}`);

      // Ignore superseded responses from rapid page/filter switches
      if (seq !== fetchSeqRef.current) return;

      // Parse array from raw list or nested payload
      const list: any[] = Array.isArray(res)
        ? res
        : (res?.warranties || res?.data || []);

      const resolvedTotal =
        typeof res?.pagination?.totalRecords === 'number'
          ? res.pagination.totalRecords
          : typeof res?.filteredCount === 'number'
          ? res.filteredCount
          : list.length;

      const resolvedTotalPages =
        typeof res?.pagination?.totalPages === 'number'
          ? res.pagination.totalPages
          : Math.max(1, Math.ceil(resolvedTotal / BATTERY_WARRANTIES_PER_PAGE));

      const resolvedPage =
        typeof res?.pagination?.page === 'number'
          ? Math.min(Math.max(1, res.pagination.page), resolvedTotalPages)
          : Math.min(requestedPage, resolvedTotalPages);

      setWarranties(list);
      setTotalRecords(resolvedTotal);
      setSelectedWarrantyIds(prev => prev.filter(id => list.some(item => item.id === id)));

      if (resolvedPage !== currentPage) {
        skipNextFetchEffectRef.current = true;
        setCurrentPage(resolvedPage);
      }

      // Dynamically calculate metrics for KPI cards
      const now = new Date();
      const thirtyDaysLater = addDays(now, 30);

      const activeCount = list.filter(w => {
        const exp = new Date(w.expiryDate);
        return w.status === 'ACTIVE' && exp >= now;
      }).length;

      const expiringSoonCount = list.filter(w => {
        const exp = new Date(w.expiryDate);
        return exp >= now && exp <= thirtyDaysLater;
      }).length;

      const expiredCount = list.filter(w => {
        const exp = new Date(w.expiryDate);
        return exp < now || w.status === 'EXPIRED';
      }).length;

      const claimsCount = list.reduce((acc, w) => {
        return acc + (w.claimCount || (Array.isArray(w.claims) ? w.claims.length : 0));
      }, 0);

      if (res?.summary) {
        setSummary(res.summary);
      } else {
        setSummary({
          total: resolvedTotal,
          active: activeCount,
          expiringSoon: expiringSoonCount,
          expired: expiredCount,
          claims: claimsCount,
          twoYears: undefined,
        });
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      console.error('Error fetching battery warranties:', err);
      const message = err?.message || 'Failed to load battery warranties. Please try again.';
      setFetchError(message);
      toast.error(message);
    } finally {
      if (seq === fetchSeqRef.current) {
        if (!silent) setLoading(false);
        setRefreshing(false);
      }
    }
  };

  const fetchEligibleRepairs = async () => {
    try {
      const res = await api.get('/repairs');
      const list = Array.isArray(res) ? res : (res?.repairs || []);
      setAllRepairs(list);
    } catch (err) {
      console.error('Error fetching repairs for warranty creation:', err);
    }
  };

  const realtimeDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (realtimeDebounceTimerRef.current) {
        clearTimeout(realtimeDebounceTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (skipNextFetchEffectRef.current) {
      skipNextFetchEffectRef.current = false;
      return;
    }
    fetchWarranties();
  }, [currentPage, appliedSearch, statusFilter, periodFilter, dateFilter, startDate, endDate]);

  // Real-time synchronization across devices (debounced for smooth, non-flickering updates)
  const realtimeEntities = useMemo(() => ['batteryWarranty', 'batteryWarrantyClaim', 'repair'], []);
  useRealtimeSync(realtimeEntities, () => {
    if (realtimeDebounceTimerRef.current) {
      clearTimeout(realtimeDebounceTimerRef.current);
    }
    realtimeDebounceTimerRef.current = setTimeout(() => {
      fetchWarranties(true);
    }, 250);
  });

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = searchQuery.trim();
    if (trimmed === appliedSearch && currentPage === 1) {
      fetchWarranties(false, 1, trimmed);
    } else {
      setAppliedSearch(trimmed);
      setCurrentPage(1);
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    fetchWarranties(true);
  };

  const handlePageChange = (nextPage: number) => {
    if (loading || refreshing) return;
    const bounded = clampPage(nextPage, totalRecords, BATTERY_WARRANTIES_PER_PAGE);
    if (bounded === currentPage) return;
    setSelectedWarrantyIds([]);
    setCurrentPage(bounded);
    recordsCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Excel Export Handler
  const handleExportExcel = async () => {
    if (!canManageExcel) {
      toast.error("You are not authorized to export warranty data.");
      return;
    }

    setExportingExcel(true);
    try {
      const exportParams: Record<string, string> = {};
      if (searchQuery.trim()) exportParams.search = searchQuery.trim();
      if (statusFilter !== 'ALL') exportParams.status = statusFilter;
      if (periodFilter !== 'ALL') exportParams.period = periodFilter;
      if (dateFilter !== 'ALL') exportParams.dateFilter = dateFilter;
      if (dateFilter === 'CUSTOM') {
        if (startDate) exportParams.startDate = startDate;
        if (endDate) exportParams.endDate = endDate;
      }

      if (totalRecords > 250) {
        await enqueueExportJob('BATTERY_WARRANTIES_EXPORT', exportParams);
        return;
      }

      const params = new URLSearchParams(exportParams);
      const filename = `MTS_Lab_Battery_Warranties_${format(new Date(), 'yyyy-MM-dd')}.xlsx`;
      await api.download(`/battery-warranties/export?${params.toString()}`, filename);

      toast.success("Excel warranty records exported successfully.");
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to export Excel file.");
    } finally {
      setExportingExcel(false);
    }
  };

  // Download Template Handler
  const handleDownloadTemplate = async () => {
    if (!canManageExcel) {
      toast.error("You are not authorized to download template.");
      return;
    }

    setDownloadingTemplate(true);
    try {
      await api.download('/battery-warranties/import/template', 'MTS_Lab_Battery_Warranty_Template.xlsx');
      toast.success("Blank warranty Excel template downloaded.");
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to download Excel template.");
    } finally {
      setDownloadingTemplate(false);
    }
  };

  // File Select and Generate Preview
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

      const res: any = await api.post('/battery-warranties/import/preview', formData);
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

  // Confirm and Execute Import
  const handleExecuteConfirmImport = async () => {
    if (!previewData || !previewData.items || previewData.validRows === 0) {
      toast.error("No valid records available to import.");
      return;
    }

    const validItems = previewData.items.filter((item: any) => item.status === 'VALID');
    if (validItems.length === 0) {
      toast.error("No valid records found for import.");
      return;
    }

    setConfirmingImport(true);
    try {
      const res: any = await api.post('/battery-warranties/import/confirm', {
        items: validItems
      });

      if (res?.success) {
        toast.success(res.message || `Imported ${res.importedCount} battery warranty records successfully!`);
        setIsImportModalOpen(false);
        setImportFile(null);
        setPreviewData(null);
        if (currentPage !== 1) {
          setCurrentPage(1);
        } else {
          fetchWarranties(false, 1);
        }
      } else {
        toast.error(res?.error || "Failed to import records.");
      }
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Import execution failed.");
    } finally {
      setConfirmingImport(false);
    }
  };

  // Super Admin Selection & 2FA Deletion Handlers
  const handleSelectAllFiltered = () => {
    if (selectedWarrantyIds.length === warranties.length && warranties.length > 0) {
      setSelectedWarrantyIds([]);
    } else {
      setSelectedWarrantyIds(warranties.map(w => w.id));
    }
  };

  const handleToggleSelectWarranty = (id: string) => {
    setSelectedWarrantyIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const handleOpenDeleteModal = (warrantyToDel?: any) => {
    if (!isSuperAdmin) {
      toast.error("Only Super Admin can permanently delete records.");
      return;
    }
    const targets = warrantyToDel
      ? [warrantyToDel]
      : warranties.filter(w => selectedWarrantyIds.includes(w.id));

    if (targets.length === 0) {
      toast.error("Please select at least one warranty record to delete.");
      return;
    }

    setTargetDeleteWarranties(targets);
    setTwoFactorCode('');
    setOtpSent(false);
    setTwoFactorCode('');
    setIsDeleteModalOpen(true);
    handleRequest2FACode(targets);
  };

  // Cooldown timer for 2FA resend
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const interval = setInterval(() => {
      setResendCooldown(prev => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendCooldown]);

  const handleRequest2FACode = async (explicitTargets?: any[]) => {
    if (resendCooldown > 0) {
      toast.info(`Please wait ${resendCooldown}s before requesting a new code.`);
      return;
    }
    setSendingOtp(true);
    try {
      const targets = explicitTargets || targetDeleteWarranties;
      const ids = targets.map((w: any) => w.id);
      const res: any = await api.post('/battery-warranties/delete-2fa/request', { warrantyIds: ids });
      if (res?.success) {
        setOtpSent(true);
        setMfaTicket(res.ticket || '');
        setMaskedEmail(res.emailMasked || user?.email || '');
        setResendCooldown(60);
        toast.success(res.message || "2FA verification code sent to your registered email.");
      } else {
        toast.error(res?.message || "Failed to send 2FA verification code.");
      }
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to request 2FA verification code.");
    } finally {
      setSendingOtp(false);
    }
  };

  const handleExecutePermanentDelete = async () => {
    if (!twoFactorCode.trim() || twoFactorCode.trim().length < 6) {
      toast.error("Please enter the complete 6-digit verification code.");
      return;
    }

    setDeletingWarranties(true);
    try {
      const idsToDelete = targetDeleteWarranties.map(w => w.id);
      const res: any = await api.post('/battery-warranties/bulk-delete', {
        ids: idsToDelete,
        code: twoFactorCode.trim(),
        ticket: mfaTicket
      });

      if (res?.success) {
        toast.success(res.message || "Battery warranty records permanently deleted.");
        setIsDeleteModalOpen(false);
        setSelectedWarrantyIds(prev => prev.filter(id => !idsToDelete.includes(id)));
        setTargetDeleteWarranties([]);
        setTwoFactorCode('');
        setMfaTicket('');
        fetchWarranties();
      } else {
        toast.error(res?.error || res?.message || "Failed to delete warranty records.");
      }
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Deletion failed. Please verify the 2FA code and try again.");
    } finally {
      setDeletingWarranties(false);
    }
  };

  // Open Certificate Details
  const handleOpenCertificate = (warranty: any) => {
    setSelectedWarranty(warranty);
    setEmailInput(warranty.customerEmail || warranty.customer?.email || '');
    setArchivedCertUrl(null);
    setCertStorageProvider(null);
    setIsCertificateModalOpen(true);
  };

  // Archive Warranty Certificate to Cloudinary
  const handleArchiveCertificate = async (warranty: any) => {
    if (!warranty) return;
    setArchivingCertificate(true);
    try {
      const res = await uploadWarrantyCertificateToCloudinary(warranty);
      if (res.success && res.url) {
        setArchivedCertUrl(res.url);
        setCertStorageProvider(res.storageProvider || null);
        const isCld = res.storageProvider === 'CLOUDINARY';
        toast.success(
          isCld
            ? `Certificate #${warranty.warrantyNumber} archived to Cloudinary permanently!`
            : `Certificate #${warranty.warrantyNumber} archived to server storage.`
        );
      } else {
        toast.error(res.error || 'Failed to archive certificate to cloud');
      }
    } catch (err: any) {
      toast.error(err.message || 'Error archiving certificate');
    } finally {
      setArchivingCertificate(false);
    }
  };

  // Download PDF
  const handleDownloadPdf = async (warranty: any) => {
    try {
      await downloadWarrantyCertificatePdf(warranty);
      toast.success(`Downloaded warranty certificate #${warranty.warrantyNumber}`);
    } catch (err: any) {
      console.error(err);
      toast.error('Failed to generate PDF certificate');
    }
  };

  // Send Email
  const handleSendEmail = async () => {
    if (!selectedWarranty) return;
    const targetEmail = (emailInput || selectedWarranty.customerEmail || '').trim();
    if (!targetEmail || !targetEmail.includes('@')) {
      toast.error('Please enter a valid recipient email address');
      return;
    }

    setSendingEmail(true);
    try {
      const res = await api.post(`/battery-warranties/${selectedWarranty.id}/send-email`, {
        email: targetEmail
      });
      toast.success(res.message || `Warranty certificate sent to ${targetEmail}`);
    } catch (err: any) {
      toast.error(err.message || 'Failed to send email certificate');
    } finally {
      setSendingEmail(false);
    }
  };

  // Share via WhatsApp
  const handleShareWhatsApp = (warranty: any) => {
    const cleanPhone = (warranty.customerPhone || '').replace(/\D/g, '');
    if (!cleanPhone) {
      toast.error('No customer phone number available for WhatsApp sharing');
      return;
    }
    const url = getWarrantyWhatsAppShareUrl(warranty);
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  // Open Claim Modal
  const handleOpenClaimModal = (warranty: any) => {
    setSelectedWarranty(warranty);
    setClaimIssue('');
    setClaimAction('BATTERY_REPLACED');
    setClaimNotes('');
    setCreateRepairFromClaim(false);
    setIsClaimModalOpen(true);
  };

  // Submit Claim
  const handleSubmitClaim = async () => {
    if (!selectedWarranty) return;
    if (!claimIssue.trim()) {
      toast.error('Please describe the battery problem / reason for claim');
      return;
    }

    setSubmittingClaim(true);
    try {
      const res = await api.post(`/battery-warranties/${selectedWarranty.id}/claim`, {
        issueDescription: claimIssue.trim(),
        actionTaken: claimAction,
        notes: claimNotes.trim() || undefined
      });

      toast.success(res.message || 'Warranty claim processed and recorded successfully!');
      setIsClaimModalOpen(false);
      fetchWarranties(true);

      // If user opted to create a replacement repair job
      if (createRepairFromClaim) {
        navigate('/dashboard/repairs/new', {
          state: {
            fromWarranty: selectedWarranty,
            claimInfo: res.claim
          }
        });
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to process warranty claim');
    } finally {
      setSubmittingClaim(false);
    }
  };

  // Open Claim History Modal
  const handleOpenHistoryModal = (warranty: any) => {
    setSelectedWarranty(warranty);
    setIsHistoryModalOpen(true);
  };

  // Create Standalone Warranty
  const handleCreateStandaloneWarranty = async () => {
    if (!selectedRepairId) {
      toast.error('Please select a repair job to attach the warranty to');
      return;
    }

    setCreatingWarranty(true);
    try {
      const res = await api.post('/battery-warranties', {
        repairId: selectedRepairId,
        warrantyPeriod: newWarrantyPeriod,
        batteryType: newBatteryType
      });

      toast.success(res.message || 'Battery warranty created successfully!');
      setIsCreateModalOpen(false);
      setSelectedRepairId('');
      if (currentPage !== 1) {
        setCurrentPage(1);
      } else {
        fetchWarranties(true, 1);
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to create battery warranty');
    } finally {
      setCreatingWarranty(false);
    }
  };

  // Quick Action: Create New Repair From Warranty
  const handleCreateNewRepairFromWarranty = (warranty: any) => {
    navigate('/dashboard/repairs/new', {
      state: {
        fromWarranty: warranty
      }
    });
  };

  const twoYearPlanCount = useMemo(
    () =>
      typeof summary.twoYears === 'number'
        ? summary.twoYears
        : warranties.filter(
            (w) =>
              w.warrantyPeriod === '2_YEARS' ||
              w.warrantyPeriod === '24 Months' ||
              w.warrantyPeriod === '2 Years' ||
              w.warrantyDurationMonths === 24
          ).length,
    [summary.twoYears, warranties]
  );

  const getPeriodLabel = (item: any, withPlan = false) => {
    const isTwoYear =
      item.warrantyPeriod === '2_YEARS' ||
      item.warrantyPeriod === '24 Months' ||
      item.warrantyPeriod === '2 Years' ||
      item.warrantyDurationMonths === 24;
    const isOneYear =
      item.warrantyPeriod === '1_YEAR' ||
      item.warrantyPeriod === '12 Months' ||
      item.warrantyPeriod === '1 Year' ||
      item.warrantyDurationMonths === 12;

    if (isTwoYear) return withPlan ? '2 Years Plan' : '2 Years';
    if (isOneYear) return withPlan ? '1 Year Plan' : '1 Year';
    return withPlan ? '6 Months Plan' : '6 Months';
  };

  // Compute status presentation
  const getWarrantyStatusBadge = (warranty: any, compactWrap = false) => {
    const exp = new Date(warranty.expiryDate);
    const now = new Date();
    const isExp = exp < now || warranty.status === 'EXPIRED';
    const isSoon = !isExp && exp <= addDays(now, 30);
    const layoutClasses = compactWrap
      ? 'font-bold text-[10.5px] px-2 py-0.5 h-auto min-h-5 whitespace-normal text-center leading-tight max-w-full'
      : 'font-bold text-[11px] px-2.5 py-0.5 whitespace-nowrap';

    if (warranty.status === 'REPLACED') {
      return (
        <Badge
          variant="outline"
          className={cn(
            'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800',
            layoutClasses
          )}
        >
          <RotateCcw className="w-3 h-3 mr-1 shrink-0" /> Replaced
        </Badge>
      );
    }

    if (warranty.status === 'CLAIMED') {
      return (
        <Badge
          variant="outline"
          className={cn(
            'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800',
            layoutClasses
          )}
        >
          <History className="w-3 h-3 mr-1 shrink-0" /> Claimed ({warranty.claimCount || warranty.claims?.length || 0})
        </Badge>
      );
    }

    if (isExp) {
      return (
        <Badge
          variant="outline"
          className={cn(
            'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800',
            layoutClasses
          )}
        >
          <AlertTriangle className="w-3 h-3 mr-1 shrink-0" /> Expired
        </Badge>
      );
    }

    if (isSoon) {
      return (
        <Badge
          variant="outline"
          className={cn(
            'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-300 dark:border-amber-800',
            layoutClasses
          )}
        >
          <Clock className="w-3 h-3 mr-1 shrink-0 text-amber-600 dark:text-amber-400" /> Expiring Soon
        </Badge>
      );
    }

    return (
      <Badge
        variant="outline"
        className={cn(
          'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800',
          layoutClasses
        )}
      >
        <CheckCircle2 className="w-3 h-3 mr-1 shrink-0 text-emerald-600 dark:text-emerald-400" /> Active
      </Badge>
    );
  };

  const renderWarrantySecondaryMenuContent = (item: any) => (
    <DropdownMenuContent
      align="end"
      sideOffset={6}
      className="w-56 z-50 rounded-xl p-1.5 shadow-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
    >
      <DropdownMenuItem
        onClick={() => handleShareWhatsApp(item)}
        className="text-xs font-bold py-2.5 sm:py-2 px-2.5 cursor-pointer gap-2 text-emerald-700 dark:text-emerald-400 rounded-lg"
      >
        <MessageCircle className="w-4 h-4 shrink-0" />
        <span>Share on WhatsApp</span>
      </DropdownMenuItem>

      <DropdownMenuItem
        onClick={() => handleCreateNewRepairFromWarranty(item)}
        className="text-xs font-bold py-2.5 sm:py-2 px-2.5 cursor-pointer gap-2 text-blue-700 dark:text-cyan-400 rounded-lg"
      >
        <Plus className="w-4 h-4 shrink-0" />
        <span>Create New Repair</span>
      </DropdownMenuItem>

      {isSuperAdmin && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => handleOpenDeleteModal(item)}
            variant="destructive"
            className="text-xs font-bold py-2.5 sm:py-2 px-2.5 cursor-pointer gap-2 text-rose-600 dark:text-rose-400 rounded-lg"
          >
            <Trash2 className="w-4 h-4 shrink-0" />
            <span>Permanently Delete (2FA)</span>
          </DropdownMenuItem>
        </>
      )}
    </DropdownMenuContent>
  );

  return (
    <div className="w-full max-w-[1800px] min-w-0 mx-auto space-y-5 sm:space-y-6 pb-16">

      {/* Header Banner */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5 pt-1">
        <div className="min-w-0">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-slate-900 dark:bg-slate-800 border border-slate-800 dark:border-cyan-500/30 text-white flex items-center justify-center shadow-md shadow-slate-900/15 shrink-0">
              <BatteryCharging className="w-5 h-5 text-cyan-400" />
            </div>
            <div className="min-w-0">
              <h1 className="text-[clamp(1.2rem,2vw,1.5rem)] font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2 flex-wrap">
                <span>Battery Warranty Hub</span>
                <Badge
                  variant="secondary"
                  className="bg-cyan-50 dark:bg-cyan-950/60 text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-800/70 font-bold text-[11px]"
                >
                  Internal Lab
                </Badge>
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 font-medium mt-0.5 leading-snug">
                Manage battery replacement certificates, customer expiry dates, and warranty claims
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
          <DashboardRefreshButton
            onRefresh={handleRefresh}
            isRefreshing={refreshing}
            showLiveBadge={false}
            showLastUpdated={false}
            label="Sync"
            refreshingLabel="Syncing..."
            size="sm"
            className="min-h-[44px] sm:min-h-0 sm:h-9 lg:h-10 w-full sm:w-auto justify-center"
          />

          {canManageExcel && (
            <>
              <Tooltip content="Download Blank Excel Import Template" side="top">
                <Button
                  variant="outline"
                  onClick={handleDownloadTemplate}
                  disabled={downloadingTemplate}
                  className="rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold min-h-[44px] sm:min-h-0 sm:h-9 lg:h-10 px-3 shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer text-xs whitespace-nowrap"
                >
                  {downloadingTemplate ? (
                    <Loader2 className="w-4 h-4 animate-spin text-slate-500 shrink-0" />
                  ) : (
                    <FileDown className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  )}
                  <span>Template</span>
                </Button>
              </Tooltip>

              <Button
                variant="outline"
                onClick={() => {
                  setImportFile(null);
                  setPreviewData(null);
                  setIsImportModalOpen(true);
                }}
                className="rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold min-h-[44px] sm:min-h-0 sm:h-9 lg:h-10 px-3 shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer text-xs whitespace-nowrap"
              >
                <Upload className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>Import Excel</span>
              </Button>

              <Button
                variant="outline"
                onClick={handleExportExcel}
                disabled={exportingExcel}
                className="rounded-xl border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold min-h-[44px] sm:min-h-0 sm:h-9 lg:h-10 px-3 shadow-2xs flex items-center justify-center gap-1.5 cursor-pointer text-xs whitespace-nowrap"
              >
                {exportingExcel ? (
                  <Loader2 className="w-4 h-4 animate-spin text-slate-500 shrink-0" />
                ) : (
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                )}
                <span>Export Excel</span>
              </Button>
            </>
          )}

          <Button
            onClick={() => {
              fetchEligibleRepairs();
              setIsCreateModalOpen(true);
            }}
            className={cn(
              "rounded-xl bg-slate-900 dark:bg-cyan-500 hover:bg-slate-800 dark:hover:bg-cyan-400 text-white dark:text-slate-950 font-bold min-h-[44px] sm:min-h-0 sm:h-9 lg:h-10 px-4 shadow-sm flex items-center justify-center gap-1.5 cursor-pointer text-xs whitespace-nowrap",
              canManageExcel ? "col-span-2 sm:col-span-1" : "col-span-1"
            )}
          >
            <Plus className="w-4 h-4 text-cyan-400 dark:text-slate-950 shrink-0" />
            <span>Attach Warranty</span>
          </Button>
        </div>
      </div>

      {/* Metric Summary Cards */}
      {loading && warranties.length === 0 ? (
        <BatteryWarrantyMetricSkeleton />
      ) : (
        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3 min-w-0">
          {/* Total Warranties */}
          <button
            type="button"
            aria-pressed={statusFilter === 'ALL' && periodFilter === 'ALL'}
            onClick={() => {
              setStatusFilter('ALL');
              setPeriodFilter('ALL');
              setCurrentPage(1);
            }}
            className={cn(
              "text-left rounded-2xl border p-3.5 sm:p-4 flex items-center gap-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 min-w-0",
              statusFilter === 'ALL' && periodFilter === 'ALL'
                ? "bg-white dark:bg-slate-900 border-cyan-500/70 dark:border-cyan-500/60 ring-1 ring-cyan-500/30 shadow-sm"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 shadow-xs"
            )}
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-cyan-400 flex items-center justify-center shrink-0 border border-slate-200/70 dark:border-slate-700">
              <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider leading-tight">
                Total Logs
              </p>
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
                {summary.total}
              </h3>
            </div>
          </button>

          {/* Active Warranties */}
          <button
            type="button"
            aria-pressed={statusFilter === 'ACTIVE'}
            onClick={() => {
              setStatusFilter((prev) => (prev === 'ACTIVE' ? 'ALL' : 'ACTIVE'));
              setCurrentPage(1);
            }}
            className={cn(
              "text-left rounded-2xl border p-3.5 sm:p-4 flex items-center gap-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 min-w-0",
              statusFilter === 'ACTIVE'
                ? "bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-500 dark:border-emerald-500/70 ring-1 ring-emerald-500/30 shadow-sm"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-emerald-300 dark:hover:border-emerald-800 shadow-xs"
            )}
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 border border-emerald-500/25">
              <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider leading-tight">
                Active Cover
              </p>
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
                {summary.active}
              </h3>
            </div>
          </button>

          {/* 2-Year Extended Warranties */}
          <button
            type="button"
            aria-pressed={periodFilter === '2_YEARS'}
            onClick={() => {
              setPeriodFilter((prev) => (prev === '2_YEARS' ? 'ALL' : '2_YEARS'));
              setCurrentPage(1);
            }}
            className={cn(
              "text-left rounded-2xl border p-3.5 sm:p-4 flex items-center gap-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 min-w-0",
              periodFilter === '2_YEARS'
                ? "bg-cyan-50/70 dark:bg-cyan-950/35 border-cyan-500 dark:border-cyan-500/70 ring-1 ring-cyan-500/30 shadow-sm"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-cyan-300 dark:hover:border-cyan-800 shadow-xs"
            )}
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-cyan-500/15 dark:bg-cyan-500/20 text-cyan-600 dark:text-cyan-400 flex items-center justify-center shrink-0 border border-cyan-500/25">
              <ShieldCheck className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-cyan-700 dark:text-cyan-400 uppercase tracking-wider leading-tight">
                2-Year Plans
              </p>
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
                {twoYearPlanCount}
              </h3>
            </div>
          </button>

          {/* Expiring Soon (<30 Days) */}
          <button
            type="button"
            aria-pressed={statusFilter === 'EXPIRING_SOON'}
            onClick={() => {
              setStatusFilter((prev) => (prev === 'EXPIRING_SOON' ? 'ALL' : 'EXPIRING_SOON'));
              setCurrentPage(1);
            }}
            className={cn(
              "text-left rounded-2xl border p-3.5 sm:p-4 flex items-center gap-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 min-w-0",
              statusFilter === 'EXPIRING_SOON'
                ? "bg-amber-50/80 dark:bg-amber-950/35 border-amber-500 dark:border-amber-500/70 ring-1 ring-amber-500/30 shadow-sm"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-amber-300 dark:hover:border-amber-800 shadow-xs"
            )}
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-500/15 dark:bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 border border-amber-500/25">
              <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider leading-tight">
                Expiring &lt;30d
              </p>
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
                {summary.expiringSoon}
              </h3>
            </div>
          </button>

          {/* Expired */}
          <button
            type="button"
            aria-pressed={statusFilter === 'EXPIRED'}
            onClick={() => {
              setStatusFilter((prev) => (prev === 'EXPIRED' ? 'ALL' : 'EXPIRED'));
              setCurrentPage(1);
            }}
            className={cn(
              "text-left rounded-2xl border p-3.5 sm:p-4 flex items-center gap-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 min-w-0",
              statusFilter === 'EXPIRED'
                ? "bg-rose-50/80 dark:bg-rose-950/35 border-rose-500 dark:border-rose-500/70 ring-1 ring-rose-500/30 shadow-sm"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-rose-300 dark:hover:border-rose-800 shadow-xs"
            )}
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-rose-500/15 dark:bg-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 border border-rose-500/25">
              <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-rose-700 dark:text-rose-400 uppercase tracking-wider leading-tight">
                Expired
              </p>
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
                {summary.expired}
              </h3>
            </div>
          </button>

          {/* Claims Processed */}
          <button
            type="button"
            aria-pressed={statusFilter === 'CLAIMED'}
            onClick={() => {
              setStatusFilter((prev) => (prev === 'CLAIMED' ? 'ALL' : 'CLAIMED'));
              setCurrentPage(1);
            }}
            className={cn(
              "text-left rounded-2xl border p-3.5 sm:p-4 flex items-center gap-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 min-w-0",
              statusFilter === 'CLAIMED'
                ? "bg-purple-50/80 dark:bg-purple-950/35 border-purple-500 dark:border-purple-500/70 ring-1 ring-purple-500/30 shadow-sm"
                : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 hover:border-purple-300 dark:hover:border-purple-800 shadow-xs"
            )}
          >
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-purple-500/15 dark:bg-purple-500/20 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0 border border-purple-500/25">
              <History className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-purple-700 dark:text-purple-400 uppercase tracking-wider leading-tight">
                Claims Filed
              </p>
              <h3 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white tabular-nums mt-0.5">
                {summary.claims}
              </h3>
            </div>
          </button>
        </div>
      )}

      {/* Filters, Date Range, and Search Bar */}
      <Card className="rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
        <CardContent className="p-3.5 sm:p-5 space-y-3.5 sm:space-y-4">
          {/* Quick Date Filter Buttons */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-slate-500 dark:text-slate-400 mr-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" />
                Date Range:
              </span>
              <Button
                type="button"
                size="sm"
                variant={dateFilter === 'ALL' ? 'default' : 'outline'}
                onClick={() => {
                  setDateFilter('ALL');
                  setStartDate('');
                  setEndDate('');
                  setCurrentPage(1);
                }}
                className={cn(
                  "min-h-[36px] sm:min-h-0 sm:h-8 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  dateFilter === 'ALL'
                    ? "bg-slate-900 dark:bg-cyan-500 text-white dark:text-slate-950 shadow-xs"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                All Time
              </Button>
              <Button
                type="button"
                size="sm"
                variant={dateFilter === 'TODAY' ? 'default' : 'outline'}
                onClick={() => {
                  setDateFilter('TODAY');
                  setCurrentPage(1);
                }}
                className={cn(
                  "min-h-[36px] sm:min-h-0 sm:h-8 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  dateFilter === 'TODAY'
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                Today
              </Button>
              <Button
                type="button"
                size="sm"
                variant={dateFilter === 'YESTERDAY' ? 'default' : 'outline'}
                onClick={() => {
                  setDateFilter('YESTERDAY');
                  setCurrentPage(1);
                }}
                className={cn(
                  "min-h-[36px] sm:min-h-0 sm:h-8 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  dateFilter === 'YESTERDAY'
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                Yesterday
              </Button>
              <Button
                type="button"
                size="sm"
                variant={dateFilter === 'CUSTOM' ? 'default' : 'outline'}
                onClick={() => {
                  setDateFilter('CUSTOM');
                  setCurrentPage(1);
                }}
                className={cn(
                  "min-h-[36px] sm:min-h-0 sm:h-8 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer",
                  dateFilter === 'CUSTOM'
                    ? "bg-indigo-600 text-white shadow-xs"
                    : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white"
                )}
              >
                Custom Range
              </Button>
            </div>

            {/* Custom Date Pickers (Shown when CUSTOM is selected) */}
            {dateFilter === 'CUSTOM' && (
              <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
                <div className="flex items-center gap-1.5 flex-1 min-[420px]:flex-none">
                  <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0">From:</Label>
                  <Input
                    type="date"
                    value={startDate}
                    onChange={(e) => {
                      setStartDate(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="h-9 sm:h-8 text-xs w-full min-[420px]:w-36 rounded-lg border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                <div className="flex items-center gap-1.5 flex-1 min-[420px]:flex-none">
                  <Label className="text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0">To:</Label>
                  <Input
                    type="date"
                    value={endDate}
                    onChange={(e) => {
                      setEndDate(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="h-9 sm:h-8 text-xs w-full min-[420px]:w-36 rounded-lg border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 dark:text-slate-100"
                  />
                </div>
                {(startDate || endDate) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setStartDate('');
                      setEndDate('');
                      setCurrentPage(1);
                    }}
                    className="h-8 px-2 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    Reset Dates
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Search Box */}
            <form onSubmit={handleSearchSubmit} className="flex-1 lg:max-w-xl relative min-w-0">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 dark:text-slate-500 pointer-events-none" />
              <Input
                aria-label="Search battery warranties"
                placeholder="Search phone, customer, repair # (e.g. MTS-2026-0001)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 pr-24 h-11 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/70 focus:bg-white dark:focus:bg-slate-900 text-xs sm:text-sm font-medium text-slate-900 dark:text-white"
              />
              <Button
                type="submit"
                size="sm"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 px-3 rounded-lg bg-slate-900 dark:bg-cyan-500 hover:bg-slate-800 dark:hover:bg-cyan-400 text-white dark:text-slate-950 font-bold text-xs cursor-pointer"
              >
                Search
              </Button>
            </form>

            {/* Filter Dropdowns */}
            <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:flex sm:items-center sm:flex-wrap gap-2.5 w-full lg:w-auto shrink-0">
              {/* Period Filter */}
              <div className="flex items-center gap-1.5 min-w-0">
                <Label className="text-xs font-bold text-slate-500 dark:text-slate-400 shrink-0">Duration:</Label>
                <Select
                  value={periodFilter}
                  onValueChange={(value) => {
                    setPeriodFilter(value);
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger
                    aria-label="Filter by warranty duration"
                    className="min-h-[44px] sm:min-h-0 sm:h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold w-full sm:w-36 text-slate-800 dark:text-slate-100"
                  >
                    <SelectValue placeholder="All Periods" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="ALL">All Durations</SelectItem>
                    <SelectItem value="6_MONTHS">6 Months Plan</SelectItem>
                    <SelectItem value="1_YEAR">1 Year Plan</SelectItem>
                    <SelectItem value="2_YEARS">2 Years Plan</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Status Filter */}
              <div className="flex items-center gap-1.5 min-w-0">
                <Label className="text-xs font-bold text-slate-500 dark:text-slate-400 shrink-0">Status:</Label>
                <Select
                  value={statusFilter}
                  onValueChange={(value) => {
                    setStatusFilter(value);
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger
                    aria-label="Filter by warranty status"
                    className="min-h-[44px] sm:min-h-0 sm:h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold w-full sm:w-36 text-slate-800 dark:text-slate-100"
                  >
                    <SelectValue placeholder="All Status" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="ALL">All Status</SelectItem>
                    <SelectItem value="ACTIVE">Active Only</SelectItem>
                    <SelectItem value="EXPIRING_SOON">Expiring Soon</SelectItem>
                    <SelectItem value="EXPIRED">Expired Only</SelectItem>
                    <SelectItem value="CLAIMED">Claimed</SelectItem>
                    <SelectItem value="REPLACED">Replaced</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Clear Filter Button */}
              {(searchQuery || appliedSearch || statusFilter !== 'ALL' || periodFilter !== 'ALL' || dateFilter !== 'ALL') && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchQuery('');
                    setAppliedSearch('');
                    setStatusFilter('ALL');
                    setPeriodFilter('ALL');
                    setDateFilter('ALL');
                    setStartDate('');
                    setEndDate('');
                    setCurrentPage(1);
                  }}
                  className="min-h-[40px] sm:min-h-0 sm:h-10 px-3 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs font-semibold cursor-pointer min-[420px]:col-span-2 sm:col-span-1"
                >
                  <X className="w-3.5 h-3.5 mr-1" />
                  Clear
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Super Admin Multi-Selection Banner */}
      {isSuperAdmin && selectedWarrantyIds.length > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-200 dark:border-rose-800/80 p-4 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-md"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center font-black text-sm shrink-0 shadow-sm">
              {selectedWarrantyIds.length}
            </div>
            <div>
              <p className="text-sm font-black text-rose-950 dark:text-rose-100 flex items-center gap-2 flex-wrap">
                <span>{selectedWarrantyIds.length} Warranty Record{selectedWarrantyIds.length > 1 ? 's' : ''} Selected</span>
                <Badge className="bg-rose-200 dark:bg-rose-900 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-700 text-[10px] font-bold">
                  2FA REQUIRED
                </Badge>
              </p>
              <p className="text-xs text-rose-700 dark:text-rose-300 font-semibold">
                Permanent deletion will atomically purge all associated warranty and claim records.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setSelectedWarrantyIds([])}
              className="rounded-xl border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-xs font-bold cursor-pointer"
            >
              Deselect All
            </Button>
            <Button
              size="sm"
              onClick={() => handleOpenDeleteModal()}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs gap-1.5 shadow-sm cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              Permanently Delete Selected ({selectedWarrantyIds.length})
            </Button>
          </div>
        </motion.div>
      )}

      {/* Main Table / Cards of Warranties */}
      <Card ref={recordsCardRef} className="rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900 overflow-hidden scroll-mt-4">
        <CardHeader className="bg-slate-900 dark:bg-slate-950 text-white px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-800">
          <div className="min-w-0">
            <CardTitle className="text-base font-extrabold tracking-tight text-white flex items-center gap-2 flex-wrap">
              <span>Registered Battery Warranties</span>
              <Badge variant="outline" className="border-slate-600 text-slate-300 text-xs font-semibold">
                {totalRecords} Records
              </Badge>
              {isSuperAdmin && (
                <Badge className="bg-rose-600/30 text-rose-300 border-rose-500/40 text-[10px] font-bold">
                  SUPER ADMIN CONTROLS ACTIVE
                </Badge>
              )}
            </CardTitle>
            <CardDescription className="text-slate-400 text-xs mt-0.5">
              Official warranty logs with automatic expiration tracking and claim histories
            </CardDescription>
          </div>
          {loading && warranties.length > 0 && (
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 shrink-0" role="status" aria-live="polite">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading page...</span>
            </div>
          )}
        </CardHeader>

        <CardContent className="p-0">
          {loading && warranties.length === 0 ? (
            <BatteryWarrantyRecordsSkeleton isSuperAdmin={isSuperAdmin} />
          ) : fetchError && warranties.length === 0 ? (
            <div className="p-10 sm:p-14 flex flex-col items-center justify-center text-center gap-3" role="alert">
              <div className="w-14 h-14 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/80 flex items-center justify-center text-rose-600 dark:text-rose-400">
                <AlertTriangle className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">Unable to Load Battery Warranties</h3>
              <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md">
                {fetchError}
              </p>
              <Button
                type="button"
                onClick={() => fetchWarranties(false, currentPage)}
                size="sm"
                className="mt-1 rounded-xl bg-slate-900 dark:bg-cyan-500 hover:bg-slate-800 dark:hover:bg-cyan-400 text-white dark:text-slate-950 text-xs font-bold gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Retry
              </Button>
            </div>
          ) : warranties.length === 0 ? (
            <div className="p-12 sm:p-16 flex flex-col items-center justify-center text-center gap-3">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-slate-400 dark:text-slate-500">
                <BatteryCharging className="w-7 h-7" />
              </div>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">No Battery Warranties Found</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm">
                {searchQuery || appliedSearch || statusFilter !== 'ALL' || periodFilter !== 'ALL' || dateFilter !== 'ALL'
                  ? 'No warranty matches your filter criteria. Try adjusting your search query or filter selection.'
                  : 'No battery replacement warranties registered yet. When a new repair includes battery warranty, it will appear here automatically.'}
              </p>
              <Button
                onClick={() => navigate('/dashboard/repairs/new')}
                size="sm"
                className="mt-2 rounded-xl bg-slate-900 dark:bg-cyan-500 hover:bg-slate-800 dark:hover:bg-cyan-400 text-white dark:text-slate-950 text-xs font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                Intake New Repair with Warranty
              </Button>
            </div>
          ) : (
            <div aria-busy={loading} className={cn("transition-opacity duration-150", loading && "opacity-60 pointer-events-none")}>
              {fetchError && (
                <div
                  role="alert"
                  className="mx-3 sm:mx-4 mt-3 sm:mt-4 p-3 rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                >
                  <div className="flex items-center gap-2 text-rose-800 dark:text-rose-200 font-semibold">
                    <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>{fetchError}</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => fetchWarranties(false, currentPage)}
                    className="h-8 px-3 rounded-lg border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/50 font-bold text-xs gap-1.5 self-start sm:self-auto cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Retry
                  </Button>
                </div>
              )}
              {/* Mobile & Portrait Tablet Card Layout (< lg): 1 col phone, 2 col tablet */}
              <div className="lg:hidden p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3 bg-slate-50/50 dark:bg-slate-950/30">
                {isSuperAdmin && (
                  <div className="md:col-span-2 flex items-center justify-between px-1 pb-1">
                    <button
                      type="button"
                      onClick={handleSelectAllFiltered}
                      className="inline-flex items-center gap-2 min-h-[36px] text-xs font-bold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      {selectedWarrantyIds.length === warranties.length && warranties.length > 0 ? (
                        <CheckSquare className="w-4 h-4 text-rose-600" />
                      ) : (
                        <Square className="w-4 h-4" />
                      )}
                      <span>
                        {selectedWarrantyIds.length === warranties.length ? 'Deselect All' : 'Select All Shown'} ({warranties.length})
                      </span>
                    </button>
                  </div>
                )}

                {warranties.map((item) => {
                  const exp = new Date(item.expiryDate);
                  const isExp = exp < new Date() || item.status === 'EXPIRED';
                  const daysRemaining = Math.ceil((exp.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
                  const isSelected = selectedWarrantyIds.includes(item.id);
                  const claimTotal = item.claimCount || (item.claims ? item.claims.length : 0);

                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "rounded-2xl border p-3.5 sm:p-4 flex flex-col justify-between gap-3 transition-colors min-w-0",
                        isSelected
                          ? "bg-rose-50/70 dark:bg-rose-950/30 border-rose-300 dark:border-rose-800"
                          : "bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 shadow-2xs"
                      )}
                    >
                      <div className="space-y-3 min-w-0">
                        {/* Top Header: ID, Job #, Status */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            {isSuperAdmin && (
                              <button
                                type="button"
                                onClick={() => handleToggleSelectWarranty(item.id)}
                                className="mt-0.5 text-slate-400 hover:text-rose-600 cursor-pointer shrink-0 p-1 -m-1"
                                aria-label={`Select warranty ${item.warrantyNumber}`}
                              >
                                {isSelected ? (
                                  <CheckSquare className="w-4 h-4 text-rose-600" />
                                ) : (
                                  <Square className="w-4 h-4" />
                                )}
                              </button>
                            )}
                            <div className="min-w-0">
                              <span className="font-extrabold text-slate-900 dark:text-white font-mono text-xs flex items-center gap-1.5 flex-wrap break-all">
                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span>{item.warrantyNumber}</span>
                              </span>
                              {item.repairId ? (
                                <button
                                  type="button"
                                  onClick={() => navigate(`/dashboard/repairs/${item.repairId}`)}
                                  className="text-[11px] text-blue-600 dark:text-cyan-400 hover:underline font-semibold mt-0.5 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  Job #{item.repairNumber}
                                  <ExternalLink className="w-2.5 h-2.5" />
                                </button>
                              ) : (
                                <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                  <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">
                                    Job #{item.repairNumber || 'N/A'}
                                  </span>
                                  <Badge
                                    variant="outline"
                                    className="text-[9px] px-1.5 py-0 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                                  >
                                    Retained
                                  </Badge>
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="shrink-0">{getWarrantyStatusBadge(item)}</div>
                        </div>

                        {/* Middle Info Grid: Customer & Device */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 text-xs">
                          <div className="space-y-1 min-w-0">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                              Customer
                            </span>
                            <p className="font-bold text-slate-900 dark:text-white break-words">{item.customerName}</p>
                            <a
                              href={`tel:${item.customerPhone}`}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-100/80 dark:bg-slate-800/80 text-[11px] text-slate-700 dark:text-slate-200 font-mono hover:text-cyan-600 dark:hover:text-cyan-400 hover:underline break-all min-h-[28px]"
                            >
                              <Phone className="w-3 h-3 text-slate-400 shrink-0" />
                              <span>{item.customerPhone}</span>
                            </a>
                            {item.customerAddress && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words leading-snug">
                                {item.customerAddress}
                              </p>
                            )}
                          </div>

                          <div className="space-y-0.5 min-w-0">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 block">
                              Device &amp; Battery
                            </span>
                            <p className="font-bold text-slate-800 dark:text-slate-100 break-words">
                              {formatDeviceName(item.deviceBrand, item.deviceModel).fullName}
                            </p>
                            {item.batteryType && (
                              <p className="text-[11px] text-slate-600 dark:text-slate-300 font-medium break-words">
                                {item.batteryType}
                              </p>
                            )}
                            {item.deviceImei && (
                              <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 break-all">
                                IMEI: {item.deviceImei}
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Dates & Claims Summary */}
                        <div className="space-y-2 bg-slate-50/80 dark:bg-slate-800/50 rounded-xl p-2.5 border border-slate-100 dark:border-slate-800">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px] font-bold px-2 py-0",
                                getPeriodLabel(item) === '2 Years'
                                  ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                                  : getPeriodLabel(item) === '1 Year'
                                  ? "bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800"
                                  : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                              )}
                            >
                              {getPeriodLabel(item, true)}
                            </Badge>
                            <button
                              type="button"
                              onClick={() => handleOpenHistoryModal(item)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-[11px] font-bold transition-colors cursor-pointer"
                            >
                              <History className="w-3 h-3 text-slate-500 dark:text-slate-400" />
                              <span>{claimTotal} Claim(s)</span>
                            </button>
                          </div>
                          <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-slate-600 dark:text-slate-300">
                            <span>
                              Reg: <strong className="text-slate-800 dark:text-slate-100">{item.registrationDate ? format(new Date(item.registrationDate), 'dd MMM yyyy') : '—'}</strong>
                            </span>
                            <span>
                              Exp: <strong className="text-slate-900 dark:text-white">{format(exp, 'dd MMM yyyy')}</strong>
                            </span>
                          </div>
                          <div
                            className={cn(
                              "text-[11px] font-bold",
                              isExp
                                ? "text-rose-600 dark:text-rose-400"
                                : daysRemaining <= 30
                                ? "text-amber-600 dark:text-amber-400"
                                : "text-slate-500 dark:text-slate-400"
                            )}
                          >
                            {isExp ? 'Expired' : `${daysRemaining} day(s) remaining`}
                          </div>
                        </div>
                      </div>

                      {/* Card Footer Touch Actions (44px min height) */}
                      <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenCertificate(item)}
                          className="flex-1 h-11 px-3 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold cursor-pointer"
                        >
                          <FileText className="w-4 h-4 mr-1.5 text-slate-600 dark:text-slate-300 shrink-0" />
                          <span>Certificate</span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenClaimModal(item)}
                          className="flex-1 h-11 px-3 rounded-xl border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 text-xs font-bold cursor-pointer"
                        >
                          <Wrench className="w-4 h-4 mr-1.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                          <span>Claim</span>
                        </Button>
                        <DropdownMenu>
                          <Tooltip content="More Warranty Actions" side="top">
                            <DropdownMenuTrigger
                              render={
                                <Button
                                  variant="outline"
                                  size="icon"
                                  className="h-11 w-11 shrink-0 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                                  aria-label={`More actions for warranty ${item.warrantyNumber}`}
                                />
                              }
                            >
                              <MoreVertical className="w-4 h-4" />
                            </DropdownMenuTrigger>
                          </Tooltip>
                          {renderWarrantySecondaryMenuContent(item)}
                        </DropdownMenu>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Laptop & Desktop Fixed 8-Column Table Layout (>= lg) */}
              <div className="hidden lg:block mts-table-scroll">
                <table
                  className={cn(
                    "w-full lg:table-fixed text-left border-collapse",
                    isCollapsed ? "lg:min-w-0" : "lg:min-w-[840px] xl:min-w-0"
                  )}
                >
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/70 text-[10.5px] xl:text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      {isSuperAdmin && (
                        <th className="py-3 pl-2 xl:pl-2.5 pr-1 w-7 xl:w-8">
                          <Tooltip content={selectedWarrantyIds.length === warranties.length ? 'Deselect All' : 'Select All'} side="top">
                            <button
                              type="button"
                              onClick={handleSelectAllFiltered}
                              className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer flex items-center"
                              aria-label={selectedWarrantyIds.length === warranties.length ? 'Deselect all warranties' : 'Select all warranties'}
                            >
                              {selectedWarrantyIds.length === warranties.length && warranties.length > 0 ? (
                                <CheckSquare className="w-4 h-4 text-rose-600 shrink-0" />
                              ) : (
                                <Square className="w-4 h-4 shrink-0" />
                              )}
                            </button>
                          </Tooltip>
                        </th>
                      )}
                      <th className={cn("py-3 px-2 xl:px-2.5 w-[132px] xl:w-[140px] 2xl:w-[152px]", !isSuperAdmin && "lg:pl-3.5 xl:pl-4")}>Warranty ID &amp; Job #</th>
                      <th className="py-3 px-2 xl:px-2.5">Customer</th>
                      <th className="py-3 px-2 xl:px-2.5">Device &amp; Battery</th>
                      <th className="py-3 px-2 xl:px-2.5">Dates &amp; Duration</th>
                      <th className="py-3 px-1.5 xl:px-2 w-[96px] xl:w-[100px] 2xl:w-[108px]">Status</th>
                      <th className="py-3 px-1.5 xl:px-2 w-[108px] xl:w-[122px] 2xl:w-[126px] whitespace-nowrap">Claims</th>
                      <th className="py-3 pl-1.5 pr-2.5 xl:pl-2 xl:pr-3.5 2xl:pr-4 w-[208px] xl:w-[246px] 2xl:w-[324px] text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300">
                    {warranties.map((item) => {
                      const exp = new Date(item.expiryDate);
                      const isExp = exp < new Date() || item.status === 'EXPIRED';
                      const daysRemaining = Math.ceil((exp.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
                      const isSelected = selectedWarrantyIds.includes(item.id);
                      const deviceTitle = formatDeviceName(item.deviceBrand, item.deviceModel).fullName;

                      return (
                        <tr
                          key={item.id}
                          className={cn(
                            "transition-colors group align-top",
                            isSelected
                              ? "bg-rose-50/70 dark:bg-rose-950/30"
                              : "hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                          )}
                        >
                          {isSuperAdmin && (
                            <td className="py-3.5 pl-2 xl:pl-2.5 pr-1">
                              <button
                                type="button"
                                onClick={() => handleToggleSelectWarranty(item.id)}
                                className="text-slate-400 hover:text-rose-600 cursor-pointer flex items-center"
                                aria-label={`Select warranty ${item.warrantyNumber}`}
                              >
                                {isSelected ? (
                                  <CheckSquare className="w-4 h-4 text-rose-600 shrink-0" />
                                ) : (
                                  <Square className="w-4 h-4 shrink-0" />
                                )}
                              </button>
                            </td>
                          )}

                          {/* 1. Warranty Number & Repair Number */}
                          <td className={cn("py-3.5 px-2 xl:px-2.5 min-w-0", !isSuperAdmin && "lg:pl-3.5 xl:pl-4")}>
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <Tooltip content={item.warrantyNumber} side="top">
                                <span className="font-extrabold text-slate-900 dark:text-white font-mono text-[11px] xl:text-xs flex items-start gap-1 min-w-0">
                                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                  <span className="break-all leading-tight min-w-0">{item.warrantyNumber}</span>
                                </span>
                              </Tooltip>
                              {item.repairId ? (
                                <Tooltip content={`Job #${item.repairNumber}`} side="top">
                                  <button
                                    type="button"
                                    onClick={() => navigate(`/dashboard/repairs/${item.repairId}`)}
                                    className="text-[11px] text-blue-600 dark:text-cyan-400 hover:text-blue-800 dark:hover:text-cyan-300 font-semibold text-left hover:underline cursor-pointer inline-flex items-start gap-1 min-w-0 max-w-full"
                                  >
                                    <span className="break-words leading-tight min-w-0">Job #{item.repairNumber}</span>
                                    <ExternalLink className="w-2.5 h-2.5 shrink-0 mt-0.5" />
                                  </button>
                                </Tooltip>
                              ) : (
                                <div className="flex items-center gap-1 flex-wrap min-w-0">
                                  <Tooltip content={`Job #${item.repairNumber || 'N/A'}`} side="top">
                                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold break-words leading-tight">
                                      Job #{item.repairNumber || 'N/A'}
                                    </span>
                                  </Tooltip>
                                  <Badge
                                    variant="outline"
                                    className="text-[9px] px-1 py-0 bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300 border-blue-200 dark:border-blue-800 shrink-0"
                                  >
                                    Retained
                                  </Badge>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* 2. Customer */}
                          <td className="py-3.5 px-2 xl:px-2.5 min-w-0">
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <Tooltip content={item.customerName} side="top" maxWidth={240}>
                                <span className="font-bold text-slate-900 dark:text-white text-xs break-words leading-tight">
                                  {item.customerName}
                                </span>
                              </Tooltip>
                              <div className="flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 font-mono min-w-0">
                                <Phone className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                                <Tooltip content={item.customerPhone} side="top">
                                  <a
                                    href={`tel:${item.customerPhone}`}
                                    className="hover:text-cyan-600 dark:hover:text-cyan-400 hover:underline break-all leading-tight min-w-0"
                                  >
                                    {item.customerPhone}
                                  </a>
                                </Tooltip>
                              </div>
                              {item.customerAddress && (
                                <Tooltip content={item.customerAddress} side="top" maxWidth={260}>
                                  <span className="text-[10px] text-slate-500 dark:text-slate-400 break-words leading-tight">
                                    {item.customerAddress}
                                  </span>
                                </Tooltip>
                              )}
                            </div>
                          </td>

                          {/* 3. Device & Battery */}
                          <td className="py-3.5 px-2 xl:px-2.5 min-w-0">
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <Tooltip content={deviceTitle} side="top" maxWidth={240}>
                                <span className="font-bold text-slate-800 dark:text-slate-100 text-xs break-words leading-tight">
                                  {deviceTitle}
                                </span>
                              </Tooltip>
                              {item.batteryType && (
                                <Tooltip content={item.batteryType} side="top" maxWidth={240}>
                                  <span className="text-[10.5px] text-slate-500 dark:text-slate-400 font-medium break-words leading-tight">
                                    {item.batteryType}
                                  </span>
                                </Tooltip>
                              )}
                              {item.deviceImei && (
                                <Tooltip content={`IMEI: ${item.deviceImei}`} side="top">
                                  <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 break-all leading-tight">
                                    IMEI: {item.deviceImei}
                                  </span>
                                </Tooltip>
                              )}
                            </div>
                          </td>

                          {/* 4. Dates & Duration (Natural wrap so column fits 1024px–1440px without overflow) */}
                          <td className="py-3.5 px-2 xl:px-2.5 min-w-0">
                            <div className="flex flex-col gap-1 min-w-0">
                              <div className="flex items-center gap-1 flex-wrap">
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "text-[10px] font-bold px-1.5 py-0 shrink-0",
                                    getPeriodLabel(item) === '2 Years'
                                      ? "bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800"
                                      : getPeriodLabel(item) === '1 Year'
                                      ? "bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800"
                                      : "bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                                  )}
                                >
                                  {getPeriodLabel(item)}
                                </Badge>
                                <span className="text-[11px] text-slate-700 dark:text-slate-200 font-semibold leading-tight break-words">
                                  Exp: {format(exp, 'dd MMM yyyy')}
                                </span>
                              </div>
                              <div className="flex flex-col text-[10px] leading-tight gap-0.5">
                                <span className="text-slate-500 dark:text-slate-400">
                                  Reg: {item.registrationDate ? format(new Date(item.registrationDate), 'dd MMM yyyy') : '—'}
                                </span>
                                <span
                                  className={cn(
                                    "font-semibold",
                                    isExp
                                      ? "text-rose-600 dark:text-rose-400"
                                      : daysRemaining <= 30
                                      ? "text-amber-600 dark:text-amber-400"
                                      : "text-slate-500 dark:text-slate-400"
                                  )}
                                >
                                  {isExp ? 'Expired' : `${daysRemaining} day(s) left`}
                                </span>
                              </div>
                            </div>
                          </td>

                          {/* 5. Status Badge */}
                          <td className="py-3.5 px-1.5 xl:px-2">{getWarrantyStatusBadge(item, true)}</td>

                          {/* 6. Claims */}
                          <td className="py-3.5 px-1.5 xl:px-2 whitespace-nowrap">
                            <Tooltip content="View Warranty Claim History" side="top">
                              <button
                                type="button"
                                onClick={() => handleOpenHistoryModal(item)}
                                className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 min-w-[85px] px-2 xl:px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium transition-colors cursor-pointer"
                              >
                                <History className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                                <span>{item.claimCount || (item.claims ? item.claims.length : 0)} Claim(s)</span>
                              </button>
                            </Tooltip>
                          </td>

                          {/* 7. Compact Responsive Action Controls */}
                          <td className="py-3.5 pl-1.5 pr-2.5 xl:pl-2 xl:pr-3.5 2xl:pr-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-2">
                              <div className="flex items-center gap-2 shrink-0">
                                {/* Certificate / View */}
                                <Tooltip content="View & Download PDF Certificate" side="top">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleOpenCertificate(item)}
                                    className="h-8 px-2.5 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
                                  >
                                    <FileText className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0" />
                                    <span className="xl:hidden">Cert</span>
                                    <span className="hidden xl:inline">Certificate</span>
                                  </Button>
                                </Tooltip>

                                {/* Process Claim Button */}
                                <Tooltip content="Process Warranty Claim" side="top">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleOpenClaimModal(item)}
                                    className="h-8 px-2.5 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 text-emerald-800 dark:text-emerald-300 cursor-pointer"
                                  >
                                    <Wrench className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                                    <span>Claim</span>
                                  </Button>
                                </Tooltip>
                              </div>

                              {/* Secondary Actions Dropdown (lg–xl viewports to prevent action bloat) */}
                              <div className="2xl:hidden flex items-center shrink-0">
                                <DropdownMenu>
                                  <Tooltip content="More Actions (WhatsApp, Repair, Delete)" side="top">
                                    <DropdownMenuTrigger
                                      render={
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          className="h-8 w-8 inline-flex items-center justify-center shrink-0 rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer focus-visible:ring-2 focus-visible:ring-cyan-500"
                                          aria-label={`More actions for warranty ${item.warrantyNumber}`}
                                        />
                                      }
                                    >
                                      <MoreVertical className="w-4 h-4 shrink-0" />
                                    </DropdownMenuTrigger>
                                  </Tooltip>
                                  {renderWarrantySecondaryMenuContent(item)}
                                </DropdownMenu>
                              </div>

                              {/* Wide-Screen Inline Secondary Actions (2xl / 1536px+) */}
                              <div className="hidden 2xl:flex items-center gap-1 shrink-0">
                                <Tooltip content="Share on WhatsApp" side="top">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleShareWhatsApp(item)}
                                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg hover:bg-emerald-50 dark:hover:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 cursor-pointer shrink-0"
                                    aria-label={`Share warranty ${item.warrantyNumber} on WhatsApp`}
                                  >
                                    <MessageCircle className="w-4 h-4 shrink-0" />
                                  </Button>
                                </Tooltip>

                                <Tooltip content="Create New Repair with this Customer" side="top">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleCreateNewRepairFromWarranty(item)}
                                    className="h-8 w-8 inline-flex items-center justify-center rounded-lg hover:bg-blue-50 dark:hover:bg-blue-950/50 text-blue-600 dark:text-cyan-400 cursor-pointer shrink-0"
                                    aria-label={`Create repair for ${item.customerName}`}
                                  >
                                    <Plus className="w-4 h-4 shrink-0" />
                                  </Button>
                                </Tooltip>

                                {isSuperAdmin && (
                                  <Tooltip content="Permanently Delete Warranty (2FA Required)" side="top">
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      onClick={() => handleOpenDeleteModal(item)}
                                      className="h-8 w-8 inline-flex items-center justify-center rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 text-rose-600 dark:text-rose-400 cursor-pointer shrink-0"
                                      aria-label={`Delete warranty ${item.warrantyNumber}`}
                                    >
                                      <Trash2 className="w-4 h-4 shrink-0" />
                                    </Button>
                                  </Tooltip>
                                )}
                              </div>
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
        </CardContent>
      </Card>

      {/* Responsive 35-record Pagination Control */}
      {totalRecords > 0 && (
        <Pagination
          currentPage={currentPage}
          totalItems={totalRecords}
          pageSize={BATTERY_WARRANTIES_PER_PAGE}
          onPageChange={handlePageChange}
          disabled={loading || refreshing}
          itemLabel="warranty"
          itemsLabel="warranties"
          hideNavigationOnSinglePage
          className="mt-4"
        />
      )}

      {/* ==================================================== */}
      {/* 1. CERTIFICATE PREVIEW & ACTIONS DIALOG */}
      {/* ==================================================== */}
      <Dialog open={isCertificateModalOpen} onOpenChange={setIsCertificateModalOpen}>
        <DialogContent className="max-w-2xl rounded-3xl p-5 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <DialogHeader className="pr-8 sm:pr-10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-slate-800 border border-slate-800 dark:border-cyan-500/30 text-white flex items-center justify-center shadow-md shrink-0">
                <FileText className="w-5 h-5 text-cyan-400" />
              </div>
              <div>
                <DialogTitle className="text-lg font-black text-slate-900 dark:text-white">
                  Battery Warranty Certificate
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                  Official customer-facing document (Prices &amp; costs are excluded).
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {selectedWarranty && (
            <div className="space-y-5 py-2">
              {/* Certificate Preview Card */}
              <div className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-800/50 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap border-b border-slate-200 dark:border-slate-700 pb-3">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">Certificate ID</span>
                    <h3 className="text-base font-black text-slate-900 dark:text-white font-mono break-all">{selectedWarranty.warrantyNumber}</h3>
                  </div>
                  {getWarrantyStatusBadge(selectedWarranty)}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div className="min-w-0">
                    <span className="text-slate-400 dark:text-slate-500 text-[11px] block">Customer Name</span>
                    <span className="font-bold text-slate-900 dark:text-white break-words">{selectedWarranty.customerName}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-slate-400 dark:text-slate-500 text-[11px] block">Phone Number</span>
                    <span className="font-bold text-slate-900 dark:text-white font-mono break-all">{selectedWarranty.customerPhone}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-slate-400 dark:text-slate-500 text-[11px] block">Repair Job #</span>
                    <span className="font-bold text-blue-600 dark:text-cyan-400 font-mono">#{selectedWarranty.repairNumber || 'N/A'}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-slate-400 dark:text-slate-500 text-[11px] block">Device / Model</span>
                    <span className="font-bold text-slate-900 dark:text-white break-words">{formatDeviceName(selectedWarranty.deviceBrand, selectedWarranty.deviceModel).fullName}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-slate-400 dark:text-slate-500 text-[11px] block">Registration Date</span>
                    <span className="font-semibold text-slate-800 dark:text-slate-200">{format(new Date(selectedWarranty.registrationDate), 'dd MMM yyyy')}</span>
                  </div>
                  <div className="min-w-0">
                    <span className="text-slate-400 dark:text-slate-500 text-[11px] block">Warranty Expiry Date</span>
                    <span className="font-extrabold text-rose-600 dark:text-rose-400">{format(new Date(selectedWarranty.expiryDate), 'dd MMM yyyy')}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300">
                  <span className="font-bold text-slate-700 dark:text-slate-200">Specification: </span>
                  {selectedWarranty.batteryType || 'Original Replacement Battery'} ({getPeriodLabel(selectedWarranty, true)})
                </div>
              </div>

              {/* Email Send Input */}
              <div className="space-y-2">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1">
                  <Mail className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                  <span>Send Certificate to Customer Email</span>
                </Label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <Input
                    placeholder="e.g. customer@gmail.com"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    className="h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs"
                  />
                  <Button
                    onClick={handleSendEmail}
                    disabled={sendingEmail || !emailInput.trim()}
                    className="h-10 px-4 rounded-xl bg-slate-900 dark:bg-cyan-500 hover:bg-slate-800 dark:hover:bg-cyan-400 text-white dark:text-slate-950 font-bold text-xs shrink-0 flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {sendingEmail ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    <span>Send Email</span>
                  </Button>
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 pt-4 mt-2">
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleShareWhatsApp(selectedWarranty)}
                className="rounded-xl border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                <span>WhatsApp Share</span>
              </Button>

              {archivedCertUrl && (
                <Tooltip content={archivedCertUrl} side="top" maxWidth={300}>
                  <a
                    href={archivedCertUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold hover:bg-emerald-500/20 transition-colors"
                  >
                    <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{certStorageProvider === 'CLOUDINARY' ? 'Cloudinary' : 'Cloud'} Archived</span>
                    <ExternalLink className="w-3 h-3 ml-0.5 opacity-70" />
                  </a>
                </Tooltip>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <Tooltip content="Archive certificate PDF permanently to Cloudinary" side="top" maxWidth={260}>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleArchiveCertificate(selectedWarranty)}
                  disabled={archivingCertificate}
                  className="rounded-xl border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  {archivingCertificate ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-600 dark:text-cyan-400" />
                  ) : (
                    <Cloud className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                  )}
                  <span>{archivedCertUrl ? 'Re-Sync Cloud' : 'Save to Cloud'}</span>
                </Button>
              </Tooltip>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsCertificateModalOpen(false)}
                className="rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                Close
              </Button>

              <Button
                size="sm"
                onClick={() => handleDownloadPdf(selectedWarranty)}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download PDF</span>
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ==================================================== */}
      {/* 2. PROCESS WARRANTY CLAIM DIALOG */}
      {/* ==================================================== */}
      <Dialog open={isClaimModalOpen} onOpenChange={setIsClaimModalOpen}>
        <DialogContent className="max-w-xl rounded-3xl p-5 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <DialogHeader className="pr-8 sm:pr-10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-md shrink-0">
                <Wrench className="w-5 h-5 text-white" />
              </div>
              <div>
                <DialogTitle className="text-lg font-black text-slate-900 dark:text-white">
                  Process Battery Warranty Claim
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                  Record claim diagnostics, battery replacement, and lab action taken.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {selectedWarranty && (
            <div className="space-y-4 py-2">
              {/* Warranty Summary Box */}
              <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">Customer &amp; Device</span>
                  <div className="font-bold text-slate-900 dark:text-white mt-0.5 break-words">{selectedWarranty.customerName} ({selectedWarranty.customerPhone})</div>
                  <div className="text-slate-600 dark:text-slate-300 break-words">{formatDeviceName(selectedWarranty.deviceBrand, selectedWarranty.deviceModel).fullName} • Job #{selectedWarranty.repairNumber || 'N/A'}</div>
                </div>
                <div className="sm:text-right shrink-0">
                  <span className="text-[10px] font-bold text-slate-400 dark:text-slate-500 uppercase">Expiry Status</span>
                  <div className="mt-0.5">{getWarrantyStatusBadge(selectedWarranty)}</div>
                  <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Exp: {format(new Date(selectedWarranty.expiryDate), 'dd MMM yyyy')}</div>
                </div>
              </div>

              {/* Warning if Expired */}
              {isPast(new Date(selectedWarranty.expiryDate)) && (
                <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200 text-xs font-semibold flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                  <span>Warning: This warranty expired on {format(new Date(selectedWarranty.expiryDate), 'dd MMM yyyy')}. Normal warranty claims cannot be approved.</span>
                </div>
              )}

              {/* Problem Description */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">
                  Battery Problem / Customer Complaint <span className="text-rose-500">*</span>
                </Label>
                <Textarea
                  placeholder="e.g. Battery draining rapidly (drops 100% to 20% in 2 hours), device shutting down under 30% load, battery swollen..."
                  value={claimIssue}
                  onChange={(e) => setClaimIssue(e.target.value)}
                  className="rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs min-h-[75px]"
                  required
                />
              </div>

              {/* Action Taken */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Action Taken / Resolution</Label>
                <Select value={claimAction} onValueChange={setClaimAction}>
                  <SelectTrigger className="h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold">
                    <SelectValue placeholder="Select Action" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    <SelectItem value="BATTERY_REPLACED">Battery Replaced with New Unit</SelectItem>
                    <SelectItem value="DIAGNOSTIC_COMPLETED">Diagnostic Tested (No Defect Found / Calibrated)</SelectItem>
                    <SelectItem value="SERVICED">Connector / Power IC Cleaned &amp; Serviced</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Notes */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Internal Lab Notes</Label>
                <Input
                  placeholder="e.g. Verified with battery analyzer; replacement battery serial: #BAT-99182"
                  value={claimNotes}
                  onChange={(e) => setClaimNotes(e.target.value)}
                  className="h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs"
                />
              </div>

              {/* Checkbox: Create new repair automatically */}
              <div className="flex items-center gap-2 p-3 rounded-xl border border-blue-100 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/30">
                <input
                  type="checkbox"
                  id="createRepairCheck"
                  checked={createRepairFromClaim}
                  onChange={(e) => setCreateRepairFromClaim(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer shrink-0"
                />
                <Label htmlFor="createRepairCheck" className="text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer">
                  Open New Repair Form automatically with pre-filled customer &amp; device details
                </Label>
              </div>
            </div>
          )}

          <DialogFooter className="border-t border-slate-100 dark:border-slate-800 pt-4 mt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsClaimModalOpen(false)}
              className="rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              Cancel
            </Button>

            <Button
              size="sm"
              onClick={handleSubmitClaim}
              disabled={submittingClaim || !claimIssue.trim()}
              className="rounded-xl bg-slate-900 dark:bg-cyan-500 hover:bg-slate-800 dark:hover:bg-cyan-400 text-white dark:text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              {submittingClaim && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Approve &amp; Record Claim</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ==================================================== */}
      {/* 3. CLAIM HISTORY MODAL */}
      {/* ==================================================== */}
      <Dialog open={isHistoryModalOpen} onOpenChange={setIsHistoryModalOpen}>
        <DialogContent className="max-w-xl rounded-3xl p-5 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <DialogHeader className="pr-8 sm:pr-10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-md shrink-0">
                <History className="w-5 h-5 text-white" />
              </div>
              <div>
                <DialogTitle className="text-lg font-black text-slate-900 dark:text-white">
                  Warranty Claim History
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                  Complete chronological claim log for #{selectedWarranty?.warrantyNumber}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {selectedWarranty && (
            <div className="space-y-4 py-2">
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-xs flex items-center justify-between gap-2 flex-wrap">
                <div className="min-w-0">
                  <span className="font-bold text-slate-900 dark:text-white break-words">{selectedWarranty.customerName}</span>
                  <div className="text-slate-500 dark:text-slate-400 text-[11px]">{formatDeviceName(selectedWarranty.deviceBrand, selectedWarranty.deviceModel).fullName}</div>
                </div>
                <Badge variant="outline" className="bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200 dark:border-purple-800 font-bold">
                  {selectedWarranty.claims?.length || selectedWarranty.claimCount || 0} Total Claims
                </Badge>
              </div>

              {(!selectedWarranty.claims || selectedWarranty.claims.length === 0) ? (
                <div className="p-10 text-center text-slate-400 space-y-1">
                  <CheckCircle2 className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                  <p className="text-xs font-bold text-slate-600 dark:text-slate-300">No Claims Filed</p>
                  <p className="text-[11px] text-slate-400 dark:text-slate-500">This battery warranty has not had any service or replacement claims.</p>
                </div>
              ) : (
                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                  {selectedWarranty.claims.map((claim: any, idx: number) => (
                    <div key={claim.id || idx} className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-800/40 space-y-2 shadow-2xs">
                      <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                        <span className="font-black text-slate-900 dark:text-white font-mono">{claim.claimNumber}</span>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 font-semibold">{format(new Date(claim.claimDate), 'dd MMM yyyy, HH:mm')}</span>
                      </div>

                      <div className="text-xs text-slate-800 dark:text-slate-200 break-words">
                        <span className="font-bold text-slate-600 dark:text-slate-400">Issue: </span>
                        {claim.issueDescription}
                      </div>

                      <div className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-slate-100 dark:border-slate-800 text-[11px]">
                        <span className="text-slate-500 dark:text-slate-400">
                          Action: <strong className="text-slate-800 dark:text-slate-200">{claim.actionTaken?.replace(/_/g, ' ')}</strong>
                        </span>
                        <span className="text-slate-500 dark:text-slate-400">
                          Processed By: <strong className="text-slate-800 dark:text-slate-200">{claim.processedByName}</strong>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <DialogFooter className="border-t border-slate-100 dark:border-slate-800 pt-4">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsHistoryModalOpen(false)}
              className="rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ==================================================== */}
      {/* 4. ATTACH STANDALONE WARRANTY MODAL */}
      {/* ==================================================== */}
      <Dialog open={isCreateModalOpen} onOpenChange={setIsCreateModalOpen}>
        <DialogContent className="max-w-md rounded-3xl p-5 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <DialogHeader className="pr-8 sm:pr-10">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-slate-800 border border-slate-800 dark:border-cyan-500/30 text-white flex items-center justify-center shadow-md shrink-0">
                <ShieldCheck className="w-5 h-5 text-cyan-400" />
              </div>
              <div>
                <DialogTitle className="text-lg font-black text-slate-900 dark:text-white">
                  Attach Battery Warranty
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                  Attach a warranty to an existing registered repair job.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Select Repair */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Select Repair Job</Label>
              <Select value={selectedRepairId} onValueChange={setSelectedRepairId}>
                <SelectTrigger className="h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold w-full shadow-2xs">
                  <SelectValue placeholder="Choose a repair job..." />
                </SelectTrigger>
                <SelectContent className="rounded-2xl max-h-72 min-w-[300px] sm:min-w-[380px] max-w-[calc(100vw-2rem)]">
                  {allRepairs.map((r) => (
                    <SelectItem key={r.id} value={r.id} className="text-xs py-2 px-3">
                      <div className="flex flex-col gap-1 min-w-0 text-left">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono font-black text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 rounded text-[11px]">#{r.repairNumber}</span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded">
                            {formatDeviceName(r.deviceBrand, r.deviceModel).fullName}
                          </span>
                        </div>
                        <div className="text-xs font-semibold text-slate-700 dark:text-slate-200 truncate">
                          {r.customerName} {r.customerPhone ? `• ${r.customerPhone}` : ''}
                        </div>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Warranty Period */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Warranty Period</Label>
              <Select value={newWarrantyPeriod} onValueChange={(v: any) => setNewWarrantyPeriod(v)}>
                <SelectTrigger className="h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-semibold">
                  <SelectValue placeholder="Select period" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="6_MONTHS">6 Months Warranty</SelectItem>
                  <SelectItem value="1_YEAR">1 Year (12 Months) Warranty</SelectItem>
                  <SelectItem value="2_YEARS">2 Years (24 Months) Warranty</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Battery Spec */}
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-slate-700 dark:text-slate-300">Battery Specification</Label>
              <Input
                placeholder="e.g. Original Replacement Battery"
                value={newBatteryType}
                onChange={(e) => setNewBatteryType(e.target.value)}
                className="h-10 rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-xs"
              />
            </div>
          </div>

          <DialogFooter className="border-t border-slate-100 dark:border-slate-800 pt-4 mt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsCreateModalOpen(false)}
              className="rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              Cancel
            </Button>

            <Button
              size="sm"
              onClick={handleCreateStandaloneWarranty}
              disabled={creatingWarranty || !selectedRepairId}
              className="rounded-xl bg-slate-900 dark:bg-cyan-500 hover:bg-slate-800 dark:hover:bg-cyan-400 text-white dark:text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              {creatingWarranty && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Create Warranty</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ==================================================== */}
      {/* 5. SUPER ADMIN 2FA PERMANENT DELETION DIALOG */}
      {/* ==================================================== */}
      <Dialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
        <DialogContent className="max-w-md rounded-3xl p-5 sm:p-6 border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900">
          <DialogHeader className="pr-8 sm:pr-10">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-rose-600 text-white flex items-center justify-center shadow-md shrink-0">
                <ShieldAlert className="w-6 h-6 text-white" />
              </div>
              <div>
                <DialogTitle className="text-lg font-black text-rose-950 dark:text-rose-100 flex items-center gap-1.5">
                  <span>Permanent Deletion (2FA)</span>
                </DialogTitle>
                <DialogDescription className="text-xs text-rose-700 dark:text-rose-300 font-semibold">
                  Super Admin authorization + Email 2FA verification required
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Warning Message */}
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800/80 text-xs text-rose-900 dark:text-rose-100 space-y-1.5">
              <p className="font-bold flex items-center gap-1.5 text-rose-950 dark:text-rose-100">
                <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                This action is destructive and irreversible!
              </p>
              <p className="text-[11px] text-rose-800 dark:text-rose-200">
                You are about to permanently delete <strong>{targetDeleteWarranties.length}</strong> battery warranty record(s) and all associated claims:
              </p>
              <div className="max-h-24 overflow-y-auto bg-white/80 dark:bg-slate-900/70 rounded-xl p-2 border border-rose-100 dark:border-rose-900/60 text-[11px] font-mono space-y-1">
                {targetDeleteWarranties.map((w, idx) => (
                  <div key={w.id || idx} className="text-slate-800 dark:text-slate-200 flex justify-between gap-2">
                    <span className="font-bold">#{w.warrantyNumber}</span>
                    <span className="text-slate-500 dark:text-slate-400 truncate">{w.customerName}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* 2FA Section */}
            <div className="p-4 rounded-2xl bg-slate-900 dark:bg-slate-950 border border-slate-800 text-white space-y-3 shadow-md">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <KeyRound className="w-4 h-4 text-amber-400" />
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-200">Email 2FA Verification</span>
                </div>
                {otpSent && (
                  <span className="text-[10px] bg-emerald-500/20 text-emerald-300 font-bold px-2 py-0.5 rounded-full">
                    CODE SENT
                  </span>
                )}
              </div>

              <p className="text-[11px] text-slate-300 leading-relaxed">
                {maskedEmail
                  ? `Enter the 6-digit verification code sent to your registered email (${maskedEmail}):`
                  : "A 6-digit security code has been sent to your Super Admin email address."}
              </p>

              <div className="space-y-2">
                <Input
                  type="text"
                  maxLength={6}
                  placeholder="0 0 0 0 0 0"
                  value={twoFactorCode}
                  onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="text-center font-mono text-xl tracking-[0.4em] font-black h-12 bg-slate-800 border-slate-700 text-white rounded-xl focus:border-rose-500"
                />

                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1">
                  <span>Code expires in 5 minutes</span>
                  <button
                    type="button"
                    onClick={() => handleRequest2FACode()}
                    disabled={sendingOtp || resendCooldown > 0}
                    className="text-amber-400 hover:text-amber-300 font-bold underline cursor-pointer disabled:opacity-50"
                  >
                    {sendingOtp ? "Sending Code..." : resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Resend 2FA Code"}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="border-t border-slate-100 dark:border-slate-800 pt-4 flex sm:justify-between items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setIsDeleteModalOpen(false);
                setTwoFactorCode('');
                setTargetDeleteWarranties([]);
              }}
              disabled={deletingWarranties}
              className="rounded-xl text-xs font-semibold border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              Cancel
            </Button>

            <Button
              size="sm"
              onClick={handleExecutePermanentDelete}
              disabled={deletingWarranties || twoFactorCode.trim().length < 6}
              className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              {deletingWarranties ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Deleting Records...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirm Permanent Deletion</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Excel Import & Preview Dialog */}
      <Dialog
        open={isImportModalOpen}
        onOpenChange={(open) => {
          if (!confirmingImport) {
            setIsImportModalOpen(open);
            if (!open) {
              setImportFile(null);
              setPreviewData(null);
            }
          }
        }}
      >
        <DialogContent className="max-w-4xl w-[95vw] max-h-[90dvh] flex flex-col rounded-3xl p-0 overflow-hidden border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl">
          <DialogHeader className="p-5 sm:p-6 pr-12 sm:pr-14 pb-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/60">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center font-bold">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <DialogTitle className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
                    Import Battery Warranties from Excel
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                    Upload an Excel (.xlsx) file to register warranties, link customer accounts, and prevent duplicates.
                  </DialogDescription>
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={handleDownloadTemplate}
                disabled={downloadingTemplate}
                className="rounded-xl text-xs font-bold gap-1 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <FileDown className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span className="hidden sm:inline">Download Template</span>
              </Button>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
            {/* File Upload / Selection Area */}
            {!previewData && (
              <div className="space-y-4">
                <div className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-cyan-500/70 bg-slate-50/50 dark:bg-slate-800/40 hover:bg-cyan-50/20 dark:hover:bg-cyan-950/20 rounded-2xl p-8 sm:p-12 text-center transition-all cursor-pointer relative group">
                  <input
                    type="file"
                    accept=".xlsx, .xls"
                    onChange={handleFileSelect}
                    disabled={previewLoading}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  />
                  <div className="flex flex-col items-center space-y-3 pointer-events-none">
                    <div className="w-14 h-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:scale-110 transition-transform shadow-xs">
                      {previewLoading ? (
                        <Loader2 className="w-7 h-7 animate-spin" />
                      ) : (
                        <Upload className="w-7 h-7" />
                      )}
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                        {previewLoading ? "Analyzing Excel Worksheet..." : "Click or drag & drop your Excel (.xlsx) file here"}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Supports .xlsx files with Customer Name, Phone, Device Brand/Model, and Warranty Period.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 dark:bg-slate-800/50 rounded-2xl p-4 border border-slate-200/80 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 space-y-2">
                  <p className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-indigo-600 dark:text-cyan-400" />
                    Safety &amp; Data Integrity Rules
                  </p>
                  <ul className="list-disc list-inside space-y-1 text-slate-500 dark:text-slate-400 pl-1">
                    <li>Phone numbers and IMEI numbers retain leading zeros safely.</li>
                    <li>Existing customer records and repair jobs are automatically linked without creating duplicates.</li>
                    <li>Warranty expiry dates are auto-calculated (6 Months, 1 Year, or 2 Years) if not specified.</li>
                    <li>All rows are validated and shown in a clear preview table before any database changes.</li>
                  </ul>
                </div>
              </div>
            )}

            {/* Preview Table & Validation Results */}
            {previewData && (
              <div className="space-y-5">
                {/* Summary Stat Cards */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl p-3 text-center">
                    <span className="text-[10px] font-black text-slate-400 dark:text-slate-400 uppercase tracking-wider">Total Rows</span>
                    <p className="text-xl font-black text-slate-900 dark:text-white mt-0.5 tabular-nums">{previewData.totalRows}</p>
                  </div>
                  <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 rounded-2xl p-3 text-center">
                    <span className="text-[10px] font-black text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">Valid Rows</span>
                    <p className="text-xl font-black text-emerald-700 dark:text-emerald-300 mt-0.5 tabular-nums">{previewData.validRows}</p>
                  </div>
                  <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-2xl p-3 text-center">
                    <span className="text-[10px] font-black text-rose-600 dark:text-rose-400 uppercase tracking-wider">Invalid Rows</span>
                    <p className="text-xl font-black text-rose-700 dark:text-rose-300 mt-0.5 tabular-nums">{previewData.invalidRows}</p>
                  </div>
                  <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-2xl p-3 text-center">
                    <span className="text-[10px] font-black text-amber-600 dark:text-amber-400 uppercase tracking-wider">Duplicates</span>
                    <p className="text-xl font-black text-amber-700 dark:text-amber-300 mt-0.5 tabular-nums">{previewData.duplicateRows}</p>
                  </div>
                </div>

                {/* Reset / Pick Different File */}
                <div className="flex items-center justify-between gap-2 flex-wrap text-xs pt-1">
                  <span className="font-bold text-slate-700 dark:text-slate-300 break-all">
                    File: <span className="text-slate-900 dark:text-white font-mono">{importFile?.name}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setImportFile(null);
                      setPreviewData(null);
                    }}
                    className="text-xs h-7 text-indigo-600 dark:text-cyan-400 hover:text-indigo-800 dark:hover:text-cyan-300 font-bold cursor-pointer"
                  >
                    Choose Different File
                  </Button>
                </div>

                {/* Table Container */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-2xl bg-white dark:bg-slate-900 shadow-2xs max-h-[360px] overflow-y-auto mts-table-scroll">
                  <table className="w-full min-w-[680px] text-left text-xs border-collapse">
                    <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0 border-b border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-bold z-10">
                      <tr>
                        <th className="py-2.5 px-3 whitespace-nowrap">Row</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Status</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Customer &amp; Phone</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Device Info</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Warranty Details</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">Validation Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {previewData.items.map((item: any) => (
                        <tr
                          key={item.rowNumber}
                          className={
                            item.status === 'INVALID'
                              ? 'bg-rose-50/40 dark:bg-rose-950/30'
                              : item.status === 'DUPLICATE'
                                ? 'bg-amber-50/30 dark:bg-amber-950/25'
                                : 'hover:bg-slate-50/60 dark:hover:bg-slate-800/40'
                          }
                        >
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            #{item.rowNumber}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            {item.status === 'VALID' && (
                              <Badge className="bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border-none text-[10px] font-bold">
                                VALID
                              </Badge>
                            )}
                            {item.status === 'INVALID' && (
                              <Badge className="bg-rose-100 dark:bg-rose-950/70 text-rose-800 dark:text-rose-300 border-none text-[10px] font-bold">
                                INVALID
                              </Badge>
                            )}
                            {item.status === 'DUPLICATE' && (
                              <Badge className="bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border-none text-[10px] font-bold">
                                DUPLICATE
                              </Badge>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="font-bold text-slate-900 dark:text-white">{item.data.customerName || '—'}</p>
                            <p className="font-mono text-slate-500 dark:text-slate-400 text-[11px]">{item.data.customerPhone || '—'}</p>
                          </td>
                          <td className="py-2.5 px-3">
                            <p className="font-semibold text-slate-800 dark:text-slate-200">{formatDeviceName(item.data.deviceBrand, item.data.deviceModel).fullName}</p>
                            {item.data.repairNumber && (
                              <p className="text-slate-400 dark:text-slate-500 text-[11px]">Job #{item.data.repairNumber}</p>
                            )}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <span className="font-bold text-indigo-600 dark:text-cyan-400">
                              {getPeriodLabel(item.data)}
                            </span>
                            <p className="text-slate-400 dark:text-slate-500 text-[10px]">
                              {format(new Date(item.data.registrationDate), 'dd/MM/yyyy')} &rarr; {format(new Date(item.data.expiryDate), 'dd/MM/yyyy')}
                            </p>
                          </td>
                          <td className="py-2.5 px-3">
                            {item.errors.length > 0 ? (
                              <div className="space-y-0.5 text-rose-600 dark:text-rose-400 font-semibold text-[11px]">
                                {item.errors.map((err: string, eIdx: number) => (
                                  <p key={eIdx}>&bull; {err}</p>
                                ))}
                              </div>
                            ) : item.warnings.length > 0 ? (
                              <div className="space-y-0.5 text-amber-700 dark:text-amber-300 text-[11px]">
                                {item.warnings.map((warn: string, wIdx: number) => (
                                  <p key={wIdx}>&bull; {warn}</p>
                                ))}
                              </div>
                            ) : (
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium text-[11px]">Ready for import</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="p-4 sm:p-6 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 flex flex-col sm:flex-row sm:justify-between items-center gap-3">
            <Button
              variant="outline"
              onClick={() => {
                setIsImportModalOpen(false);
                setImportFile(null);
                setPreviewData(null);
              }}
              disabled={confirmingImport}
              className="rounded-xl font-bold text-xs w-full sm:w-auto border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              Cancel
            </Button>

            {previewData && (
              <Button
                onClick={handleExecuteConfirmImport}
                disabled={confirmingImport || previewData.validRows === 0}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs w-full sm:w-auto shadow-sm cursor-pointer"
              >
                {confirmingImport ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                    <span>Importing {previewData.validRows} Records...</span>
                  </>
                ) : (
                  <>
                    <FileCheck2 className="w-4 h-4 mr-1.5" />
                    <span>Confirm &amp; Import ({previewData.validRows} Valid Records)</span>
                  </>
                )}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}