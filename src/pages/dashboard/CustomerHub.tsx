import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  User,
  Phone,
  MapPin,
  Clock,
  Plus,
  ChevronRight,
  ChevronLeft,
  Loader2,
  Smartphone,
  History,
  X,
  Filter,
  ArrowUpDown,
  Save,
  UserPlus,
  Archive,
  Edit3,
  RotateCcw,
  Trash2,
  ShieldAlert,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  Users,
  LayoutGrid,
  Table as TableIcon,
  Copy,
  ExternalLink,
  RefreshCw,
  Eye,
  CheckSquare,
  Square,
  Check,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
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
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useDashboardCache } from '@/store/dashboardCache';
import { toast } from 'sonner';
import { format, formatDistanceToNow, parseISO } from 'date-fns';
import { cn } from '@/lib/utils';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { motion, AnimatePresence } from 'motion/react';
import { CustomerHubRecordsSkeleton } from '@/components/common/SkeletonLoaders';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/common/ErrorState';
import { isSessionExpiredError, toLoadErrorState, type LoadErrorState } from '@/lib/loadError';
import { Tooltip, TooltipTrigger, TooltipContent } from '@/components/ui/tooltip';
import { useDashboardSidebar } from '@/context/SidebarContext';

const NEPAL_DISTRICTS = [
  'Kathmandu', 'Lalitpur', 'Bhaktapur', 'Morang', 'Sunsari', 'Jhapa', 'Kaski',
  'Chitwan', 'Rupandehi', 'Dhanusha', 'Parsa', 'Makwanpur', 'Banke', 'Kailali',
  'Kanchanpur', 'Nawalparasi', 'Mahottari', 'Sarlahi', 'Siraha', 'Bara', 'Rautahat',
  'Kavrepalanchok', 'Nuwakot', 'Dhading', 'Sindhupalchok', 'Tanahun', 'Gorkha',
  'Syangja', 'Palpa', 'Gulmi', 'Baglung', 'Dang', 'Surkhet', 'Bardiya',
];

interface CustomerStats {
  totalCustomers: number;
  totalArchived: number;
  totalAll: number;
  addedToday: number;
  addedThisMonth: number;
  withRepairs: number;
  withoutRepairs: number;
  returningCustomers: number;
}

