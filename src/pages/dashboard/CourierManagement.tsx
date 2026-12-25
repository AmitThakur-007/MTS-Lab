import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileText,
  Layers,
  Loader2,
  MapPin,
  MessageSquare,
  MoreVertical,
  Package,
  Phone,
  Printer,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  SlidersHorizontal,
  Trash2,
  Truck,
  User,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Pagination } from '@/components/common/Pagination';
import { Tooltip } from '@/components/ui/tooltip';
import { CourierDetailModal } from '@/components/courier/CourierDetailModal';
import { CourierEditModal } from '@/components/courier/CourierEditModal';
import {
  CourierMetricsSkeleton,
  CourierRecordsSkeleton,
} from '@/components/courier/CourierSkeletons';
import { ErrorState } from '@/components/common/ErrorState';
import { isSessionExpiredError, toLoadErrorState, type LoadErrorState } from '@/lib/loadError';
import { api } from '@/services/api';
import { useRealtimeSync } from '@/services/realtime';
import { useAuthStore } from '@/store/authStore';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { toast } from 'sonner';
import { formatNepalPhone } from '@/lib/format';
import {
  DEFAULT_DEVICE_BRAND,
  DEVICE_BRANDS,
  formatDeviceName,
  normalizeDeviceBrandOrDefault,
} from '@/lib/device';
import { cn } from '@/lib/utils';
import { COURIERS_PER_PAGE } from '@/lib/pagination';
import { hasAnyRole } from '@/lib/roles';
import { format } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import {
  ALL_STATUS_FILTER_OPTIONS,
  CourierTabFilter,
  INCOMING_STATUS_OPTIONS,
  MTS_OFFICIAL_PHONE,
  MTS_OFFICIAL_WEBSITE,
  NCM_TRACKING_URL,
  OUTGOING_STATUS_OPTIONS,
  POPULAR_COURIERS,
  buildWhatsAppTemplate,
  formatMilestoneLabel,
  getShipmentViewFields,
  getStatusToneClasses,
  isNepalCanMove,
  isRecordOutbound,
} from '@/lib/courierHelpers';

export {
  NCM_TRACKING_URL,
  MTS_OFFICIAL_WEBSITE,
  MTS_OFFICIAL_PHONE,
  isNepalCanMove,
};

const COURIER_ARCHIVE_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'] as const;

interface PaginationState {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
  hasPrev: boolean;
  hasNext: boolean;
}

const DEFAULT_STATS = {
  totalShipments: 0,
  allShipmentsCount: 0,
  incomingTotal: 0,
  outgoingTotal: 0,
  incomingToday: 0,
  outgoingToday: 0,
  pendingCount: 0,
  inTransit: 0,
  receivedAtLab: 0,
  readyForDispatch: 0,
  dispatched: 0,
  delivered: 0,
  returnedCount: 0,
  cancelledCount: 0,
  archivedCount: 0,
  totalCharges: 0,
  unpaidCharges: 0,
};

