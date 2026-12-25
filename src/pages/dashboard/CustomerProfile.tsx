import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate, Link, useLocation } from 'react-router-dom';
import {
  User,
  Phone,
  Mail,
  MapPin,
  Smartphone,
  Clock,
  Plus,
  ChevronLeft,
  Loader2,
  Edit3,
  History,
  BatteryCharging,
  Truck,
  Check,
  ChevronRight,
  AlertCircle,
  Calendar,
  Filter,
  Save,
  X,
  Archive,
  RotateCcw,
  AlertTriangle,
  MessageSquare,
  CheckCircle2,
} from 'lucide-react';
import SendSmsModal from '@/components/repair/SendSmsModal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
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
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import Pagination from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, REPAIRS_PER_PAGE, clampPage, paginateArray } from '@/lib/pagination';
import { formatDeviceName } from '@/lib/device';
import { REPAIR_STATUS_LABELS } from '@/lib/repairStatus';

import { toast } from 'sonner';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { cn } from '@/lib/utils';
import { Tooltip } from '@/components/ui/tooltip';
import { formatNPR } from '@/lib/format';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { CustomerProfileSkeleton, CustomerProfileRepairListSkeleton } from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';
import { isSessionExpiredError, toLoadErrorState, type LoadErrorState } from '@/lib/loadError';
import { motion, AnimatePresence } from 'motion/react';

const NEPAL_DISTRICTS = [
  'Kathmandu', 'Lalitpur', 'Bhaktapur', 'Morang', 'Sunsari', 'Jhapa', 'Kaski',
  'Chitwan', 'Rupandehi', 'Dhanusha', 'Parsa', 'Makwanpur', 'Banke', 'Kailali',
  'Kanchanpur', 'Nawalparasi', 'Mahottari', 'Sarlahi', 'Siraha', 'Bara', 'Rautahat',
  'Kavrepalanchok', 'Nuwakot', 'Dhading', 'Sindhupalchok', 'Tanahun', 'Gorkha',
  'Syangja', 'Palpa', 'Gulmi', 'Baglung', 'Dang', 'Surkhet', 'Bardiya'
];