export default function CustomerHub() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { isCollapsed } = useDashboardSidebar();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const isAdminOrManager = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'].includes(user?.role || '');

  // Core Data State
  const [customers, setCustomers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [customersLoaded, setCustomersLoaded] = useState(false);
  const [customersError, setCustomersError] = useState<LoadErrorState | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [statsError, setStatsError] = useState<LoadErrorState | null>(null);
  const [stats, setStats] = useState<CustomerStats>({
    totalCustomers: 0,
    totalArchived: 0,
    totalAll: 0,
    addedToday: 0,
    addedThisMonth: 0,
    withRepairs: 0,
    withoutRepairs: 0,
    returningCustomers: 0,
  });

  // Query & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [districtFilter, setDistrictFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ACTIVE' | 'ARCHIVED' | 'ALL'>('ACTIVE');
  const [timeFilter, setTimeFilter] = useState<'ALL' | 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'WITH_REPAIRS' | 'WITHOUT_REPAIRS'>('ALL');
  const [notificationFilter, setNotificationFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'cards' : 'table'
  );
  const desktopPreferredViewRef = useRef<'table' | 'cards'>('table');

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const syncViewportView = (isMobileViewport: boolean) => {
      setViewMode(isMobileViewport ? 'cards' : desktopPreferredViewRef.current);
    };
    syncViewportView(mq.matches);
    const handleMediaChange = (e: MediaQueryListEvent) => {
      syncViewportView(e.matches);
    };
    mq.addEventListener('change', handleMediaChange);
    return () => mq.removeEventListener('change', handleMediaChange);
  }, []);

  const handleViewModeChange = useCallback((nextMode: 'table' | 'cards') => {
    if (typeof window === 'undefined' || window.innerWidth >= 768) {
      desktopPreferredViewRef.current = nextMode;
    }
    setViewMode(nextMode);
  }, []);

  // Multi-Selection State for Bulk Actions
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Search debounce & request sequence refs
  const searchDebounceRef = useRef<NodeJS.Timeout | null>(null);
  const fetchSeqRef = useRef(0);
  const statsSeqRef = useRef(0);
  const lastUserIdRef = useRef<string | undefined>(user?.id);
  const [searchPending, setSearchPending] = useState(false);

  // Dialog States
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isBulkDeleteOpen, setIsBulkDeleteOpen] = useState(false);

  // Selected item for Edit / Delete
  const [customerToEdit, setCustomerToEdit] = useState<any>(null);
  const [customerToDelete, setCustomerToDelete] = useState<any>(null);

  // Form State for Add / Edit
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    alternativePhone: '',
    email: '',
    district: 'Kathmandu',
    municipality: '',
    address: '',
    landmark: '',
    notes: '',
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [permanentDeleteZeroRepairs, setPermanentDeleteZeroRepairs] = useState(false);

  // Fetch Summary Statistics
  const fetchStats = useCallback(async () => {
    const seq = ++statsSeqRef.current;
    setStatsLoading(true);
    setStatsError(null);
    try {
      const data: any = await api.get('/customers/stats');
      if (seq !== statsSeqRef.current) return;
      if (data) {
        setStats({
          totalCustomers: data.totalCustomers || 0,
          totalArchived: data.totalArchived || 0,
          totalAll: data.totalAll || 0,
          addedToday: data.addedToday || 0,
          addedThisMonth: data.addedThisMonth || 0,
          withRepairs: data.withRepairs || 0,
          withoutRepairs: data.withoutRepairs || 0,
          returningCustomers: data.returningCustomers || 0,
        });
        setStatsLoaded(true);
      }
    } catch (err) {
      if (seq !== statsSeqRef.current) return;
      if (!useAuthStore.getState().token || isSessionExpiredError(err)) return;
      console.error('[STATS FETCH ERROR]', err);
      setStatsError(toLoadErrorState(err));
    } finally {
      if (seq === statsSeqRef.current) {
        setStatsLoading(false);
      }
    }
  }, []);

  // Fetch Customers List
  const fetchCustomers = useCallback(
    async (
      query = searchQuery,
      dist = districtFilter,
      stat = statusFilter,
      filter = timeFilter,
      sort = sortBy,
      order = sortOrder,
      requestedPage = page,
      pageLimit = limit,
      isBackground = false,
      notifFilter = notificationFilter
    ) => {
      const seq = ++fetchSeqRef.current;
      if (isBackground) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setCustomersError(null);
      try {
        const params = new URLSearchParams();
        if (query) params.set('search', query);
        if (dist && dist !== 'ALL') params.set('district', dist);
        params.set('status', stat);
        if (filter !== 'ALL') params.set('filter', filter);
        if (notifFilter && notifFilter !== 'ALL') params.set('notificationFilter', notifFilter);
        params.set('sortBy', sort);
        params.set('sortOrder', order);
        params.set('page', String(requestedPage));
        params.set('limit', String(pageLimit));

        const res: any = await api.get(`/customers?${params.toString()}`);
        if (seq !== fetchSeqRef.current) return;

        const list = Array.isArray(res) ? res : (Array.isArray(res?.customers) ? res.customers : []);
        const total = res?.total ?? list.length;
        const totalP = Math.max(1, res?.totalPages ?? Math.ceil(total / pageLimit));
        const resolvedPage = Math.min(Math.max(1, res?.page ?? requestedPage), totalP);

        if (list.length === 0 && total > 0 && requestedPage > totalP) {
          setPage(totalP);
          fetchCustomers(query, dist, stat, filter, sort, order, totalP, pageLimit, isBackground, notifFilter);
          return;
        }

        if (resolvedPage !== page) {
          setPage(resolvedPage);
        }
        setCustomers(list);
        setTotalCount(total);
        setTotalPages(totalP);
        setCustomersLoaded(true);

        // Cache initial or un-filtered view
        if (!query && dist === 'ALL' && stat === 'ACTIVE' && filter === 'ALL' && notifFilter === 'ALL' && resolvedPage === 1) {
          useDashboardCache.getState().setCustomers({
            list,
            total,
            totalPages: totalP,
          }, user?.id);
        }
      } catch (err: any) {
        if (seq !== fetchSeqRef.current) return;
        if (!useAuthStore.getState().token || isSessionExpiredError(err)) return;
        setCustomersError(toLoadErrorState(err));
      } finally {
        if (seq === fetchSeqRef.current) {
          if (isBackground) {
            setRefreshing(false);
          } else {
            setLoading(false);
          }
        }
      }
    },
    [searchQuery, districtFilter, statusFilter, timeFilter, notificationFilter, sortBy, sortOrder, page, limit, user?.id]
  );

  useEffect(() => {
    if (lastUserIdRef.current !== user?.id) {
      lastUserIdRef.current = user?.id;
      fetchSeqRef.current += 1;
      statsSeqRef.current += 1;
      setCustomers([]);
      setCustomersLoaded(false);
      setCustomersError(null);
      setStatsLoaded(false);
      setStatsError(null);
      setSelectedIds(new Set());
      setPage(1);
    }
    const cached = useDashboardCache.getState().customers;
    const isCachedValid = cached.userId === user?.id && cached.list && cached.list.length > 0;
    if (isCachedValid) {
      setCustomers(cached.list);
      setCustomersLoaded(true);
      if (cached.stats) {
        setStats(cached.stats);
        setStatsLoaded(true);
        setStatsLoading(false);
      }
      setTotalCount(cached.total);
      setTotalPages(cached.totalPages);
      setLoading(false);
      // Quiet background revalidation if stale
      if (useDashboardCache.getState().isStale('customers', user?.id, 90 * 1000)) {
        fetchStats();
        fetchCustomers(searchQuery, districtFilter, statusFilter, timeFilter, sortBy, sortOrder, page, limit, true);
      }
    } else {
      fetchStats();
      fetchCustomers();
    }
  }, [user?.id]);

  // Real-time synchronization
  useRealtimeSync(['customer', 'customers', 'repair'], () => {
    fetchStats();
    fetchCustomers(searchQuery, districtFilter, statusFilter, timeFilter, sortBy, sortOrder, page, limit, true);
  });

  // Handle Search Input Change
  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchQuery(val);
    setPage(1);
    setSearchPending(true);

    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    searchDebounceRef.current = setTimeout(() => {
      setSearchPending(false);
      fetchCustomers(val, districtFilter, statusFilter, timeFilter, sortBy, sortOrder, 1, limit);
    }, 350);
  };

  const handleClearSearch = () => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    setSearchPending(false);
    setSearchQuery('');
    setPage(1);
    fetchCustomers('', districtFilter, statusFilter, timeFilter, sortBy, sortOrder, 1, limit);
  };

  // Quick Stat Click (filters list accordingly)
  const handleStatClick = (filterType: 'ALL' | 'TODAY' | 'THIS_MONTH' | 'WITH_REPAIRS' | 'ARCHIVED') => {
    setPage(1);
    if (filterType === 'ARCHIVED') {
      setStatusFilter('ARCHIVED');
      setTimeFilter('ALL');
      fetchCustomers(searchQuery, districtFilter, 'ARCHIVED', 'ALL', sortBy, sortOrder, 1, limit);
    } else {
      setStatusFilter('ACTIVE');
      setTimeFilter(filterType === 'ALL' ? 'ALL' : filterType);
      fetchCustomers(searchQuery, districtFilter, 'ACTIVE', filterType === 'ALL' ? 'ALL' : filterType, sortBy, sortOrder, 1, limit);
    }
  };

  // Selection Logic
  const handleSelectAllOnPage = () => {
    if (selectedIds.size === customers.length && customers.length > 0) {
      setSelectedIds(new Set());
    } else {
      const allIds = new Set(customers.map(c => c.id));
      setSelectedIds(allIds);
    }
  };

  const toggleSelectCustomer = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
  };

  // Phone Validation Helper
  const validatePhone = (phoneStr: string): boolean => {
    const cleaned = phoneStr.trim().replace(/[\s\-\(\)\.]/g, '');
    const stripped = cleaned.startsWith('+977') ? cleaned.substring(4) : (cleaned.startsWith('977') && cleaned.length > 10 ? cleaned.substring(3) : cleaned);
    return /^(98|97)\d{8}$/.test(stripped) || /^0\d{7,8}$/.test(stripped);
  };

  // Open Add Dialog
  const handleOpenAdd = () => {
    setFormData({
      name: '',
      phone: '',
      alternativePhone: '',
      email: '',
      district: 'Kathmandu',
      municipality: '',
      address: '',
      landmark: '',
      notes: '',
    });
    setFormErrors({});
    setIsAddOpen(true);
  };

  // Open Edit Dialog
  const handleOpenEdit = (customer: any) => {
    setCustomerToEdit(customer);
    setFormData({
      name: customer.name || '',
      phone: customer.phone || '',
      alternativePhone: customer.alternativePhone || '',
      email: customer.email || '',
      district: customer.district || 'Kathmandu',
      municipality: customer.municipality || '',
      address: customer.address || '',
      landmark: customer.landmark || '',
      notes: customer.notes || '',
    });
    setFormErrors({});
    setIsEditOpen(true);
  };

  // Save New Customer
  const handleSaveNewCustomer = async () => {
    const errors: Record<string, string> = {};
    if (!formData.name.trim() || formData.name.trim().length < 2) {
      errors.name = 'Full name must be at least 2 characters.';
    }
    if (!formData.phone.trim()) {
      errors.phone = 'Phone number is required.';
    } else if (!validatePhone(formData.phone)) {
      errors.phone = 'Invalid Nepal phone. Must be a 10-digit mobile (98/97) or landline (e.g. 01XXXXXXX).';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setSaving(true);
    try {
      const res: any = await api.post('/customers', formData);
      toast.success(`Customer "${res.name}" created successfully (${res.customerId}).`);
      setIsAddOpen(false);
      fetchStats();
      fetchCustomers(searchQuery, districtFilter, statusFilter, timeFilter, sortBy, sortOrder, page, limit, true);
    } catch (err: any) {
      if (err.response?.status === 409 || err.message?.includes('already exists')) {
        toast.error(err.message || 'A customer with this phone number already exists.');
        setFormErrors({ phone: 'A customer with this phone number already exists.' });
      } else {
        toast.error(err.message || 'Failed to create customer');
      }
    } finally {
      setSaving(false);
    }
  };

  // Save Edited Customer
  const handleSaveEditCustomer = async () => {
    if (!customerToEdit) return;
    const errors: Record<string, string> = {};
    if (!formData.name.trim() || formData.name.trim().length < 2) {
      errors.name = 'Full name must be at least 2 characters.';
    }
    if (!formData.phone.trim()) {
      errors.phone = 'Phone number is required.';
    } else if (!validatePhone(formData.phone)) {
      errors.phone = 'Invalid Nepal phone number.';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setSaving(true);
    try {
      const res: any = await api.patch(`/customers/${customerToEdit.id}`, formData);
      toast.success(`Customer "${res.name}" updated successfully.`);
      setIsEditOpen(false);
      fetchCustomers(searchQuery, districtFilter, statusFilter, timeFilter, sortBy, sortOrder, page, limit, true);
    } catch (err: any) {
      if (err.response?.status === 409) {
        toast.error(err.message || 'Phone number conflict with another customer.');
        setFormErrors({ phone: 'Another customer is already using this phone number.' });
      } else {
        toast.error(err.message || 'Failed to update customer');
      }
    } finally {
      setSaving(false);
    }
  };

  // Open Single Delete Dialog
  const handleOpenDelete = (customer: any) => {
    setCustomerToDelete(customer);
    setPermanentDeleteZeroRepairs(false);
    setIsDeleteOpen(true);
  };

  // Execute Single Delete / Archive
  const handleConfirmSingleDelete = async () => {
    if (!customerToDelete) return;
    setDeleting(true);
    try {
      const res: any = await api.delete(`/customers/${customerToDelete.id}`);
      if (res.archived) {
        toast.info(res.message || 'Customer was safely archived to protect warranty & repair records.');
      } else {
        toast.success(res.message || 'Customer deleted successfully.');
      }
      setIsDeleteOpen(false);
      setCustomerToDelete(null);
      setSelectedIds(prev => {
        const next = new Set(prev);
        next.delete(customerToDelete.id);
        return next;
      });
      fetchStats();
      fetchCustomers(searchQuery, districtFilter, statusFilter, timeFilter, sortBy, sortOrder, page, limit, true);
    } catch (err: any) {
      toast.error(err.message || 'Failed to process deletion');
    } finally {
      setDeleting(false);
    }
  };

  // Execute Restore
  const handleRestore = async (customer: any) => {
    try {
      await api.post(`/customers/${customer.id}/restore`, {});
      toast.success(`Customer "${customer.name}" restored successfully.`);
      fetchStats();
      fetchCustomers(searchQuery, districtFilter, statusFilter, timeFilter, sortBy, sortOrder, page, limit, true);
    } catch (err: any) {
      toast.error(err.message || 'Failed to restore customer');
    }
  };

  // Execute Bulk Delete / Archive
  const handleConfirmBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    setDeleting(true);
    try {
      const ids = Array.from(selectedIds);
      const res: any = await api.post('/customers/bulk-delete', {
        customerIds: ids,
        permanent: isSuperAdmin && permanentDeleteZeroRepairs,
      });

      toast.success(res.message || `Processed ${ids.length} records.`);
      setIsBulkDeleteOpen(false);
      setSelectedIds(new Set());
      fetchStats();
      fetchCustomers(searchQuery, districtFilter, statusFilter, timeFilter, sortBy, sortOrder, page, limit, true);
    } catch (err: any) {
      toast.error(err.message || 'Failed to process bulk deletion');
    } finally {
      setDeleting(false);
    }
  };

  // Copy Phone Helper
  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast.success(`${label} copied to clipboard`);
  };

  // Selected customers breakdown for bulk delete modal
  const selectedCustomersBreakdown = useMemo(() => {
    const selectedList = customers.filter(c => selectedIds.has(c.id));
    const withRepairsCount = selectedList.filter(c => (c.totalRepairs || 0) > 0).length;
    const zeroRepairsCount = selectedList.length - withRepairsCount;
    return { selectedList, withRepairsCount, zeroRepairsCount };
  }, [customers, selectedIds]);

  const formatDateShort = (dateStr?: string | null) => {
    if (!dateStr) return '—';
    try {
      return format(parseISO(dateStr), 'MMM dd, yyyy');
    } catch {
      return '—';
    }
  };

  const formatDateExact = (dateStr?: string | null) => {
    if (!dateStr) return 'No date recorded';
    try {
      return format(parseISO(dateStr), 'MMM dd, yyyy • HH:mm');
    } catch {
      return String(dateStr);
    }
  };

  const formatRelativeTime = (dateStr?: string | null) => {
    if (!dateStr) return '—';
    try {
      return formatDistanceToNow(parseISO(dateStr), { addSuffix: true });
    } catch {
      return '—';
    }
  };

  const getFullLocationLabel = (c: any) => {
    const parts = [c.address, c.municipality, c.district || 'Kathmandu', c.landmark ? `Near ${c.landmark}` : '']
      .map(part => (typeof part === 'string' ? part.trim() : ''))
      .filter(Boolean);
    return Array.from(new Set(parts)).join(', ');
  };

  const renderNotificationBadges = (c: any, compactTable = false) => {
    const smsFull =
      c.smsStatus === 'SENT'
        ? 'SMS: Sent'
        : c.smsStatus === 'OPENED'
        ? 'SMS: Awaiting Confirmation'
        : c.smsStatus === 'FAILED'
        ? 'SMS: Failed'
        : 'SMS: Not Sent';

    const waFull =
      c.whatsappStatus === 'SENT'
        ? 'WhatsApp: Sent'
        : c.whatsappStatus === 'OPENED'
        ? 'WhatsApp: Awaiting Confirmation'
        : c.whatsappStatus === 'FAILED'
        ? 'WhatsApp: Failed'
        : 'WhatsApp: Not Sent';

    return (
      <div
        className={cn(
          'min-w-0 max-w-full',
          compactTable ? 'flex flex-col items-start gap-1' : 'flex items-center gap-1.5 flex-wrap'
        )}
      >
        <Tooltip>
          <TooltipTrigger
            render={
              <span className="inline-flex max-w-full min-w-0">
                {c.smsStatus === 'SENT' ? (
                  <Badge variant="outline" className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 font-bold text-[10px] py-0.5 px-1.5 gap-1 shadow-2xs max-w-full overflow-hidden">
                    <CheckCircle2 className="w-3 h-3 text-[var(--ok)] shrink-0" />
                    <span className="truncate">SMS: Sent</span>
                  </Badge>
                ) : c.smsStatus === 'OPENED' ? (
                  <Badge variant="outline" className="bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30 font-bold text-[10px] py-0.5 px-1.5 gap-1 shadow-2xs max-w-full overflow-hidden">
                    <Clock className="w-3 h-3 text-[var(--info)] shrink-0" />
                    <span className="truncate">
                      SMS: <span className="hidden 2xl:inline">Awaiting Conf.</span>
                      <span className="2xl:hidden">Awaiting</span>
                    </span>
                  </Badge>
                ) : c.smsStatus === 'FAILED' ? (
                  <Badge variant="outline" className="bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 font-bold text-[10px] py-0.5 px-1.5 gap-1 shadow-2xs max-w-full overflow-hidden">
                    <AlertTriangle className="w-3 h-3 text-[var(--bad)] shrink-0" />
                    <span className="truncate">SMS: Failed</span>
                  </Badge>
                ) : (
                  <Badge variant="outline" className="bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line-strong)] font-bold text-[10px] py-0.5 px-1.5 max-w-full overflow-hidden">
                    <span className="truncate">SMS: Not Sent</span>
                  </Badge>
                )}
              </span>
            }
          />
          <TooltipContent>{smsFull}</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger
            render={
              <span className="inline-flex max-w-full min-w-0">
                {c.whatsappStatus === 'SENT' ? (
                  <Badge variant="outline" className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 font-bold text-[10px] py-0.5 px-1.5 gap-1 shadow-2xs max-w-full overflow-hidden">
                    <CheckCircle2 className="w-3 h-3 text-[var(--ok)] shrink-0" />
                    <span className="truncate">
                      <span className="hidden 2xl:inline">WhatsApp</span>
                      <span className="2xl:hidden">WA</span>: Sent
                    </span>
                  </Badge>
                ) : c.whatsappStatus === 'OPENED' ? (
                  <Badge variant="outline" className="bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30 font-bold text-[10px] py-0.5 px-1.5 gap-1 shadow-2xs max-w-full overflow-hidden">
                    <Clock className="w-3 h-3 text-[var(--warn)] shrink-0" />
                    <span className="truncate">
                      <span className="hidden 2xl:inline">WhatsApp: Awaiting Conf.</span>
                      <span className="2xl:hidden">WA: Awaiting</span>
                    </span>
                  </Badge>
                ) : c.whatsappStatus === 'FAILED' ? (
                  <Badge variant="outline" className="bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 font-bold text-[10px] py-0.5 px-1.5 gap-1 shadow-2xs max-w-full overflow-hidden">
                    <AlertTriangle className="w-3 h-3 text-[var(--bad)] shrink-0" />
                    <span className="truncate">
                      <span className="hidden 2xl:inline">WhatsApp</span>
                      <span className="2xl:hidden">WA</span>: Failed
                    </span>
                  </Badge>
                ) : (
                  <Badge variant="outline" className="bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line-strong)] font-bold text-[10px] py-0.5 px-1.5 max-w-full overflow-hidden">
                    <span className="truncate">
                      <span className="hidden 2xl:inline">WhatsApp</span>
                      <span className="2xl:hidden">WA</span>: Not Sent
                    </span>
                  </Badge>
                )}
              </span>
            }
          />
          <TooltipContent>{waFull}</TooltipContent>
        </Tooltip>
      </div>
    );
  };

  const renderCustomerActions = (c: any, compact = true) => {
    const isArchived = !!c.archived;
    const btnSizeClass = compact ? 'h-7 w-7 2xl:h-8 2xl:w-8' : 'h-8 w-8';

    return (
      <div className="inline-flex items-center justify-end gap-0.5 2xl:gap-1 shrink-0">
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                onClick={() => navigate(`/dashboard/customers/${c.id}`)}
                className={cn(btnSizeClass, 'rounded-lg text-[var(--ink-2)] hover:text-[var(--info)] cursor-pointer shrink-0')}
                aria-label={`View profile for ${c.name || c.customerId}`}
              >
                <Eye className="w-4 h-4 shrink-0" />
              </Button>
            }
          />
          <TooltipContent>View Profile &amp; Repairs</TooltipContent>
        </Tooltip>

        {isAdminOrManager && (
          <>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleOpenEdit(c)}
                    className={cn(btnSizeClass, 'rounded-lg text-[var(--ink-2)] hover:text-[var(--warn)] cursor-pointer shrink-0')}
                    aria-label={`Edit ${c.name || c.customerId}`}
                  >
                    <Edit3 className="w-4 h-4 shrink-0" />
                  </Button>
                }
              />
              <TooltipContent>Edit Customer</TooltipContent>
            </Tooltip>

            {isArchived ? (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRestore(c)}
                      className={cn(btnSizeClass, 'rounded-lg text-[var(--ok)] hover:text-[var(--ok)] cursor-pointer shrink-0')}
                      aria-label={`Restore ${c.name || c.customerId}`}
                    >
                      <RotateCcw className="w-4 h-4 shrink-0" />
                    </Button>
                  }
                />
                <TooltipContent>Restore Customer</TooltipContent>
              </Tooltip>
            ) : (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleOpenDelete(c)}
                      className={cn(btnSizeClass, 'rounded-lg text-[var(--ink-3)] hover:text-[var(--bad)] cursor-pointer shrink-0')}
                      aria-label={`Delete or archive ${c.name || c.customerId}`}
                    >
                      <Trash2 className="w-4 h-4 shrink-0" />
                    </Button>
                  }
                />
                <TooltipContent>Delete / Archive Customer</TooltipContent>
              </Tooltip>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <div className="w-full max-w-full min-w-0 box-border space-y-5 sm:space-y-6 pb-8 overflow-x-clip">

      {/* Top Header & Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 sm:gap-4 min-w-0">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-xl bg-[var(--brand-fill)] text-[var(--on-brand)] shadow-xs shrink-0">
            <Users className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--ink)] flex items-center gap-2 flex-wrap">
              <span>Customer Hub</span>
              <Badge variant="outline" className="text-xs font-semibold px-2 py-0.5 rounded-full border-[var(--line-strong)] shrink-0">
                {!statsLoaded && statsError ? '— Active' : `${stats.totalCustomers} Active`}
              </Badge>
            </h1>
            <p className="text-xs sm:text-sm text-[var(--ink-2)] break-words">
              Centralized customer registry, repair histories, Nepal contact verification &amp; audit-protected records.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-2.5 flex-wrap shrink-0">
          <DashboardRefreshButton
            isRefreshing={refreshing}
            onRefresh={async () => {
              await Promise.all([
                fetchStats(),
                fetchCustomers(
                  searchQuery,
                  districtFilter,
                  statusFilter,
                  timeFilter,
                  sortBy,
                  sortOrder,
                  page,
                  limit,
                  customers.length > 0,
                  notificationFilter
                ),
              ]);
            }}
          />

          {isAdminOrManager && (
            <Button
              onClick={handleOpenAdd}
              className="h-9 sm:h-10 px-3.5 sm:px-4 rounded-xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-semibold text-xs sm:text-sm shadow-sm transition-all cursor-pointer flex items-center gap-2 shrink-0"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>Add Customer</span>
            </Button>
          )}
        </div>
      </div>

      {statsError && (
        <ErrorState
          inline
          title={statsLoaded ? "Couldn't refresh customer summary" : "Couldn't load customer summary"}
          message={statsError.message}
          onRetry={statsError.forbidden ? undefined : fetchStats}
          isRetrying={statsLoading}
        />
      )}

      {/* Overview Statistics Cards */}
      <div className="grid grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 min-w-0">
        {/* Card 1: Total Active Customers */}
        <div
          onClick={() => handleStatClick('ALL')}
          className={cn(
            "p-4 rounded-2xl bg-[var(--surface)] border transition-all cursor-pointer shadow-xs hover:shadow-md min-w-0 overflow-hidden",
            statusFilter === 'ACTIVE' && timeFilter === 'ALL'
              ? "border-[var(--info)]/50 ring-2 ring-[var(--brand)]/30"
              : "border-[var(--line)] hover:border-[var(--line-strong)]"
          )}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[var(--ink-2)] truncate">
              Total Customers
            </span>
            <div className="w-8 h-8 rounded-xl bg-[var(--info-soft)] text-[var(--info)] flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 shrink-0" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2 flex-wrap">
            {statsLoading ? (
              <span
                role="status"
                aria-busy="true"
                aria-label="Loading total customers count"
                className="inline-flex items-center motion-reduce:animate-none"
              >
                <span className="sr-only">Loading metric...</span>
                <Skeleton aria-hidden="true" className="h-8 w-14 my-0.5" />
              </span>
            ) : (
              <span className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)] tabular-nums">
                {!statsLoaded && statsError ? '—' : stats.totalCustomers}
              </span>
            )}
            <span className="text-xs text-[var(--ink-3)]">registered</span>
          </div>
          <div className="mt-1 text-[11px] text-[var(--ink-2)] flex items-center gap-1 flex-wrap">
            <span className="text-[var(--ok)] font-semibold tabular-nums">
              {!statsLoaded && statsError ? '—' : stats.returningCustomers}
            </span> returning clients
          </div>
        </div>

        {/* Card 2: Added Today */}
        <div
          onClick={() => handleStatClick('TODAY')}
          className={cn(
            "p-4 rounded-2xl bg-[var(--surface)] border transition-all cursor-pointer shadow-xs hover:shadow-md min-w-0 overflow-hidden",
            timeFilter === 'TODAY'
              ? "border-[var(--ok)]/50 ring-2 ring-[var(--ok)]/30"
              : "border-[var(--line)] hover:border-[var(--line-strong)]"
          )}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[var(--ink-2)] truncate">
              Added Today
            </span>
            <div className="w-8 h-8 rounded-xl bg-[var(--ok-soft)] text-[var(--ok)] flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4 shrink-0" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2 flex-wrap">
            {statsLoading ? (
              <span
                role="status"
                aria-busy="true"
                aria-label="Loading added today count"
                className="inline-flex items-center motion-reduce:animate-none"
              >
                <span className="sr-only">Loading metric...</span>
                <Skeleton aria-hidden="true" className="h-8 w-12 my-0.5" />
              </span>
            ) : (
              <span className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)] tabular-nums">
                {!statsLoaded && statsError ? '—' : stats.addedToday}
              </span>
            )}
            <span className="text-xs text-[var(--ink-3)]">new today</span>
          </div>
          <div className="mt-1 text-[11px] text-[var(--ink-2)] truncate">
            Intake since 00:00 UTC
          </div>
        </div>

        {/* Card 3: Added This Month */}
        <div
          onClick={() => handleStatClick('THIS_MONTH')}
          className={cn(
            "p-4 rounded-2xl bg-[var(--surface)] border transition-all cursor-pointer shadow-xs hover:shadow-md min-w-0 overflow-hidden",
            timeFilter === 'THIS_MONTH'
              ? "border-[var(--brand)]/50 ring-2 ring-[var(--brand)]/30"
              : "border-[var(--line)] hover:border-[var(--line-strong)]"
          )}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[var(--ink-2)] truncate">
              Added This Month
            </span>
            <div className="w-8 h-8 rounded-xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4 shrink-0" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2 flex-wrap">
            {statsLoading ? (
              <span
                role="status"
                aria-busy="true"
                aria-label="Loading added this month count"
                className="inline-flex items-center motion-reduce:animate-none"
              >
                <span className="sr-only">Loading metric...</span>
                <Skeleton aria-hidden="true" className="h-8 w-14 my-0.5" />
              </span>
            ) : (
              <span className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)] tabular-nums">
                {!statsLoaded && statsError ? '—' : stats.addedThisMonth}
              </span>
            )}
            <span className="text-xs text-[var(--ink-3)]">this month</span>
          </div>
          <div className="mt-1 text-[11px] text-[var(--ink-2)] truncate">
            Active month customer intake
          </div>
        </div>

        {/* Card 4: Customers With Repairs */}
        <div
          onClick={() => handleStatClick('WITH_REPAIRS')}
          className={cn(
            "p-4 rounded-2xl bg-[var(--surface)] border transition-all cursor-pointer shadow-xs hover:shadow-md min-w-0 overflow-hidden",
            timeFilter === 'WITH_REPAIRS'
              ? "border-[var(--warn)]/50 ring-2 ring-[var(--warn)]/30"
              : "border-[var(--line)] hover:border-[var(--line-strong)]"
          )}
        >
          <div className="flex items-center justify-between gap-2 min-w-0">
            <span className="text-[11px] sm:text-xs font-semibold uppercase tracking-wider text-[var(--ink-2)] truncate">
              With Repair History
            </span>
            <div className="w-8 h-8 rounded-xl bg-[var(--warn-soft)] text-[var(--warn)] flex items-center justify-center shrink-0">
              <History className="w-4 h-4 shrink-0" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2 flex-wrap">
            {statsLoading ? (
              <span
                role="status"
                aria-busy="true"
                aria-label="Loading customers with repairs count"
                className="inline-flex items-center motion-reduce:animate-none"
              >
                <span className="sr-only">Loading metric...</span>
                <Skeleton aria-hidden="true" className="h-8 w-14 my-0.5" />
              </span>
            ) : (
              <span className="text-2xl sm:text-3xl font-extrabold text-[var(--ink)] tabular-nums">
                {!statsLoaded && statsError ? '—' : stats.withRepairs}
              </span>
            )}
            <span className="text-xs text-[var(--ink-3)]">clients</span>
          </div>
          <div className="mt-1 text-[11px] text-[var(--ink-2)] truncate">
            {!statsLoaded && statsError ? '—' : stats.withoutRepairs} registered with 0 repairs
          </div>
        </div>
      </div>

      {/* Filter & Control Bar */}
      <div className="bg-[var(--surface)] rounded-2xl p-3.5 sm:p-4 border border-[var(--line)] shadow-xs space-y-3.5 min-w-0 max-w-full">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 min-w-0">

          {/* Search Input */}
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[var(--ink-3)] absolute left-3.5 top-1/2 -translate-y-1/2 shrink-0 pointer-events-none" />
            <Input
              type="text"
              placeholder="Search by name, phone (98XXXXXXXX or +977), CUS-ID, or email..."
              value={searchQuery}
              onChange={handleSearchChange}
              className="w-full pl-10 pr-9 h-10 rounded-xl border-[var(--line)] bg-[var(--raised)] text-xs sm:text-sm font-medium focus:bg-[var(--surface)] transition-colors"
            />
            {searchQuery && (
              <button
                onClick={handleClearSearch}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ink-3)] hover:text-[var(--ink-2)] p-0.5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* District, Status, Notification, Sort & View Controls */}
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 min-w-0 w-full xl:w-auto">
            <Select
              value={districtFilter}
              onValueChange={val => {
                setDistrictFilter(val);
                setPage(1);
                fetchCustomers(searchQuery, val, statusFilter, timeFilter, sortBy, sortOrder, 1, limit, false, notificationFilter);
              }}
            >
              <SelectTrigger className="w-full sm:w-[138px] h-10 rounded-xl border-[var(--line)] text-xs font-semibold cursor-pointer">
                <MapPin className="w-3.5 h-3.5 mr-1 text-[var(--ink-3)] shrink-0" />
                <SelectValue placeholder="District" />
              </SelectTrigger>
              <SelectContent className="rounded-xl max-h-56">
                <SelectItem value="ALL" className="text-xs font-semibold">All Districts</SelectItem>
                {NEPAL_DISTRICTS.map(d => (
                  <SelectItem key={d} value={d} className="text-xs font-medium">{d}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={statusFilter}
              onValueChange={(val: any) => {
                setStatusFilter(val);
                setPage(1);
                fetchCustomers(searchQuery, districtFilter, val, timeFilter, sortBy, sortOrder, 1, limit, false, notificationFilter);
              }}
            >
              <SelectTrigger className="w-full sm:w-[125px] h-10 rounded-xl border-[var(--line)] text-xs font-semibold cursor-pointer">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                <SelectItem value="ACTIVE" className="text-xs font-medium">Active Only</SelectItem>
                <SelectItem value="ARCHIVED" className="text-xs font-medium">Archived Only</SelectItem>
                <SelectItem value="ALL" className="text-xs font-medium">All (Inc. Archived)</SelectItem>
              </SelectContent>
            </Select>

            {/* Notification Filter */}
            <Select
              value={notificationFilter}
              onValueChange={(val: string) => {
                setNotificationFilter(val);
                setPage(1);
                fetchCustomers(searchQuery, districtFilter, statusFilter, timeFilter, sortBy, sortOrder, 1, limit, false, val);
              }}
            >
              <SelectTrigger className="w-full sm:w-[152px] h-10 rounded-xl border-[var(--line)] text-xs font-semibold cursor-pointer">
                <SelectValue placeholder="Notification" />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                <SelectItem value="ALL" className="text-xs font-medium">All Messages</SelectItem>
                <SelectItem value="BOTH_SENT" className="text-xs font-medium">Both Sent (SMS+WA)</SelectItem>
                <SelectItem value="SMS_SENT_ONLY" className="text-xs font-medium">SMS Sent Only</SelectItem>
                <SelectItem value="WHATSAPP_SENT_ONLY" className="text-xs font-medium">WhatsApp Sent Only</SelectItem>
                <SelectItem value="AWAITING_CONFIRMATION" className="text-xs font-medium">Awaiting Confirmation</SelectItem>
                <SelectItem value="NEITHER_SENT" className="text-xs font-medium">Neither Sent</SelectItem>
              </SelectContent>
            </Select>

            <Select
              value={sortBy}
              onValueChange={val => {
                setSortBy(val);
                setPage(1);
                fetchCustomers(searchQuery, districtFilter, statusFilter, timeFilter, val, sortOrder, 1, limit, false, notificationFilter);
              }}
            >
              <SelectTrigger className="w-full sm:w-[144px] h-10 rounded-xl border-[var(--line)] text-xs font-semibold cursor-pointer">
                <ArrowUpDown className="w-3.5 h-3.5 mr-1 text-[var(--ink-3)] shrink-0" />
                <SelectValue placeholder="Sort By" />
              </SelectTrigger>
              <SelectContent className="rounded-xl">
                <SelectItem value="createdAt" className="text-xs font-medium">Registration Date</SelectItem>
                <SelectItem value="updatedAt" className="text-xs font-medium">Last Activity</SelectItem>
                <SelectItem value="name" className="text-xs font-medium">Name (A-Z)</SelectItem>
                <SelectItem value="totalRepairs" className="text-xs font-medium">Repair Count</SelectItem>
              </SelectContent>
            </Select>

            {/* Sort Order & View Mode Controls */}
            <div className="min-[380px]:col-span-2 sm:col-span-1 flex items-center justify-between sm:justify-start gap-2 shrink-0">
              <Tooltip content={sortOrder === 'asc' ? 'Ascending (Click for Descending)' : 'Descending (Click for Ascending)'}>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => {
                    const nextOrder = sortOrder === 'asc' ? 'desc' : 'asc';
                    setSortOrder(nextOrder);
                    setPage(1);
                    fetchCustomers(searchQuery, districtFilter, statusFilter, timeFilter, sortBy, nextOrder, 1, limit, false, notificationFilter);
                  }}
                  className="h-10 w-10 rounded-xl border-[var(--line)] cursor-pointer shrink-0"
                  aria-label={sortOrder === 'asc' ? 'Sort ascending' : 'Sort descending'}
                >
                  <span className="text-xs font-bold">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                </Button>
              </Tooltip>

              <div className="flex items-center rounded-xl border border-[var(--line)] p-0.5 bg-[var(--raised)] shrink-0">
                <Tooltip content="Table View">
                  <button
                    type="button"
                    onClick={() => handleViewModeChange('table')}
                    className={cn(
                      "p-2 sm:p-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer flex items-center justify-center",
                      viewMode === 'table'
                        ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                        : "text-[var(--ink-2)] hover:text-[var(--ink-2)]"
                    )}
                    aria-label="Table View"
                    aria-pressed={viewMode === 'table'}
                  >
                    <TableIcon className="w-4 h-4 shrink-0" />
                  </button>
                </Tooltip>
                <Tooltip content="Grid View">
                  <button
                    type="button"
                    onClick={() => handleViewModeChange('cards')}
                    className={cn(
                      "p-2 sm:p-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer flex items-center justify-center",
                      viewMode === 'cards'
                        ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                        : "text-[var(--ink-2)] hover:text-[var(--ink-2)]"
                    )}
                    aria-label="Card Grid View"
                    aria-pressed={viewMode === 'cards'}
                  >
                    <LayoutGrid className="w-4 h-4 shrink-0" />
                  </button>
                </Tooltip>
              </div>
            </div>
          </div>
        </div>

        {/* Quick Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto sm:flex-wrap sm:overflow-visible w-full max-w-full min-w-0 pb-1 text-xs">
          {[
            { id: 'ALL', label: 'All Records' },
            { id: 'TODAY', label: 'Added Today' },
            { id: 'THIS_WEEK', label: 'Added This Week' },
            { id: 'THIS_MONTH', label: 'Added This Month' },
            { id: 'WITH_REPAIRS', label: 'With Repairs' },
            { id: 'WITHOUT_REPAIRS', label: 'No Repairs (0)' },
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setTimeFilter(tab.id as any);
                setPage(1);
                fetchCustomers(searchQuery, districtFilter, statusFilter, tab.id as any, sortBy, sortOrder, 1, limit, false, notificationFilter);
              }}
              className={cn(
                "px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap transition-all cursor-pointer shrink-0 min-h-[34px] sm:min-h-0",
                timeFilter === tab.id
                  ? "bg-[var(--brand-fill)] text-[var(--on-brand)] shadow-xs"
                  : "bg-[var(--raised)] hover:bg-[var(--line)] text-[var(--ink-2)]"
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Floating Bulk Action Bar (when records are selected) */}
      <AnimatePresence>
        {selectedIds.size > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="sticky top-4 z-30 p-3.5 rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] border border-[var(--line-strong)] shadow-xl flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="flex items-center justify-center w-7 h-7 rounded-lg bg-blue-500/20 text-blue-400 font-bold text-xs shrink-0">
                {selectedIds.size}
              </span>
              <span className="text-xs sm:text-sm font-semibold truncate">
                {selectedIds.size} customer{selectedIds.size !== 1 ? 's' : ''} selected
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={clearSelection}
                className="h-8 text-xs text-[var(--ink-3)] hover:text-white cursor-pointer shrink-0"
              >
                Clear Selection
              </Button>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                size="sm"
                onClick={() => setIsBulkDeleteOpen(true)}
                className="h-8 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Bulk Archive / Delete</span>
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {customersError && customers.length > 0 && (
        <ErrorState
          inline
          title="Couldn't refresh customers"
          message={customersError.message}
          onRetry={
            customersError.forbidden
              ? undefined
              : () =>
                  fetchCustomers(
                    searchQuery,
                    districtFilter,
                    statusFilter,
                    timeFilter,
                    sortBy,
                    sortOrder,
                    page,
                    limit,
                    true,
                    notificationFilter
                  )
          }
          isRetrying={refreshing}
        />
      )}

      {/* Main Content Area: Skeleton, Empty, Table View, or Cards View */}
      {loading ? (
        <CustomerHubRecordsSkeleton
          rows={Math.min(limit, 7)}
          viewMode={viewMode}
          isCollapsed={isCollapsed}
        />
      ) : customersError && !customersLoaded && customers.length === 0 ? (
        <ErrorState
          compact
          title="Couldn't load customers"
          message={customersError.message}
          onRetry={
            customersError.forbidden
              ? undefined
              : () =>
                  fetchCustomers(
                    searchQuery,
                    districtFilter,
                    statusFilter,
                    timeFilter,
                    sortBy,
                    sortOrder,
                    page,
                    limit,
                    false,
                    notificationFilter
                  )
          }
        />
      ) : customers.length === 0 ? (
        <div className="p-8 sm:p-12 text-center rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-xs space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-[var(--raised)] text-[var(--ink-3)] flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-[var(--ink)]">
            {searchQuery ? 'No customers found matching search' : 'No customers in registry yet'}
          </h3>
          <p className="text-xs text-[var(--ink-2)] max-w-sm mx-auto break-words">
            {searchQuery
              ? `No records found for "${searchQuery}". Try searching by a different name, phone, or customer ID.`
              : 'Add your first customer to track smartphone repairs, warranties, and contact details.'}
          </p>
          {isAdminOrManager && (
            <Button
              onClick={handleOpenAdd}
              className="mt-2 h-9 px-4 rounded-xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-semibold text-xs cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5 mr-1.5" /> Add Customer
            </Button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <div
          aria-busy={searchPending || refreshing}
          className={cn(
            'space-y-4 min-w-0 w-full transition-opacity',
            refreshing && 'opacity-75',
            searchPending && 'opacity-60 pointer-events-none select-none'
          )}
        >
          {/* DESKTOP & LAPTOP TABLE VIEW (>= 1280px): Full 10-column fluid table-fixed layout */}
          <div className="hidden xl:block bg-[var(--surface)] rounded-2xl border border-[var(--line)] shadow-xs overflow-hidden min-w-0 w-full">
            <div className="mts-table-scroll">
              <table className="w-full xl:table-fixed xl:min-w-0 lg:min-w-0 text-left border-collapse">
                <colgroup>
                  <col className="w-[3.5%]" />
                  <col className="w-[9.5%]" />
                  <col className="w-[15.5%]" />
                  <col className="w-[12%]" />
                  <col className="w-[10.5%]" />
                  <col className="w-[8%]" />
                  <col className="w-[13%]" />
                  <col className="w-[8.5%]" />
                  <col className="w-[8.5%]" />
                  <col className="w-[11%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-[var(--line)] bg-[var(--raised)] text-[10px] 2xl:text-[11px] font-bold uppercase tracking-wider text-[var(--ink-2)]">
                    <th className="py-3.5 px-1.5 text-center">
                      <Tooltip content="Select all on current page" side="top">
                        <button
                          type="button"
                          onClick={handleSelectAllOnPage}
                          className="cursor-pointer text-[var(--ink-3)] hover:text-[var(--ink-2)] inline-flex items-center justify-center"
                          aria-label="Select all customers on current page"
                        >
                          {selectedIds.size === customers.length && customers.length > 0 ? (
                            <CheckSquare className="w-4 h-4 text-[var(--info)] shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 shrink-0" />
                          )}
                        </button>
                      </Tooltip>
                    </th>
                    <th className="py-3.5 px-2 truncate">Customer ID</th>
                    <th className="py-3.5 px-2 truncate">Customer Name</th>
                    <th className="py-3.5 px-2 truncate">Phone &amp; Contacts</th>
                    <th className="py-3.5 px-2 truncate">Location</th>
                    <th className="py-3.5 px-1.5 text-center truncate">Repairs</th>
                    <th className="py-3.5 px-2 truncate">Notifications</th>
                    <th className="py-3.5 px-2 truncate">Registered</th>
                    <th className="py-3.5 px-2 truncate">Last Activity</th>
                    <th className="py-3.5 px-2 text-right truncate">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)] text-xs text-[var(--ink-2)]">
                  {customers.map((c: any) => {
                    const isSelected = selectedIds.has(c.id);
                    const isArchived = !!c.archived;
                    const totalRepairs = c.totalRepairs || 0;
                    const fullLocation = getFullLocationLabel(c);
                    const registeredShort = formatDateShort(c.createdAt);
                    const registeredExact = formatDateExact(c.createdAt);
                    const activityRel = formatRelativeTime(c.updatedAt);
                    const activityExact = formatDateExact(c.updatedAt);

                    return (
                      <tr
                        key={c.id}
                        className={cn(
                          "transition-colors hover:bg-[var(--raised)]",
                          isSelected && "bg-[var(--info-soft)]",
                          isArchived && "opacity-75 bg-[var(--raised)]"
                        )}
                      >
                        {/* Checkbox */}
                        <td className="py-3.5 px-1.5 text-center align-middle">
                          <button
                            type="button"
                            onClick={() => toggleSelectCustomer(c.id)}
                            className="cursor-pointer text-[var(--ink-3)] hover:text-[var(--ink-2)] inline-flex items-center justify-center"
                            aria-label={`Select customer ${c.name || c.customerId}`}
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-[var(--info)] shrink-0" />
                            ) : (
                              <Square className="w-4 h-4 shrink-0" />
                            )}
                          </button>
                        </td>

                        {/* Customer ID */}
                        <td className="py-3.5 px-2 min-w-0 align-middle">
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <button
                                  type="button"
                                  onClick={() => navigate(`/dashboard/customers/${c.id}`)}
                                  className="font-mono font-bold text-[11px] 2xl:text-xs text-[var(--ink)] hover:text-[var(--info)] cursor-pointer inline-flex items-center gap-1 max-w-full min-w-0"
                                >
                                  <span className="truncate">{c.customerId || 'CUS-???'}</span>
                                  <ExternalLink className="w-3 h-3 text-[var(--ink-3)] opacity-60 shrink-0" />
                                </button>
                              }
                            />
                            <TooltipContent>Open profile {c.customerId || ''}</TooltipContent>
                          </Tooltip>
                        </td>

                        {/* Customer Name & Email */}
                        <td className="py-3.5 px-2 min-w-0 align-middle">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-7 h-7 rounded-full bg-[var(--raised)] flex items-center justify-center font-bold text-[11px] text-[var(--ink-2)] shrink-0">
                              {c.name ? c.name.charAt(0).toUpperCase() : 'C'}
                            </div>
                            <div className="min-w-0 flex-1">
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <span
                                      onClick={() => navigate(`/dashboard/customers/${c.id}`)}
                                      className="font-bold text-[var(--ink)] hover:text-[var(--info)] cursor-pointer block truncate"
                                    >
                                      {c.name}
                                    </span>
                                  }
                                />
                                <TooltipContent>{c.name}</TooltipContent>
                              </Tooltip>
                              {isArchived && (
                                <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded-sm bg-[var(--bad-soft)] text-[var(--bad)] text-[10px] font-bold uppercase">
                                  Archived
                                </span>
                              )}
                              {c.email && (
                                <Tooltip>
                                  <TooltipTrigger
                                    render={
                                      <p className="text-[11px] text-[var(--ink-3)] truncate max-w-full">
                                        {c.email}
                                      </p>
                                    }
                                  />
                                  <TooltipContent>{c.email}</TooltipContent>
                                </Tooltip>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Phone & Contacts */}
                        <td className="py-3.5 px-2 min-w-0 font-medium align-middle">
                          <div className="flex items-center gap-1 min-w-0">
                            <Tooltip content={c.phone} side="top">
                              <span className="tabular-nums truncate min-w-0 text-[11px] 2xl:text-xs">
                                {c.phone}
                              </span>
                            </Tooltip>
                            <Tooltip content="Copy phone" side="top">
                              <button
                                type="button"
                                onClick={() => copyToClipboard(c.phone, 'Phone number')}
                                className="p-1 hover:bg-[var(--raised)] rounded text-[var(--ink-3)] hover:text-[var(--ink-2)] cursor-pointer shrink-0"
                                aria-label={`Copy phone ${c.phone}`}
                              >
                                <Copy className="w-3 h-3 shrink-0" />
                              </button>
                            </Tooltip>
                          </div>
                          {c.alternativePhone && (
                            <Tooltip content={`Alt: ${c.alternativePhone}`} side="top">
                              <span className="text-[10px] text-[var(--ink-3)] block tabular-nums truncate">
                                Alt: {c.alternativePhone}
                              </span>
                            </Tooltip>
                          )}
                        </td>

                        {/* Location */}
                        <td className="py-3.5 px-2 min-w-0 align-middle">
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <div className="min-w-0">
                                  <span className="font-semibold text-[var(--ink)] block truncate">
                                    {c.district || 'Kathmandu'}
                                  </span>
                                  {(c.municipality || c.address) && (
                                    <span className="text-[11px] text-[var(--ink-3)] block truncate">
                                      {c.municipality || c.address}
                                    </span>
                                  )}
                                </div>
                              }
                            />
                            <TooltipContent>{fullLocation || 'Kathmandu'}</TooltipContent>
                          </Tooltip>
                        </td>

                        {/* Repairs */}
                        <td className="py-3.5 px-1.5 text-center align-middle">
                          <button
                            type="button"
                            onClick={() => navigate(`/dashboard/customers/${c.id}`)}
                            className="cursor-pointer max-w-full inline-flex"
                          >
                            <Badge
                              variant="secondary"
                              className={cn(
                                "text-[10px] 2xl:text-xs font-bold px-1.5 2xl:px-2 py-0.5 rounded-full cursor-pointer transition-colors max-w-full truncate",
                                totalRepairs > 0
                                  ? "bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 hover:bg-[var(--ok-soft)]"
                                  : "bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]"
                              )}
                            >
                              {totalRepairs} repair{totalRepairs !== 1 ? 's' : ''}
                            </Badge>
                          </button>
                        </td>

                        {/* Notifications */}
                        <td className="py-3.5 px-2 min-w-0 align-middle">
                          {renderNotificationBadges(c, true)}
                        </td>

                        {/* Registered */}
                        <td className="py-3.5 px-2 min-w-0 text-[11px] text-[var(--ink-2)] align-middle">
                          <Tooltip>
                            <TooltipTrigger
                              render={<span className="block truncate tabular-nums">{registeredShort}</span>}
                            />
                            <TooltipContent>Registered: {registeredExact}</TooltipContent>
                          </Tooltip>
                        </td>

                        {/* Last Activity */}
                        <td className="py-3.5 px-2 min-w-0 text-[11px] text-[var(--ink-2)] align-middle">
                          <Tooltip>
                            <TooltipTrigger
                              render={<span className="block truncate">{activityRel}</span>}
                            />
                            <TooltipContent>Last activity: {activityExact}</TooltipContent>
                          </Tooltip>
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-1.5 text-right align-middle">
                          {renderCustomerActions(c, true)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* TABLET COMPACT TABLE VIEW (768px–1279px): Prioritized 7-column responsive table */}
          <div className="hidden md:block xl:hidden bg-[var(--surface)] rounded-2xl border border-[var(--line)] shadow-xs overflow-hidden min-w-0 w-full">
            <div className="mts-table-scroll">
              <table className="w-full table-fixed text-left border-collapse">
                <colgroup>
                  <col className="w-[5%]" />
                  <col className="w-[22.5%]" />
                  <col className="w-[19.5%]" />
                  <col className="w-[10%]" />
                  <col className="w-[16%]" />
                  <col className="w-[12%]" />
                  <col className="w-[15%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-[var(--line)] bg-[var(--raised)] text-[10px] font-bold uppercase tracking-wider text-[var(--ink-2)]">
                    <th className="py-3 px-2 text-center">
                      <Tooltip content="Select all on current page" side="top">
                        <button
                          type="button"
                          onClick={handleSelectAllOnPage}
                          className="cursor-pointer text-[var(--ink-3)] hover:text-[var(--ink-2)] inline-flex items-center justify-center"
                          aria-label="Select all customers on current page"
                        >
                          {selectedIds.size === customers.length && customers.length > 0 ? (
                            <CheckSquare className="w-4 h-4 text-[var(--info)] shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 shrink-0" />
                          )}
                        </button>
                      </Tooltip>
                    </th>
                    <th className="py-3 px-2.5 truncate">Customer</th>
                    <th className="py-3 px-2.5 truncate">Contact &amp; Location</th>
                    <th className="py-3 px-1.5 text-center truncate">Repairs</th>
                    <th className="py-3 px-2 truncate">Notifications</th>
                    <th className="py-3 px-2 truncate">Registered</th>
                    <th className="py-3 px-2 text-right truncate">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)] text-xs text-[var(--ink-2)]">
                  {customers.map((c: any) => {
                    const isSelected = selectedIds.has(c.id);
                    const isArchived = !!c.archived;
                    const totalRepairs = c.totalRepairs || 0;
                    const fullLocation = getFullLocationLabel(c);

                    return (
                      <tr
                        key={c.id}
                        className={cn(
                          "transition-colors hover:bg-[var(--raised)]",
                          isSelected && "bg-[var(--info-soft)]",
                          isArchived && "opacity-75 bg-[var(--raised)]"
                        )}
                      >
                        <td className="py-3.5 px-2 text-center align-middle">
                          <button
                            type="button"
                            onClick={() => toggleSelectCustomer(c.id)}
                            className="cursor-pointer text-[var(--ink-3)] hover:text-[var(--ink-2)] inline-flex items-center justify-center"
                            aria-label={`Select customer ${c.name || c.customerId}`}
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-[var(--info)] shrink-0" />
                            ) : (
                              <Square className="w-4 h-4 shrink-0" />
                            )}
                          </button>
                        </td>

                        {/* Customer: Avatar + Name + CUS-ID + Email */}
                        <td className="py-3.5 px-2.5 min-w-0 align-middle">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-7 h-7 rounded-full bg-[var(--raised)] flex items-center justify-center font-bold text-[11px] text-[var(--ink-2)] shrink-0">
                              {c.name ? c.name.charAt(0).toUpperCase() : 'C'}
                            </div>
                            <div className="min-w-0 flex-1">
                              <Tooltip content={c.name} side="top">
                                <button
                                  type="button"
                                  onClick={() => navigate(`/dashboard/customers/${c.id}`)}
                                  className="font-bold text-[var(--ink)] hover:text-[var(--info)] cursor-pointer block truncate max-w-full text-left"
                                >
                                  {c.name}
                                </button>
                              </Tooltip>
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-mono text-[10px] font-bold text-[var(--info)] truncate">
                                  {c.customerId || 'CUS-???'}
                                </span>
                                {isArchived && (
                                  <span className="px-1 rounded-sm bg-[var(--bad-soft)] text-[var(--bad)] text-[9px] font-bold uppercase shrink-0">
                                    Arch
                                  </span>
                                )}
                              </div>
                              {c.email && (
                                <Tooltip content={c.email} side="top">
                                  <p className="text-[10px] text-[var(--ink-3)] truncate">
                                    {c.email}
                                  </p>
                                </Tooltip>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Contact & Location */}
                        <td className="py-3.5 px-2.5 min-w-0 align-middle">
                          <div className="flex items-center gap-1 min-w-0">
                            <Tooltip content={c.phone} side="top">
                              <span className="font-medium tabular-nums truncate text-[11px]">
                                {c.phone}
                              </span>
                            </Tooltip>
                            <Tooltip content="Copy phone" side="top">
                              <button
                                type="button"
                                onClick={() => copyToClipboard(c.phone, 'Phone number')}
                                className="p-0.5 hover:bg-[var(--raised)] rounded text-[var(--ink-3)] hover:text-[var(--ink-2)] cursor-pointer shrink-0"
                                aria-label={`Copy phone ${c.phone}`}
                              >
                                <Copy className="w-3 h-3 shrink-0" />
                              </button>
                            </Tooltip>
                          </div>
                          {c.alternativePhone && (
                            <span className="text-[10px] text-[var(--ink-3)] block tabular-nums truncate">
                              Alt: {c.alternativePhone}
                            </span>
                          )}
                          <Tooltip content={fullLocation || 'Kathmandu'} side="top" maxWidth={260}>
                            <span className="text-[11px] text-[var(--ink-2)] block truncate mt-0.5">
                              {c.district || 'Kathmandu'}{c.municipality ? `, ${c.municipality}` : ''}
                            </span>
                          </Tooltip>
                        </td>

                        {/* Repairs */}
                        <td className="py-3.5 px-1.5 text-center align-middle">
                          <button
                            type="button"
                            onClick={() => navigate(`/dashboard/customers/${c.id}`)}
                            className="cursor-pointer max-w-full inline-flex"
                          >
                            <Badge
                              variant="secondary"
                              className={cn(
                                "text-[10px] font-bold px-1.5 py-0.5 rounded-full max-w-full truncate",
                                totalRepairs > 0
                                  ? "bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30"
                                  : "bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]"
                              )}
                            >
                              {totalRepairs} repair{totalRepairs !== 1 ? 's' : ''}
                            </Badge>
                          </button>
                        </td>

                        {/* Notifications */}
                        <td className="py-3.5 px-2 min-w-0 align-middle">
                          {renderNotificationBadges(c, true)}
                        </td>

                        {/* Registered & Activity */}
                        <td className="py-3.5 px-2 min-w-0 align-middle">
                          <Tooltip content={`Registered: ${formatDateExact(c.createdAt)}`} side="top">
                            <span className="text-[11px] text-[var(--ink-2)] block truncate tabular-nums">
                              {formatDateShort(c.createdAt)}
                            </span>
                          </Tooltip>
                          <Tooltip content={`Last activity: ${formatDateExact(c.updatedAt)}`} side="top">
                            <span className="text-[10px] text-[var(--ink-3)] block truncate">
                              {formatRelativeTime(c.updatedAt)}
                            </span>
                          </Tooltip>
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-2 text-right align-middle">
                          {renderCustomerActions(c, true)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* MOBILE COMPACT TABLE VIEW (< 768px when user switches manually to Table mode) */}
          <div className="md:hidden bg-[var(--surface)] rounded-2xl border border-[var(--line)] shadow-xs overflow-hidden min-w-0 w-full">
            <div className="mts-table-scroll">
              <table className="w-full table-fixed text-left border-collapse">
                <colgroup>
                  <col className="w-[45%]" />
                  <col className="w-[29%]" />
                  <col className="w-[26%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-[var(--line)] bg-[var(--raised)] text-[10px] font-bold uppercase tracking-wider text-[var(--ink-2)]">
                    <th className="py-3 px-2.5 truncate">Customer</th>
                    <th className="py-3 px-2 truncate">Status</th>
                    <th className="py-3 px-2 text-right truncate">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)] text-xs text-[var(--ink-2)]">
                  {customers.map((c: any) => {
                    const totalRepairs = c.totalRepairs || 0;
                    const isArchived = !!c.archived;
                    return (
                      <tr key={c.id} className={cn(isArchived && 'opacity-75 bg-[var(--raised)]')}>
                        <td className="py-3 px-2.5 min-w-0 align-middle">
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => navigate(`/dashboard/customers/${c.id}`)}
                              className="font-bold text-[var(--ink)] block truncate max-w-full text-left"
                            >
                              {c.name}
                            </button>
                            <span className="font-mono text-[10px] text-[var(--info)] block truncate">
                              {c.customerId || 'CUS-???'}
                            </span>
                            <span className="text-[11px] text-[var(--ink-2)] tabular-nums block truncate">
                              {c.phone}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 px-2 min-w-0 align-middle space-y-1">
                          <Badge
                            variant="secondary"
                            className={cn(
                              "text-[10px] font-bold px-1.5 py-0.5 rounded-full max-w-full truncate",
                              totalRepairs > 0
                                ? "bg-[var(--ok-soft)] text-[var(--ok)]"
                                : "bg-[var(--raised)] text-[var(--ink-2)]"
                            )}
                          >
                            {totalRepairs} repair{totalRepairs !== 1 ? 's' : ''}
                          </Badge>
                          <span className="text-[10px] text-[var(--ink-3)] block truncate">
                            {c.district || 'Kathmandu'}
                          </span>
                        </td>
                        <td className="py-3 px-1.5 text-right align-middle">
                          {renderCustomerActions(c, true)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
        /* GRID / MOBILE CARDS VIEW */
        <div
          aria-busy={searchPending || refreshing}
          className={cn(
            'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 min-w-0 w-full transition-opacity',
            refreshing && 'opacity-75',
            searchPending && 'opacity-60 pointer-events-none select-none'
          )}
        >
          {customers.map((c: any) => {
            const isSelected = selectedIds.has(c.id);
            const isArchived = !!c.archived;
            const totalRepairs = c.totalRepairs || 0;
            const fullLocation = getFullLocationLabel(c);

            return (
              <div
                key={c.id}
                className={cn(
                  "p-4 rounded-2xl bg-[var(--surface)] border transition-all shadow-xs hover:shadow-md flex flex-col justify-between space-y-3.5 min-w-0 overflow-hidden",
                  isSelected
                    ? "border-[var(--info)]/50 ring-2 ring-[var(--brand)]/30"
                    : "border-[var(--line)]",
                  isArchived && "opacity-80 bg-[var(--raised)]"
                )}
              >
                <div className="min-w-0 space-y-3">
                  {/* Identity Header */}
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => toggleSelectCustomer(c.id)}
                        className="cursor-pointer text-[var(--ink-3)] hover:text-[var(--ink-2)] shrink-0"
                        aria-label={`Select customer ${c.name || c.customerId}`}
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-[var(--info)] shrink-0" />
                        ) : (
                          <Square className="w-4 h-4 shrink-0" />
                        )}
                      </button>
                      <div className="w-9 h-9 rounded-full bg-[var(--raised)] flex items-center justify-center font-bold text-xs text-[var(--ink-2)] shrink-0">
                        {c.name ? c.name.charAt(0).toUpperCase() : 'C'}
                      </div>
                      <div className="min-w-0 flex-1">
                        <span className="font-mono text-xs font-bold text-[var(--info)] block truncate">
                          {c.customerId || 'CUS-???'}
                        </span>
                        <Tooltip content={c.name} side="top">
                          <h4
                            onClick={() => navigate(`/dashboard/customers/${c.id}`)}
                            className="font-bold text-sm text-[var(--ink)] hover:text-[var(--info)] cursor-pointer truncate"
                          >
                            {c.name}
                          </h4>
                        </Tooltip>
                        {c.email && (
                          <Tooltip content={c.email} side="top">
                            <p className="text-[11px] text-[var(--ink-3)] truncate">
                              {c.email}
                            </p>
                          </Tooltip>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <Badge
                        variant="secondary"
                        className={cn(
                          "text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0",
                          totalRepairs > 0
                            ? "bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30"
                            : "bg-[var(--raised)] text-[var(--ink-2)]"
                        )}
                      >
                        {totalRepairs} repair{totalRepairs !== 1 ? 's' : ''}
                      </Badge>
                      {isArchived && (
                        <Badge variant="outline" className="text-[9px] uppercase font-bold bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 shrink-0">
                          Archived
                        </Badge>
                      )}
                    </div>
                  </div>

                  {/* Contact, Location, Activity & Notification Details */}
                  <div className="space-y-2 text-xs text-[var(--ink-2)] min-w-0">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <Phone className="w-3.5 h-3.5 text-[var(--ink-3)] shrink-0" />
                        <div className="min-w-0">
                          <span className="font-medium text-[var(--ink)] tabular-nums block truncate">
                            {c.phone}
                          </span>
                          {c.alternativePhone && (
                            <span className="text-[10px] text-[var(--ink-3)] tabular-nums block truncate">
                              Alt: {c.alternativePhone}
                            </span>
                          )}
                        </div>
                      </div>
                      <Tooltip content="Copy phone" side="top">
                        <button
                          type="button"
                          onClick={() => copyToClipboard(c.phone, 'Phone number')}
                          className="p-1.5 hover:bg-[var(--raised)] rounded-lg text-[var(--ink-3)] hover:text-[var(--ink-2)] cursor-pointer shrink-0"
                          aria-label={`Copy phone ${c.phone}`}
                        >
                          <Copy className="w-3.5 h-3.5 shrink-0" />
                        </button>
                      </Tooltip>
                    </div>

                    <div className="flex items-start gap-2 min-w-0">
                      <MapPin className="w-3.5 h-3.5 text-[var(--ink-3)] shrink-0 mt-0.5" />
                      <Tooltip content={fullLocation || 'Kathmandu'} side="top" maxWidth={260}>
                        <span className="break-words line-clamp-2 min-w-0">
                          {fullLocation || 'Kathmandu'}
                        </span>
                      </Tooltip>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-2)] flex-wrap min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Calendar className="w-3.5 h-3.5 text-[var(--ink-3)] shrink-0" />
                        <span className="truncate">Reg: {formatDateShort(c.createdAt)}</span>
                      </div>
                      <div className="flex items-center gap-1 min-w-0">
                        <Clock className="w-3 h-3 text-[var(--ink-3)] shrink-0" />
                        <span className="truncate">{formatRelativeTime(c.updatedAt)}</span>
                      </div>
                    </div>

                    {/* Notification Status Badges */}
                    <div className="pt-1">
                      {renderNotificationBadges(c, false)}
                    </div>
                  </div>
                </div>

                {/* Card Footer Actions */}
                <div className="pt-2.5 border-t border-[var(--line)] flex items-center justify-between gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/dashboard/customers/${c.id}`)}
                    className="h-9 rounded-xl text-xs font-semibold flex-1 min-w-0 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                    <span className="truncate">View Profile</span>
                  </Button>
                  {isAdminOrManager && (
                    <Tooltip content="Edit Customer" side="top">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleOpenEdit(c)}
                        className="h-9 w-9 rounded-xl text-[var(--ink-2)] hover:text-[var(--warn)] cursor-pointer shrink-0"
                        aria-label={`Edit ${c.name || c.customerId}`}
                      >
                        <Edit3 className="w-4 h-4 shrink-0" />
                      </Button>
                    </Tooltip>
                  )}
                  {isAdminOrManager && (
                    isArchived ? (
                      <Tooltip content="Restore Customer" side="top">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRestore(c)}
                          className="h-9 w-9 rounded-xl text-[var(--ok)] hover:text-[var(--ok)] cursor-pointer shrink-0"
                          aria-label={`Restore ${c.name || c.customerId}`}
                        >
                          <RotateCcw className="w-4 h-4 shrink-0" />
                        </Button>
                      </Tooltip>
                    ) : (
                      <Tooltip content="Delete / Archive Customer" side="top">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleOpenDelete(c)}
                          className="h-9 w-9 rounded-xl text-[var(--ink-3)] hover:text-[var(--bad)] cursor-pointer shrink-0"
                          aria-label={`Delete or archive ${c.name || c.customerId}`}
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                        </Button>
                      </Tooltip>
                    )
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination Controls */}
      {!loading && customers.length > 0 && (
        <div className="p-3.5 sm:p-4 rounded-2xl bg-[var(--surface)] border border-[var(--line)] shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3 min-w-0 max-w-full">
          <div className="text-xs text-[var(--ink-2)] text-center sm:text-left">
            Showing <span className="font-semibold text-[var(--ink)]">{(page - 1) * limit + 1}</span> to{' '}
            <span className="font-semibold text-[var(--ink)]">
              {Math.min(page * limit, totalCount)}
            </span>{' '}
            of <span className="font-semibold text-[var(--ink)]">{totalCount}</span> customers
          </div>

          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-2 sm:gap-3 w-full sm:w-auto">
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-[var(--ink-3)] whitespace-nowrap">Per page:</span>
              <Select
                value={String(limit)}
                onValueChange={val => {
                  const newLimit = parseInt(val, 10);
                  setLimit(newLimit);
                  setPage(1);
                  fetchCustomers(searchQuery, districtFilter, statusFilter, timeFilter, sortBy, sortOrder, 1, newLimit, false, notificationFilter);
                }}
              >
                <SelectTrigger className="w-[72px] h-8 rounded-lg text-xs font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-lg">
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="25">25</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                  <SelectItem value="100">100</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-1">
              <Button
                variant="outline"
                size="sm"
                disabled={loading || page <= 1}
                onClick={() => {
                  const nextP = Math.max(1, page - 1);
                  setPage(nextP);
                  fetchCustomers(searchQuery, districtFilter, statusFilter, timeFilter, sortBy, sortOrder, nextP, limit, false, notificationFilter);
                }}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5 mr-1 shrink-0" /> Prev
              </Button>

              <div className="px-2 text-xs font-bold text-[var(--ink-2)] whitespace-nowrap">
                Page {page} of {totalPages}
              </div>

              <Button
                variant="outline"
                size="sm"
                disabled={loading || page >= totalPages}
                onClick={() => {
                  const nextP = Math.min(totalPages, page + 1);
                  setPage(nextP);
                  fetchCustomers(searchQuery, districtFilter, statusFilter, timeFilter, sortBy, sortOrder, nextP, limit, false, notificationFilter);
                }}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                Next <ChevronRight className="w-3.5 h-3.5 ml-1 shrink-0" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================= */}
      {/* ADD CUSTOMER MODAL */}
      {/* ========================================================= */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="max-w-xl p-0 rounded-2xl overflow-hidden bg-[var(--surface)] border border-[var(--line)]">
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-[var(--line)]">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-[var(--info-soft)] text-[var(--info)]">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-[var(--ink)]">
                  Register New Customer
                </DialogTitle>
                <DialogDescription className="text-xs text-[var(--ink-2)]">
                  Customer will receive a unique CUS-ID and can be linked to repair workorders.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Full Name */}
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Full Customer Name <span className="text-[var(--bad)]">*</span>
                </Label>
                <Input
                  value={formData.name}
                  onChange={e => {
                    setFormData(p => ({ ...p, name: e.target.value }));
                    if (formErrors.name) setFormErrors(p => ({ ...p, name: '' }));
                  }}
                  placeholder="e.g. Bipin Shrestha"
                  className={cn("h-10 rounded-xl text-xs sm:text-sm", formErrors.name && "border-[var(--bad)]/50")}
                />
                {formErrors.name && <p className="text-[11px] text-[var(--bad)] font-semibold">{formErrors.name}</p>}
              </div>

              {/* Primary Phone */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Primary Nepal Phone <span className="text-[var(--bad)]">*</span>
                </Label>
                <Input
                  value={formData.phone}
                  onChange={e => {
                    setFormData(p => ({ ...p, phone: e.target.value }));
                    if (formErrors.phone) setFormErrors(p => ({ ...p, phone: '' }));
                  }}
                  placeholder="98XXXXXXXX or 01XXXXXXX"
                  className={cn("h-10 rounded-xl text-xs sm:text-sm", formErrors.phone && "border-[var(--bad)]/50")}
                />
                {formErrors.phone && <p className="text-[11px] text-[var(--bad)] font-semibold">{formErrors.phone}</p>}
              </div>

              {/* Alternative Phone */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Alternative Phone (Optional)
                </Label>
                <Input
                  value={formData.alternativePhone}
                  onChange={e => setFormData(p => ({ ...p, alternativePhone: e.target.value }))}
                  placeholder="Secondary mobile or office"
                  className="h-10 rounded-xl text-xs sm:text-sm"
                />
              </div>

              {/* Email */}
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Email Address (Optional)
                </Label>
                <Input
                  type="email"
                  value={formData.email}
                  onChange={e => setFormData(p => ({ ...p, email: e.target.value }))}
                  placeholder="customer@example.com"
                  className="h-10 rounded-xl text-xs sm:text-sm"
                />
              </div>

              {/* District */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  District
                </Label>
                <Select
                  value={formData.district}
                  onValueChange={val => setFormData(p => ({ ...p, district: val }))}
                >
                  <SelectTrigger className="h-10 rounded-xl text-xs font-semibold cursor-pointer">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl max-h-56">
                    {NEPAL_DISTRICTS.map(d => (
                      <SelectItem key={d} value={d} className="text-xs font-medium">{d}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Municipality / Ward */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Municipality / Ward
                </Label>
                <Input
                  value={formData.municipality}
                  onChange={e => setFormData(p => ({ ...p, municipality: e.target.value }))}
                  placeholder="e.g. Kathmandu Metro-22"
                  className="h-10 rounded-xl text-xs sm:text-sm"
                />
              </div>

              {/* Street Address */}
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Street / Area Address
                </Label>
                <Input
                  value={formData.address}
                  onChange={e => setFormData(p => ({ ...p, address: e.target.value }))}
                  placeholder="e.g. New Road, Pako, House #14"
                  className="h-10 rounded-xl text-xs sm:text-sm"
                />
              </div>

              {/* Landmark */}
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Landmark
                </Label>
                <Input
                  value={formData.landmark}
                  onChange={e => setFormData(p => ({ ...p, landmark: e.target.value }))}
                  placeholder="e.g. Opposite Peoples Plaza"
                  className="h-10 rounded-xl text-xs sm:text-sm"
                />
              </div>

              {/* Internal Notes */}
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Internal Staff Notes
                </Label>
                <Textarea
                  value={formData.notes}
                  onChange={e => setFormData(p => ({ ...p, notes: e.target.value }))}
                  placeholder="Important preferences, VIP customer notes, communication tags..."
                  rows={2}
                  className="rounded-xl text-xs sm:text-sm"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="px-6 py-4 border-t border-[var(--line)] bg-[var(--raised)] flex items-center justify-between">
            <Button
              variant="ghost"
              onClick={() => setIsAddOpen(false)}
              disabled={saving}
              className="text-xs font-semibold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveNewCustomer}
              disabled={saving}
              className="h-10 px-5 rounded-xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold text-xs cursor-pointer flex items-center gap-1.5"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Save Customer</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* EDIT CUSTOMER MODAL */}
      {/* ========================================================= */}
      <Dialog open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="max-w-xl p-0 rounded-2xl overflow-hidden bg-[var(--surface)] border border-[var(--line)]">
          <DialogHeader className="px-6 pt-6 pb-4 border-b border-[var(--line)]">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-[var(--warn-soft)] text-[var(--warn)]">
                <Edit3 className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-[var(--ink)]">
                  Edit Customer — {customerToEdit?.customerId}
                </DialogTitle>
                <DialogDescription className="text-xs text-[var(--ink-2)]">
                  Updates customer contact details without altering historical repair workorders.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="p-6 space-y-4 max-h-[70vh] overflow-y-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Customer Name <span className="text-[var(--bad)]">*</span>
                </Label>
                <Input
                  value={formData.name}
                  onChange={e => setFormData(p => ({ ...p, name: e.target.value }))}
                  className={cn("h-10 rounded-xl text-xs sm:text-sm", formErrors.name && "border-[var(--bad)]/50")}
                />
                {formErrors.name && <p className="text-[11px] text-[var(--bad)] font-semibold">{formErrors.name}</p>}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Primary Phone <span className="text-[var(--bad)]">*</span>
                </Label>
                <Input
                  value={formData.phone}
                  onChange={e => setFormData(p => ({ ...p, phone: e.target.value }))}
                  className={cn("h-10 rounded-xl text-xs sm:text-sm", formErrors.phone && "border-[var(--bad)]/50")}
                />
                {formErrors.phone && <p className="text-[11px] text-[var(--bad)] font-semibold">{formErrors.phone}</p>}
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Alternative Phone
                </Label>
                <Input
                  value={formData.alternativePhone}
                  onChange={e => setFormData(p => ({ ...p, alternativePhone: e.target.value }))}
                  className="h-10 rounded-xl text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-bold text-[var(--ink-2)]">
                  Email Address
                </Label>
                <Input
                  type="email"
                  value={formData.email}
                  onChange={e => setFormData(p => ({ ...p, email: e.target.value }))}
                  className="h-10 rounded-xl text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-[var(--ink-2)]">District</Label>
                <Select
                  value={formData.district}
                  onValueChange={val => setFormData(p => ({ ...p, district: val }))}
                >
                  <SelectTrigger className="h-10 rounded-xl text-xs font-semibold cursor-pointer">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl max-h-56">
                    {NEPAL_DISTRICTS.map(d => (
                      <SelectItem key={d} value={d} className="text-xs font-medium">{d}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-[var(--ink-2)]">Municipality</Label>
                <Input
                  value={formData.municipality}
                  onChange={e => setFormData(p => ({ ...p, municipality: e.target.value }))}
                  className="h-10 rounded-xl text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-bold text-[var(--ink-2)]">Street Address</Label>
                <Input
                  value={formData.address}
                  onChange={e => setFormData(p => ({ ...p, address: e.target.value }))}
                  className="h-10 rounded-xl text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-bold text-[var(--ink-2)]">Landmark</Label>
                <Input
                  value={formData.landmark}
                  onChange={e => setFormData(p => ({ ...p, landmark: e.target.value }))}
                  className="h-10 rounded-xl text-xs sm:text-sm"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs font-bold text-[var(--ink-2)]">Staff Notes</Label>
                <Textarea
                  value={formData.notes}
                  onChange={e => setFormData(p => ({ ...p, notes: e.target.value }))}
                  rows={2}
                  className="rounded-xl text-xs sm:text-sm"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="px-6 py-4 border-t border-[var(--line)] bg-[var(--raised)] flex items-center justify-between">
            <Button
              variant="ghost"
              onClick={() => setIsEditOpen(false)}
              disabled={saving}
              className="text-xs font-semibold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              onClick={handleSaveEditCustomer}
              disabled={saving}
              className="h-10 px-5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs cursor-pointer flex items-center gap-1.5"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Save Changes</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* SINGLE CUSTOMER DELETE CONFIRMATION MODAL */}
      {/* ========================================================= */}
      <Dialog open={isDeleteOpen} onOpenChange={setIsDeleteOpen}>
        <DialogContent className="max-w-md p-6 rounded-2xl bg-[var(--surface)] border border-[var(--line)]">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-[var(--bad-soft)] text-[var(--bad)]">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-[var(--ink)]">
                  Delete / Archive Customer
                </DialogTitle>
                <DialogDescription className="text-xs text-[var(--ink-2)]">
                  Verify customer record and audit protection policy.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="my-4 p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--line)] space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[var(--ink-3)]">Customer:</span>
              <span className="font-bold text-[var(--ink)]">{customerToDelete?.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--ink-3)]">ID:</span>
              <span className="font-mono font-semibold text-[var(--info)]">{customerToDelete?.customerId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--ink-3)]">Phone:</span>
              <span>{customerToDelete?.phone}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--ink-3)]">Total Repairs:</span>
              <span className="font-bold text-[var(--ok)]">{customerToDelete?.totalRepairs || 0}</span>
            </div>
          </div>

          {(customerToDelete?.totalRepairs || 0) > 0 ? (
            <div className="p-3 rounded-xl bg-[var(--warn-soft)] border border-[var(--warn)]/30 text-xs text-[var(--warn)] space-y-1">
              <div className="flex items-center gap-1.5 font-bold">
                <ShieldAlert className="w-4 h-4 text-[var(--warn)]" />
                <span>Critical Audit & Warranty Protection</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                This customer has <strong>{customerToDelete?.totalRepairs} repair record(s)</strong>. To safeguard warranty eligibility, customer invoices, and financial audits, this record will be <strong>SAFELY ARCHIVED</strong> rather than permanently erased.
              </p>
            </div>
          ) : (
            <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--line)] text-xs text-[var(--ink-2)] space-y-1">
              <p className="text-[11px] leading-relaxed">
                This customer has <strong>0 associated repairs</strong>.
                {isSuperAdmin
                  ? ' As Super Admin, executing this deletion will permanently purge the customer record from the database.'
                  : ' As Admin/Manager, this customer will be safely archived. Permanent deletion requires Super Admin authority.'}
              </p>
            </div>
          )}

          <DialogFooter className="mt-6 flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              onClick={() => setIsDeleteOpen(false)}
              disabled={deleting}
              className="text-xs font-semibold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirmSingleDelete}
              disabled={deleting}
              className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer flex items-center gap-1.5"
            >
              {deleting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              <span>{(customerToDelete?.totalRepairs || 0) > 0 ? 'Archive Record' : 'Confirm Deletion'}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* BULK DELETE CONFIRMATION MODAL */}
      {/* ========================================================= */}
      <Dialog open={isBulkDeleteOpen} onOpenChange={setIsBulkDeleteOpen}>
        <DialogContent className="max-w-lg p-6 rounded-2xl bg-[var(--surface)] border border-[var(--line)]">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="p-3 rounded-2xl bg-[var(--bad-soft)] text-[var(--bad)]">
                <Trash2 className="w-6 h-6" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-[var(--ink)]">
                  Bulk Process {selectedIds.size} Customer Record{selectedIds.size !== 1 ? 's' : ''}
                </DialogTitle>
                <DialogDescription className="text-xs text-[var(--ink-2)]">
                  Automated role-enforced deletion with repair history protection.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="my-4 space-y-3">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[var(--warn-soft)] border border-[var(--warn)]/30">
                <span className="font-bold text-[var(--warn)] block text-lg">
                  {selectedCustomersBreakdown.withRepairsCount}
                </span>
                <span className="text-[var(--warn)] font-medium text-[11px]">
                  With repair history (Protected & will be Archived)
                </span>
              </div>
              <div className="p-3 rounded-xl bg-[var(--raised)] border border-[var(--line)]">
                <span className="font-bold text-[var(--ink)] block text-lg">
                  {selectedCustomersBreakdown.zeroRepairsCount}
                </span>
                <span className="text-[var(--ink-2)] font-medium text-[11px]">
                  Zero repairs recorded
                </span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-[var(--info-soft)] border border-[var(--info)]/30 text-xs text-[var(--info)] space-y-1">
              <div className="flex items-center gap-1.5 font-bold">
                <ShieldAlert className="w-4 h-4 text-[var(--info)]" />
                <span>MTS Lab Data Integrity Standard</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                Customers with existing repair histories are automatically archived to protect ongoing warranties and financial audit trails.
              </p>
            </div>

            {isSuperAdmin && selectedCustomersBreakdown.zeroRepairsCount > 0 && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[var(--raised)] border border-[var(--line)] cursor-pointer">
                <input
                  type="checkbox"
                  checked={permanentDeleteZeroRepairs}
                  onChange={e => setPermanentDeleteZeroRepairs(e.target.checked)}
                  className="mt-0.5 rounded text-[var(--bad)]"
                />
                <div className="text-xs">
                  <span className="font-bold text-[var(--bad)] block">
                    Permanently delete {selectedCustomersBreakdown.zeroRepairsCount} zero-repair customer(s) from database
                  </span>
                  <span className="text-[11px] text-[var(--ink-2)]">
                    If unchecked, all zero-repair records will simply be archived safely.
                  </span>
                </div>
              </label>
            )}
          </div>

          <DialogFooter className="mt-6 flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              onClick={() => setIsBulkDeleteOpen(false)}
              disabled={deleting}
              className="text-xs font-semibold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirmBulkDelete}
              disabled={deleting}
              className="h-10 px-5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs cursor-pointer flex items-center gap-1.5"
            >
              {deleting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              <span>Process {selectedIds.size} Records</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