export default function CourierManagement() {
  const { user } = useAuthStore();
  const { isCollapsed } = useDashboardSidebar();
  const navigate = useNavigate();
  const canArchive = hasAnyRole(user?.role, COURIER_ARCHIVE_ROLES);

  // List & Pagination State
  const [shipments, setShipments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [shipmentsLoaded, setShipmentsLoaded] = useState(false);
  const [shipmentsError, setShipmentsError] = useState<LoadErrorState | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [statsError, setStatsError] = useState<LoadErrorState | null>(null);
  const [stats, setStats] = useState<typeof DEFAULT_STATS>(DEFAULT_STATS);
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState<PaginationState>({
    page: 1,
    limit: COURIERS_PER_PAGE,
    total: 0,
    totalPages: 1,
    startIndex: 0,
    endIndex: 0,
    hasPrev: false,
    hasNext: false,
  });

  // Dynamic Filter Metadata
  const [filtersMetadata, setFiltersMetadata] = useState<{
    courierCompanies: string[];
    districts: string[];
  }>({
    courierCompanies: [],
    districts: [],
  });

  // Multi-Select State
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Filter States
  const [activeTab, setActiveTab] = useState<CourierTabFilter>('ALL');
  const [viewArchived, setViewArchived] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [courierCompanyFilter, setCourierCompanyFilter] = useState('ALL');
  const [districtFilter, setDistrictFilter] = useState('ALL');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState('ALL');
  const [dateRangeFilter, setDateRangeFilter] = useState('ALL');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [sortBy, setSortBy] = useState('latest');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);

  // Modals & Drawers
  const [incomingModalOpen, setIncomingModalOpen] = useState(false);
  const [outgoingModalOpen, setOutgoingModalOpen] = useState(false);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<LoadErrorState | null>(null);
  const [whatsappModalOpen, setWhatsappModalOpen] = useState(false);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [bulkStatusModalOpen, setBulkStatusModalOpen] = useState(false);
  const [bulkArchiveModalOpen, setBulkArchiveModalOpen] = useState(false);
  const [printModalOpen, setPrintModalOpen] = useState(false);

  const [submittingIncoming, setSubmittingIncoming] = useState(false);
  const [submittingOutgoing, setSubmittingOutgoing] = useState(false);
  const [submittingStatus, setSubmittingStatus] = useState(false);
  const [submittingBulkStatus, setSubmittingBulkStatus] = useState(false);
  const [submittingArchive, setSubmittingArchive] = useState(false);

  const [selectedShipment, setSelectedShipment] = useState<any>(null);
  const [eligibleRepairs, setEligibleRepairs] = useState<any[]>([]);
  const [loadingRepairs, setLoadingRepairs] = useState(false);
  const [eligibleRepairsError, setEligibleRepairsError] = useState<LoadErrorState | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Customer Autocomplete for Intake
  const [customerSuggestions, setCustomerSuggestions] = useState<any[]>([]);
  const [isSearchingCustomers, setIsSearchingCustomers] = useState(false);

  // Duplicate AWB warning
  const [duplicateAwbWarning, setDuplicateAwbWarning] = useState<any>(null);

  // Incoming Form State
  const [incomingMode, setIncomingMode] = useState<'NEW' | 'EXISTING'>('NEW');
  const [incomingForm, setIncomingForm] = useState({
    existingRepairId: '',
    customerId: '',
    customerName: '',
    customerPhone: '',
    customerWhatsapp: '',
    customerDistrict: 'Kathmandu',
    customerMunicipality: '',
    customerAddress: '',
    deviceBrand: DEFAULT_DEVICE_BRAND as string,
    deviceModel: '',
    imeiNumber: '',
    deviceCondition: 'Good (Minor Wear)',
    problemDescription: 'Courier Intake - Diagnostics & Repair',
    accessoriesReceived: '',
    courierCompany: 'Nepal Can Move (NCM)',
    courierTrackingNumber: '',
    senderName: '',
    senderPhone: '',
    senderWhatsapp: '',
    originDistrict: 'Kathmandu',
    originAddress: '',
    courierInCharge: '',
    courierInPaymentStatus: 'UNPAID',
    courierDate: format(new Date(), 'yyyy-MM-dd'),
    courierReceivedDate: format(new Date(), 'yyyy-MM-dd'),
    courierNotes: '',
  });

  // Outgoing Form State
  const [outgoingForm, setOutgoingForm] = useState({
    repairId: '',
    returnCourierCompany: 'Nepal Can Move (NCM)',
    returnCourierTrackingNumber: '',
    returnCourierDispatchDate: format(new Date(), 'yyyy-MM-dd'),
    destinationDistrict: '',
    destinationAddress: '',
    receiverName: '',
    receiverPhone: '',
    receiverWhatsapp: '',
    courierOutCharge: '',
    courierOutPaymentStatus: 'UNPAID',
    returnCourierNotes: '',
  });

  // Status Update Form State
  const [statusUpdateForm, setStatusUpdateForm] = useState({
    courierType: 'OUTGOING' as 'INCOMING' | 'OUTGOING',
    status: '',
    notes: '',
  });

  // Bulk Status Update Form State
  const [bulkStatusForm, setBulkStatusForm] = useState({
    status: 'IN_TRANSIT',
    courierType: 'AUTO' as 'AUTO' | 'INCOMING' | 'OUTGOING',
    notes: '',
  });

  // WhatsApp Modal State
  const [whatsappTemplateType, setWhatsappTemplateType] = useState<'DISPATCH' | 'RECEIVED' | 'DELIVERED'>('DISPATCH');
  const [customWhatsappText, setCustomWhatsappText] = useState('');

  // Sequence guards against out-of-order responses
  const requestSeqRef = useRef(0);
  const metaSeqRef = useRef(0);
  const eligibleSeqRef = useRef(0);
  const detailSeqRef = useRef(0);
  const customerSearchSeqRef = useRef(0);
  const shipmentsLoadedRef = useRef(false);
  const lastUserIdRef = useRef<string | undefined>(user?.id);
  const isSearchPending = searchInput.trim() !== debouncedSearch;

  useEffect(() => {
    shipmentsLoadedRef.current = shipmentsLoaded;
  }, [shipmentsLoaded]);

  // Debounce search input -> reset page to 1 when search changes
  useEffect(() => {
    const trimmed = searchInput.trim();
    const timer = window.setTimeout(() => {
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) {
          setCurrentPage(1);
        }
        return trimmed;
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const buildFilterQueryParams = useCallback(
    (includePage = true, pageOverride?: number) => {
      const params = new URLSearchParams();
      if (activeTab !== 'ALL') params.set('type', activeTab);
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (courierCompanyFilter !== 'ALL') params.set('courierCompany', courierCompanyFilter);
      if (districtFilter !== 'ALL') params.set('district', districtFilter);
      if (paymentStatusFilter !== 'ALL') params.set('paymentStatus', paymentStatusFilter);
      if (dateRangeFilter !== 'ALL') params.set('dateRange', dateRangeFilter);
      if (dateRangeFilter === 'CUSTOM') {
        if (customStartDate) params.set('startDate', customStartDate);
        if (customEndDate) params.set('endDate', customEndDate);
      }
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (viewArchived) params.set('archived', 'only');
      if (sortBy) params.set('sortBy', sortBy);
      if (includePage) {
        params.set('page', String(pageOverride ?? currentPage));
        params.set('limit', String(COURIERS_PER_PAGE));
      }
      return params;
    },
    [
      activeTab,
      statusFilter,
      courierCompanyFilter,
      districtFilter,
      paymentStatusFilter,
      dateRangeFilter,
      customStartDate,
      customEndDate,
      debouncedSearch,
      viewArchived,
      sortBy,
      currentPage,
    ]
  );

  const fetchMetadata = useCallback(async () => {
    const seq = ++metaSeqRef.current;
    try {
      const data: any = await api.get('/couriers/filters-metadata', { forceFresh: true });
      if (seq !== metaSeqRef.current) return;
      if (data) {
        setFiltersMetadata({
          courierCompanies: Array.isArray(data.courierCompanies) ? data.courierCompanies : [],
          districts: Array.isArray(data.districts) ? data.districts : [],
        });
      }
    } catch (err) {
      if (seq !== metaSeqRef.current) return;
      console.warn('Could not load courier filter metadata:', err);
    }
  }, []);

  const fetchData = useCallback(
    async (options?: { background?: boolean; forceFresh?: boolean; pageOverride?: number }) => {
      if (!useAuthStore.getState().token) return;
      const isBackground = Boolean(options?.background);
      const forceFresh = Boolean(options?.forceFresh);
      const seq = ++requestSeqRef.current;

      if (isBackground) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      try {
        const listParams = buildFilterQueryParams(true, options?.pageOverride);
        const statsParams = buildFilterQueryParams(false);
        statsParams.delete('status');
        statsParams.delete('archived');

        const [shipmentsResult, statsResult] = await Promise.allSettled([
          api.get<any>(`/couriers?${listParams.toString()}`, { forceFresh }),
          api.get<any>(`/couriers/stats?${statsParams.toString()}`, { forceFresh }),
        ]);

        if (seq !== requestSeqRef.current) return;

        if (shipmentsResult.status === 'fulfilled') {
          const shipmentsRes = shipmentsResult.value;
          const list = shipmentsRes?.shipments || (Array.isArray(shipmentsRes) ? shipmentsRes : []);
          setShipments(list);

          if (shipmentsRes?.pagination) {
            setPagination(shipmentsRes.pagination);
            if (shipmentsRes.pagination.page && shipmentsRes.pagination.page !== currentPage) {
              setCurrentPage(shipmentsRes.pagination.page);
            }
          } else {
            setPagination({
              page: 1,
              limit: COURIERS_PER_PAGE,
              total: list.length,
              totalPages: Math.max(1, Math.ceil(list.length / COURIERS_PER_PAGE)),
              startIndex: list.length === 0 ? 0 : 1,
              endIndex: list.length,
              hasPrev: false,
              hasNext: false,
            });
          }
          setShipmentsLoaded(true);
          setShipmentsError(null);
        } else {
          const err = shipmentsResult.reason;
          if (!isSessionExpiredError(err) && useAuthStore.getState().token) {
            console.error('Failed to load courier shipments:', err);
            setShipmentsError(toLoadErrorState(err));
          }
        }

        if (statsResult.status === 'fulfilled') {
          const statsRes = statsResult.value;
          if (statsRes) {
            setStats({ ...DEFAULT_STATS, ...statsRes });
          }
          setStatsLoaded(true);
          setStatsError(null);
        } else {
          const err = statsResult.reason;
          if (!isSessionExpiredError(err) && useAuthStore.getState().token) {
            console.error('Failed to load courier stats:', err);
            setStatsError(toLoadErrorState(err));
          }
        }
      } finally {
        if (seq === requestSeqRef.current) {
          setStatsLoading(false);
          if (isBackground) {
            setRefreshing(false);
          } else {
            setLoading(false);
          }
        }
      }
    },
    [buildFilterQueryParams, currentPage]
  );

  // Reset stale data and invalidate in-flight requests on account switch
  useEffect(() => {
    if (lastUserIdRef.current !== user?.id) {
      lastUserIdRef.current = user?.id;
      requestSeqRef.current += 1;
      metaSeqRef.current += 1;
      eligibleSeqRef.current += 1;
      detailSeqRef.current += 1;
      customerSearchSeqRef.current += 1;
      setShipments([]);
      setShipmentsLoaded(false);
      setShipmentsError(null);
      setStats(DEFAULT_STATS);
      setStatsLoaded(false);
      setStatsError(null);
      setStatsLoading(true);
      setLoading(true);
      setRefreshing(false);
      setSelectedIds([]);
      setSelectedShipment(null);
      setDetailsModalOpen(false);
      setCurrentPage(1);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchMetadata();
  }, [fetchMetadata, user?.id]);

  useEffect(() => {
    fetchData();
  }, [fetchData, user?.id]);

  // Clear row selection when page or filter cohort changes
  useEffect(() => {
    setSelectedIds([]);
  }, [
    currentPage,
    activeTab,
    statusFilter,
    courierCompanyFilter,
    districtFilter,
    paymentStatusFilter,
    dateRangeFilter,
    customStartDate,
    customEndDate,
    debouncedSearch,
    viewArchived,
    sortBy,
  ]);

  // Real-time synchronization
  useRealtimeSync(['courier', 'repair'], () => {
    fetchData({ background: true, forceFresh: true });
    fetchMetadata();
  });

  // Eligible repairs loader
  const fetchEligibleRepairs = async () => {
    if (!useAuthStore.getState().token) return;
    const seq = ++eligibleSeqRef.current;
    setLoadingRepairs(true);
    setEligibleRepairsError(null);
    try {
      const data: any = await api.get('/couriers/eligible-repairs', { forceFresh: true });
      if (seq !== eligibleSeqRef.current) return;
      const repairList = Array.isArray(data) ? data : data?.repairs || data?.data || [];
      setEligibleRepairs(repairList);
      setEligibleRepairsError(null);
    } catch (err: any) {
      if (seq !== eligibleSeqRef.current) return;
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) return;
      console.error('Failed to load eligible repairs:', err);
      setEligibleRepairs([]);
      setEligibleRepairsError(toLoadErrorState(err));
    } finally {
      if (seq === eligibleSeqRef.current) {
        setLoadingRepairs(false);
      }
    }
  };

  // Open Detail Modal & fetch full logs + warranty
  const openDetailModal = async (shipment: any) => {
    const seq = ++detailSeqRef.current;
    setSelectedShipment(shipment);
    setDetailsModalOpen(true);
    setDetailLoading(true);
    setDetailError(null);
    try {
      const res: any = await api.get(`/couriers/${shipment.id}`, { forceFresh: true });
      if (seq !== detailSeqRef.current) return;
      if (res?.shipment) {
        setSelectedShipment(res.shipment);
      }
      setDetailError(null);
    } catch (err: any) {
      if (seq !== detailSeqRef.current) return;
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) return;
      console.warn('Could not load extended courier timeline:', err);
      setDetailError(toLoadErrorState(err));
    } finally {
      if (seq === detailSeqRef.current) {
        setDetailLoading(false);
      }
    }
  };

  // Customer phone autocomplete during intake
  const customerSearchTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const handleCustomerPhoneInputChange = (phoneVal: string) => {
    setIncomingForm((prev) => ({ ...prev, customerPhone: phoneVal, senderPhone: phoneVal }));
    if (customerSearchTimeoutRef.current) clearTimeout(customerSearchTimeoutRef.current);
    const seq = ++customerSearchSeqRef.current;
    if (phoneVal.trim().length >= 3) {
      setIsSearchingCustomers(true);
      customerSearchTimeoutRef.current = setTimeout(async () => {
        try {
          const res: any = await api.get(
            `/couriers/search-customers?query=${encodeURIComponent(phoneVal.trim())}`
          );
          if (seq !== customerSearchSeqRef.current) return;
          setCustomerSuggestions(Array.isArray(res) ? res : []);
        } catch {
          if (seq !== customerSearchSeqRef.current) return;
          setCustomerSuggestions([]);
        } finally {
          if (seq === customerSearchSeqRef.current) {
            setIsSearchingCustomers(false);
          }
        }
      }, 300);
    } else {
      setCustomerSuggestions([]);
      setIsSearchingCustomers(false);
    }
  };

  const handleSelectCustomerSuggestion = (c: any) => {
    setIncomingForm((prev) => ({
      ...prev,
      customerId: c.id,
      customerName: c.name || prev.customerName,
      customerPhone: c.phone || prev.customerPhone,
      customerWhatsapp: c.alternativePhone || c.phone || prev.customerWhatsapp,
      customerDistrict: c.district || prev.customerDistrict,
      customerMunicipality: c.municipality || prev.customerMunicipality,
      customerAddress: c.address || prev.customerAddress,
      senderName: c.name || prev.senderName,
      senderPhone: c.phone || prev.senderPhone,
      originDistrict: c.district || prev.originDistrict,
      originAddress: c.address || prev.originAddress,
    }));
    setCustomerSuggestions([]);
    toast.success(`Loaded customer ${c.name} (${c.phone}).`);
  };

  const checkDuplicateAwb = async (awb: string) => {
    if (!awb.trim()) {
      setDuplicateAwbWarning(null);
      return;
    }
    try {
      const res: any = await api.post('/couriers/check-duplicate-awb', {
        trackingNumber: awb.trim(),
      });
      setDuplicateAwbWarning(res?.exists ? res.duplicateRepair : null);
    } catch {
      setDuplicateAwbWarning(null);
    }
  };

  // Interactive KPI Card Click Handler
  const handleCardClick = (targetStatus: string) => {
    setViewArchived(false);
    setCurrentPage(1);
    if (targetStatus === 'TOTAL') {
      setStatusFilter('ALL');
    } else {
      setStatusFilter((prev) => (prev === targetStatus ? 'ALL' : targetStatus));
    }
  };

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    toast.success(`Copied "${text}" to clipboard.`);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  const handleDirectCall = (phone: string) => {
    if (!phone) {
      toast.error('No phone number available for this contact.');
      return;
    }
    const cleanPhone = phone.replace(/[^0-9+]/g, '');
    window.open(`tel:${cleanPhone}`, '_self');
  };

  const openWhatsAppModal = (
    shipment: any,
    type: 'DISPATCH' | 'RECEIVED' | 'DELIVERED' = 'DISPATCH'
  ) => {
    setSelectedShipment(shipment);
    setWhatsappTemplateType(type);
    setCustomWhatsappText(buildWhatsAppTemplate(shipment, type));
    setWhatsappModalOpen(true);
  };

  const executeSendWhatsApp = () => {
    if (!selectedShipment) return;
    const rawPhone =
      selectedShipment.receiverWhatsapp ||
      selectedShipment.receiverPhone ||
      selectedShipment.customerPhone ||
      selectedShipment.senderWhatsapp ||
      selectedShipment.senderPhone ||
      '';
    if (!rawPhone) {
      toast.error('No valid phone/WhatsApp number found.');
      return;
    }
    let cleanPhone = rawPhone.replace(/[^0-9]/g, '');
    if (cleanPhone.length === 10 && !cleanPhone.startsWith('977')) {
      cleanPhone = `977${cleanPhone}`;
    }
    const encoded = encodeURIComponent(customWhatsappText);
    window.open(`https://wa.me/${cleanPhone}?text=${encoded}`, '_blank', 'noopener,noreferrer');
    setWhatsappModalOpen(false);
    toast.success('Opened WhatsApp message composer.');
  };

  // Submit Incoming Courier
  const handleIncomingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!incomingForm.courierCompany.trim() || !incomingForm.courierTrackingNumber.trim()) {
      toast.error('Courier Partner and Tracking Number are required.');
      return;
    }

    setSubmittingIncoming(true);
    try {
      const payload: any = {
        courierCompany: incomingForm.courierCompany.trim(),
        courierTrackingNumber: incomingForm.courierTrackingNumber.trim(),
        originDistrict: incomingForm.originDistrict.trim() || 'Kathmandu',
        originAddress: incomingForm.originAddress.trim() || null,
        senderName: incomingForm.senderName.trim() || incomingForm.customerName.trim(),
        senderPhone: incomingForm.senderPhone.trim() || incomingForm.customerPhone.trim(),
        senderWhatsapp: incomingForm.senderWhatsapp.trim() || null,
        courierInCharge: incomingForm.courierInCharge ? Number(incomingForm.courierInCharge) : null,
        courierInPaymentStatus: incomingForm.courierInPaymentStatus,
        courierDate: incomingForm.courierDate
          ? new Date(incomingForm.courierDate).toISOString()
          : new Date().toISOString(),
        courierReceivedDate: incomingForm.courierReceivedDate
          ? new Date(incomingForm.courierReceivedDate).toISOString()
          : new Date().toISOString(),
        courierNotes: incomingForm.courierNotes.trim() || null,
      };

      if (incomingMode === 'EXISTING') {
        if (!incomingForm.existingRepairId) {
          toast.error('Please select an existing repair ticket to link.');
          setSubmittingIncoming(false);
          return;
        }
        payload.existingRepairId = incomingForm.existingRepairId;
      } else {
        if (!incomingForm.customerName.trim() || !incomingForm.customerPhone.trim()) {
          toast.error('Customer Name and Phone Number are required.');
          setSubmittingIncoming(false);
          return;
        }
        if (!incomingForm.deviceModel.trim()) {
          toast.error('Device Model is required.');
          setSubmittingIncoming(false);
          return;
        }
        payload.customerId = incomingForm.customerId || undefined;
        payload.customerName = incomingForm.customerName.trim();
        payload.customerPhone = formatNepalPhone(incomingForm.customerPhone);
        payload.customerWhatsapp = incomingForm.customerWhatsapp.trim() || null;
        payload.customerDistrict = incomingForm.customerDistrict;
        payload.customerMunicipality = incomingForm.customerMunicipality.trim() || null;
        payload.customerAddress = incomingForm.customerAddress.trim() || null;
        payload.deviceBrand = normalizeDeviceBrandOrDefault(incomingForm.deviceBrand, DEFAULT_DEVICE_BRAND);
        payload.deviceModel = incomingForm.deviceModel.trim();
        payload.imeiNumber = incomingForm.imeiNumber.trim() || null;
        payload.deviceCondition = incomingForm.deviceCondition;
        payload.problemDescription = incomingForm.problemDescription.trim() || 'Courier Intake';
        payload.accessoriesReceived = incomingForm.accessoriesReceived.trim() || null;
      }

      const res: any = await api.post('/couriers/incoming', payload);
      toast.success(res?.message || 'Inbound courier shipment registered.');
      setIncomingModalOpen(false);
      setCurrentPage(1);
      await Promise.allSettled([fetchData({ background: shipmentsLoadedRef.current, forceFresh: true, pageOverride: 1 }), fetchMetadata()]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to register inbound courier shipment.');
    } finally {
      setSubmittingIncoming(false);
    }
  };

  // Submit Outgoing Courier
  const handleOutgoingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!outgoingForm.repairId) {
      toast.error('Please select a repair job to dispatch.');
      return;
    }
    if (!outgoingForm.returnCourierCompany.trim()) {
      toast.error('Courier Partner is required.');
      return;
    }
    if (!outgoingForm.returnCourierTrackingNumber.trim()) {
      toast.error(
        isNepalCanMove(outgoingForm.returnCourierCompany)
          ? 'Please enter the Nepal Can Move tracking ID before dispatching.'
          : 'Courier Tracking / AWB Number is required before dispatching.'
      );
      return;
    }

    setSubmittingOutgoing(true);
    try {
      const payload = {
        repairId: outgoingForm.repairId,
        returnCourierCompany: outgoingForm.returnCourierCompany.trim(),
        returnCourierTrackingNumber: outgoingForm.returnCourierTrackingNumber.trim(),
        returnCourierDispatchDate: outgoingForm.returnCourierDispatchDate
          ? new Date(outgoingForm.returnCourierDispatchDate).toISOString()
          : new Date().toISOString(),
        destinationDistrict: outgoingForm.destinationDistrict.trim() || null,
        destinationAddress: outgoingForm.destinationAddress.trim() || null,
        receiverName: outgoingForm.receiverName.trim() || null,
        receiverPhone: outgoingForm.receiverPhone.trim()
          ? formatNepalPhone(outgoingForm.receiverPhone)
          : null,
        receiverWhatsapp: outgoingForm.receiverWhatsapp.trim() || null,
        courierOutCharge: outgoingForm.courierOutCharge
          ? Number(outgoingForm.courierOutCharge)
          : null,
        courierOutPaymentStatus: outgoingForm.courierOutPaymentStatus,
        returnCourierNotes: outgoingForm.returnCourierNotes.trim() || null,
      };

      const res: any = await api.post('/couriers/outgoing', payload);
      toast.success(res?.message || 'Outbound courier dispatch recorded.');
      setOutgoingModalOpen(false);
      setCurrentPage(1);
      await Promise.allSettled([fetchData({ background: shipmentsLoadedRef.current, forceFresh: true, pageOverride: 1 }), fetchMetadata()]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to dispatch courier return.');
    } finally {
      setSubmittingOutgoing(false);
    }
  };

  const handleSelectEligibleRepair = (repairId: string) => {
    const rep = eligibleRepairs.find((r) => r.id === repairId);
    if (!rep) return;
    setOutgoingForm((prev) => ({
      ...prev,
      repairId: rep.id,
      receiverName: rep.customerName || rep.customer?.name || '',
      receiverPhone: rep.customerPhone || rep.customer?.phone || '',
      receiverWhatsapp: rep.customerPhone || '',
      destinationDistrict: rep.customer?.district || 'Kathmandu',
      destinationAddress: rep.customerAddress || rep.customer?.address || '',
    }));
  };

  // Single Status Update
  const handleStatusUpdateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedShipment || !statusUpdateForm.status) return;

    setSubmittingStatus(true);
    try {
      const res: any = await api.patch(`/couriers/${selectedShipment.id}/status`, {
        courierType: statusUpdateForm.courierType,
        status: statusUpdateForm.status,
        notes: statusUpdateForm.notes.trim() || null,
      });

      toast.success(res?.message || 'Courier status updated.');
      setStatusModalOpen(false);
      if (detailsModalOpen) {
        await openDetailModal(res?.repair || selectedShipment);
      }
      await fetchData({ background: shipmentsLoadedRef.current, forceFresh: true });
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update shipment status.');
    } finally {
      setSubmittingStatus(false);
    }
  };

  // Bulk Status Update
  const handleBulkStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;

    setSubmittingBulkStatus(true);
    try {
      const res: any = await api.post('/couriers/bulk-status', {
        repairIds: selectedIds,
        status: bulkStatusForm.status,
        courierType: bulkStatusForm.courierType,
        notes: bulkStatusForm.notes.trim() || null,
      });

      toast.success(res?.message || `Updated ${selectedIds.length} shipments.`);
      setBulkStatusModalOpen(false);
      setSelectedIds([]);
      await fetchData({ background: shipmentsLoadedRef.current, forceFresh: true });
    } catch (err: any) {
      toast.error(err?.message || 'Failed to perform bulk status update.');
    } finally {
      setSubmittingBulkStatus(false);
    }
  };

  // Bulk Archive Submit
  const handleBulkArchiveSubmit = async () => {
    if (selectedIds.length === 0 || !canArchive) return;

    setSubmittingArchive(true);
    try {
      const res: any = await api.post('/couriers/bulk-archive', {
        repairIds: selectedIds,
      });

      toast.success(res?.message || `Archived ${selectedIds.length} shipments.`);
      setBulkArchiveModalOpen(false);
      setSelectedIds([]);
      await Promise.allSettled([fetchData({ background: shipmentsLoadedRef.current, forceFresh: true }), fetchMetadata()]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to archive selected shipments.');
    } finally {
      setSubmittingArchive(false);
    }
  };

  // Single Archive Submit
  const handleDeleteSubmit = async () => {
    if (!selectedShipment || !canArchive) return;
    setSubmittingArchive(true);
    try {
      const res: any = await api.delete(`/couriers/${selectedShipment.id}`);
      toast.success(res?.message || 'Courier shipment record archived.');
      setDeleteModalOpen(false);
      setDetailsModalOpen(false);
      await Promise.allSettled([fetchData({ background: shipmentsLoadedRef.current, forceFresh: true }), fetchMetadata()]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to archive courier record.');
    } finally {
      setSubmittingArchive(false);
    }
  };

  // Restore Archived Record
  const handleRestoreShipment = async (shipment: any) => {
    if (!canArchive) return;
    try {
      const res: any = await api.post(`/couriers/${shipment.id}/restore`);
      toast.success(res?.message || 'Courier record restored.');
      if (detailsModalOpen) {
        setDetailsModalOpen(false);
      }
      await Promise.allSettled([fetchData({ background: shipmentsLoadedRef.current, forceFresh: true }), fetchMetadata()]);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to restore shipment record.');
    }
  };

  // Server-backed CSV Export (Full Filtered Dataset or Selected Rows)
  const handleExportCSV = async () => {
    setExportingCsv(true);
    try {
      const params = buildFilterQueryParams(false);
      if (selectedIds.length > 0) {
        params.set('ids', selectedIds.join(','));
      }
      const stamp = format(new Date(), 'yyyyMMdd_HHmm');
      await api.download(`/couriers/export?${params.toString()}`, `MTS_Courier_Shipments_${stamp}.csv`);
      toast.success(
        selectedIds.length > 0
          ? `Exported ${selectedIds.length} selected shipment(s) to CSV.`
          : 'Exported filtered courier shipments to CSV.'
      );
    } catch (err: any) {
      toast.error(err?.message || 'Failed to export courier shipments.');
    } finally {
      setExportingCsv(false);
    }
  };

  const handleToggleSelectAll = () => {
    if (shipments.length > 0 && selectedIds.length === shipments.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(shipments.map((s) => s.id));
    }
  };

  const handleToggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleResetFilters = () => {
    setActiveTab('ALL');
    setViewArchived(false);
    setStatusFilter('ALL');
    setCourierCompanyFilter('ALL');
    setDistrictFilter('ALL');
    setPaymentStatusFilter('ALL');
    setDateRangeFilter('ALL');
    setCustomStartDate('');
    setCustomEndDate('');
    setSearchInput('');
    setDebouncedSearch('');
    setSortBy('latest');
    setCurrentPage(1);
    toast.success('Filters reset to default view.');
  };

  const hasActiveFilters =
    activeTab !== 'ALL' ||
    viewArchived ||
    statusFilter !== 'ALL' ||
    courierCompanyFilter !== 'ALL' ||
    districtFilter !== 'ALL' ||
    paymentStatusFilter !== 'ALL' ||
    dateRangeFilter !== 'ALL' ||
    Boolean(debouncedSearch) ||
    sortBy !== 'latest';

  const openStatusModalFor = (shipment: any) => {
    const view = getShipmentViewFields(shipment, activeTab);
    setSelectedShipment(shipment);
    setStatusUpdateForm({
      courierType: view.direction,
      status: view.status === 'ARCHIVED' ? (view.isOutbound ? 'DISPATCHED' : 'RECEIVED_AT_LAB') : view.status,
      notes: '',
    });
    setStatusModalOpen(true);
  };

  const openEditModalFor = (shipment: any) => {
    setSelectedShipment(shipment);
    setEditModalOpen(true);
  };

  const renderShipmentActionsMenuContent = (shipment: any, view: ReturnType<typeof getShipmentViewFields>) => (
    <DropdownMenuContent
      align="end"
      sideOffset={6}
      className="w-52 z-50 rounded-xl p-1 shadow-xl border-[var(--line)] bg-[var(--surface)]"
    >
      <DropdownMenuItem
        onClick={() => openStatusModalFor(shipment)}
        className="text-xs font-bold py-2 cursor-pointer gap-2"
      >
        <RotateCw className="w-3.5 h-3.5 text-[var(--brand)]" />
        <span>Update Milestone</span>
      </DropdownMenuItem>

      <DropdownMenuItem
        onClick={() => openEditModalFor(shipment)}
        className="text-xs font-bold py-2 cursor-pointer gap-2"
      >
        <Edit3 className="w-3.5 h-3.5 text-[var(--info)]" />
        <span>Edit Shipment Details</span>
      </DropdownMenuItem>

      <DropdownMenuItem
        onClick={() => openWhatsAppModal(shipment, view.isOutbound ? 'DISPATCH' : 'RECEIVED')}
        className="text-xs font-bold py-2 cursor-pointer gap-2 text-[var(--ok)]"
      >
        <MessageSquare className="w-3.5 h-3.5" />
        <span>Send WhatsApp Update</span>
      </DropdownMenuItem>

      <DropdownMenuItem
        onClick={() => {
          setSelectedShipment(shipment);
          setPrintModalOpen(true);
        }}
        className="text-xs font-bold py-2 cursor-pointer gap-2"
      >
        <Printer className="w-3.5 h-3.5 text-[var(--ink-2)]" />
        <span>Print Waybill Label</span>
      </DropdownMenuItem>

      <DropdownMenuItem
        onClick={() => navigate(`/dashboard/repairs/${shipment.id}`)}
        className="text-xs font-bold py-2 cursor-pointer gap-2"
      >
        <FileText className="w-3.5 h-3.5 text-[var(--ink-2)]" />
        <span>View Core Repair Job</span>
      </DropdownMenuItem>

      <DropdownMenuItem
        onClick={() => window.open(`/track?repairNumber=${shipment.repairNumber}`, '_blank', 'noopener,noreferrer')}
        className="text-xs font-bold py-2 cursor-pointer gap-2"
      >
        <ExternalLink className="w-3.5 h-3.5 text-[var(--info)]" />
        <span>Customer Track Link</span>
      </DropdownMenuItem>

      {canArchive && (
        <>
          <DropdownMenuSeparator />
          {viewArchived ? (
            <DropdownMenuItem
              onClick={() => handleRestoreShipment(shipment)}
              className="text-xs font-bold py-2 cursor-pointer gap-2 text-[var(--ok)]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Restore Shipment</span>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onClick={() => {
                setSelectedShipment(shipment);
                setDeleteModalOpen(true);
              }}
              className="text-xs font-bold py-2 cursor-pointer gap-2 text-[var(--bad)]"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Archive Record</span>
            </DropdownMenuItem>
          )}
        </>
      )}
    </DropdownMenuContent>
  );

  return (
    <div className="w-full max-w-[1800px] mx-auto space-y-4 pb-12 min-w-0">
      {/* 1. Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[var(--surface)] p-3.5 sm:p-4 lg:p-5 rounded-2xl border border-[var(--line)] shadow-2xs">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 bg-[var(--brand-fill)] border border-[var(--line-strong)] text-[var(--on-brand)] rounded-xl flex items-center justify-center shrink-0">
            <Truck className="w-5 h-5 text-cyan-400" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-black text-[var(--ink)] tracking-tight">
              Courier Hub
            </h1>
            <p className="text-xs text-[var(--ink-2)] leading-snug mt-0.5 tabular-nums break-words">
              Inbound & outbound consignments · Today:{' '}
              <span className="font-semibold text-[var(--ink-2)]">
                {statsLoaded || !statsError ? `${stats.incomingToday} in / ${stats.outgoingToday} out` : '— in / — out'}
              </span>
              {(statsLoaded || !statsError) && stats.totalCharges > 0 && (
                <span className="hidden sm:inline">
                  {' '}
                  · Freight:{' '}
                  <span className="font-semibold text-[var(--ink-2)]">
                    Rs. {Number(stats.totalCharges).toLocaleString()}
                  </span>
                </span>
              )}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
          <Button
            type="button"
            onClick={() => {
              fetchEligibleRepairs();
              setIncomingMode('NEW');
              setIncomingForm({
                existingRepairId: '',
                customerId: '',
                customerName: '',
                customerPhone: '',
                customerWhatsapp: '',
                customerDistrict: 'Kathmandu',
                customerMunicipality: '',
                customerAddress: '',
                deviceBrand: DEFAULT_DEVICE_BRAND,
                deviceModel: '',
                imeiNumber: '',
                deviceCondition: 'Good (Minor Wear)',
                problemDescription: 'Courier Intake - Diagnostics & Repair',
                accessoriesReceived: '',
                courierCompany: 'Nepal Can Move (NCM)',
                courierTrackingNumber: '',
                senderName: '',
                senderPhone: '',
                senderWhatsapp: '',
                originDistrict: 'Kathmandu',
                originAddress: '',
                courierInCharge: '',
                courierInPaymentStatus: 'UNPAID',
                courierDate: format(new Date(), 'yyyy-MM-dd'),
                courierReceivedDate: format(new Date(), 'yyyy-MM-dd'),
                courierNotes: '',
              });
              setCustomerSuggestions([]);
              setDuplicateAwbWarning(null);
              setIncomingModalOpen(true);
            }}
            className="rounded-xl min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowDownLeft className="w-3.5 h-3.5 stroke-[2.5] shrink-0" />
            <span>Receive Courier</span>
          </Button>

          <Button
            type="button"
            onClick={() => {
              fetchEligibleRepairs();
              setOutgoingForm({
                repairId: '',
                returnCourierCompany: 'Nepal Can Move (NCM)',
                returnCourierTrackingNumber: '',
                returnCourierDispatchDate: format(new Date(), 'yyyy-MM-dd'),
                destinationDistrict: '',
                destinationAddress: '',
                receiverName: '',
                receiverPhone: '',
                receiverWhatsapp: '',
                courierOutCharge: '',
                courierOutPaymentStatus: 'UNPAID',
                returnCourierNotes: '',
              });
              setOutgoingModalOpen(true);
            }}
            className="rounded-xl min-h-[44px] sm:min-h-0 sm:h-9 px-3.5 text-xs font-bold bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] shadow-xs cursor-pointer gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowUpRight className="w-3.5 h-3.5 text-cyan-400 stroke-[2.5] shrink-0" />
            <span>Send Courier</span>
          </Button>
        </div>
      </div>

      {/* 2. Interactive 6-Card KPI Strip */}
      {statsLoading ? (
        <CourierMetricsSkeleton />
      ) : (
        <div className="space-y-2.5">
          {statsError && (
            <ErrorState
              inline
              title={statsLoaded ? "Couldn't refresh summary counts" : "Couldn't load summary counts"}
              message={statsError.message}
              onRetry={statsError.forbidden ? undefined : () => fetchData({ background: statsLoaded, forceFresh: true })}
              isRetrying={loading || refreshing}
            />
          )}
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5 min-w-0">
            <button
              type="button"
              aria-pressed={!viewArchived && statusFilter === 'ALL'}
              onClick={() => handleCardClick('TOTAL')}
              className={cn(
                'text-left p-3.5 rounded-xl border transition-colors cursor-pointer bg-[var(--surface)] shadow-2xs min-w-0',
                !viewArchived && statusFilter === 'ALL'
                  ? 'border-[var(--line-strong)] ring-1 ring-slate-900/20 bg-[var(--raised)]'
                  : 'border-[var(--line)] hover:border-[var(--line-strong)]'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--ink-2)] uppercase tracking-wider">
                  Total Active
                </span>
                <Layers className="w-3.5 h-3.5 text-[var(--ink-3)] shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-xl font-black text-[var(--ink)]">
                  {statsLoaded || !statsError ? stats.totalShipments : '—'}
                </span>
                <span className="text-[11px] font-semibold text-[var(--ink-3)]">
                  Parcels
                </span>
              </div>
            </button>

            <button
              type="button"
              aria-pressed={!viewArchived && statusFilter === 'IN_TRANSIT'}
              onClick={() => handleCardClick('IN_TRANSIT')}
              className={cn(
                'text-left p-3.5 rounded-xl border transition-colors cursor-pointer bg-[var(--surface)] shadow-2xs min-w-0',
                !viewArchived && statusFilter === 'IN_TRANSIT'
                  ? 'border-[var(--brand)]/50 ring-1 ring-[var(--brand)]/30 bg-[var(--brand-soft)]'
                  : 'border-[var(--line)] hover:border-[var(--brand)]/30'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--brand)] uppercase tracking-wider">
                  In Transit
                </span>
                <Truck className="w-3.5 h-3.5 text-[var(--brand)] shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-xl font-black text-[var(--ink)]">
                  {statsLoaded || !statsError ? stats.inTransit : '—'}
                </span>
                <span className="text-[11px] font-semibold text-[var(--brand)]">
                  Moving
                </span>
              </div>
            </button>

            <button
              type="button"
              aria-pressed={!viewArchived && statusFilter === 'RECEIVED_AT_LAB'}
              onClick={() => handleCardClick('RECEIVED_AT_LAB')}
              className={cn(
                'text-left p-3.5 rounded-xl border transition-colors cursor-pointer bg-[var(--surface)] shadow-2xs min-w-0',
                !viewArchived && statusFilter === 'RECEIVED_AT_LAB'
                  ? 'border-cyan-600 ring-1 ring-[var(--brand)]/30 bg-[var(--info-soft)]'
                  : 'border-[var(--line)] hover:border-[var(--info)]/30'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--info)] uppercase tracking-wider">
                  Received
                </span>
                <Package className="w-3.5 h-3.5 text-[var(--info)] shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-xl font-black text-[var(--ink)]">
                  {statsLoaded || !statsError ? stats.receivedAtLab : '—'}
                </span>
                <span className="text-[11px] font-semibold text-[var(--info)]">
                  At Lab
                </span>
              </div>
            </button>

            <button
              type="button"
              aria-pressed={!viewArchived && statusFilter === 'READY_FOR_DISPATCH'}
              onClick={() => handleCardClick('READY_FOR_DISPATCH')}
              className={cn(
                'text-left p-3.5 rounded-xl border transition-colors cursor-pointer bg-[var(--surface)] shadow-2xs min-w-0',
                !viewArchived && statusFilter === 'READY_FOR_DISPATCH'
                  ? 'border-amber-600 ring-1 ring-[var(--warn)]/30 bg-[var(--warn-soft)]'
                  : 'border-[var(--line)] hover:border-[var(--warn)]/30'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--warn)] uppercase tracking-wider">
                  Ready
                </span>
                <Clock className="w-3.5 h-3.5 text-[var(--warn)] shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-xl font-black text-[var(--ink)]">
                  {statsLoaded || !statsError ? stats.readyForDispatch : '—'}
                </span>
                <span className="text-[11px] font-semibold text-[var(--warn)]">
                  Dispatch
                </span>
              </div>
            </button>

            <button
              type="button"
              aria-pressed={!viewArchived && statusFilter === 'DISPATCHED'}
              onClick={() => handleCardClick('DISPATCHED')}
              className={cn(
                'text-left p-3.5 rounded-xl border transition-colors cursor-pointer bg-[var(--surface)] shadow-2xs min-w-0',
                !viewArchived && statusFilter === 'DISPATCHED'
                  ? 'border-blue-600 ring-1 ring-[var(--brand)]/30 bg-[var(--info-soft)]'
                  : 'border-[var(--line)] hover:border-[var(--info)]/30'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--info)] uppercase tracking-wider">
                  Dispatched
                </span>
                <Send className="w-3.5 h-3.5 text-[var(--info)] shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-xl font-black text-[var(--ink)]">
                  {statsLoaded || !statsError ? stats.dispatched : '—'}
                </span>
                <span className="text-[11px] font-semibold text-[var(--info)]">
                  Outbound
                </span>
              </div>
            </button>

            <button
              type="button"
              aria-pressed={!viewArchived && statusFilter === 'DELIVERED'}
              onClick={() => handleCardClick('DELIVERED')}
              className={cn(
                'text-left p-3.5 rounded-xl border transition-colors cursor-pointer bg-[var(--surface)] shadow-2xs min-w-0',
                !viewArchived && statusFilter === 'DELIVERED'
                  ? 'border-emerald-600 ring-1 ring-[var(--ok)]/30 bg-[var(--ok-soft)]'
                  : 'border-[var(--line)] hover:border-[var(--ok)]/30'
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--ok)] uppercase tracking-wider">
                  Delivered
                </span>
                <CheckCircle2 className="w-3.5 h-3.5 text-[var(--ok)] shrink-0" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
                <span className="text-xl font-black text-[var(--ink)]">
                  {statsLoaded || !statsError ? stats.delivered : '—'}
                </span>
                <span className="text-[11px] font-semibold text-[var(--ok)]">
                  Completed
                </span>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* 3. Main Filter & Control Toolbar */}
      <Card className="rounded-2xl border-[var(--line)] bg-[var(--surface)] p-3 sm:p-3.5 shadow-2xs space-y-3">
        <div className="flex flex-col 2xl:flex-row 2xl:items-center justify-between gap-2.5 min-w-0">
          {/* Direction Tabs (+ Archived switcher when applicable) */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-1 p-1 bg-[var(--raised)] rounded-xl border border-[var(--line)] w-full sm:w-fit shrink-0">
            <button
              type="button"
              onClick={() => {
                setViewArchived(false);
                setActiveTab('ALL');
                setCurrentPage(1);
              }}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer tabular-nums whitespace-nowrap flex-1 sm:flex-none min-h-[36px] sm:min-h-0',
                !viewArchived && activeTab === 'ALL'
                  ? 'bg-[var(--surface)] text-[var(--ink)] shadow-2xs'
                  : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
              )}
            >
              All ({statsLoaded || !statsError ? (stats.allShipmentsCount ?? stats.totalShipments) : '—'})
            </button>
            <button
              type="button"
              onClick={() => {
                setViewArchived(false);
                setActiveTab('INCOMING');
                setCurrentPage(1);
              }}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 tabular-nums whitespace-nowrap flex-1 sm:flex-none min-h-[36px] sm:min-h-0',
                !viewArchived && activeTab === 'INCOMING'
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
              )}
            >
              <ArrowDownLeft className="w-3 h-3 stroke-[2.5] shrink-0" />
              <span>Inbound ({statsLoaded || !statsError ? stats.incomingTotal : '—'})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setViewArchived(false);
                setActiveTab('OUTGOING');
                setCurrentPage(1);
              }}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 tabular-nums whitespace-nowrap flex-1 sm:flex-none min-h-[36px] sm:min-h-0',
                !viewArchived && activeTab === 'OUTGOING'
                  ? 'bg-[var(--brand-fill)] text-[var(--on-brand)] shadow-2xs'
                  : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
              )}
            >
              <ArrowUpRight className="w-3 h-3 stroke-[2.5] shrink-0" />
              <span>Outbound ({statsLoaded || !statsError ? stats.outgoingTotal : '—'})</span>
            </button>
            {canArchive && stats.archivedCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  setViewArchived((prev) => !prev);
                  setActiveTab('ALL');
                  setCurrentPage(1);
                }}
                className={cn(
                  'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 tabular-nums whitespace-nowrap min-h-[36px] sm:min-h-0',
                  viewArchived
                    ? 'bg-rose-600 text-white shadow-2xs'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                )}
              >
                <Archive className="w-3 h-3 shrink-0" />
                <span>Archived ({stats.archivedCount})</span>
              </button>
            )}
          </div>

          {/* Search & Actions */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 flex-1 min-w-0 justify-start 2xl:justify-end">
            <div className="relative flex-1 basis-full sm:basis-auto min-w-0 sm:min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--ink-3)] pointer-events-none" />
              <Input
                type="text"
                aria-label="Search courier shipments"
                placeholder="Search AWB, repair #, customer, phone, IMEI, district..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="h-10 sm:h-9 pl-8 pr-8 rounded-xl bg-[var(--raised)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label="Clear search query"
                  onClick={() => {
                    setSearchInput('');
                    setDebouncedSearch('');
                    setCurrentPage(1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--ink-3)] hover:text-[var(--ink-2)] cursor-pointer p-0.5"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <Select
              value={statusFilter}
              onValueChange={(v) => {
                setStatusFilter(v);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger
                aria-label="Filter by shipment status"
                className="h-10 sm:h-9 w-full min-[420px]:w-[calc(50%-4px)] sm:w-[155px] lg:w-[165px] shrink-0 rounded-xl bg-[var(--raised)] border-[var(--line)] text-xs font-bold text-[var(--ink)]"
              >
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                {ALL_STATUS_FILTER_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-xs font-medium">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowAdvancedFilters((prev) => !prev)}
              className={cn(
                'h-10 sm:h-9 rounded-xl border-[var(--line)] text-xs font-bold cursor-pointer gap-1.5 whitespace-nowrap shrink-0 flex-1 min-[420px]:flex-none',
                showAdvancedFilters ||
                  courierCompanyFilter !== 'ALL' ||
                  districtFilter !== 'ALL' ||
                  paymentStatusFilter !== 'ALL' ||
                  dateRangeFilter !== 'ALL'
                  ? 'bg-[var(--info-soft)] border-[var(--info)]/30 text-[var(--info)]'
                  : 'bg-[var(--raised)] hover:bg-[var(--raised)] text-[var(--ink-2)]'
              )}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" />
              <span>Filters</span>
              {showAdvancedFilters ? (
                <ChevronUp className="w-3 h-3 shrink-0" />
              ) : (
                <ChevronDown className="w-3 h-3 shrink-0" />
              )}
            </Button>

            <Tooltip content="Export filtered shipments to CSV" side="top">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={exportingCsv}
                onClick={handleExportCSV}
                className="h-10 sm:h-9 rounded-xl border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--raised)] text-xs font-bold text-[var(--ink-2)] cursor-pointer gap-1.5 whitespace-nowrap shrink-0"
              >
                {exportingCsv ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-[var(--ink-2)] shrink-0" />
                )}
                <span>Export CSV</span>
              </Button>
            </Tooltip>

            <Tooltip content="Refresh courier data" side="top">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => fetchData({ background: shipmentsLoadedRef.current, forceFresh: true })}
                className="h-10 w-10 sm:h-9 sm:w-9 rounded-xl border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--raised)] shrink-0 cursor-pointer"
                aria-label="Refresh courier data"
              >
                <RotateCw
                  aria-hidden="true"
                  className={cn(
                    'w-3.5 h-3.5 text-[var(--ink-2)]',
                    (loading || refreshing) && 'animate-spin motion-reduce:animate-none'
                  )}
                />
              </Button>
            </Tooltip>
          </div>
        </div>

        {/* Collapsible Advanced Filters Drawer */}
        {showAdvancedFilters && (
          <div className="pt-3 border-t border-[var(--line)] grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-[var(--ink-2)] uppercase tracking-wider">
                Courier Partner
              </label>
              <Select
                value={courierCompanyFilter}
                onValueChange={(v) => {
                  setCourierCompanyFilter(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-8.5 rounded-lg bg-[var(--raised)] border-[var(--line)] text-xs font-semibold text-[var(--ink)]">
                  <SelectValue placeholder="All Companies" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="ALL">All Partners</SelectItem>
                  {filtersMetadata.courierCompanies.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-[var(--ink-2)] uppercase tracking-wider">
                District
              </label>
              <Select
                value={districtFilter}
                onValueChange={(v) => {
                  setDistrictFilter(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-8.5 rounded-lg bg-[var(--raised)] border-[var(--line)] text-xs font-semibold text-[var(--ink)]">
                  <SelectValue placeholder="All Districts" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="ALL">All Districts</SelectItem>
                  {filtersMetadata.districts.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-[var(--ink-2)] uppercase tracking-wider">
                Payment Status
              </label>
              <Select
                value={paymentStatusFilter}
                onValueChange={(v) => {
                  setPaymentStatusFilter(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-8.5 rounded-lg bg-[var(--raised)] border-[var(--line)] text-xs font-semibold text-[var(--ink)]">
                  <SelectValue placeholder="All Payment Status" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="ALL">All Payment Status</SelectItem>
                  <SelectItem value="PAID">PAID</SelectItem>
                  <SelectItem value="UNPAID">UNPAID</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-[var(--ink-2)] uppercase tracking-wider">
                Date Range
              </label>
              <Select
                value={dateRangeFilter}
                onValueChange={(v) => {
                  setDateRangeFilter(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-8.5 rounded-lg bg-[var(--raised)] border-[var(--line)] text-xs font-semibold text-[var(--ink)]">
                  <SelectValue placeholder="Date Range" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="ALL">All Time</SelectItem>
                  <SelectItem value="TODAY">Today</SelectItem>
                  <SelectItem value="YESTERDAY">Yesterday</SelectItem>
                  <SelectItem value="LAST_7_DAYS">Last 7 Days</SelectItem>
                  <SelectItem value="LAST_30_DAYS">Last 30 Days</SelectItem>
                  <SelectItem value="CUSTOM">Custom Date Range</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold text-[var(--ink-2)] uppercase tracking-wider">
                Sort By
              </label>
              <Select
                value={sortBy}
                onValueChange={(v) => {
                  setSortBy(v);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-8.5 rounded-lg bg-[var(--raised)] border-[var(--line)] text-xs font-semibold text-[var(--ink)]">
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="latest">Latest Updated First</SelectItem>
                  <SelectItem value="oldest">Oldest First</SelectItem>
                  <SelectItem value="customer">Customer Name (A-Z)</SelectItem>
                  <SelectItem value="district">District (A-Z)</SelectItem>
                  <SelectItem value="status">Status Milestone</SelectItem>
                  <SelectItem value="dispatchDate">Dispatch / Received Date</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {dateRangeFilter === 'CUSTOM' && (
              <div className="min-[420px]:col-span-2 sm:col-span-3 lg:col-span-5 flex flex-wrap items-center gap-3 p-2.5 rounded-xl bg-[var(--raised)] border border-[var(--line)]">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[var(--ink-2)]">From:</span>
                  <Input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => {
                      setCustomStartDate(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="h-8 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-[var(--ink-2)]">To:</span>
                  <Input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => {
                      setCustomEndDate(e.target.value);
                      setCurrentPage(1);
                    }}
                    className="h-8 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs"
                  />
                </div>
              </div>
            )}

            {hasActiveFilters && (
              <div className="min-[420px]:col-span-2 sm:col-span-3 lg:col-span-5 flex justify-end pt-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleResetFilters}
                  className="h-7 text-xs font-bold text-[var(--bad)] hover:bg-[var(--bad-soft)] cursor-pointer"
                >
                  Reset All Filters
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* 4. Bulk Action Toolbar */}
      {selectedIds.length > 0 && (
        <div className="sticky top-2 z-30 flex flex-wrap items-center justify-between gap-2.5 p-3 bg-[var(--surface)] text-[var(--ink)] rounded-2xl shadow-[var(--shadow)] border border-[var(--line-strong)]">
          <div className="flex items-center gap-2 text-xs font-bold pl-1 tabular-nums">
            <CheckSquare className="w-4 h-4 text-[var(--brand)] shrink-0" />
            <span>
              {selectedIds.length} shipment{selectedIds.length > 1 ? 's' : ''} selected
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setBulkStatusForm({
                  status: 'IN_TRANSIT',
                  courierType: activeTab === 'INCOMING' ? 'INCOMING' : activeTab === 'OUTGOING' ? 'OUTGOING' : 'AUTO',
                  notes: '',
                });
                setBulkStatusModalOpen(true);
              }}
              className="h-8 rounded-xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] text-xs font-bold cursor-pointer gap-1.5"
            >
              <RotateCw className="w-3 h-3" />
              <span>Update Status</span>
            </Button>

            {canArchive && !viewArchived && (
              <Button
                type="button"
                size="sm"
                onClick={() => setBulkArchiveModalOpen(true)}
                className="h-8 rounded-xl bg-[var(--bad-soft)] text-[var(--bad)] border border-[var(--line)] hover:border-[var(--bad)] text-xs font-bold cursor-pointer gap-1.5"
              >
                <Trash2 className="w-3 h-3" />
                <span>Archive</span>
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleExportCSV}
              className="h-8 rounded-xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-bold hover:border-[var(--line-strong)] cursor-pointer gap-1.5"
            >
              <Download className="w-3 h-3" />
              <span>Export</span>
            </Button>

            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setSelectedIds([])}
              className="h-8 rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)] text-xs font-bold cursor-pointer"
            >
              Clear
            </Button>
          </div>
        </div>
      )}

      {/* 5. Main Shipments Table (lg+) & Mobile/Tablet Cards (< lg) */}
      {!loading && shipmentsError && shipmentsLoaded && shipments.length > 0 && (
        <ErrorState
          inline
          title="Couldn't refresh courier shipments"
          message={shipmentsError.message}
          onRetry={shipmentsError.forbidden ? undefined : () => fetchData({ background: true, forceFresh: true })}
          isRetrying={refreshing}
        />
      )}
      {loading ? (
        <CourierRecordsSkeleton rows={8} />
      ) : shipmentsError && (!shipmentsLoaded || shipments.length === 0) ? (
        <Card className="rounded-2xl border-[var(--line)] bg-[var(--surface)] p-4 sm:p-6 shadow-2xs">
          <ErrorState
            compact
            title="Couldn't load courier shipments"
            message={shipmentsError.message}
            onRetry={shipmentsError.forbidden ? undefined : () => fetchData({ forceFresh: true })}
            isRetrying={loading || refreshing}
          />
        </Card>
      ) : shipments.length === 0 ? (
        <Card className="rounded-2xl border-[var(--line)] bg-[var(--surface)] p-4 shadow-2xs">
          <div className="p-8 sm:p-12 text-center border border-dashed border-[var(--line)] rounded-xl bg-[var(--raised)] space-y-3">
            <Truck className="w-9 h-9 mx-auto text-[var(--ink-3)]" />
            <div className="space-y-1">
              <p className="text-sm font-bold text-[var(--ink)]">
                {viewArchived ? 'No archived courier records' : 'No matching courier shipments'}
              </p>
              <p className="text-xs text-[var(--ink-2)] max-w-md mx-auto">
                {hasActiveFilters
                  ? 'Try broadening your search terms or clearing active filter criteria.'
                  : 'Register an inbound package or dispatch a completed repair to begin tracking.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleResetFilters}
                  className="rounded-xl h-8.5 text-xs font-bold border-[var(--line)] cursor-pointer"
                >
                  Reset Filters
                </Button>
              )}
              {!viewArchived && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    fetchEligibleRepairs();
                    setIncomingModalOpen(true);
                  }}
                  className="rounded-xl h-8.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                >
                  + Receive Courier
                </Button>
              )}
            </div>
          </div>
        </Card>
      ) : (
        <>
          {/* Desktop & Small Laptop 9-Column Table (lg+) — Fits all 9 columns with zero horizontal scroll */}
          <div
            aria-busy={isSearchPending || refreshing}
            className={cn(
              'hidden lg:block min-w-0 w-full bg-[var(--surface)] rounded-2xl border border-[var(--line)] shadow-2xs overflow-hidden transition-opacity',
              isSearchPending && 'opacity-60 pointer-events-none select-none'
            )}
          >
            <div className="mts-table-scroll">
              <table
                className={cn(
                  'w-full lg:table-fixed text-left text-xs border-collapse',
                  isCollapsed ? 'lg:min-w-0' : 'lg:min-w-[860px] xl:min-w-0'
                )}
              >
                <thead>
                  <tr className="bg-[var(--raised)] border-b border-[var(--line)] text-[var(--ink-2)] font-extrabold uppercase tracking-wider text-[10px]">
                    <th className="py-2.5 pl-2 pr-1 w-[32px] text-center">
                      <input
                        type="checkbox"
                        aria-label="Select all shipments on current page"
                        checked={shipments.length > 0 && selectedIds.length === shipments.length}
                        onChange={handleToggleSelectAll}
                        className="rounded border-[var(--line-strong)] cursor-pointer align-middle"
                      />
                    </th>
                    <th className="py-2.5 px-1 w-[54px] xl:w-[56px]">Leg</th>
                    <th className="py-2.5 px-2 xl:px-2.5 w-[14%]">Repair & Device</th>
                    <th className="py-2.5 px-2 xl:px-2.5 w-[16%]">Customer & Contact</th>
                    <th className="py-2.5 px-2 xl:px-2.5 w-[9%]">District</th>
                    <th className="py-2.5 px-2 xl:px-2.5 w-[15%]">Partner & AWB</th>
                    <th className="py-2.5 px-2 xl:px-2.5 w-[11%]">Milestone</th>
                    <th className="py-2.5 px-1.5 w-[74px] xl:w-[80px]">Charge</th>
                    <th className="py-2.5 pl-1 pr-2 xl:pr-2.5 w-[120px] xl:w-[136px] text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)] text-[var(--ink)]">
                  {shipments.map((shipment) => {
                    const view = getShipmentViewFields(shipment, activeTab);
                    const isSelected = selectedIds.includes(shipment.id);
                    const deviceLabel = formatDeviceName(shipment.deviceBrand, shipment.deviceModel).fullName;

                    return (
                      <tr
                        key={shipment.id}
                        className={cn(
                          'hover:bg-[var(--raised)] transition-colors group',
                          isSelected && 'bg-[var(--info-soft)]'
                        )}
                      >
                        <td className="py-2.5 pl-2 pr-1 text-center align-middle">
                          <input
                            type="checkbox"
                            aria-label={`Select shipment ${shipment.repairNumber}`}
                            checked={isSelected}
                            onChange={() => handleToggleSelectOne(shipment.id)}
                            className="rounded border-[var(--line-strong)] cursor-pointer align-middle"
                          />
                        </td>

                        <td className="py-2.5 px-1 align-middle">
                          <div className="flex flex-col gap-0.5 items-start">
                            {view.isOutbound ? (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[var(--brand-fill)] text-[var(--on-brand)] border border-[var(--line-strong)] whitespace-nowrap">
                                <ArrowUpRight className="w-2.5 h-2.5 text-cyan-400 stroke-[2.5] shrink-0" />
                                <span>OUT</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--ok)]/30 whitespace-nowrap">
                                <ArrowDownLeft className="w-2.5 h-2.5 stroke-[2.5] shrink-0" />
                                <span>IN</span>
                              </span>
                            )}
                            {view.hasBothLegs && (
                              <span className="text-[9px] font-semibold text-[var(--ink-3)] whitespace-nowrap">
                                2-Way
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-2 xl:px-2.5 align-middle min-w-0">
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-1 min-w-0">
                              <Tooltip content={`#${shipment.repairNumber}`} side="top">
                                <button
                                  type="button"
                                  onClick={() => openDetailModal(shipment)}
                                  className="font-mono font-extrabold text-[var(--ink)] hover:text-[var(--info)] text-[11px] xl:text-xs tabular-nums cursor-pointer truncate min-w-0"
                                >
                                  #{shipment.repairNumber}
                                </button>
                              </Tooltip>
                              <Tooltip content="Copy Repair Number" side="top">
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard(shipment.repairNumber, `rep-${shipment.id}`)}
                                  className="text-[var(--ink-3)] hover:text-[var(--ink-2)] cursor-pointer p-0.5 shrink-0"
                                  aria-label={`Copy repair number ${shipment.repairNumber}`}
                                >
                                  {copiedId === `rep-${shipment.id}` ? (
                                    <Check className="w-3 h-3 text-[var(--ok)] shrink-0" />
                                  ) : (
                                    <Copy className="w-3 h-3 shrink-0" />
                                  )}
                                </button>
                              </Tooltip>
                            </div>
                            <Tooltip content={deviceLabel || 'Device'} side="top" maxWidth={240}>
                              <span className="text-[11px] font-medium text-[var(--ink-2)] block truncate">
                                {deviceLabel || 'Device'}
                              </span>
                            </Tooltip>
                          </div>
                        </td>

                        <td className="py-2.5 px-2 xl:px-2.5 align-middle min-w-0">
                          <div className="space-y-1 min-w-0">
                            <Tooltip content={view.contactName} side="top" maxWidth={240}>
                              <span className="font-bold text-[var(--ink)] block truncate text-xs">
                                {view.contactName}
                              </span>
                            </Tooltip>
                            {view.contactPhone && (
                              <div className="flex items-center gap-1 min-w-0">
                                <Tooltip content={`Call ${view.contactPhone}`} side="top">
                                  <button
                                    type="button"
                                    onClick={() => handleDirectCall(view.contactPhone)}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[var(--raised)] hover:bg-[var(--line)] text-[var(--ink-2)] font-mono font-semibold text-[10px] cursor-pointer tabular-nums min-w-0 truncate"
                                  >
                                    <Phone className="w-2.5 h-2.5 text-[var(--ok)] shrink-0" />
                                    <span className="truncate">{view.contactPhone}</span>
                                  </button>
                                </Tooltip>
                                <Tooltip content="Send WhatsApp Update" side="top">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openWhatsAppModal(shipment, view.isOutbound ? 'DISPATCH' : 'RECEIVED')
                                    }
                                    className="p-1 rounded bg-[var(--ok-soft)] hover:bg-[var(--ok-soft)] text-[var(--ok)] cursor-pointer shrink-0"
                                    aria-label={`Send WhatsApp update for ${shipment.repairNumber}`}
                                  >
                                    <MessageSquare className="w-3 h-3 shrink-0" />
                                  </button>
                                </Tooltip>
                              </div>
                            )}
                          </div>
                        </td>

                        <td className="py-2.5 px-2 xl:px-2.5 align-middle min-w-0">
                          <div className="flex items-center gap-1 text-[var(--ink-2)] text-xs min-w-0">
                            <MapPin className="w-3 h-3 text-[var(--ink-3)] shrink-0" />
                            <Tooltip content={view.district} side="top">
                              <span className="truncate">
                                {view.district}
                              </span>
                            </Tooltip>
                          </div>
                        </td>

                        <td className="py-2.5 px-2 xl:px-2.5 align-middle min-w-0">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-1 min-w-0">
                              <Tooltip content={view.courierName || 'Pending Partner'} side="top">
                                <strong className="font-bold text-[var(--ink)] text-xs truncate min-w-0">
                                  {view.courierName || 'Pending Partner'}
                                </strong>
                              </Tooltip>
                              {isNepalCanMove(view.courierName) && (
                                <Tooltip content="Open Nepal Can Move Tracking Portal" side="top">
                                  <a
                                    href={NCM_TRACKING_URL}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[var(--ok)] hover:text-[var(--ok)] shrink-0"
                                    aria-label="Open Nepal Can Move Tracking Portal"
                                  >
                                    <ExternalLink className="w-3 h-3 shrink-0" />
                                  </a>
                                </Tooltip>
                              )}
                            </div>
                            <div className="flex items-center gap-1 min-w-0">
                              <Tooltip content={view.trackingNo || 'No AWB'} side="top">
                                <span className="font-mono text-[10.5px] font-bold text-[var(--brand)] bg-[var(--brand-soft)] px-1.5 py-0.5 rounded border border-[var(--brand)]/30 tabular-nums truncate min-w-0">
                                  {view.trackingNo || 'No AWB'}
                                </span>
                              </Tooltip>
                              {view.trackingNo && (
                                <Tooltip content="Copy AWB Number" side="top">
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(view.trackingNo, `awb-${shipment.id}`)}
                                    className="text-[var(--ink-3)] hover:text-[var(--ink-2)] cursor-pointer p-0.5 shrink-0"
                                    aria-label={`Copy AWB ${view.trackingNo}`}
                                  >
                                    {copiedId === `awb-${shipment.id}` ? (
                                      <Check className="w-3 h-3 text-[var(--ok)] shrink-0" />
                                    ) : (
                                      <Copy className="w-3 h-3 shrink-0" />
                                    )}
                                  </button>
                                </Tooltip>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="py-2.5 px-2 xl:px-2.5 align-middle min-w-0">
                          <Tooltip content={formatMilestoneLabel(view.status)} side="top">
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px] font-bold px-2 py-0.5 rounded-full border max-w-full whitespace-normal text-center leading-tight',
                                getStatusToneClasses(view.status)
                              )}
                            >
                              {formatMilestoneLabel(view.status)}
                            </Badge>
                          </Tooltip>
                        </td>

                        <td className="py-2.5 px-1.5 whitespace-nowrap align-middle">
                          <div className="space-y-0.5 text-[11px] tabular-nums">
                            <span className="font-mono font-bold text-[var(--ink)] block">
                              {view.charge !== null && view.charge > 0
                                ? `Rs. ${view.charge.toLocaleString()}`
                                : '—'}
                            </span>
                            <span
                              className={cn(
                                'text-[9.5px] font-extrabold uppercase block',
                                view.paymentStatus === 'PAID'
                                  ? 'text-[var(--ok)]'
                                  : 'text-[var(--warn)]'
                              )}
                            >
                              {view.paymentStatus}
                            </span>
                          </div>
                        </td>

                        <td className="py-2.5 pl-1 pr-2 xl:pr-2.5 text-right whitespace-nowrap align-middle">
                          <div className="flex items-center justify-end gap-0.5 xl:gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => openDetailModal(shipment)}
                              className="h-7 px-1.5 xl:px-2 rounded-lg text-[11px] xl:text-xs font-bold text-[var(--ink-2)] hover:bg-[var(--raised)] cursor-pointer shrink-0"
                            >
                              <Eye className="w-3 h-3 mr-1 shrink-0" /> View
                            </Button>

                            <Tooltip content="Edit Shipment" side="top">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => openEditModalFor(shipment)}
                                className="h-7 w-6 xl:w-7 rounded-lg text-[var(--ink-2)] hover:text-[var(--info)] hover:bg-[var(--raised)] cursor-pointer shrink-0"
                                aria-label={`Edit shipment ${shipment.repairNumber}`}
                              >
                                <Edit3 className="w-3.5 h-3.5 shrink-0" />
                              </Button>
                            </Tooltip>

                            <DropdownMenu>
                              <Tooltip content="More actions" side="top">
                                <DropdownMenuTrigger
                                  aria-label={`More actions for ${shipment.repairNumber}`}
                                  className="h-7 w-6 xl:w-7 rounded-lg text-[var(--ink-2)] hover:bg-[var(--raised)] flex items-center justify-center cursor-pointer outline-none shrink-0"
                                >
                                  <MoreVertical className="w-3.5 h-3.5 shrink-0" />
                                </DropdownMenuTrigger>
                              </Tooltip>
                              {renderShipmentActionsMenuContent(shipment, view)}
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

          {/* Mobile & Tablet Stacked Card View (< lg: 320px–1023px) */}
          <div
            aria-busy={isSearchPending || refreshing}
            className={cn(
              'lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3 transition-opacity',
              isSearchPending && 'opacity-60 pointer-events-none select-none'
            )}
          >
            {shipments.map((shipment) => {
              const view = getShipmentViewFields(shipment, activeTab);
              const isSelected = selectedIds.includes(shipment.id);
              const deviceLabel = formatDeviceName(shipment.deviceBrand, shipment.deviceModel).fullName;

              return (
                <div
                  key={shipment.id}
                  className={cn(
                    'p-3.5 sm:p-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-2xs space-y-3 transition-colors min-w-0',
                    isSelected && 'border-[var(--info)]/50 bg-[var(--info-soft)]'
                  )}
                >
                  {/* Top Section: Selection, LEG badge, Repair ID + Copy, Device Model, Milestone Pill */}
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        aria-label={`Select shipment ${shipment.repairNumber}`}
                        checked={isSelected}
                        onChange={() => handleToggleSelectOne(shipment.id)}
                        className="mt-1 h-4 w-4 rounded border-[var(--line-strong)] cursor-pointer shrink-0"
                      />
                      <div className="flex flex-col items-start gap-0.5 shrink-0 pt-0.5">
                        {view.isOutbound ? (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[var(--brand-fill)] text-[var(--on-brand)] border border-[var(--line-strong)]">
                            <ArrowUpRight className="w-2.5 h-2.5 text-cyan-400 stroke-[2.5]" />
                            <span>OUT</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--ok)]/30">
                            <ArrowDownLeft className="w-2.5 h-2.5 stroke-[2.5]" />
                            <span>IN</span>
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 min-w-0">
                          <Tooltip content={`#${shipment.repairNumber}`} side="top">
                            <button
                              type="button"
                              onClick={() => openDetailModal(shipment)}
                              className="font-mono font-black text-[var(--ink)] hover:text-[var(--info)] text-xs truncate cursor-pointer tabular-nums"
                            >
                              #{shipment.repairNumber}
                            </button>
                          </Tooltip>
                          <Tooltip content="Copy Repair ID" side="top">
                            <button
                              type="button"
                              onClick={() => copyToClipboard(shipment.repairNumber, `mob-rep-${shipment.id}`)}
                              className="text-[var(--ink-3)] hover:text-[var(--ink-2)] p-1 -my-1 rounded cursor-pointer shrink-0"
                              aria-label={`Copy repair number ${shipment.repairNumber}`}
                            >
                              {copiedId === `mob-rep-${shipment.id}` ? (
                                <Check className="w-3.5 h-3.5 text-[var(--ok)]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </Tooltip>
                        </div>
                        <Tooltip content={deviceLabel || 'Device Model'} side="top" maxWidth={260}>
                          <p className="text-xs font-medium text-[var(--ink-2)] break-words leading-snug mt-0.5">
                            {deviceLabel || 'Device Model'}
                          </p>
                        </Tooltip>
                      </div>
                    </div>

                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10.5px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 whitespace-nowrap',
                        getStatusToneClasses(view.status)
                      )}
                    >
                      {formatMilestoneLabel(view.status)}
                    </Badge>
                  </div>

                  {/* Middle Section: Customer Name, Clickable Phone Badge, District, Partner & AWB */}
                  <div className="pt-2.5 border-t border-[var(--line)] space-y-2 text-xs min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 min-w-0">
                      <span className="font-bold text-[var(--ink)] break-words min-w-0">
                        {view.contactName}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ink-2)] shrink-0">
                        <MapPin className="w-3 h-3 shrink-0" />
                        <span>{view.district}</span>
                      </span>
                    </div>

                    {view.contactPhone && (
                      <div className="flex flex-wrap items-center gap-2">
                        <Tooltip content={`Call ${view.contactPhone}`} side="top">
                          <button
                            type="button"
                            onClick={() => handleDirectCall(view.contactPhone)}
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-lg bg-[var(--raised)] hover:bg-[var(--line)] text-[var(--ink)] font-mono font-semibold text-xs cursor-pointer tabular-nums"
                          >
                            <Phone className="w-3.5 h-3.5 text-[var(--ok)] shrink-0" />
                            <span>{view.contactPhone}</span>
                          </button>
                        </Tooltip>
                        <Tooltip content="Send WhatsApp Update" side="top">
                          <button
                            type="button"
                            onClick={() =>
                              openWhatsAppModal(shipment, view.isOutbound ? 'DISPATCH' : 'RECEIVED')
                            }
                            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-lg bg-[var(--ok-soft)] hover:bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--ok)]/30 text-xs font-bold cursor-pointer"
                            aria-label={`Send WhatsApp update for ${shipment.repairNumber}`}
                          >
                            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                            <span>WhatsApp</span>
                          </button>
                        </Tooltip>
                      </div>
                    )}

                    <div className="p-2.5 rounded-xl bg-[var(--raised)] border border-[var(--line)] flex flex-wrap items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-bold text-[var(--ink)] text-xs break-words">
                          {view.courierName || 'Pending Partner'}
                        </span>
                        {isNepalCanMove(view.courierName) && (
                          <Tooltip content="Open Nepal Can Move Tracking Portal" side="top">
                            <a
                              href={NCM_TRACKING_URL}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--ok)] hover:bg-[var(--ok-soft)] shrink-0"
                              aria-label="Open Nepal Can Move Tracking Portal"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </Tooltip>
                        )}
                      </div>

                      <div className="flex items-center gap-1 min-w-0">
                        <Tooltip content={view.trackingNo || 'No AWB'} side="top">
                          <span className="font-mono text-[11px] font-bold text-[var(--brand)] bg-[var(--brand-soft)] border border-[var(--brand)]/30 px-2 py-0.5 rounded-md tabular-nums break-all">
                            AWB: {view.trackingNo || 'N/A'}
                          </span>
                        </Tooltip>
                        {view.trackingNo && (
                          <Tooltip content="Copy AWB Number" side="top">
                            <button
                              type="button"
                              onClick={() => copyToClipboard(view.trackingNo, `mob-awb-${shipment.id}`)}
                              className="inline-flex items-center justify-center w-7 h-7 rounded-md text-[var(--ink-3)] hover:text-[var(--ink-2)] hover:bg-[var(--line)] cursor-pointer shrink-0"
                              aria-label={`Copy AWB ${view.trackingNo}`}
                            >
                              {copiedId === `mob-awb-${shipment.id}` ? (
                                <Check className="w-3.5 h-3.5 text-[var(--ok)]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </Tooltip>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Bottom Section: Charge / Payment Status on Left + Touch-Friendly View, Edit, More on Right */}
                  <div className="pt-2.5 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
                    <div className="tabular-nums">
                      <span className="font-mono font-bold text-xs text-[var(--ink)] mr-1.5">
                        {view.charge !== null && view.charge > 0
                          ? `Rs. ${view.charge.toLocaleString()}`
                          : '—'}
                      </span>
                      <span
                        className={cn(
                          'text-[11px] font-extrabold uppercase',
                          view.paymentStatus === 'PAID'
                            ? 'text-[var(--ok)]'
                            : 'text-[var(--warn)]'
                        )}
                      >
                        {view.paymentStatus}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => openDetailModal(shipment)}
                        className="h-10 px-3 rounded-xl text-xs font-bold cursor-pointer gap-1.5"
                      >
                        <Eye className="w-3.5 h-3.5 shrink-0" />
                        <span>View</span>
                      </Button>

                      <Tooltip content="Edit Shipment" side="top">
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          onClick={() => openEditModalFor(shipment)}
                          className="h-10 w-10 rounded-xl border-[var(--line)] bg-[var(--surface)] cursor-pointer"
                          aria-label={`Edit shipment ${shipment.repairNumber}`}
                        >
                          <Edit3 className="w-4 h-4 text-[var(--info)]" />
                        </Button>
                      </Tooltip>

                      <DropdownMenu>
                        <Tooltip content="More actions" side="top">
                          <DropdownMenuTrigger
                            aria-label={`More actions for ${shipment.repairNumber}`}
                            className="h-10 w-10 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-[var(--ink-2)] hover:bg-[var(--raised)] flex items-center justify-center cursor-pointer outline-none shrink-0"
                          >
                            <MoreVertical className="w-4 h-4 shrink-0" />
                          </DropdownMenuTrigger>
                        </Tooltip>
                        {renderShipmentActionsMenuContent(shipment, view)}
                      </DropdownMenu>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* 6. Server-Backed 30-Records-Per-Page Pagination */}
      {!loading && pagination.total > 0 && (
        <Pagination
          currentPage={pagination.page}
          totalItems={pagination.total}
          pageSize={pagination.limit || COURIERS_PER_PAGE}
          onPageChange={(nextPage) => {
            setCurrentPage(nextPage);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          itemLabel="record"
          itemsLabel="records"
          disabled={loading}
          className="mt-2"
        />
      )}

      {/* MODAL 1: Receive Inbound Courier Modal */}
      <Dialog open={incomingModalOpen} onOpenChange={setIncomingModalOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl max-h-[90dvh] overflow-y-auto rounded-2xl p-4 sm:p-6 bg-[var(--surface)] border border-[var(--line)] space-y-4">
          <DialogHeader className="pb-2.5 border-b border-[var(--line)] space-y-0">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pr-6">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[var(--ok-soft)] border border-[var(--ok)]/30 text-[var(--ok)] flex items-center justify-center shrink-0">
                  <Package className="w-4 h-4" />
                </div>
                <div>
                  <DialogTitle className="text-base sm:text-lg font-black text-[var(--ink)] leading-none">
                    Receive Inbound Courier Shipment
                  </DialogTitle>
                  <DialogDescription className="text-xs text-[var(--ink-2)] font-medium mt-1">
                    Intake customer parcel from across Nepal and link directly to repair workflow.
                  </DialogDescription>
                </div>
              </div>

              <div className="inline-flex p-0.5 bg-[var(--raised)] rounded-xl border border-[var(--line)] shrink-0 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setIncomingMode('NEW')}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                    incomingMode === 'NEW'
                      ? 'bg-[var(--surface)] text-[var(--ink)] shadow-2xs'
                      : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                  )}
                >
                  + New Intake Ticket
                </button>
                <button
                  type="button"
                  onClick={() => {
                    fetchEligibleRepairs();
                    setIncomingMode('EXISTING');
                  }}
                  className={cn(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                    incomingMode === 'EXISTING'
                      ? 'bg-[var(--surface)] text-[var(--ink)] shadow-2xs'
                      : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                  )}
                >
                  Link Existing Ticket
                </button>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleIncomingSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start">
              {/* Left Column */}
              <div className="space-y-3 p-3.5 sm:p-4 bg-[var(--raised)] rounded-2xl border border-[var(--line)]">
                <div className="text-xs font-black text-[var(--ink)] uppercase tracking-wider flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[var(--info)]" />
                    <span>Customer & Device Details</span>
                  </div>
                  {incomingForm.customerId && (
                    <span className="text-[10px] font-bold text-[var(--ok)] bg-[var(--ok-soft)] px-2 py-0.5 rounded-md border border-[var(--ok)]/30">
                      Existing Customer
                    </span>
                  )}
                </div>

                {incomingMode === 'EXISTING' ? (
                  <div className="space-y-2">
                    <Label className="text-xs font-bold text-[var(--ink-2)]">
                      Select Existing Repair Ticket *
                    </Label>
                    <select
                      value={incomingForm.existingRepairId}
                      onChange={(e) => {
                        const v = e.target.value;
                        const rep = eligibleRepairs.find((r) => r.id === v);
                        setIncomingForm((prev) => ({
                          ...prev,
                          existingRepairId: v,
                          customerName: rep?.customerName || rep?.customer?.name || '',
                          customerPhone: rep?.customerPhone || rep?.customer?.phone || '',
                          senderName: rep?.customerName || rep?.customer?.name || '',
                          senderPhone: rep?.customerPhone || rep?.customer?.phone || '',
                          originDistrict: rep?.customer?.district || 'Kathmandu',
                          originAddress: rep?.customerAddress || rep?.customer?.address || '',
                        }));
                      }}
                      className="w-full h-10 px-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-xs font-bold text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/30 cursor-pointer"
                    >
                      <option value="">
                        {loadingRepairs
                          ? 'Loading repair tickets...'
                          : '-- Select Repair Job --'}
                      </option>
                      {eligibleRepairs.map((r) => (
                        <option key={r.id} value={r.id}>
                          #{r.repairNumber} — {r.customerName || r.customer?.name || 'Walk-in'} (
                          {formatDeviceName(r.deviceBrand, r.deviceModel).fullName}) [{r.status}]
                        </option>
                      ))}
                    </select>
                    {eligibleRepairsError ? (
                      <ErrorState
                        inline
                        title="Couldn't load repair tickets"
                        message={eligibleRepairsError.message}
                        onRetry={eligibleRepairsError.forbidden ? undefined : fetchEligibleRepairs}
                      />
                    ) : (
                      eligibleRepairs.length === 0 && !loadingRepairs && (
                        <p className="text-[11px] text-[var(--warn)] font-medium">
                          No repair tickets loaded. Switch to "+ New Intake Ticket" if creating fresh.
                        </p>
                      )
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1 relative">
                      <Label className="text-[11px] font-bold text-[var(--ink-2)] flex items-center justify-between">
                        <span>Customer Phone *</span>
                        {isSearchingCustomers && (
                          <span className="text-[10px] text-[var(--info)]">
                            Searching...
                          </span>
                        )}
                      </Label>
                      <Input
                        required
                        placeholder="98XXXXXXXX"
                        value={incomingForm.customerPhone}
                        onChange={(e) => handleCustomerPhoneInputChange(e.target.value)}
                        className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                      />
                      {customerSuggestions.length > 0 && (
                        <div className="absolute left-0 right-0 top-full mt-1 bg-[var(--surface)] border border-[var(--line)] rounded-xl shadow-xl z-50 max-h-40 overflow-y-auto divide-y divide-[var(--line)]">
                          {customerSuggestions.map((c) => (
                            <button
                              type="button"
                              key={c.id}
                              onClick={() => handleSelectCustomerSuggestion(c)}
                              className="w-full text-left p-2 hover:bg-[var(--info-soft)] text-xs cursor-pointer block"
                            >
                              <div className="font-bold text-[var(--ink)]">
                                {c.name} ({c.phone})
                              </div>
                              <div className="text-[10px] text-[var(--ink-2)]">
                                {c.district || 'Nepal'} {c.address ? `· ${c.address}` : ''}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                        Customer Name *
                      </Label>
                      <Input
                        required
                        placeholder="e.g. Aarav Sharma"
                        value={incomingForm.customerName}
                        onChange={(e) =>
                          setIncomingForm({
                            ...incomingForm,
                            customerName: e.target.value,
                            senderName: e.target.value,
                          })
                        }
                        className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                        Device Brand *
                      </Label>
                      <Select
                        value={incomingForm.deviceBrand}
                        onValueChange={(v) => setIncomingForm({ ...incomingForm, deviceBrand: v })}
                      >
                        <SelectTrigger className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-bold text-[var(--ink)]">
                          <SelectValue placeholder="Select Brand" />
                        </SelectTrigger>
                        <SelectContent className="rounded-xl max-h-72 z-[70]">
                          {DEVICE_BRANDS.map((brand) => (
                            <SelectItem key={brand.value} value={brand.value}>
                              {brand.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                        Device Model *
                      </Label>
                      <Input
                        required
                        placeholder="e.g. 14 Pro Max / S23 Ultra"
                        value={incomingForm.deviceModel}
                        onChange={(e) => setIncomingForm({ ...incomingForm, deviceModel: e.target.value })}
                        className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                        Origin District *
                      </Label>
                      <Input
                        required
                        placeholder="e.g. Kaski, Pokhara"
                        value={incomingForm.customerDistrict}
                        onChange={(e) =>
                          setIncomingForm({
                            ...incomingForm,
                            customerDistrict: e.target.value,
                            originDistrict: e.target.value,
                          })
                        }
                        className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                        Physical Condition
                      </Label>
                      <Input
                        placeholder="e.g. Good (Minor scratches)"
                        value={incomingForm.deviceCondition}
                        onChange={(e) =>
                          setIncomingForm({ ...incomingForm, deviceCondition: e.target.value })
                        }
                        className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                        Reported Problem Description *
                      </Label>
                      <Input
                        required
                        placeholder="e.g. Green line on OLED screen (laser repair), battery drain"
                        value={incomingForm.problemDescription}
                        onChange={(e) =>
                          setIncomingForm({ ...incomingForm, problemDescription: e.target.value })
                        }
                        className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Right Column: Courier Waybill Logistics */}
              <div className="space-y-3 p-3.5 sm:p-4 bg-[var(--raised)] rounded-2xl border border-[var(--line)]">
                <div className="text-xs font-black text-[var(--ink)] uppercase tracking-wider flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-[var(--ok)]" />
                  <span>Courier Waybill Logistics</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Courier Partner *
                    </Label>
                    <Input
                      required
                      list="courier-companies-in-list"
                      placeholder="Select or enter courier partner"
                      value={incomingForm.courierCompany}
                      onChange={(e) =>
                        setIncomingForm({ ...incomingForm, courierCompany: e.target.value })
                      }
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-bold text-[var(--ink)]"
                    />
                    <datalist id="courier-companies-in-list">
                      {POPULAR_COURIERS.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>

                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {[
                        'Nepal Can Move (NCM)',
                        'Sundarban Courier',
                        'Gorkha Courier',
                        'Nepal Post (EMS)',
                      ].map((partner) => (
                        <button
                          key={partner}
                          type="button"
                          onClick={() =>
                            setIncomingForm({ ...incomingForm, courierCompany: partner })
                          }
                          className={cn(
                            'px-2.5 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer border',
                            incomingForm.courierCompany === partner
                              ? 'bg-[var(--brand-fill)] text-[var(--on-brand)] border-[var(--line-strong)]'
                              : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)] hover:bg-[var(--raised)]'
                          )}
                        >
                          {partner}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Tracking / AWB Number *
                    </Label>
                    <Input
                      required
                      placeholder="e.g. NCM-99482"
                      value={incomingForm.courierTrackingNumber}
                      onChange={(e) => {
                        setIncomingForm({
                          ...incomingForm,
                          courierTrackingNumber: e.target.value,
                        });
                        checkDuplicateAwb(e.target.value);
                      }}
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] font-mono font-bold text-xs text-[var(--brand)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Delivery Charge (NPR)
                    </Label>
                    <Input
                      type="number"
                      min="0"
                      placeholder="0"
                      value={incomingForm.courierInCharge}
                      onChange={(e) =>
                        setIncomingForm({ ...incomingForm, courierInCharge: e.target.value })
                      }
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] font-mono font-bold text-xs text-[var(--ink)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Payment Status
                    </Label>
                    <Select
                      value={incomingForm.courierInPaymentStatus}
                      onValueChange={(v) =>
                        setIncomingForm({ ...incomingForm, courierInPaymentStatus: v })
                      }
                    >
                      <SelectTrigger className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-bold text-[var(--ink)]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl">
                        <SelectItem value="UNPAID">UNPAID (To Pay on Delivery)</SelectItem>
                        <SelectItem value="PAID">PAID by Sender</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Received at Lab Date
                    </Label>
                    <Input
                      type="date"
                      value={incomingForm.courierReceivedDate}
                      onChange={(e) =>
                        setIncomingForm({ ...incomingForm, courierReceivedDate: e.target.value })
                      }
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                    />
                  </div>

                  {duplicateAwbWarning && (
                    <div className="p-2.5 bg-[var(--warn-soft)] border border-[var(--warn)]/30 rounded-lg text-[var(--warn)] text-xs flex items-start gap-2 sm:col-span-2">
                      <AlertCircle className="w-4 h-4 text-[var(--warn)] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-bold">Duplicate AWB Detected: </span>
                        <span>
                          Assigned to Repair #{duplicateAwbWarning.repairNumber} (
                          {duplicateAwbWarning.customerName}).
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Logistics Notes / Remarks
                    </Label>
                    <Input
                      placeholder="e.g. Arrived sealed with bubble wrap"
                      value={incomingForm.courierNotes}
                      onChange={(e) =>
                        setIncomingForm({ ...incomingForm, courierNotes: e.target.value })
                      }
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                    />
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-[var(--line)] gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={submittingIncoming}
                onClick={() => setIncomingModalOpen(false)}
                className="rounded-xl h-9 text-xs font-bold border-[var(--line)] cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submittingIncoming}
                className="rounded-xl h-9 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer px-5 gap-1.5"
              >
                {submittingIncoming ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>{submittingIncoming ? 'Saving...' : 'Save Inbound Package'}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 2: Send Outbound Courier Dispatch Modal */}
      <Dialog open={outgoingModalOpen} onOpenChange={setOutgoingModalOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:w-full sm:max-w-3xl md:max-w-4xl lg:max-w-5xl max-h-[90dvh] overflow-y-auto rounded-2xl p-4 sm:p-6 bg-[var(--surface)] border border-[var(--line)] space-y-4">
          <DialogHeader className="pb-2.5 border-b border-[var(--line)] space-y-0">
            <div className="flex items-center gap-2.5 pr-6">
              <div className="w-9 h-9 rounded-xl bg-[var(--brand-fill)] border border-[var(--line-strong)] text-[var(--on-brand)] flex items-center justify-center shrink-0">
                <Send className="w-4 h-4 text-cyan-400" />
              </div>
              <div>
                <DialogTitle className="text-base sm:text-lg font-black text-[var(--ink)] leading-none">
                  Send Outbound Courier Dispatch
                </DialogTitle>
                <DialogDescription className="text-xs text-[var(--ink-2)] font-medium mt-1">
                  Dispatch repaired devices back to customers across Nepal via courier partners.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleOutgoingSubmit} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 items-start">
              {/* Left Column */}
              <div className="space-y-3 p-3.5 sm:p-4 bg-[var(--raised)] rounded-2xl border border-[var(--line)]">
                <div className="text-xs font-black text-[var(--ink)] uppercase tracking-wider flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5 text-[var(--info)]" />
                  <span>Select Repair & Recipient</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs font-bold text-[var(--ink-2)]">
                      Select Completed / Ready Repair Job *
                    </Label>
                    <select
                      value={outgoingForm.repairId}
                      onChange={(e) => handleSelectEligibleRepair(e.target.value)}
                      className="w-full h-10 px-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] text-xs font-bold text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--brand)]/30 cursor-pointer"
                    >
                      <option value="">
                        {loadingRepairs
                          ? 'Loading repair tickets...'
                          : '-- Choose a repair job for return dispatch --'}
                      </option>
                      {eligibleRepairs.map((r) => (
                        <option key={r.id} value={r.id}>
                          #{r.repairNumber} — {r.customerName || r.customer?.name || 'Customer'} (
                          {formatDeviceName(r.deviceBrand, r.deviceModel).fullName}) [{r.status}]
                        </option>
                      ))}
                    </select>
                    {eligibleRepairsError && (
                      <ErrorState
                        inline
                        title="Couldn't load repair tickets"
                        message={eligibleRepairsError.message}
                        onRetry={eligibleRepairsError.forbidden ? undefined : fetchEligibleRepairs}
                      />
                    )}
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Receiver Name *
                    </Label>
                    <Input
                      required
                      placeholder="Customer Name"
                      value={outgoingForm.receiverName}
                      onChange={(e) =>
                        setOutgoingForm({ ...outgoingForm, receiverName: e.target.value })
                      }
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Receiver Phone *
                    </Label>
                    <Input
                      required
                      placeholder="98XXXXXXXX"
                      value={outgoingForm.receiverPhone}
                      onChange={(e) =>
                        setOutgoingForm({ ...outgoingForm, receiverPhone: e.target.value })
                      }
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Destination District *
                    </Label>
                    <Input
                      required
                      placeholder="e.g. Mahottari, Bardibas"
                      value={outgoingForm.destinationDistrict}
                      onChange={(e) =>
                        setOutgoingForm({ ...outgoingForm, destinationDistrict: e.target.value })
                      }
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Full Delivery Address
                    </Label>
                    <Input
                      placeholder="Street, Ward, Landmark"
                      value={outgoingForm.destinationAddress}
                      onChange={(e) =>
                        setOutgoingForm({ ...outgoingForm, destinationAddress: e.target.value })
                      }
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                    />
                  </div>
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-3 p-3.5 sm:p-4 bg-[var(--raised)] rounded-2xl border border-[var(--line)]">
                <div className="text-xs font-black text-[var(--ink)] uppercase tracking-wider flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-[var(--info)]" />
                  <span>Courier Partner & Consignment AWB</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Courier Partner *
                    </Label>
                    <Input
                      required
                      list="courier-companies-out-list"
                      placeholder="Select or enter courier company"
                      value={outgoingForm.returnCourierCompany}
                      onChange={(e) =>
                        setOutgoingForm({
                          ...outgoingForm,
                          returnCourierCompany: e.target.value,
                        })
                      }
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-bold text-[var(--ink)]"
                    />
                    <datalist id="courier-companies-out-list">
                      {POPULAR_COURIERS.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>

                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {[
                        'Nepal Can Move (NCM)',
                        'Sundarban Courier',
                        'Gorkha Courier',
                        'Nepal Post (EMS)',
                      ].map((partner) => (
                        <button
                          key={partner}
                          type="button"
                          onClick={() =>
                            setOutgoingForm({ ...outgoingForm, returnCourierCompany: partner })
                          }
                          className={cn(
                            'px-2.5 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer border',
                            outgoingForm.returnCourierCompany === partner
                              ? 'bg-[var(--brand-fill)] text-[var(--on-brand)] border-[var(--line-strong)]'
                              : 'bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)] hover:bg-[var(--raised)]'
                          )}
                        >
                          {partner}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Tracking / AWB Number *
                    </Label>
                    <Input
                      required
                      placeholder="e.g. NCM-99201"
                      value={outgoingForm.returnCourierTrackingNumber}
                      onChange={(e) =>
                        setOutgoingForm({
                          ...outgoingForm,
                          returnCourierTrackingNumber: e.target.value,
                        })
                      }
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] font-mono font-bold text-xs text-[var(--brand)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Courier Charge (NPR)
                    </Label>
                    <Input
                      type="number"
                      min="0"
                      placeholder="0"
                      value={outgoingForm.courierOutCharge}
                      onChange={(e) =>
                        setOutgoingForm({ ...outgoingForm, courierOutCharge: e.target.value })
                      }
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] font-mono font-bold text-xs text-[var(--ink)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Payment Status
                    </Label>
                    <Select
                      value={outgoingForm.courierOutPaymentStatus}
                      onValueChange={(v) =>
                        setOutgoingForm({ ...outgoingForm, courierOutPaymentStatus: v })
                      }
                    >
                      <SelectTrigger className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-bold text-[var(--ink)]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl">
                        <SelectItem value="UNPAID">UNPAID (Customer to Pay)</SelectItem>
                        <SelectItem value="PAID">PAID by MTS Lab</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Dispatch Date
                    </Label>
                    <Input
                      type="date"
                      value={outgoingForm.returnCourierDispatchDate}
                      onChange={(e) =>
                        setOutgoingForm({
                          ...outgoingForm,
                          returnCourierDispatchDate: e.target.value,
                        })
                      }
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                    />
                  </div>

                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">
                      Dispatch Notes / Remarks
                    </Label>
                    <Input
                      placeholder="e.g. Packed with shockproof foam and warranty card"
                      value={outgoingForm.returnCourierNotes}
                      onChange={(e) =>
                        setOutgoingForm({
                          ...outgoingForm,
                          returnCourierNotes: e.target.value,
                        })
                      }
                      className="h-9 rounded-lg bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                    />
                  </div>

                  {isNepalCanMove(outgoingForm.returnCourierCompany) && (
                    <div className="sm:col-span-2 p-2.5 rounded-xl bg-[var(--ok-soft)] border border-[var(--ok)]/30 text-xs text-[var(--ok)] space-y-1">
                      <div className="flex items-center gap-1.5 font-bold text-[11px]">
                        <Truck className="w-3.5 h-3.5" />
                        <span>Nepal Can Move Direct Tracking Activated</span>
                      </div>
                      <p className="text-[10px] text-[var(--ok)] leading-relaxed">
                        Official tracking link (<span className="font-mono">{NCM_TRACKING_URL}</span>)
                        and tracking ID will be embedded in the customer's WhatsApp dispatch message.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-[var(--line)] gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={submittingOutgoing}
                onClick={() => setOutgoingModalOpen(false)}
                className="rounded-xl h-9 text-xs font-bold border-[var(--line)] cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submittingOutgoing}
                className="rounded-xl h-9 text-xs font-bold bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] cursor-pointer px-5 gap-1.5"
              >
                {submittingOutgoing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span>{submittingOutgoing ? 'Dispatching...' : 'Confirm & Dispatch'}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 3: Structured Shipment Detail Modal */}
      <CourierDetailModal
        open={detailsModalOpen}
        onOpenChange={setDetailsModalOpen}
        shipment={selectedShipment}
        detailLoading={detailLoading}
        detailError={detailError}
        onRetryDetail={() => selectedShipment && openDetailModal(selectedShipment)}
        activeTab={activeTab}
        copiedId={copiedId}
        canArchive={canArchive}
        onCopy={copyToClipboard}
        onCall={handleDirectCall}
        onWhatsApp={openWhatsAppModal}
        onOpenEdit={(s) => openEditModalFor(s)}
        onOpenStatus={(s) => openStatusModalFor(s)}
        onOpenPrint={(s) => {
          setSelectedShipment(s);
          setPrintModalOpen(true);
        }}
        onOpenArchive={(s) => {
          setSelectedShipment(s);
          setDeleteModalOpen(true);
        }}
        onRestore={handleRestoreShipment}
        onNavigateRepair={(repairId) => navigate(`/dashboard/repairs/${repairId}`)}
      />

      {/* MODAL 3B: Edit Shipment Modal */}
      <CourierEditModal
        open={editModalOpen}
        onOpenChange={setEditModalOpen}
        shipment={selectedShipment}
        onSaved={async (updatedRepair) => {
          if (detailsModalOpen) {
            await openDetailModal(updatedRepair);
          }
          await Promise.allSettled([fetchData({ background: shipmentsLoadedRef.current, forceFresh: true }), fetchMetadata()]);
        }}
      />

      {/* MODAL 4: Print Waybill Label Modal */}
      {selectedShipment && (
        <Dialog open={printModalOpen} onOpenChange={setPrintModalOpen}>
          <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-md rounded-2xl p-5 bg-[var(--surface)] border border-[var(--line)] space-y-4">
            <DialogHeader>
              <DialogTitle className="text-base font-black text-[var(--ink)] flex items-center gap-2">
                <Printer className="w-5 h-5 text-[var(--info)]" />
                <span>Courier Dispatch Waybill Slip</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-[var(--ink-2)]">
                Printable consignment label for device packaging.
              </DialogDescription>
            </DialogHeader>

            <div
              id="printable-waybill"
              className="keep-white p-4 border-2 border-dashed border-slate-300 rounded-xl bg-white text-slate-900 space-y-3 text-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-2">
                <div>
                  <h3 className="font-black text-sm text-slate-900">MTS LAB NEPAL</h3>
                  <p className="text-[10px] text-slate-500">Micro-Soldering & Device Logistics</p>
                </div>
                <span className="font-mono font-bold text-xs bg-slate-900 text-white px-2 py-0.5 rounded">
                  #{selectedShipment.repairNumber}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">
                    Recipient:
                  </span>
                  <strong className="text-slate-900 break-words">
                    {selectedShipment.receiverName || selectedShipment.customerName}
                  </strong>
                  <div className="text-slate-700 font-mono">
                    {selectedShipment.receiverPhone || selectedShipment.customerPhone}
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold text-slate-400 block uppercase">
                    Destination:
                  </span>
                  <strong className="text-slate-900">
                    {selectedShipment.destinationDistrict ||
                      selectedShipment.originDistrict ||
                      'Nepal'}
                  </strong>
                  <div className="text-slate-600 break-words">
                    {selectedShipment.destinationAddress ||
                      selectedShipment.originAddress ||
                      selectedShipment.customerAddress ||
                      'Customer Address'}
                  </div>
                </div>
              </div>

              <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-center space-y-1">
                <div className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">
                  Courier Partner & AWB
                </div>
                <div className="font-bold text-slate-900">
                  {selectedShipment.returnCourierCompany ||
                    selectedShipment.courierCompany ||
                    'Courier Partner'}
                </div>
                <div className="font-mono font-black text-indigo-700 text-sm tracking-wider">
                  {selectedShipment.returnCourierTrackingNumber ||
                    selectedShipment.courierTrackingNumber ||
                    'AWB-PENDING'}
                </div>
              </div>

              <div className="text-[10px] text-center text-slate-500 font-bold border-t border-slate-200 pt-2">
                FRAGILE ELECTRONIC DEVICE — HANDLE WITH CARE
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setPrintModalOpen(false)}
                className="rounded-xl h-9 text-xs font-bold border-[var(--line)] cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={() => window.print()}
                className="rounded-xl h-9 text-xs font-bold bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] px-5 gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" /> Print Waybill
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL 5: Dynamic WhatsApp Modal */}
      {selectedShipment && (
        <Dialog open={whatsappModalOpen} onOpenChange={setWhatsappModalOpen}>
          <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-lg rounded-2xl p-4 sm:p-5 bg-[var(--surface)] border border-[var(--line)] space-y-3 max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-base font-black text-[var(--ink)] flex items-center gap-2">
                <MessageSquare className="w-5 h-5 text-[var(--ok)]" />
                <span>Send WhatsApp Tracking Message</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-[var(--ink-2)]">
                Pre-composed tracking template for {selectedShipment.customerName}.
              </DialogDescription>
            </DialogHeader>

            <div className="flex p-0.5 bg-[var(--raised)] rounded-xl border border-[var(--line)]">
              {(['DISPATCH', 'RECEIVED', 'DELIVERED'] as const).map((tpl) => (
                <button
                  key={tpl}
                  type="button"
                  onClick={() => openWhatsAppModal(selectedShipment, tpl)}
                  className={cn(
                    'flex-1 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer',
                    whatsappTemplateType === tpl
                      ? 'bg-[var(--surface)] text-[var(--ink)] shadow-2xs'
                      : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                  )}
                >
                  {tpl === 'DISPATCH'
                    ? 'Dispatched'
                    : tpl === 'RECEIVED'
                    ? 'Inbound Received'
                    : 'Delivered'}
                </button>
              ))}
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold text-[var(--ink-2)]">
                Message Preview & Edit
              </Label>
              <Textarea
                rows={7}
                value={customWhatsappText}
                onChange={(e) => setCustomWhatsappText(e.target.value)}
                className="rounded-xl bg-[var(--raised)] border-[var(--line)] text-xs font-medium leading-relaxed text-[var(--ink)]"
              />
            </div>

            <DialogFooter className="gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => setWhatsappModalOpen(false)}
                className="rounded-xl h-9 text-xs font-bold border-[var(--line)] cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={executeSendWhatsApp}
                className="rounded-xl h-9 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white px-5 gap-1.5 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Open in WhatsApp
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL 6: Update Single Shipment Status Milestone */}
      {selectedShipment && (
        <Dialog open={statusModalOpen} onOpenChange={setStatusModalOpen}>
          <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-md rounded-2xl p-5 bg-[var(--surface)] border border-[var(--line)] space-y-3">
            <DialogHeader>
              <DialogTitle className="text-base font-black text-[var(--ink)] flex items-center gap-2">
                <RotateCw className="w-5 h-5 text-[var(--info)]" />
                <span>Update Shipment Milestone</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-[var(--ink-2)]">
                Update {statusUpdateForm.courierType === 'INCOMING' ? 'inbound' : 'outbound'}{' '}
                milestone for Repair #{selectedShipment.repairNumber}.
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleStatusUpdateSubmit} className="space-y-3">
              {selectedShipment.isCourierIn && isRecordOutbound(selectedShipment) && (
                <div className="space-y-1">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">
                    Shipment Leg
                  </Label>
                  <Select
                    value={statusUpdateForm.courierType}
                    onValueChange={(v) =>
                      setStatusUpdateForm({
                        ...statusUpdateForm,
                        courierType: v as 'INCOMING' | 'OUTGOING',
                        status: v === 'INCOMING' ? 'RECEIVED_AT_LAB' : 'DISPATCHED',
                      })
                    }
                  >
                    <SelectTrigger className="h-9 rounded-xl bg-[var(--surface)] border-[var(--line)] text-xs font-bold text-[var(--ink)]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      <SelectItem value="INCOMING">Inbound Leg</SelectItem>
                      <SelectItem value="OUTGOING">Outbound Dispatch Leg</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Next Status Milestone *
                </Label>
                <Select
                  value={statusUpdateForm.status}
                  onValueChange={(v) => setStatusUpdateForm({ ...statusUpdateForm, status: v })}
                >
                  <SelectTrigger className="h-10 rounded-xl bg-[var(--surface)] border-[var(--line)] text-xs font-bold text-[var(--ink)]">
                    <SelectValue placeholder="Select Status Milestone" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl">
                    {(statusUpdateForm.courierType === 'INCOMING'
                      ? INCOMING_STATUS_OPTIONS
                      : OUTGOING_STATUS_OPTIONS
                    ).map((opt) => (
                      <SelectItem key={opt.value} value={opt.value} className="text-xs font-semibold">
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Status Update Note
                </Label>
                <Input
                  placeholder="e.g. Dispatched via NCM express route"
                  value={statusUpdateForm.notes}
                  onChange={(e) => setStatusUpdateForm({ ...statusUpdateForm, notes: e.target.value })}
                  className="h-9 rounded-xl bg-[var(--surface)] border-[var(--line)] text-xs font-medium text-[var(--ink)]"
                />
              </div>

              <DialogFooter className="pt-2 gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={submittingStatus}
                  onClick={() => setStatusModalOpen(false)}
                  className="rounded-xl h-9 text-xs font-bold border-[var(--line)] cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={submittingStatus}
                  className="rounded-xl h-9 text-xs font-bold bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] px-5 cursor-pointer"
                >
                  {submittingStatus ? 'Saving...' : 'Save Status'}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL 7: Bulk Status Update Modal */}
      <Dialog open={bulkStatusModalOpen} onOpenChange={setBulkStatusModalOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-md rounded-2xl p-5 bg-[var(--surface)] border border-[var(--line)] space-y-3">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-[var(--ink)] flex items-center gap-2">
              <RotateCw className="w-5 h-5 text-[var(--info)]" />
              <span>Bulk Update Status ({selectedIds.length} Shipments)</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Update milestone status safely across selected shipments without altering direction.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleBulkStatusSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold text-[var(--ink-2)]">
                Direction Mode
              </Label>
              <Select
                value={bulkStatusForm.courierType}
                onValueChange={(v) =>
                  setBulkStatusForm({
                    ...bulkStatusForm,
                    courierType: v as 'AUTO' | 'INCOMING' | 'OUTGOING',
                  })
                }
              >
                <SelectTrigger className="h-9 rounded-xl bg-[var(--surface)] border-[var(--line)] text-xs font-bold text-[var(--ink)]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="AUTO">Auto-match each shipment direction</SelectItem>
                  <SelectItem value="INCOMING">Update Inbound leg only</SelectItem>
                  <SelectItem value="OUTGOING">Update Outbound leg only</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold text-[var(--ink-2)]">
                Milestone Status *
              </Label>
              <Select
                value={bulkStatusForm.status}
                onValueChange={(v) => setBulkStatusForm({ ...bulkStatusForm, status: v })}
              >
                <SelectTrigger className="h-10 rounded-xl bg-[var(--surface)] border-[var(--line)] text-xs font-bold text-[var(--ink)]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="COURIER_REQUESTED">Courier Requested</SelectItem>
                  <SelectItem value="PICKUP_SCHEDULED">Pickup Scheduled</SelectItem>
                  <SelectItem value="PICKED_UP">Picked Up</SelectItem>
                  <SelectItem value="IN_TRANSIT">In Transit</SelectItem>
                  <SelectItem value="RECEIVED_AT_LAB">Received at Lab</SelectItem>
                  <SelectItem value="READY_FOR_DISPATCH">Ready for Dispatch</SelectItem>
                  <SelectItem value="COURIER_BOOKED">Courier Booked</SelectItem>
                  <SelectItem value="DISPATCHED">Dispatched</SelectItem>
                  <SelectItem value="OUT_FOR_DELIVERY">Out for Delivery</SelectItem>
                  <SelectItem value="DELIVERED">Delivered</SelectItem>
                  <SelectItem value="RETURNED">Returned</SelectItem>
                  <SelectItem value="CANCELLED">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold text-[var(--ink-2)]">
                Remarks / Note
              </Label>
              <Input
                placeholder="e.g. Batch logistics transit update"
                value={bulkStatusForm.notes}
                onChange={(e) => setBulkStatusForm({ ...bulkStatusForm, notes: e.target.value })}
                className="h-9 rounded-xl bg-[var(--surface)] border-[var(--line)] text-xs text-[var(--ink)]"
              />
            </div>

            <DialogFooter className="pt-2 gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={submittingBulkStatus}
                onClick={() => setBulkStatusModalOpen(false)}
                className="rounded-xl h-9 text-xs font-bold border-[var(--line)] cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submittingBulkStatus}
                className="rounded-xl h-9 text-xs font-bold bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] px-5 cursor-pointer"
              >
                {submittingBulkStatus ? 'Applying...' : `Apply to ${selectedIds.length} Shipments`}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL 8: Bulk Archive Modal */}
      {canArchive && (
        <Dialog open={bulkArchiveModalOpen} onOpenChange={setBulkArchiveModalOpen}>
          <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-md rounded-2xl p-5 bg-[var(--surface)] border border-[var(--line)] space-y-3">
            <DialogHeader>
              <div className="w-10 h-10 bg-[var(--bad-soft)] text-[var(--bad)] rounded-xl flex items-center justify-center mb-1">
                <Trash2 className="w-5 h-5" />
              </div>
              <DialogTitle className="text-base font-black text-[var(--ink)]">
                Archive {selectedIds.length} Shipments?
              </DialogTitle>
              <DialogDescription className="text-xs text-[var(--ink-2)] leading-relaxed">
                This will soft-archive the selected courier shipment records from the active view. Core repair and customer history remain completely intact and can be restored anytime.
              </DialogDescription>
            </DialogHeader>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={submittingArchive}
                onClick={() => setBulkArchiveModalOpen(false)}
                className="rounded-xl h-9 text-xs font-bold border-[var(--line)] cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={submittingArchive}
                onClick={handleBulkArchiveSubmit}
                className="rounded-xl h-9 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white px-5 cursor-pointer"
              >
                {submittingArchive ? 'Archiving...' : 'Archive Records'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* MODAL 9: Single Archive Confirmation Modal */}
      {selectedShipment && canArchive && (
        <Dialog open={deleteModalOpen} onOpenChange={setDeleteModalOpen}>
          <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-md rounded-2xl p-5 bg-[var(--surface)] border border-[var(--line)] space-y-3">
            <DialogHeader>
              <div className="w-10 h-10 bg-[var(--bad-soft)] text-[var(--bad)] rounded-xl flex items-center justify-center mb-1">
                <Trash2 className="w-5 h-5" />
              </div>
              <DialogTitle className="text-base font-black text-[var(--ink)]">
                Archive Shipment Record?
              </DialogTitle>
              <DialogDescription className="text-xs text-[var(--ink-2)] leading-relaxed">
                This will soft-archive the courier shipment view for{' '}
                <strong className="text-[var(--ink)]">
                  Repair #{selectedShipment.repairNumber}
                </strong>{' '}
                ({selectedShipment.customerName}). Core repair and customer records remain completely intact.
              </DialogDescription>
            </DialogHeader>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={submittingArchive}
                onClick={() => setDeleteModalOpen(false)}
                className="rounded-xl h-9 text-xs font-bold border-[var(--line)] cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={submittingArchive}
                onClick={handleDeleteSubmit}
                className="rounded-xl h-9 text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white px-5 cursor-pointer"
              >
                {submittingArchive ? 'Archiving...' : 'Archive Record'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}