const STATUS_META: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  DELIVERED: { label: 'Delivered', color: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30', icon: <Check className="w-3 h-3 shrink-0" /> },
  REPAIRED: { label: REPAIR_STATUS_LABELS.REPAIRED, color: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30', icon: <Check className="w-3 h-3 shrink-0" /> },
  REPROBLEM_FIXED: { label: REPAIR_STATUS_LABELS.REPROBLEM_FIXED, color: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30', icon: <Check className="w-3 h-3 shrink-0" /> },
  IN_PROCESS: { label: REPAIR_STATUS_LABELS.IN_PROCESS, color: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30', icon: <Loader2 className="w-3 h-3 animate-spin shrink-0" /> },
  PENDING: { label: REPAIR_STATUS_LABELS.PENDING, color: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]', icon: <Clock className="w-3 h-3 shrink-0" /> },
  RECEIVED: { label: 'Received', color: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]', icon: <Clock className="w-3 h-3 shrink-0" /> },
  DIAGNOSING: { label: REPAIR_STATUS_LABELS.DIAGNOSING, color: 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30', icon: <Smartphone className="w-3 h-3 shrink-0" /> },
  WAITING_FOR_PARTS: { label: REPAIR_STATUS_LABELS.WAITING_FOR_PARTS, color: 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30', icon: <Clock className="w-3 h-3 shrink-0" /> },
  TESTING: { label: REPAIR_STATUS_LABELS.TESTING, color: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30', icon: <Check className="w-3 h-3 shrink-0" /> },
  READY_FOR_PICKUP: { label: 'Ready', color: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30', icon: <Check className="w-3 h-3 shrink-0" /> },
  CANCELLED: { label: 'Cancelled', color: 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30', icon: <X className="w-3 h-3 shrink-0" /> },
  CANNOT_REPAIR: { label: REPAIR_STATUS_LABELS.CANNOT_REPAIR, color: 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30', icon: <X className="w-3 h-3 shrink-0" /> },
  RE_PROBLEM: { label: 'Re-Problem', color: 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30', icon: <AlertCircle className="w-3 h-3 shrink-0" /> },
};

function RepairStatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] || { label: status?.replace(/_/g, ' '), color: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]', icon: null };
  return (
    <span className={cn('inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black border whitespace-nowrap shrink-0', meta.color)}>
      {meta.icon}
      {meta.label}
    </span>
  );
}

function isActiveStatus(status: string): boolean {
  return !['DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(status);
}

export default function CustomerProfile() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuthStore();

  const [customer, setCustomer] = useState<any>(null);
  const [repairs, setRepairs] = useState<any[]>([]);
  const [pagination, setPagination] = useState<any>({ total: 0, page: 1, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [repairsLoading, setRepairsLoading] = useState(false);
  const [refreshingCustomer, setRefreshingCustomer] = useState(false);
  const [refreshingRepairs, setRefreshingRepairs] = useState(false);
  const refreshing = refreshingCustomer || refreshingRepairs;
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [customerError, setCustomerError] = useState<LoadErrorState | null>(null);
  const [repairsLoaded, setRepairsLoaded] = useState(false);
  const [repairsError, setRepairsError] = useState<LoadErrorState | null>(null);
  const [errorState, setErrorState] = useState<{ type: 'not_found' | 'error'; message: string; forbidden?: boolean } | null>(null);

  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [notifPage, setNotifPage] = useState(1);
  const repairsSeqRef = useRef(0);
  const customerSeqRef = useRef(0);
  const customerRef = useRef<any>(null);

  // Edit Customer Dialog
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [editForm, setEditForm] = useState<any>({});
  const [editInitial, setEditInitial] = useState<any>({});
  const [editSaving, setEditSaving] = useState(false);

  // Archive / Restore / Discard
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [isDiscardOpen, setIsDiscardOpen] = useState(false);

  const canEdit = ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST'].includes(user?.role || '');
  const canCreateRepair = ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST', 'MANAGER'].includes(user?.role || '');
  const canHardDelete = user?.role === 'SUPER_ADMIN';
  const canSendSms = ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST'].includes(user?.role || '');

  // SMS Modal State
  const [selectedRepairForSms, setSelectedRepairForSms] = useState<any | null>(null);
  const [isSmsModalOpen, setIsSmsModalOpen] = useState(false);

  const editDirty = JSON.stringify(editForm) !== JSON.stringify(editInitial);

  const openEdit = () => {
    setEditInitial(JSON.parse(JSON.stringify(editForm)));
    setIsEditOpen(true);
  };

  const requestCloseEdit = () => {
    if (editDirty) {
      setIsDiscardOpen(true);
    } else {
      setIsEditOpen(false);
    }
  };

  const fetchCustomer = useCallback(async (isBackground = false) => {
    if (!id) return;
    const seq = ++customerSeqRef.current;
    if (isBackground) setRefreshingCustomer(true);
    setCustomerError(null);
    try {
      const data = await api.get(`/customers/${id}`);
      if (seq !== customerSeqRef.current) return;
      customerRef.current = data;
      setCustomer(data);
      setProfileLoaded(true);
      setErrorState(null);
      setEditForm({
        name: data.name || '',
        phone: data.phone || '',
        alternativePhone: data.alternativePhone || '',
        email: data.email || '',
        district: data.district || 'Kathmandu',
        municipality: data.municipality || '',
        address: data.address || '',
        landmark: data.landmark || '',
        notes: data.notes || '',
      });
    } catch (err: any) {
      if (seq !== customerSeqRef.current) return;
      if (!useAuthStore.getState().token || isSessionExpiredError(err)) return;
      const normalized = toLoadErrorState(err);
      const isNotFound = err?.response?.status === 404 || err?.status === 404 || /not found/i.test(err?.message || '');
      if (isBackground && customerRef.current) {
        setCustomerError(normalized);
      } else {
        customerRef.current = null;
        setCustomer(null);
        setProfileLoaded(false);
        setErrorState({
          type: isNotFound ? 'not_found' : 'error',
          message: isNotFound
            ? 'This customer record may have been permanently removed or the ID is invalid.'
            : normalized.message,
          forbidden: normalized.forbidden,
        });
      }
    } finally {
      if (seq === customerSeqRef.current && isBackground) {
        setRefreshingCustomer(false);
      }
    }
  }, [id]);

  const fetchRepairs = useCallback(async (page = 1, status = statusFilter, dateRange = dateFilter, isBackground = false) => {
    if (!id) return;
    const seq = ++repairsSeqRef.current;
    if (isBackground) {
      setRefreshingRepairs(true);
    } else {
      setRepairsLoading(true);
    }
    setRepairsError(null);
    try {
      const params = new URLSearchParams();
      params.set('page', String(page));
      params.set('limit', String(REPAIRS_PER_PAGE));
      if (status !== 'ALL') params.set('status', status);


      // Date filter
      if (dateRange === 'TODAY') {
        const today = new Date();
        params.set('dateFrom', format(today, 'yyyy-MM-dd'));
        params.set('dateTo', format(today, 'yyyy-MM-dd'));
      } else if (dateRange === 'THIS_MONTH') {
        const now = new Date();
        params.set('dateFrom', format(new Date(now.getFullYear(), now.getMonth(), 1), 'yyyy-MM-dd'));
        params.set('dateTo', format(new Date(now.getFullYear(), now.getMonth() + 1, 0), 'yyyy-MM-dd'));
      } else if (dateRange === 'LAST_3_MONTHS') {
        const now = new Date();
        const threeMonthsAgo = new Date(now);
        threeMonthsAgo.setMonth(now.getMonth() - 3);
        params.set('dateFrom', format(threeMonthsAgo, 'yyyy-MM-dd'));
      } else if (dateRange === 'THIS_YEAR') {
        const year = new Date().getFullYear();
        params.set('dateFrom', `${year}-01-01`);
        params.set('dateTo', `${year}-12-31`);
      }

      const data = await api.get(`/customers/${id}/repairs?${params.toString()}`);
      if (seq !== repairsSeqRef.current) return;
      const loadedRepairs = data.repairs || (Array.isArray(data) ? data : []);
      const pag = data.pagination || { page: 1, limit: REPAIRS_PER_PAGE, totalPages: 1, total: loadedRepairs.length };
      setRepairs(loadedRepairs);
      setPagination(pag);
      setRepairsLoaded(true);
      if (pag.page && pag.page !== page) {
        setCurrentPage(pag.page);
      }

    } catch (err: any) {
      if (seq !== repairsSeqRef.current) return;
      if (!useAuthStore.getState().token || isSessionExpiredError(err)) return;
      setRepairsError(toLoadErrorState(err));
    } finally {
      if (seq === repairsSeqRef.current) {
        if (isBackground) {
          setRefreshingRepairs(false);
        } else {
          setRepairsLoading(false);
        }
      }
    }
  }, [id, statusFilter, dateFilter]);

  useEffect(() => {
    let active = true;
    customerSeqRef.current += 1;
    repairsSeqRef.current += 1;
    customerRef.current = null;
    setCustomer(null);
    setRepairs([]);
    setProfileLoaded(false);
    setRepairsLoaded(false);
    setCustomerError(null);
    setRepairsError(null);
    setStatusFilter('ALL');
    setDateFilter('ALL');
    setCurrentPage(1);
    setNotifPage(1);

    const load = async () => {
      setLoading(true);
      setErrorState(null);
      await Promise.allSettled([fetchCustomer(false), fetchRepairs(1, 'ALL', 'ALL', false)]);
      if (active) setLoading(false);
    };
    load();
    return () => {
      active = false;
      customerSeqRef.current += 1;
      repairsSeqRef.current += 1;
    };
  }, [id, user?.id]);

  // Auto-open the edit dialog when navigated from the Customer Hub "Edit" action
  useEffect(() => {
    if ((location.state as any)?.openEdit && canEdit && customer && !loading) {
      openEdit();
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location.state, canEdit, customer, loading, openEdit]);

  useRealtimeSync(['repair', 'customer'], () => {
    fetchCustomer(true);
    fetchRepairs(currentPage, statusFilter, dateFilter, true);
  });

  useEffect(() => {
    if (pagination.totalPages && currentPage > pagination.totalPages) {
      const clamped = Math.max(1, pagination.totalPages);
      setCurrentPage(clamped);
      fetchRepairs(clamped, statusFilter, dateFilter);
    }
  }, [pagination.totalPages, currentPage, statusFilter, dateFilter, fetchRepairs]);

  const notificationHistory = customer?.notificationHistory || [];
  const { data: paginatedNotifHistory, meta: notifMeta } = useMemo(
    () => paginateArray(notificationHistory, notifPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [notificationHistory, notifPage]
  );

  useEffect(() => {
    const clamped = clampPage(notifPage, notificationHistory.length, DEFAULT_DASHBOARD_PAGE_SIZE);
    if (clamped !== notifPage) setNotifPage(clamped);
  }, [notificationHistory.length, notifPage]);

  const handleStatusFilterChange = (val: string) => {
    setStatusFilter(val);
    setCurrentPage(1);
    fetchRepairs(1, val, dateFilter);
  };

  const handleDateFilterChange = (val: string) => {
    setDateFilter(val);
    setCurrentPage(1);
    fetchRepairs(1, statusFilter, val);
  };

  const handlePageChange = (page: number) => {
    setCurrentPage(page);
    fetchRepairs(page, statusFilter, dateFilter);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveEdit = async () => {
    if (!editForm.name?.trim() || !editForm.phone?.trim()) {
      toast.error('Customer name and phone number are required.');
      return;
    }
    const norm = (editForm.phone || '').replace(/\D/g, '');
    if (norm.length < 7 || norm.length > 15) {
      toast.error('Please enter a valid phone number (7–15 digits).');
      return;
    }
    setEditSaving(true);
    try {
      const updated = await api.patch(`/customers/${customer.id}`, editForm);
      setCustomer((prev: any) => ({ ...prev, ...updated }));
      setEditInitial(JSON.parse(JSON.stringify(editForm)));
      toast.success('Customer details updated successfully.');
      setIsEditOpen(false);
    } catch (err: any) {
      toast.error(err.message || 'Failed to update customer');
    } finally {
      setEditSaving(false);
    }
  };

  const confirmArchive = async () => {
    if (!customer) return;
    setArchiveBusy(true);
    try {
      await api.post(`/customers/${customer.id}/archive`, {});
      toast.success('Customer archived successfully.');
      setIsArchiveOpen(false);
      navigate('/dashboard/customers');
    } catch (err: any) {
      toast.error(err.message || 'Failed to archive customer');
    } finally {
      setArchiveBusy(false);
    }
  };

  const confirmRestore = async () => {
    if (!customer) return;
    setArchiveBusy(true);
    try {
      await api.post(`/customers/${customer.id}/restore`, {});
      toast.success('Customer restored successfully.');
      setCustomer((prev: any) => ({ ...prev, archived: false }));
      setIsArchiveOpen(false);
    } catch (err: any) {
      toast.error(err.message || 'Failed to restore customer');
    } finally {
      setArchiveBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!customer) return;
    setArchiveBusy(true);
    try {
      const res: any = await api.delete(`/customers/${customer.id}`);
      if (res?.archived) {
        toast.info(res.message || 'Customer was safely archived to protect warranty and repair records.');
      } else {
        toast.success(res?.message || 'Customer permanently deleted.');
      }
      setIsArchiveOpen(false);
      navigate('/dashboard/customers');
    } catch (err: any) {
      const msg = err?.message || 'Failed to delete customer';
      toast.error(msg);
      if (msg.toLowerCase().includes('archive')) {
        setIsArchiveOpen(false);
      }
    } finally {
      setArchiveBusy(false);
    }
  };

  const handleNewRepair = () => {
    navigate('/dashboard/repairs/new', {
      state: {
        fromCustomer: {
          id: customer.id,
          customerId: customer.customerId,
          name: customer.name,
          phone: customer.phone,
          alternativePhone: customer.alternativePhone,
          email: customer.email,
          district: customer.district,
          municipality: customer.municipality,
          address: customer.address,
          landmark: customer.landmark,
          notes: customer.notes,
        }
      }
    });
  };

  if (loading) {
    return <CustomerProfileSkeleton />;
  }

  if (errorState || !customer) {
    const isNotFound = errorState?.type === 'not_found' || !errorState;
    return (
      <div className="w-full max-w-full min-w-0 box-border pb-16 space-y-6 overflow-x-clip">
        <div className="flex items-center gap-2 sm:gap-3 pt-2">
          <Button
            variant="outline"
            size="icon"
            onClick={() => navigate('/dashboard/customers')}
            className="mts-btn-secondary rounded-full h-10 w-10 border-[var(--line)] shrink-0 cursor-pointer"
            aria-label="Back to customers"
          >
            <ChevronLeft className="h-4 w-4 shrink-0" />
          </Button>
          <Link
            to="/dashboard/customers"
            className="text-xs font-semibold text-[var(--ink-2)] hover:text-[var(--ink)] transition-colors"
          >
            Back to Customer Hub
          </Link>
        </div>

        <div className="max-w-lg mx-auto">
          <ErrorState
            title={isNotFound ? 'Customer record not found' : "Couldn't load customer profile"}
            message={errorState?.message || 'This customer record may have been permanently removed or the ID is invalid.'}
            onBack={() => navigate('/dashboard/customers')}
            onRetry={
              isNotFound || errorState?.forbidden
                ? undefined
                : async () => {
                    setLoading(true);
                    await Promise.allSettled([fetchCustomer(false), fetchRepairs(1, statusFilter, dateFilter, false)]);
                    setLoading(false);
                  }
            }
            isRetrying={loading}
          />
        </div>
      </div>
    );
  }

  const isReturning = (customer.totalRepairs || 0) >= 2;
  const lastVisitStr = customer.latestRepair?.createdAt
    ? format(parseISO(customer.latestRepair.createdAt), 'dd MMM yyyy')
    : 'Never';

  return (
    <div className="w-full max-w-full min-w-0 box-border pb-16 space-y-5 sm:space-y-6 overflow-x-clip">

      {/* Top Nav */}
      <div className="flex items-center gap-2 sm:gap-3 pt-2 flex-wrap min-w-0">
        <Tooltip content="Back to customers" side="right">
          <Button
            variant="outline"
            size="icon"
            onClick={() => navigate('/dashboard/customers')}
            className="mts-btn-secondary rounded-full h-10 w-10 border-[var(--line)] hover:bg-[var(--raised)] shrink-0 cursor-pointer"
            aria-label="Back to customers"
          >
            <ChevronLeft className="h-4 w-4 shrink-0" />
          </Button>
        </Tooltip>
        <div className="flex items-center gap-1.5 text-xs text-[var(--ink-2)] font-medium flex-wrap min-w-0">
          <Link to="/dashboard/customers" className="hover:text-[var(--ink-2)] transition-colors whitespace-nowrap">Customers</Link>
          <ChevronRight className="h-3 w-3 shrink-0" />
          <Tooltip content={customer.name} side="bottom" maxWidth={240}>
            <span className="text-[var(--ink)] font-bold truncate max-w-[160px] min-[420px]:max-w-[220px] sm:max-w-xs">{customer.name}</span>
          </Tooltip>
        </div>
        <div className="ml-auto flex items-center gap-2 flex-wrap justify-end">
          {canEdit && !customer.archived && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsArchiveOpen(true)}
              className="mts-btn-secondary h-9 rounded-xl text-xs font-bold border-[var(--line)] hover:bg-[var(--raised)] text-[var(--ink-2)] cursor-pointer shrink-0"
            >
              <Archive className="w-3.5 h-3.5 mr-1.5 shrink-0" />
              <span className="truncate">Archive</span>
            </Button>
          )}
          {canEdit && customer.archived && (
            <Button
              size="sm"
              onClick={() => setIsArchiveOpen(true)}
              className="h-9 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5 mr-1.5 shrink-0" />
              <span className="truncate">Restore</span>
            </Button>
          )}
          <DashboardRefreshButton
            isRefreshing={refreshing}
            onRefresh={async () => {
              await Promise.all([
                fetchCustomer(true),
                fetchRepairs(currentPage, statusFilter, dateFilter, true),
              ]);
            }}
            size="sm"
            label="Refresh"
            variant="outline"
            className="rounded-xl h-9 text-xs"
          />
        </div>
      </div>

      {customerError && profileLoaded && (
        <ErrorState
          inline
          title="Couldn't refresh customer profile"
          message={customerError.message}
          onRetry={customerError.forbidden ? undefined : () => fetchCustomer(true)}
          isRetrying={refreshingCustomer}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] xl:grid-cols-[360px_1fr] gap-5 sm:gap-6 min-w-0">

        {/* LEFT — Customer Profile Card */}
        <div className="space-y-4 min-w-0">
          {/* Profile Card */}
          <Card className="mts-surface-card rounded-3xl border-[var(--line)] bg-[var(--surface)] shadow-sm overflow-hidden">
            {/* Dark header */}
            <div className="bg-[var(--raised)] text-[var(--ink)] p-5 sm:p-6 border-b border-[var(--line)]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-14 h-14 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center font-black text-2xl shrink-0 border border-[var(--brand)]/25">
                    {customer.name?.charAt(0)?.toUpperCase() || 'C'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg sm:text-xl font-extrabold tracking-tight break-words text-[var(--ink)]">{customer.name}</h2>
                    <div className="flex items-center gap-2 mt-1 flex-wrap">
                      <span className="text-xs font-mono text-[var(--ink-2)]">{customer.customerId}</span>
                      {isReturning && (
                        <Badge className="text-[9px] px-1.5 py-0.5 bg-[var(--brand-soft)] text-[var(--brand)] border border-[var(--brand)]/30 font-bold">
                          Returning Customer
                        </Badge>
                      )}
                      {customer.archived && (
                        <Badge className="text-[9px] px-1.5 py-0.5 bg-[var(--bad-soft)] text-[var(--bad)] border border-[var(--bad)]/30 font-bold">
                          Archived
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
                {canEdit && (
                  <Tooltip content="Edit customer profile" side="left">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={openEdit}
                      aria-label="Edit customer profile"
                      className="h-9 w-9 rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--line)] shrink-0 cursor-pointer"
                    >
                      <Edit3 className="h-4 w-4 shrink-0" />
                    </Button>
                  </Tooltip>
                )}
              </div>
            </div>

            <CardContent className="p-5 sm:p-6 space-y-4">
              {/* Contact Info */}
              <div className="space-y-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-[var(--raised)] flex items-center justify-center shrink-0">
                    <Phone className="h-3.5 w-3.5 text-[var(--ink-2)] shrink-0" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-black uppercase tracking-widest text-[var(--ink-2)]">Phone</p>
                    <p className="text-sm font-bold text-[var(--ink)] font-mono tabular-nums">{customer.phone}</p>
                  </div>
                </div>
                {customer.alternativePhone && (
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[var(--raised)] flex items-center justify-center shrink-0">
                      <Phone className="h-3.5 w-3.5 text-[var(--ink-2)] shrink-0" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-black uppercase tracking-widest text-[var(--ink-2)]">Alt. Phone</p>
                      <p className="text-sm font-bold text-[var(--ink-2)] font-mono tabular-nums">{customer.alternativePhone}</p>
                    </div>
                  </div>
                )}
                {customer.email && (
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[var(--raised)] flex items-center justify-center shrink-0">
                      <Mail className="h-3.5 w-3.5 text-[var(--ink-2)] shrink-0" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-black uppercase tracking-widest text-[var(--ink-2)]">Email</p>
                      <p className="text-sm font-bold text-[var(--ink-2)] break-all">{customer.email}</p>
                    </div>
                  </div>
                )}
                {(customer.address || customer.district || customer.municipality) && (
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[var(--raised)] flex items-center justify-center shrink-0 mt-0.5">
                      <MapPin className="h-3.5 w-3.5 text-[var(--ink-2)] shrink-0" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-black uppercase tracking-widest text-[var(--ink-2)]">Location</p>
                      <p className="text-sm font-bold text-[var(--ink-2)] break-words">
                        {[customer.address, customer.municipality, customer.district].filter(Boolean).join(', ')}
                      </p>
                      {customer.landmark && (
                        <p className="text-[11px] text-[var(--ink-2)] mt-0.5 break-words">Near: {customer.landmark}</p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <Separator className="" />

              {/* Stats */}
              <div className="grid grid-cols-2 gap-3">
                <div className="mts-surface-secondary p-3 bg-[var(--raised)] rounded-2xl border border-[var(--line)] text-center min-w-0 overflow-hidden">
                  <p className="text-2xl font-black text-[var(--ink)] tabular-nums">{customer.totalRepairs || 0}</p>
                  <p className="text-xs font-bold text-[var(--ink-2)] uppercase tracking-wide leading-tight mt-0.5 truncate">Total Repairs</p>
                </div>
                <div className="p-3 bg-[var(--warn-soft)] rounded-2xl border border-[var(--warn)]/30 text-center min-w-0 overflow-hidden">
                  <p className="text-2xl font-black text-[var(--warn)] tabular-nums">{customer.activeRepairsCount || 0}</p>
                  <p className="text-xs font-bold text-[var(--warn)] uppercase tracking-wide leading-tight mt-0.5 truncate">Active</p>
                </div>
                <div className="p-3 bg-[var(--ok-soft)] rounded-2xl border border-[var(--ok)]/30 text-center min-w-0 overflow-hidden">
                  <p className="text-2xl font-black text-[var(--ok)] tabular-nums">{customer.completedRepairs || 0}</p>
                  <p className="text-xs font-bold text-[var(--ok)] uppercase tracking-wide leading-tight mt-0.5 truncate">Completed</p>
                </div>
                <div className="p-3 bg-[var(--bad-soft)] rounded-2xl border border-[var(--bad)]/30 text-center min-w-0 overflow-hidden">
                  <p className="text-2xl font-black text-[var(--bad)] tabular-nums">{customer.cancelledRepairs || 0}</p>
                  <p className="text-xs font-bold text-[var(--bad)] uppercase tracking-wide leading-tight mt-0.5 truncate">Cancelled</p>
                </div>
              </div>

              {/* Last Visit */}
              <div className="mts-surface-secondary flex items-center justify-between gap-2 flex-wrap text-xs p-3 bg-[var(--raised)] rounded-xl border border-[var(--line)] min-w-0">
                <span className="font-bold text-[var(--ink-2)] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 shrink-0" />
                  Last Visit
                </span>
                <span className="font-bold text-[var(--ink)]">{lastVisitStr}</span>
              </div>

              <div className="mts-surface-secondary flex items-center justify-between gap-2 flex-wrap text-xs p-3 bg-[var(--raised)] rounded-xl border border-[var(--line)] min-w-0">
                <span className="font-bold text-[var(--ink-2)] flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  Customer Since
                </span>
                <span className="font-bold text-[var(--ink)]">
                  {customer.createdAt ? format(parseISO(customer.createdAt), 'dd MMM yyyy') : 'Unknown'}
                </span>
              </div>

              {/* New Repair Button */}
              {canCreateRepair && (
                <Button
                  onClick={handleNewRepair}
                  className="mts-btn-primary w-full h-11 rounded-2xl font-extrabold text-sm shadow-lg shadow-slate-900/15 transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4 mr-2 shrink-0" />
                  + New Repair
                </Button>
              )}
            </CardContent>
          </Card>

          {/* Customer Notification Tracking Card (SMS & WhatsApp) */}
          <Card className="mts-surface-card rounded-3xl border-[var(--line)] shadow-sm overflow-hidden bg-[var(--surface)]">
            <div className="p-4 sm:p-5 border-b border-[var(--line)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-[var(--ok-soft)] text-[var(--ok)] flex items-center justify-center font-bold shrink-0">
                  <MessageSquare className="w-4 h-4 shrink-0" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-sm font-extrabold text-[var(--ink)] truncate">Customer Notifications</h4>
                  <p className="text-[11px] text-[var(--ink-2)] font-medium truncate">SMS &amp; WhatsApp Dispatch Tracking</p>
                </div>
              </div>
            </div>

            <CardContent className="p-4 sm:p-5 space-y-4">
              {/* Separate Status Badges */}
              <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2">
                {/* SMS Status */}
                <div className="mts-surface-secondary p-2.5 rounded-xl bg-[var(--raised)] border border-[var(--line)] space-y-1 min-w-0 overflow-hidden">
                  <span className="text-[10px] font-black uppercase text-[var(--ink-2)] tracking-wider block">SMS Status</span>
                  {customer.notificationSummary?.smsStatus === 'SENT' ? (
                    <Badge variant="outline" className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 font-bold text-[10px] py-0.5 px-1.5 gap-1 max-w-full">
                      <CheckCircle2 className="w-3 h-3 text-[var(--ok)] shrink-0" />
                      <span className="truncate">Sent</span>
                    </Badge>
                  ) : customer.notificationSummary?.smsStatus === 'OPENED' ? (
                    <Badge variant="outline" className="bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30 font-bold text-[10px] py-0.5 px-1.5 gap-1 max-w-full">
                      <Clock className="w-3 h-3 text-[var(--info)] shrink-0" />
                      <span className="truncate">Awaiting Conf.</span>
                    </Badge>
                  ) : customer.notificationSummary?.smsStatus === 'FAILED' ? (
                    <Badge variant="outline" className="bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 font-bold text-[10px] py-0.5 px-1.5 max-w-full">
                      <span className="truncate">Failed</span>
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)] font-bold text-[10px] py-0.5 px-1.5 max-w-full">
                      <span className="truncate">Not Sent</span>
                    </Badge>
                  )}
                  <p className="text-[10px] text-[var(--ink-2)] font-medium">
                    Sent count: <strong>{customer.notificationSummary?.smsCount || 0}</strong>
                  </p>
                </div>

                {/* WhatsApp Status */}
                <div className="mts-surface-secondary p-2.5 rounded-xl bg-[var(--raised)] border border-[var(--line)] space-y-1 min-w-0 overflow-hidden">
                  <span className="text-[10px] font-black uppercase text-[var(--ink-2)] tracking-wider block">WhatsApp Status</span>
                  {customer.notificationSummary?.whatsappStatus === 'SENT' ? (
                    <Badge variant="outline" className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 font-bold text-[10px] py-0.5 px-1.5 gap-1 max-w-full">
                      <CheckCircle2 className="w-3 h-3 text-[var(--ok)] shrink-0" />
                      <span className="truncate">Sent</span>
                    </Badge>
                  ) : customer.notificationSummary?.whatsappStatus === 'OPENED' ? (
                    <Badge variant="outline" className="bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30 font-bold text-[10px] py-0.5 px-1.5 gap-1 max-w-full">
                      <Clock className="w-3 h-3 text-[var(--warn)] shrink-0" />
                      <span className="truncate">Awaiting Conf.</span>
                    </Badge>
                  ) : customer.notificationSummary?.whatsappStatus === 'FAILED' ? (
                    <Badge variant="outline" className="bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 font-bold text-[10px] py-0.5 px-1.5 max-w-full">
                      <span className="truncate">Failed</span>
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)] font-bold text-[10px] py-0.5 px-1.5 max-w-full">
                      <span className="truncate">Not Sent</span>
                    </Badge>
                  )}
                  <p className="text-[10px] text-[var(--ink-2)] font-medium">
                    Sent count: <strong>{customer.notificationSummary?.whatsappCount || 0}</strong>
                  </p>
                </div>
              </div>

              {/* Last Notification Date */}
              {customer.notificationSummary?.lastContactedAt && (
                <div className="mts-surface-secondary text-[11px] text-[var(--ink-2)] flex items-center justify-between gap-1.5 flex-wrap p-2.5 rounded-lg bg-[var(--raised)]">
                  <span>Last Message Sent:</span>
                  <strong className="text-[var(--ink)]">
                    {format(parseISO(customer.notificationSummary.lastContactedAt), 'dd MMM yyyy, h:mm a')}
                  </strong>
                </div>
              )}

              {/* Notification History List */}
              <div className="space-y-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-[var(--ink-2)] block">
                  Communication History ({notificationHistory.length})
                </span>

                {notificationHistory.length === 0 ? (
                  <p className="text-xs text-[var(--ink-2)] italic text-center py-2">
                    No SMS or WhatsApp messages dispatched to this customer yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                      {paginatedNotifHistory.map((item: any) => (
                        <div
                          key={item.id}
                          className="mts-surface-secondary p-2.5 rounded-xl border border-[var(--line)] bg-[var(--raised)] text-xs space-y-1 min-w-0"
                        >
                          <div className="flex items-center justify-between gap-1 flex-wrap">
                            <span className="font-bold text-[11px] text-[var(--ink)] flex items-center gap-1">
                              {item.channel === 'WHATSAPP' ? 'WhatsApp' : 'SMS'}
                              <span className="text-[var(--ink-2)] font-normal">#{item.repairNumber || 'N/A'}</span>
                            </span>
                            <span className="text-[9px] font-mono text-[var(--ink-2)]">
                              {item.createdAt ? format(parseISO(item.createdAt), 'dd MMM, h:mm a') : ''}
                            </span>
                          </div>
                          <p className="text-[11px] text-[var(--ink-2)] line-clamp-2 italic break-words">
                            &ldquo;{item.messageContent}&rdquo;
                          </p>
                          <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--ink-2)] pt-0.5 flex-wrap">
                            <span className="truncate">By: {item.senderStaffName || 'Staff'}</span>
                            <span className="font-semibold text-[var(--ink-2)] shrink-0">
                              {item.status?.replace(/_/g, ' ')}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <Pagination
                      currentPage={notifMeta.page}
                      totalItems={notifMeta.total}
                      pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                      onPageChange={setNotifPage}
                      itemLabel="message"
                      itemsLabel="messages"
                      compact
                      hideNavigationOnSinglePage
                      className="px-2 py-2"
                    />
                  </div>
                )}
              </div>

              {/* Direct Messaging Trigger if repairs exist */}
              {canSendSms && repairs.length > 0 && (
                <Button
                  size="sm"
                  onClick={() => {
                    const candidateRepair = repairs.find((r: any) => ['REPAIRED', 'READY_FOR_PICKUP'].includes(r.status)) || repairs[0];
                    setSelectedRepairForSms(candidateRepair);
                    setIsSmsModalOpen(true);
                  }}
                  className="w-full h-9 rounded-xl font-bold text-xs bg-teal-600 hover:bg-teal-700 text-white cursor-pointer shadow-xs flex items-center justify-center gap-1.5"
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Send Notification (SMS / WhatsApp)</span>
                </Button>
              )}
            </CardContent>
          </Card>
        </div>

        {/* RIGHT — Repair History */}
        <div className="space-y-4 min-w-0">
          {/* Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-xl font-extrabold text-[var(--ink)] flex items-center gap-2">
                <History className="w-5 h-5 text-[var(--ink-3)] shrink-0" />
                <span>Repair History</span>
              </h3>
              <p className="text-xs text-[var(--ink-2)] font-medium mt-0.5">
                {pagination.total || 0} total repair{(pagination.total || 0) !== 1 ? 's' : ''} on record
              </p>
            </div>

            {/* Filters */}
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
              <Select value={statusFilter} onValueChange={handleStatusFilterChange}>
                <SelectTrigger className="mts-input-surface h-9 rounded-xl border-[var(--line)] w-full sm:w-36 text-xs font-bold bg-[var(--surface)] text-[var(--ink)] cursor-pointer">
                  <Filter className="w-3 h-3 mr-1.5 shrink-0" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="ALL" className="text-xs font-bold">All Repairs</SelectItem>
                  <SelectItem value="ACTIVE" className="text-xs font-bold text-[var(--warn)]">Active</SelectItem>
                  <SelectItem value="COMPLETED" className="text-xs font-bold text-[var(--ok)]">Completed</SelectItem>
                  <SelectItem value="CANCELLED" className="text-xs font-bold text-[var(--bad)]">Cancelled</SelectItem>
                </SelectContent>
              </Select>

              <Select value={dateFilter} onValueChange={handleDateFilterChange}>
                <SelectTrigger className="mts-input-surface h-9 rounded-xl border-[var(--line)] w-full sm:w-36 text-xs font-bold bg-[var(--surface)] text-[var(--ink)] cursor-pointer">
                  <Calendar className="w-3 h-3 mr-1.5 shrink-0" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="ALL" className="text-xs font-bold">All Time</SelectItem>
                  <SelectItem value="TODAY" className="text-xs font-bold">Today</SelectItem>
                  <SelectItem value="THIS_MONTH" className="text-xs font-bold">This Month</SelectItem>
                  <SelectItem value="LAST_3_MONTHS" className="text-xs font-bold">Last 3 Months</SelectItem>
                  <SelectItem value="THIS_YEAR" className="text-xs font-bold">This Year</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {repairsError && repairsLoaded && (
            <ErrorState
              inline
              title="Couldn't refresh repair history"
              message={repairsError.message}
              onRetry={repairsError.forbidden ? undefined : () => fetchRepairs(currentPage, statusFilter, dateFilter, true)}
              isRetrying={refreshingRepairs}
            />
          )}

          {/* Repairs List */}
          {repairsLoading ? (
            <CustomerProfileRepairListSkeleton count={3} />
          ) : repairsError && !repairsLoaded ? (
            <ErrorState
              compact
              title="Couldn't load repair history"
              message={repairsError.message}
              onRetry={repairsError.forbidden ? undefined : () => fetchRepairs(currentPage, statusFilter, dateFilter, false)}
              isRetrying={repairsLoading}
            />
          ) : repairs.length === 0 ? (
            <div className="mts-surface-secondary flex flex-col items-center justify-center py-14 px-4 text-center gap-3 bg-[var(--raised)] rounded-3xl border border-dashed border-[var(--line)]">
              <Smartphone className="h-10 w-10 text-[var(--ink-3)] shrink-0" />
              <p className="text-sm font-bold text-[var(--ink-2)]">No repairs found</p>
              <p className="text-xs text-[var(--ink-2)]">
                {statusFilter !== 'ALL' || dateFilter !== 'ALL' ? 'Try changing the filters above.' : 'No repairs registered yet for this customer.'}
              </p>
            </div>
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={`${statusFilter}-${dateFilter}-${currentPage}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className={cn('space-y-3 transition-opacity duration-200', refreshing && 'opacity-75')}
              >
                {repairs.map((repair, idx) => (
                  <motion.div
                    key={repair.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: idx * 0.04 }}
                    className={cn(
                      'mts-surface-card bg-[var(--surface)] rounded-2xl border shadow-sm hover:shadow-md transition-all duration-200 overflow-hidden cursor-pointer group',
                      isActiveStatus(repair.status) ? 'border-[var(--warn)]/30 hover:border-[var(--warn)]/30' : 'border-[var(--line)] hover:border-[var(--line-strong)]'
                    )}
                    onClick={() => navigate(`/dashboard/repairs/${repair.id}`)}
                  >
                    <div className="p-4 sm:p-5">
                      <div className="flex items-start gap-3">
                        {/* Device Icon */}
                        <div className={cn(
                          'w-10 h-10 rounded-xl flex items-center justify-center shrink-0',
                          isActiveStatus(repair.status) ? 'bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--warn)]/30' : 'bg-[var(--raised)] text-[var(--ink-2)]'
                        )}>
                          <Smartphone className="w-5 h-5 shrink-0" />
                        </div>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono font-black text-xs text-[var(--ink-2)]">{repair.repairNumber}</span>
                                <RepairStatusBadge status={repair.status} />
                                {repair.priority === 'URGENT' && (
                                  <Badge className="text-[9px] px-1.5 py-0.5 bg-rose-600 text-white font-bold motion-safe:animate-pulse">URGENT</Badge>
                                )}
                                {repair.priority === 'HIGH' && (
                                  <Badge className="text-[9px] px-1.5 py-0.5 bg-amber-500 text-white font-bold">HIGH</Badge>
                                )}
                              </div>
                              <h4 className="font-extrabold text-[var(--ink)] mt-1 break-words">
                                {formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName}
                              </h4>
                              <Tooltip content={repair.problemDescription} side="top" maxWidth={280}>
                                <p className="text-xs text-[var(--ink-2)] font-medium mt-0.5 line-clamp-1">
                                  {repair.problemDescription}
                                </p>
                              </Tooltip>
                            </div>
                            <ChevronRight className="w-4 h-4 text-[var(--ink-3)] group-hover:text-[var(--ink-2)] transition-colors shrink-0 mt-1" />
                          </div>

                          {/* Meta row */}
                          <div className="mt-3 flex items-center gap-3 flex-wrap text-[11px] text-[var(--ink-2)] font-medium">
                            <span className="flex items-center gap-1">
                              <Calendar className="w-3 h-3 shrink-0" />
                              {repair.createdAt ? format(parseISO(repair.createdAt), 'dd MMM yyyy') : '—'}
                            </span>
                            {repair.technician && (
                              <span className="flex items-center gap-1 min-w-0 max-w-[160px]">
                                <User className="w-3 h-3 shrink-0" />
                                <span className="truncate">{repair.technician.name}</span>
                              </span>
                            )}
                            {repair.estimatedCost && (
                              <span className="font-bold text-[var(--ink-2)] tabular-nums">
                                {formatNPR(repair.estimatedCost)}
                              </span>
                            )}
                            {repair.imeiNumber && (
                              <span className="font-mono text-[10px] break-all">IMEI: {repair.imeiNumber}</span>
                            )}
                          </div>

                          {/* Battery Warranty chip + Courier chip — wrapped to prevent overflow */}
                          {(repair.batteryWarranty || repair.isCourierIn || repair.isReturnCourierDispatched) && (
                            <div className="mt-2.5 flex flex-wrap gap-1.5">
                              {repair.batteryWarranty && (
                                <div className={cn(
                                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold border max-w-full',
                                  repair.batteryWarranty.status === 'ACTIVE'
                                    ? 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30'
                                    : repair.batteryWarranty.status === 'EXPIRED'
                                    ? 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]'
                                    : 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30'
                                )}>
                                  <BatteryCharging className="w-3 h-3 shrink-0" />
                                  <span className="truncate">Battery Warranty</span>
                                  <span className="shrink-0">• {repair.batteryWarranty.warrantyNumber}</span>
                                  {repair.batteryWarranty.expiryDate && (
                                    <span className="font-normal opacity-70 shrink-0">
                                      {' '}· Exp {format(parseISO(repair.batteryWarranty.expiryDate), 'dd MMM yyyy')}
                                    </span>
                                  )}
                                </div>
                              )}
                              {(repair.isCourierIn || repair.isReturnCourierDispatched) && (
                                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--warn)]/30">
                                  <Truck className="w-3 h-3 shrink-0" />
                                  Courier
                                  {repair.courierCompany && (
                                    <Tooltip content={repair.courierCompany} side="top">
                                      <span className="truncate max-w-[100px]">· {repair.courierCompany}</span>
                                    </Tooltip>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            </AnimatePresence>
          )}

          {/* Pagination (preserves 40/page) */}
          <Pagination
            currentPage={currentPage}
            totalItems={pagination.total || 0}
            pageSize={REPAIRS_PER_PAGE}
            onPageChange={handlePageChange}
            disabled={repairsLoading}
            itemLabel="repair"
            itemsLabel="repairs"
            hideNavigationOnSinglePage
          />
        </div>
      </div>

      {/* ── Edit Customer Dialog ── Built on @base-ui primitives directly
           to avoid the shadcn DialogContent base-class conflicts:
           (grid gap-4 p-6 overflow-y-auto + absolute XIcon at top-2 right-2
           + DialogFooter -mx-4 -mb-4 negative margins).
      */}
      <DialogPrimitive.Root
        open={isEditOpen}
        onOpenChange={(open: boolean) => { if (open) setIsEditOpen(true); else requestCloseEdit(); }}
      >
        <DialogPrimitive.Portal>
          {/* Backdrop */}
          <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-[var(--overlay-scrim)] data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0 duration-150" />

          {/* Popup — full control over sizing, flex, scroll */}
          <DialogPrimitive.Popup
            className={cn(
              // Positioning
              'fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50',
              // Sizing — responsive
              'w-[calc(100vw-1.5rem)] sm:w-[min(90vw,32rem)] max-w-[32rem]',
              'max-h-[calc(100dvh-1.5rem)] sm:max-h-[90vh]',
              // Layout — flex column so header/footer are fixed, body scrolls
              'flex flex-col',
              // Appearance
              'mts-modal-surface bg-[var(--surface)] rounded-2xl sm:rounded-3xl border border-[var(--line)] shadow-2xl overflow-hidden',
              // Animation
              'outline-none duration-150',
              'data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95',
              'data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
            )}
          >
            {/* ── HEADER — never scrolls ── */}
            <div className="flex items-center gap-3 px-5 sm:px-6 pt-5 sm:pt-6 pb-4 border-b border-[var(--line)] shrink-0">
              {/* Icon */}
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[var(--brand-fill)] text-[var(--on-brand)] flex items-center justify-center shrink-0">
                <Edit3 className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
              </div>
              {/* Title + description */}
              <div className="min-w-0 flex-1">
                <DialogPrimitive.Title className="text-sm sm:text-base font-extrabold text-[var(--ink)] leading-tight">
                  Edit Customer Profile
                </DialogPrimitive.Title>
                <DialogPrimitive.Description className="text-[11px] sm:text-xs text-[var(--ink-2)] mt-0.5 leading-snug">
                  Update contact and address information.
                </DialogPrimitive.Description>
              </div>
              {/* X Close button — explicit, always visible, touch-friendly */}
              <DialogPrimitive.Close
                aria-label="Close Edit Customer Profile"
                className={cn(
                  'shrink-0 flex items-center justify-center',
                  'w-8 h-8 sm:w-9 sm:h-9 rounded-xl',
                  'text-[var(--ink-3)] hover:text-[var(--ink-2)] hover:bg-[var(--raised)]',
                  'transition-colors cursor-pointer outline-none',
                  'focus-visible:ring-2 focus-visible:ring-[var(--line-strong)]',
                )}
              >
                <X className="w-4 h-4 shrink-0" />
              </DialogPrimitive.Close>
            </div>

            {/* ── SCROLLABLE BODY ── */}
            <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-6 py-4 sm:py-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4">

                {/* Full Name */}
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Full Name *</Label>
                  <Input
                    value={editForm.name || ''}
                    onChange={e => setEditForm((p: any) => ({ ...p, name: e.target.value }))}
                    className="mts-input-surface h-10 rounded-xl border-[var(--line)] text-sm w-full"
                    placeholder="Customer full name"
                    autoComplete="off"
                  />
                </div>

                {/* Phone */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Phone Number *</Label>
                  <Input
                    value={editForm.phone || ''}
                    onChange={e => setEditForm((p: any) => ({ ...p, phone: e.target.value }))}
                    className="mts-input-surface h-10 rounded-xl border-[var(--line)] text-sm font-mono w-full"
                    placeholder="Primary phone"
                    inputMode="tel"
                  />
                </div>

                {/* Alt Phone */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Alternative Phone</Label>
                  <Input
                    value={editForm.alternativePhone || ''}
                    onChange={e => setEditForm((p: any) => ({ ...p, alternativePhone: e.target.value }))}
                    className="mts-input-surface h-10 rounded-xl border-[var(--line)] text-sm font-mono w-full"
                    placeholder="Alternative phone"
                    inputMode="tel"
                  />
                </div>

                {/* Email */}
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Email</Label>
                  <Input
                    type="email"
                    value={editForm.email || ''}
                    onChange={e => setEditForm((p: any) => ({ ...p, email: e.target.value }))}
                    className="mts-input-surface h-10 rounded-xl border-[var(--line)] text-sm w-full"
                    placeholder="Email address"
                    autoComplete="off"
                  />
                </div>

                {/* District */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">District</Label>
                  <Select
                    value={editForm.district || 'Kathmandu'}
                    onValueChange={val => setEditForm((p: any) => ({ ...p, district: val }))}
                  >
                    <SelectTrigger className="mts-input-surface h-10 rounded-xl border-[var(--line)] text-sm cursor-pointer w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl max-h-52">
                      {NEPAL_DISTRICTS.map(d => (
                        <SelectItem key={d} value={d} className="text-xs font-medium">{d}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Municipality */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Municipality / Ward</Label>
                  <Input
                    value={editForm.municipality || ''}
                    onChange={e => setEditForm((p: any) => ({ ...p, municipality: e.target.value }))}
                    className="mts-input-surface h-10 rounded-xl border-[var(--line)] text-sm w-full"
                    placeholder="e.g. Thamel, Ward 26"
                  />
                </div>

                {/* Street Address */}
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Street Address</Label>
                  <Input
                    value={editForm.address || ''}
                    onChange={e => setEditForm((p: any) => ({ ...p, address: e.target.value }))}
                    className="mts-input-surface h-10 rounded-xl border-[var(--line)] text-sm w-full"
                    placeholder="Street / area address"
                  />
                </div>

                {/* Landmark */}
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Landmark</Label>
                  <Input
                    value={editForm.landmark || ''}
                    onChange={e => setEditForm((p: any) => ({ ...p, landmark: e.target.value }))}
                    className="mts-input-surface h-10 rounded-xl border-[var(--line)] text-sm w-full"
                    placeholder="Near landmark"
                  />
                </div>

                {/* Notes */}
                <div className="space-y-1.5 sm:col-span-2">
                  <Label className="text-xs font-bold text-[var(--ink-2)]">Notes</Label>
                  <Textarea
                    value={editForm.notes || ''}
                    onChange={e => setEditForm((p: any) => ({ ...p, notes: e.target.value }))}
                    className="mts-input-surface rounded-xl border-[var(--line)] text-sm min-h-[70px] w-full resize-none"
                    placeholder="Internal notes about this customer..."
                  />
                </div>

              </div>
            </div>

            {/* ── FOOTER — never scrolls ── */}
            <div className="mts-modal-surface flex items-center justify-between gap-3 px-5 sm:px-6 py-4 border-t border-[var(--line)] shrink-0 bg-[var(--surface)]">
              <Button
                variant="ghost"
                onClick={requestCloseEdit}
                disabled={editSaving}
                className="rounded-xl text-xs font-bold text-[var(--ink-2)] hover:text-[var(--ink-2)] cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                onClick={handleSaveEdit}
                disabled={editSaving}
                className="mts-btn-primary h-10 px-5 sm:px-6 rounded-xl font-bold text-xs shadow-sm cursor-pointer min-w-[120px] justify-center"
              >
                {editSaving ? (
                  <><Loader2 className="h-4 w-4 animate-spin mr-1.5 shrink-0" />Saving...</>
                ) : (
                  <><Save className="h-4 w-4 mr-1.5 shrink-0" />Save Changes</>
                )}
              </Button>
            </div>

          </DialogPrimitive.Popup>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {/* Archive / Restore confirmation */}
      <Dialog open={isArchiveOpen} onOpenChange={(open) => { if (!open) setIsArchiveOpen(false); }}>
        <DialogContent showCloseButton={false} className="mts-modal-surface w-[calc(100vw-1.5rem)] sm:w-full max-w-md rounded-2xl sm:rounded-3xl p-5 sm:p-6 bg-[var(--surface)] border border-[var(--line)] shadow-2xl">
          <div className="flex items-start gap-4">
            <div className={cn(
              "w-11 h-11 rounded-2xl flex items-center justify-center shrink-0",
              customer?.archived ? "bg-[var(--ok-soft)] text-[var(--ok)]" : "bg-[var(--bad-soft)] text-[var(--bad)]"
            )}>
              {customer?.archived ? <RotateCcw className="w-5 h-5 shrink-0" /> : <Archive className="w-5 h-5 shrink-0" />}
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-base font-extrabold text-[var(--ink)]">
                {customer?.archived ? 'Restore Customer?' : 'Archive Customer?'}
              </DialogTitle>
              <DialogDescription className="text-sm text-[var(--ink-2)] mt-1.5 break-words">
                {customer?.archived
                  ? `This will make ${customer?.name} visible in the Customer Hub again. All historical repair, warranty, and courier records remain intact.`
                  : `This will hide ${customer?.name} from the Customer Hub while keeping all repair, warranty, and courier history intact. You can restore it later from the "Archived" view.`}
              </DialogDescription>
            </div>
          </div>

          {!customer?.archived && canHardDelete && (customer?.totalRepairs || 0) === 0 && (
            <div className="mt-4 flex items-start gap-2 rounded-xl bg-[var(--bad-soft)] border border-[var(--bad)]/30 p-3 text-xs text-[var(--bad)]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>This customer has no repair or warranty history, so it can also be permanently deleted. Archiving is recommended to avoid accidental data loss.</span>
            </div>
          )}

          <div className="mt-5 sm:mt-6 flex items-center justify-end gap-2 flex-wrap">
            <Button
              variant="ghost"
              onClick={() => setIsArchiveOpen(false)}
              className="rounded-xl text-xs font-bold text-[var(--ink-2)] cursor-pointer"
            >
              Cancel
            </Button>
            {!customer?.archived && canHardDelete && (customer?.totalRepairs || 0) === 0 && (
              <Button
                onClick={confirmDelete}
                disabled={archiveBusy}
                className="rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                {archiveBusy ? <Loader2 className="w-4 h-4 animate-spin mr-1.5 shrink-0" /> : <X className="w-4 h-4 mr-1.5 shrink-0" />}
                Delete Permanently
              </Button>
            )}
            {customer?.archived ? (
              <Button
                onClick={confirmRestore}
                disabled={archiveBusy}
                className="rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                {archiveBusy ? <Loader2 className="w-4 h-4 animate-spin mr-1.5 shrink-0" /> : <RotateCcw className="w-4 h-4 mr-1.5 shrink-0" />}
                Restore Customer
              </Button>
            ) : (
              <Button
                onClick={confirmArchive}
                disabled={archiveBusy}
                className="rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
              >
                {archiveBusy ? <Loader2 className="w-4 h-4 animate-spin mr-1.5 shrink-0" /> : <Archive className="w-4 h-4 mr-1.5 shrink-0" />}
                Archive Customer
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Discard unsaved changes */}
      <Dialog open={isDiscardOpen} onOpenChange={(open) => { if (!open) setIsDiscardOpen(false); }}>
        <DialogContent showCloseButton={false} className="mts-modal-surface w-[calc(100vw-1.5rem)] sm:w-full max-w-sm rounded-2xl sm:rounded-3xl p-5 sm:p-6 bg-[var(--surface)] border border-[var(--line)] shadow-2xl">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-2xl bg-[var(--warn-soft)] text-[var(--warn)] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 shrink-0" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-base font-extrabold text-[var(--ink)]">Discard changes?</DialogTitle>
              <DialogDescription className="text-sm text-[var(--ink-2)] mt-1.5 break-words">
                You have unsaved changes to this customer. If you leave now, your changes will be lost.
              </DialogDescription>
            </div>
          </div>
          <div className="mt-5 sm:mt-6 flex items-center justify-end gap-2 flex-wrap">
            <Button
              variant="ghost"
              onClick={() => setIsDiscardOpen(false)}
              className="rounded-xl text-xs font-bold text-[var(--ink-2)] cursor-pointer"
            >
              Continue Editing
            </Button>
            <Button
              onClick={() => { setIsDiscardOpen(false); setIsEditOpen(false); }}
              className="rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
            >
              Discard Changes
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {/* Send Customer SMS Modal */}
      {selectedRepairForSms && (
        <SendSmsModal
          open={isSmsModalOpen}
          onOpenChange={setIsSmsModalOpen}
          repair={selectedRepairForSms}
          onSuccess={() => {
            fetchCustomer(true);
            fetchRepairs(currentPage, statusFilter, dateFilter, true);
          }}
        />
      )}
    </div>
  );
}
