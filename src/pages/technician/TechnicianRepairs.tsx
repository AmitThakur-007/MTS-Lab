import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Wrench,
  Search,
  Filter,
  Eye,
  Clock,
  CircleCheck as CheckCircle2,
  Calendar,
  History,
  CalendarDays,
  CalendarRange,
  Zap,
  Flame,
  AlertTriangle,
  AlertCircle,
  RotateCcw,
  Check,
  X,
  MessageSquare,
  ArrowRightLeft,
  Loader2,
  Plus,
  SlidersHorizontal,
  Table as TableIcon,
  LayoutGrid,
  ChevronRight,
  Package,
  Layers,
  HelpCircle,
  ExternalLink
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import { formatTimeAgo } from '@/lib/timeUtils';
import { getNepalCalendarInfo } from '@/lib/nepalDate';
import { formatDeviceName, matchesDeviceSearchQuery } from '@/lib/device';
import { ErrorState } from '@/components/common/ErrorState';
import { isForbiddenError, isSessionExpiredError, toLoadErrorState } from '@/lib/loadError';
import { REPAIR_STATUS_LABELS } from '@/lib/repairStatus';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { TechnicianRepairsSkeleton } from './TechnicianSkeletons';
import { SkeletonRegion, SkeletonList } from '@/components/common/SkeletonShapes';
import { cn } from '@/lib/utils';
import { Pagination } from '@/components/common/Pagination';
import { REPAIRS_PER_PAGE, clampPage } from '@/lib/pagination';
import TechnicianHeader from './TechnicianHeader';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { Tooltip } from '@/components/ui/tooltip';
import {
  DeviceCategory,
  DEVICE_CATEGORIES,
  detectDeviceCategory,
  getPriorityMeta,
  STATUS_STYLES,
  TECHNICIAN_ALLOWED_STATUSES
} from './types';

export type DatePreset = 'ALL' | 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM';

export type StatusFilterTab =
  | 'ACTIVE'
  | 'PENDING'
  | 'IN_PROCESS'
  | 'WAITING_FOR_PARTS'
  | 'TESTING'
  | 'PRIORITY'
  | 'REPAIRED';

export default function TechnicianRepairs() {
  const { isCollapsed } = useDashboardSidebar();
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const nepalCalendar = useMemo(() => getNepalCalendarInfo(new Date()), []);

  // Filter params from URL or state
  const initialTab = (searchParams.get('tab') as StatusFilterTab) || 'ACTIVE';
  const initialCategory = (searchParams.get('category') as DeviceCategory) || 'ALL';
  const initialPreset = (searchParams.get('datePreset') as DatePreset) || 'ALL';

  const [activeTab, setActiveTab] = useState<StatusFilterTab>(initialTab);
  const [deviceCategory, setDeviceCategory] = useState<DeviceCategory>(initialCategory);
  const [datePreset, setDatePreset] = useState<DatePreset>(initialPreset);
  const [customStartDate, setCustomStartDate] = useState<string>('');
  const [customEndDate, setCustomEndDate] = useState<string>('');
  const [isCustomExpanded, setIsCustomExpanded] = useState(initialPreset === 'CUSTOM');

  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [onlyOverdueFilter, setOnlyOverdueFilter] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'dueDate' | 'priority' | 'recentlyUpdated'>('newest');
  const [viewMode, setViewMode] = useState<'CARDS' | 'TABLE'>('CARDS');

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);

  // Core Data
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [fetchForbidden, setFetchForbidden] = useState(false);
  const [repairs, setRepairs] = useState<any[]>([]);
  const [technicians, setTechnicians] = useState<any[]>([]);
  const isSearchPending = searchQuery !== debouncedSearch;

  // Modals
  const [selectedRepair, setSelectedRepair] = useState<any | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [updateForm, setUpdateForm] = useState({
    status: '',
    remarks: '',
    partsUsed: '',
    cost: '',
    expectedCompletionDate: '',
  });
  const [submittingUpdate, setSubmittingUpdate] = useState(false);

  // Notes Modal
  const [isNotesModalOpen, setIsNotesModalOpen] = useState(false);
  const [repairNotes, setRepairNotes] = useState<any[]>([]);
  const [newNoteContent, setNewNoteContent] = useState('');
  const [submittingNote, setSubmittingNote] = useState(false);
  const [loadingNotes, setLoadingNotes] = useState(false);

  // Transfer Modal
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({
    targetTechnicianId: '',
    reason: '',
  });
  const [submittingTransfer, setSubmittingTransfer] = useState(false);

  // Debounce search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Reset pagination when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, deviceCategory, datePreset, customStartDate, customEndDate, debouncedSearch, priorityFilter, onlyOverdueFilter, sortBy]);

  const fetchSeqRef = useRef(0);
  const notesSeqRef = useRef(0);
  const lastUserIdRef = useRef<string | undefined>(user?.id);

  // Fetch Repairs Data
  const fetchRepairsData = useCallback(async (isBackground = false) => {
    if (!user?.id) {
      setLoading(false);
      setRefreshing(false);
      setFetchError('Please try again.');
      setFetchForbidden(false);
      return;
    }
    const reqSeq = ++fetchSeqRef.current;
    try {
      if (isBackground) {
        setRefreshing(true);
      } else {
        setLoading(true);
        setFetchError(null);
        setFetchForbidden(false);
      }

      const params: any = {
        assignedToMe: 'true',
      };

      if (datePreset !== 'ALL') {
        params.datePreset = datePreset;
        if (datePreset === 'CUSTOM') {
          if (customStartDate) params.startDate = customStartDate;
          if (customEndDate) params.endDate = customEndDate;
        }
      }

      const [repairsRes, staffRes] = await Promise.allSettled([
        api.get('/repairs', { params }),
        api.get('/users/staff'),
      ]);

      if (reqSeq !== fetchSeqRef.current) return;

      if (repairsRes.status === 'fulfilled') {
        const raw = repairsRes.value;
        const list = Array.isArray(raw) ? raw : (raw?.repairs || raw?.data || []);
        // Strictly filter to logged-in technician
        const isolated = list.filter((r: any) =>
          (r.technicianId === user.id || r.assignedTechnicianId === user.id) &&
          r.status !== 'CANCELLED'
        );
        setRepairs(isolated);
        setFetchError(null);
        setFetchForbidden(false);
      } else {
        const reason = repairsRes.reason;
        if (isSessionExpiredError(reason) || !useAuthStore.getState().token) {
          return;
        }
        const loadErr = toLoadErrorState(reason);
        setFetchError(loadErr.message);
        setFetchForbidden(Boolean(loadErr.forbidden || isForbiddenError(reason)));
      }

      if (staffRes.status === 'fulfilled') {
        const staff = Array.isArray(staffRes.value) ? staffRes.value : [];
        setTechnicians(staff.filter((s: any) => ['TECHNICIAN', 'LEAD_TECHNICIAN'].includes(s.role) && s.id !== user.id));
      }
    } catch (err: any) {
      if (reqSeq !== fetchSeqRef.current) return;
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) {
        return;
      }
      console.error('[TECHNICIAN REPAIRS FETCH ERROR]', err);
      const loadErr = toLoadErrorState(err);
      setFetchError(loadErr.message);
      setFetchForbidden(Boolean(loadErr.forbidden));
    } finally {
      if (reqSeq === fetchSeqRef.current) {
        if (isBackground) {
          setRefreshing(false);
        } else {
          setLoading(false);
        }
      }
    }
  }, [user?.id, datePreset, customStartDate, customEndDate]);

  useEffect(() => {
    if (lastUserIdRef.current !== user?.id) {
      lastUserIdRef.current = user?.id;
      fetchSeqRef.current += 1;
      notesSeqRef.current += 1;
      setRepairs([]);
      setTechnicians([]);
      setFetchError(null);
      setFetchForbidden(false);
      setRefreshing(false);
      setCurrentPage(1);
    }
    fetchRepairsData();
  }, [fetchRepairsData, user?.id]);

  // Real-time synchronization
  useRealtimeSync(['repair', 'repair_log', 'repair_transfer'], () => {
    fetchRepairsData(true);
  });

  // Client-side multi-criteria filtering
  const filteredRepairs = useMemo(() => {
    let list = [...repairs];

    // Status Tab filter
    if (activeTab === 'ACTIVE') {
      list = list.filter(r => !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(r.status));
    } else if (activeTab === 'PENDING') {
      list = list.filter(r => r.status === 'PENDING');
    } else if (activeTab === 'IN_PROCESS') {
      list = list.filter(r => ['IN_PROCESS', 'IN_PROGRESS', 'DIAGNOSING'].includes(r.status));
    } else if (activeTab === 'WAITING_FOR_PARTS') {
      list = list.filter(r => r.status === 'WAITING_FOR_PARTS');
    } else if (activeTab === 'TESTING') {
      list = list.filter(r => r.status === 'TESTING');
    } else if (activeTab === 'PRIORITY') {
      list = list.filter(r => {
        const tier = getPriorityMeta(r).tier;
        return (tier === 'URGENT' || tier === 'HIGH') && !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR'].includes(r.status);
      });
    } else if (activeTab === 'REPAIRED') {
      list = list.filter(r => ['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'REPROBLEM_FIXED'].includes(r.status));
    }

    // Device Category filter
    if (deviceCategory !== 'ALL') {
      list = list.filter(r => detectDeviceCategory(r) === deviceCategory);
    }

    // Priority filter
    if (priorityFilter !== 'ALL') {
      list = list.filter(r => {
        const tier = getPriorityMeta(r).tier;
        return tier === priorityFilter;
      });
    }

    // Overdue filter
    if (onlyOverdueFilter) {
      list = list.filter(r => {
        if (!r.expectedCompletionDate) return false;
        return new Date(r.expectedCompletionDate).getTime() < Date.now() &&
          !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR'].includes(r.status);
      });
    }

    // Search filter across Repair #, Customer, Phone, Brand, Model, Serial, IMEI, Problem
    if (debouncedSearch.trim()) {
      const q = debouncedSearch.toLowerCase().trim();
      list = list.filter(r => {
        const num = String(r.repairNumber || '').toLowerCase();
        const cust = String(r.customerName || '').toLowerCase();
        const phone = String(r.customerPhone || '').toLowerCase();
        const imei = String(r.imei || '').toLowerCase();
        const serial = String(r.serialNumber || '').toLowerCase();
        const prob = String(r.problemDescription || '').toLowerCase();
        return num.includes(q) || cust.includes(q) || phone.includes(q) || matchesDeviceSearchQuery(r.deviceBrand, r.deviceModel, q) || imei.includes(q) || serial.includes(q) || prob.includes(q);
      });
    }

    // Sort order
    if (sortBy === 'newest') {
      list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    } else if (sortBy === 'oldest') {
      list.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    } else if (sortBy === 'dueDate') {
      list.sort((a, b) => {
        if (!a.expectedCompletionDate) return 1;
        if (!b.expectedCompletionDate) return -1;
        return new Date(a.expectedCompletionDate).getTime() - new Date(b.expectedCompletionDate).getTime();
      });
    } else if (sortBy === 'priority') {
      const priorityScore = (r: any) => {
        const tier = getPriorityMeta(r).tier;
        if (tier === 'URGENT') return 4;
        if (tier === 'HIGH') return 3;
        if (tier === 'MEDIUM') return 2;
        return 1;
      };
      list.sort((a, b) => priorityScore(b) - priorityScore(a));
    } else if (sortBy === 'recentlyUpdated') {
      list.sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
    }

    return list;
  }, [repairs, activeTab, deviceCategory, priorityFilter, onlyOverdueFilter, debouncedSearch, sortBy]);

  // Pagination slice
  const totalFilteredCount = filteredRepairs.length;
  const totalPages = Math.max(1, Math.ceil(totalFilteredCount / REPAIRS_PER_PAGE));
  const safeCurrentPage = clampPage(currentPage, totalFilteredCount, REPAIRS_PER_PAGE);

  useEffect(() => {
    setCurrentPage((prev) => clampPage(prev, totalFilteredCount, REPAIRS_PER_PAGE));
  }, [totalFilteredCount]);

  const paginatedRepairs = useMemo(() => {
    const start = (safeCurrentPage - 1) * REPAIRS_PER_PAGE;
    return filteredRepairs.slice(start, start + REPAIRS_PER_PAGE);
  }, [filteredRepairs, safeCurrentPage]);

  // Tab counts
  const tabCounts = useMemo(() => {
    return {
      ACTIVE: repairs.filter(r => !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(r.status)).length,
      PENDING: repairs.filter(r => r.status === 'PENDING').length,
      IN_PROCESS: repairs.filter(r => ['IN_PROCESS', 'IN_PROGRESS', 'DIAGNOSING'].includes(r.status)).length,
      WAITING_FOR_PARTS: repairs.filter(r => r.status === 'WAITING_FOR_PARTS').length,
      TESTING: repairs.filter(r => r.status === 'TESTING').length,
      PRIORITY: repairs.filter(r => {
        const tier = getPriorityMeta(r).tier;
        return (tier === 'URGENT' || tier === 'HIGH') && !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR'].includes(r.status);
      }).length,
      REPAIRED: repairs.filter(r => ['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'REPROBLEM_FIXED'].includes(r.status)).length,
    };
  }, [repairs]);

  // Reset Filters
  const handleResetFilters = () => {
    setActiveTab('ACTIVE');
    setDeviceCategory('ALL');
    setDatePreset('ALL');
    setCustomStartDate('');
    setCustomEndDate('');
    setIsCustomExpanded(false);
    setSearchQuery('');
    setPriorityFilter('ALL');
    setOnlyOverdueFilter(false);
    setSortBy('newest');
    setCurrentPage(1);
    toast.info('Filters reset', { description: 'Showing all active jobs.' });
  };

  // Open Update Modal
  const handleOpenUpdateModal = (repair: any) => {
    setSelectedRepair(repair);
    setUpdateForm({
      status: repair.status || 'IN_PROCESS',
      remarks: repair.remarks || '',
      partsUsed: repair.partsUsed || '',
      cost: repair.cost ? String(repair.cost) : '',
      expectedCompletionDate: repair.expectedCompletionDate
        ? new Date(repair.expectedCompletionDate).toISOString().split('T')[0]
        : '',
    });
    setIsUpdateModalOpen(true);
  };

  // Submit Update
  const submitStatusUpdate = async () => {
    if (!selectedRepair || submittingUpdate) return;
    setSubmittingUpdate(true);
    try {
      await api.put(`/repairs/${selectedRepair.id}`, {
        status: updateForm.status,
        remarks: updateForm.remarks,
        partsUsed: updateForm.partsUsed,
        cost: updateForm.cost ? parseFloat(updateForm.cost) : undefined,
        expectedCompletionDate: updateForm.expectedCompletionDate || undefined,
      });
      toast.success(`Repair #${selectedRepair.repairNumber} updated.`);
      setIsUpdateModalOpen(false);
      fetchRepairsData(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to update repair.');
    } finally {
      setSubmittingUpdate(false);
    }
  };

  // Notes Dialog
  const handleOpenNotesModal = async (repair: any) => {
    const seq = ++notesSeqRef.current;
    setSelectedRepair(repair);
    setIsNotesModalOpen(true);
    setLoadingNotes(true);
    try {
      const res: any = await api.get(`/repairs/${repair.id}/notes`);
      if (seq !== notesSeqRef.current) return;
      setRepairNotes(Array.isArray(res) ? res : res?.notes || []);
    } catch {
      if (seq !== notesSeqRef.current) return;
      setRepairNotes([]);
    } finally {
      if (seq === notesSeqRef.current) {
        setLoadingNotes(false);
      }
    }
  };

  const submitNote = async () => {
    if (!selectedRepair || !newNoteContent.trim() || submittingNote) return;
    setSubmittingNote(true);
    try {
      await api.post(`/repairs/${selectedRepair.id}/notes`, {
        note: newNoteContent.trim(),
        isInternal: true,
      });
      setNewNoteContent('');
      toast.success('Note saved.');
      // Refresh notes list
      const res: any = await api.get(`/repairs/${selectedRepair.id}/notes`);
      setRepairNotes(Array.isArray(res) ? res : res?.notes || []);
      fetchRepairsData(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to add note.');
    } finally {
      setSubmittingNote(false);
    }
  };

  // Transfer Dialog
  const handleOpenTransferModal = (repair: any) => {
    setSelectedRepair(repair);
    setTransferForm({
      targetTechnicianId: '',
      reason: '',
    });
    setIsTransferModalOpen(true);
  };

  const submitTransfer = async () => {
    if (!selectedRepair || !transferForm.targetTechnicianId || !transferForm.reason.trim() || submittingTransfer) return;
    setSubmittingTransfer(true);
    try {
      await api.post(`/repairs/${selectedRepair.id}/transfer`, {
        targetTechnicianId: transferForm.targetTechnicianId,
        reason: transferForm.reason.trim(),
      });
      toast.success('Transfer sent.');
      setIsTransferModalOpen(false);
      fetchRepairsData(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to submit transfer request.');
    } finally {
      setSubmittingTransfer(false);
    }
  };

  if (loading && repairs.length === 0) {
    return <TechnicianRepairsSkeleton viewMode={viewMode} />;
  }

  return (
    <div className="space-y-6 pb-24 w-full min-w-0 max-w-7xl mx-auto pl-[max(0.5rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] overflow-x-clip">
      {/* 1. Shared compact header */}
      <TechnicianHeader
        title="My Repairs"
        subtitle="View and update your repair jobs."
        badgeText={`${tabCounts.ACTIVE} active ${tabCounts.ACTIVE === 1 ? 'job' : 'jobs'}`}
        onRefresh={() => fetchRepairsData(true)}
        isRefreshing={loading || refreshing}
      />

      {/* 2. Date Range Filter & Preset Bar */}
      <div className="mts-surface-card p-4 sm:p-5 rounded-2xl border shadow-xs space-y-3 transition-colors">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
              <Filter className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] block">Date</span>
              <span className="text-xs font-bold text-[var(--text-primary)] break-words">
                {datePreset === 'ALL' && 'All Assigned Jobs'}
                {datePreset === 'TODAY' && `Today (${nepalCalendar.todayNpt})`}
                {datePreset === 'YESTERDAY' && `Yesterday (${nepalCalendar.yesterdayNpt})`}
                {datePreset === 'THIS_WEEK' && `This Week (${nepalCalendar.weekStartNpt} to ${nepalCalendar.weekEndNpt})`}
                {datePreset === 'THIS_MONTH' && 'This Month'}
                {datePreset === 'CUSTOM' && (customStartDate && customEndDate ? `${customStartDate} to ${customEndDate}` : 'Custom Range')}
              </span>
            </div>
          </div>

          {/* Preset Buttons */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full min-w-0 no-scrollbar">
            {[
              { key: 'ALL' as DatePreset, label: 'All Jobs', icon: Wrench },
              { key: 'TODAY' as DatePreset, label: 'Today', icon: Calendar },
              { key: 'YESTERDAY' as DatePreset, label: 'Yesterday', icon: History },
              { key: 'THIS_WEEK' as DatePreset, label: 'This Week', icon: CalendarDays },
              { key: 'CUSTOM' as DatePreset, label: 'Custom', icon: CalendarRange }
            ].map(preset => {
              const isSelected = datePreset === preset.key;
              return (
                <button
                  key={preset.key}
                  type="button"
                  onClick={() => {
                    setDatePreset(preset.key);
                    setIsCustomExpanded(preset.key === 'CUSTOM');
                  }}
                  className={cn(
                    "px-3 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer border",
                    isSelected
                      ? "bg-[var(--accent-primary)] text-white border-transparent shadow-xs"
                      : "mts-btn-secondary"
                  )}
                >
                  <preset.icon className="h-3.5 w-3.5" />
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Date Inputs */}
        {isCustomExpanded && (
          <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <Input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                className="mts-input-surface h-9 rounded-xl text-xs font-medium"
              />
              <span className="text-xs text-[var(--text-muted)] text-center font-bold">to</span>
              <Input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                className="mts-input-surface h-9 rounded-xl text-xs font-medium"
              />
            </div>
            <Button
              size="sm"
              variant="accent"
              onClick={() => fetchRepairsData(true)}
              className="rounded-xl font-semibold text-xs h-9 px-4 shrink-0 cursor-pointer"
            >
              Apply
            </Button>
          </div>
        )}
      </div>

      {/* 3. Status Tabs Navigation */}
      <div className="mts-surface-card p-2 rounded-2xl border shadow-xs overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 min-w-max">
          {[
            { key: 'ACTIVE' as StatusFilterTab, label: 'Active', count: tabCounts.ACTIVE },
            { key: 'PENDING' as StatusFilterTab, label: REPAIR_STATUS_LABELS.PENDING, count: tabCounts.PENDING },
            { key: 'IN_PROCESS' as StatusFilterTab, label: REPAIR_STATUS_LABELS.IN_PROCESS, count: tabCounts.IN_PROCESS },
            { key: 'WAITING_FOR_PARTS' as StatusFilterTab, label: REPAIR_STATUS_LABELS.WAITING_FOR_PARTS, count: tabCounts.WAITING_FOR_PARTS },
            { key: 'TESTING' as StatusFilterTab, label: REPAIR_STATUS_LABELS.TESTING, count: tabCounts.TESTING },
            { key: 'PRIORITY' as StatusFilterTab, label: 'Priority', count: tabCounts.PRIORITY },
            { key: 'REPAIRED' as StatusFilterTab, label: 'Completed', count: tabCounts.REPAIRED },
          ].map(tab => {
            const isActive = activeTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={cn(
                  "px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer border",
                  isActive
                    ? "bg-[var(--accent-subtle)] text-[var(--accent-primary)] border-[var(--accent-border)] shadow-2xs"
                    : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]"
                )}
              >
                <span>{tab.label}</span>
                <span className={cn(
                  "text-[10px] px-1.5 py-0.5 rounded-md font-mono font-bold tabular-nums",
                  isActive
                    ? "bg-[var(--accent-primary)] text-white"
                    : "bg-[var(--surface-secondary)] text-[var(--text-muted)] border border-[var(--border-subtle)]"
                )}>
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4. Search and Multi-criteria Toolbar */}
      <div className="mts-surface-card p-4 sm:p-5 rounded-2xl border shadow-xs space-y-3.5 transition-colors">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          {/* Debounced Search */}
          <div className="relative flex-1 min-w-0 sm:min-w-[220px]">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
            <Input
              placeholder="Search job #, customer, device, IMEI..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="mts-input-surface pl-10 h-10 rounded-xl text-xs font-medium"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ink-3)] hover:text-[var(--ink-2)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Controls: Device Category + Priority + Sort + Layout View Mode */}
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            {/* Device Category Dropdown */}
            <Select value={deviceCategory} onValueChange={(val) => setDeviceCategory(val as DeviceCategory)}>
              <SelectTrigger className="mts-input-surface h-10 rounded-xl text-xs font-semibold w-full min-[420px]:w-[136px] shrink-0">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent className="mts-modal-surface rounded-xl">
                {DEVICE_CATEGORIES.map(cat => (
                  <SelectItem key={cat.key} value={cat.key} className="text-xs font-semibold py-1.5">
                    {cat.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Priority Filter */}
            <Select value={priorityFilter} onValueChange={setPriorityFilter}>
              <SelectTrigger className="mts-input-surface h-10 rounded-xl text-xs font-semibold w-full min-[420px]:w-[124px] shrink-0">
                <SelectValue placeholder="Priority" />
              </SelectTrigger>
              <SelectContent className="mts-modal-surface rounded-xl">
                <SelectItem value="ALL" className="text-xs font-semibold py-1.5">All</SelectItem>
                <SelectItem value="URGENT" className="text-xs font-semibold py-1.5 text-[var(--status-danger)]">Urgent</SelectItem>
                <SelectItem value="HIGH" className="text-xs font-semibold py-1.5 text-[var(--status-warning)]">High</SelectItem>
                <SelectItem value="MEDIUM" className="text-xs font-semibold py-1.5 text-[var(--status-info)]">Medium</SelectItem>
                <SelectItem value="NORMAL" className="text-xs font-semibold py-1.5">Normal</SelectItem>
              </SelectContent>
            </Select>

            {/* Sort Order */}
            <Select value={sortBy} onValueChange={(val: any) => setSortBy(val)}>
              <SelectTrigger className="mts-input-surface h-10 rounded-xl text-xs font-semibold w-full min-[420px]:w-[136px] shrink-0">
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent className="mts-modal-surface rounded-xl">
                <SelectItem value="newest" className="text-xs font-semibold py-1.5">Newest First</SelectItem>
                <SelectItem value="oldest" className="text-xs font-semibold py-1.5">Oldest First</SelectItem>
                <SelectItem value="dueDate" className="text-xs font-semibold py-1.5">Due Date</SelectItem>
                <SelectItem value="priority" className="text-xs font-semibold py-1.5">Priority</SelectItem>
                <SelectItem value="recentlyUpdated" className="text-xs font-semibold py-1.5">Updated</SelectItem>
              </SelectContent>
            </Select>

            {/* Overdue Only Toggle */}
            <Button
              type="button"
              variant={onlyOverdueFilter ? "destructive" : "outline"}
              size="sm"
              onClick={() => setOnlyOverdueFilter(!onlyOverdueFilter)}
              className="h-10 px-3 rounded-xl font-semibold text-xs shrink-0 cursor-pointer"
            >
              <AlertTriangle className="h-3.5 w-3.5 mr-1" />
              <span>Overdue</span>
            </Button>

            {/* View Mode Toggle: Grid vs Table */}
            <div className="flex items-center p-1 bg-[var(--surface-secondary)] rounded-xl border border-[var(--border-default)] shrink-0">
              <Tooltip content="Grid Cards View">
                <button
                  type="button"
                  onClick={() => setViewMode('CARDS')}
                  className={cn(
                    "p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                    viewMode === 'CARDS'
                      ? "bg-[var(--surface-primary)] text-[var(--accent-primary)] shadow-2xs"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                  aria-label="Grid Cards View"
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
              </Tooltip>
              <Tooltip content="Compact Table View">
                <button
                  type="button"
                  onClick={() => setViewMode('TABLE')}
                  className={cn(
                    "p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                    viewMode === 'TABLE'
                      ? "bg-[var(--surface-primary)] text-[var(--accent-primary)] shadow-2xs"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  )}
                  aria-label="Compact Table View"
                >
                  <TableIcon className="h-4 w-4" />
                </button>
              </Tooltip>
            </div>

            {/* Reset Filters */}
            <Tooltip content="Reset All Filters">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetFilters}
                className="h-10 px-2.5 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Reset All Filters"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            </Tooltip>
          </div>
        </div>

        {/* Results Info Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)] pt-1">
          <span>
            Showing <strong className="text-[var(--text-primary)] font-bold tabular-nums">{totalFilteredCount}</strong> jobs
            {deviceCategory !== 'ALL' && ` in ${deviceCategory}`}
            {debouncedSearch && ` matching "${debouncedSearch}"`}
          </span>
          <span className="font-mono text-[11px] tabular-nums">Page {safeCurrentPage} of {totalPages}</span>
        </div>
      </div>

      {/* 5. Repairs Display */}
      {fetchError && repairs.length > 0 && (
        <ErrorState
          inline
          title="Couldn't refresh your repairs"
          message={fetchError}
          onRetry={fetchForbidden ? undefined : () => fetchRepairsData(true)}
          isRetrying={refreshing}
        />
      )}
      {fetchError && repairs.length === 0 ? (
        <ErrorState
          title="Couldn't load your repairs"
          message={fetchError}
          onRetry={fetchForbidden ? undefined : () => fetchRepairsData(false)}
          isRetrying={loading || refreshing}
          compact
        />
      ) : totalFilteredCount === 0 ? (
        <div className="mts-surface-card p-12 rounded-2xl border border-dashed text-center space-y-3">
          <Wrench className="h-10 w-10 mx-auto text-[var(--text-disabled)]" />
          <h3 className="font-bold text-[var(--text-primary)] text-lg">No matching jobs</h3>
          <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
            Try a different tab, date, or search.
          </p>
          <Button
            size="sm"
            variant="accent"
            onClick={handleResetFilters}
            className="rounded-xl font-semibold text-xs h-11 lg:h-9 px-4 mt-2"
          >
            Reset Filters
          </Button>
        </div>
      ) : viewMode === 'CARDS' ? (
        /* Grid Cards View */
        <div
          aria-busy={isSearchPending || refreshing}
          className={cn(
            "space-y-6 transition-opacity",
            isSearchPending && "opacity-60 pointer-events-none select-none"
          )}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {paginatedRepairs.map((repair) => {
              const priorityMeta = getPriorityMeta(repair);
              const statusInfo = STATUS_STYLES[repair.status] || {
                label: repair.status?.replace(/_/g, ' ') || 'Assigned',
                badge: 'bg-[var(--raised)] text-[var(--ink)] border-[var(--line-strong)]',
              };
              const isOverdue = repair.expectedCompletionDate && new Date(repair.expectedCompletionDate).getTime() < Date.now();
              const category = detectDeviceCategory(repair);

              return (
                <Card
                  key={repair.id}
                  className={cn(
                    "mts-surface-card rounded-2xl border shadow-xs transition-all duration-200 flex flex-col justify-between overflow-hidden",
                    priorityMeta.cardBorder
                  )}
                >
                  <CardHeader className={cn("p-4 pb-3 border-b border-[var(--border-subtle)] space-y-2.5", priorityMeta.headerBg)}>
                    <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="font-mono font-bold text-xs bg-[var(--surface-secondary)] text-[var(--text-primary)] border border-[var(--border-default)] px-2.5 py-1 rounded-lg shrink-0">
                          #{repair.repairNumber}
                        </span>
                        <Badge variant="outline" className="text-[10px] font-semibold px-2 py-0.5 rounded-md border-[var(--border-default)] bg-[var(--surface-secondary)] shrink-0">
                          {category}
                        </Badge>
                        <Badge className={cn("text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0", priorityMeta.badgeClass)}>
                          {priorityMeta.label}
                        </Badge>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <Badge className={cn("text-[10px] font-bold px-2.5 py-0.5 rounded-md border whitespace-nowrap inline-flex items-center shrink-0", statusInfo.badge)}>
                          {statusInfo.label}
                        </Badge>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="p-4 sm:p-5 space-y-3.5 flex-1 flex flex-col justify-between min-w-0">
                    <div className="space-y-2.5 min-w-0">
                      <div className="min-w-0">
                        <Tooltip content={formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName} maxWidth="280px">
                          <div className="text-sm font-bold text-[var(--text-primary)] truncate">
                            {formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName}
                          </div>
                        </Tooltip>
                        <Tooltip content={repair.customerName ? `${repair.customerName} ${repair.customerPhone || ''}` : 'Walk-in'} maxWidth="280px">
                          <div className="text-xs text-[var(--text-muted)] font-medium truncate">
                            Customer: <strong className="text-[var(--text-primary)]">{repair.customerName || 'Walk-in'}</strong>
                            {repair.customerPhone ? ` • ${repair.customerPhone}` : ''}
                          </div>
                        </Tooltip>
                      </div>

                      <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border-subtle)] text-xs min-w-0">
                        <span className="font-bold text-[var(--text-muted)] uppercase text-[10px] block mb-0.5">Problem</span>
                        <Tooltip content={repair.problemDescription || 'Inspection required'} maxWidth="320px">
                          <p className="text-[var(--text-secondary)] font-medium line-clamp-2 break-words">
                            {repair.problemDescription || 'Inspection required'}
                          </p>
                        </Tooltip>
                      </div>

                      {/* Technical Details: Expected due, Serial/IMEI, parts */}
                      <div className="grid grid-cols-2 gap-2 text-[11px] text-[var(--text-muted)]">
                        <div className="min-w-0">
                          <span className="font-semibold block text-[10px] uppercase text-[var(--text-muted)]">Due Date</span>
                          <span className={cn(
                            "font-mono font-bold truncate block tabular-nums",
                            isOverdue ? "text-[var(--status-danger)]" : "text-[var(--text-primary)]"
                          )}>
                            {repair.expectedCompletionDate ? format(new Date(repair.expectedCompletionDate), 'dd MMM yyyy') : '—'}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="font-semibold block text-[10px] uppercase text-[var(--text-muted)]">IMEI / Serial</span>
                          <Tooltip content={repair.imeiNumber || repair.imei || repair.serialNumber || '—'}>
                            <span className="font-mono text-[var(--text-secondary)] break-all block text-[10px]">
                              {repair.imeiNumber || repair.imei || repair.serialNumber || '—'}
                            </span>
                          </Tooltip>
                        </div>
                      </div>

                      {repair.partsUsed && (
                        <div className="text-xs text-[var(--text-muted)] min-w-0">
                          <span className="font-bold text-[var(--text-muted)] text-[10px] uppercase block">Parts:</span>
                          <Tooltip content={repair.partsUsed} maxWidth="280px">
                            <span className="text-[var(--text-secondary)] truncate block">{repair.partsUsed}</span>
                          </Tooltip>
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[var(--border-subtle)]">
                      {repair.status !== 'DELIVERED' && (
                        <Button
                          size="sm"
                          variant="accent"
                          onClick={() => handleOpenUpdateModal(repair)}
                          className="flex-1 min-w-[96px] rounded-xl font-semibold text-xs h-9 shadow-xs cursor-pointer"
                        >
                          <Wrench className="h-3.5 w-3.5 mr-1.5" />
                          Update
                        </Button>
                      )}

                      <Tooltip content="Notes">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenNotesModal(repair)}
                          className="rounded-xl font-semibold text-xs h-9 px-3 cursor-pointer shrink-0"
                        >
                          <MessageSquare className="h-3.5 w-3.5 mr-1 text-[var(--text-muted)]" />
                          Notes
                        </Button>
                      </Tooltip>

                      {repair.status !== 'REPAIRED' && repair.status !== 'DELIVERED' && (
                        <Tooltip content="Transfer">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenTransferModal(repair)}
                            className="rounded-xl font-semibold text-xs h-9 px-3 cursor-pointer shrink-0"
                          >
                            <ArrowRightLeft className="h-3.5 w-3.5 mr-1 text-[var(--status-warning)]" />
                            Transfer
                          </Button>
                        </Tooltip>
                      )}

                      <Tooltip content="View Details">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => navigate(`/dashboard/repairs/${repair.id}`)}
                          className="rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] h-9 px-2.5 cursor-pointer shrink-0"
                          aria-label="View Details"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                      </Tooltip>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* 40-item pagination */}
          <Pagination
            currentPage={safeCurrentPage}
            totalItems={totalFilteredCount}
            pageSize={REPAIRS_PER_PAGE}
            onPageChange={setCurrentPage}
            itemLabel="assigned repair"
            itemsLabel="assigned repairs"
          />
        </div>
      ) : (
        /* Compact Table View */
        <div
          aria-busy={isSearchPending || refreshing}
          className={cn(
            "mts-surface-card rounded-2xl border overflow-hidden shadow-xs min-w-0 transition-opacity",
            isSearchPending && "opacity-60 pointer-events-none select-none"
          )}
        >
          <div className="mts-table-scroll">
            <table className={cn("w-full text-left text-xs text-[var(--text-secondary)]", isCollapsed ? "min-w-[820px] lg:min-w-0" : "min-w-[900px] xl:min-w-0")}>
              <thead className="mts-table-header-row text-[11px] font-bold uppercase tracking-wider border-b">
                <tr>
                  <th className="py-3 px-4">Repair #</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Device</th>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Problem</th>
                  <th className="py-3 px-4">Priority</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4">Due</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {paginatedRepairs.map((repair) => {
                  const priorityMeta = getPriorityMeta(repair);
                  const statusInfo = STATUS_STYLES[repair.status] || {
                    label: repair.status?.replace(/_/g, ' ') || 'Assigned',
                    badge: 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--border-default)]',
                  };
                  const category = detectDeviceCategory(repair);

                  return (
                    <tr key={repair.id} className="mts-table-body-row transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-[var(--text-primary)] whitespace-nowrap">
                        #{repair.repairNumber}
                      </td>
                      <td className="py-3.5 px-4 font-bold whitespace-nowrap">
                        <Badge variant="outline" className="text-[10px] font-semibold px-2 py-0.5 rounded-md border-[var(--border-default)] bg-[var(--surface-secondary)]">
                          {category}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-[var(--text-primary)] max-w-[180px]">
                        <Tooltip content={formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName} maxWidth="280px">
                          <span className="block truncate">{formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName}</span>
                        </Tooltip>
                      </td>
                      <td className="py-3.5 px-4 text-[var(--text-secondary)] max-w-[160px]">
                        <Tooltip content={repair.customerName || 'Walk-in'} maxWidth="260px">
                          <span className="block truncate">{repair.customerName || 'Walk-in'}</span>
                        </Tooltip>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs text-[var(--text-muted)]">
                        <Tooltip content={repair.problemDescription || 'Inspection'} maxWidth="320px">
                          <span className="block truncate">{repair.problemDescription || 'Inspection'}</span>
                        </Tooltip>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <Badge className={cn("text-[10px] font-bold px-2 py-0.5 rounded-md whitespace-nowrap inline-flex items-center", priorityMeta.badgeClass)}>
                          {priorityMeta.label}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <Badge className={cn("text-[10px] font-bold px-2.5 py-0.5 rounded-md border whitespace-nowrap inline-flex items-center shrink-0", statusInfo.badge)}>
                          {statusInfo.label}
                        </Badge>
                      </td>
                      <td className="py-3.5 px-4 font-mono text-[var(--text-muted)] whitespace-nowrap tabular-nums">
                        {repair.expectedCompletionDate ? format(new Date(repair.expectedCompletionDate), 'dd MMM yyyy') : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="accent"
                            onClick={() => handleOpenUpdateModal(repair)}
                            className="h-8 px-2.5 rounded-lg font-semibold text-xs"
                          >
                            Update
                          </Button>
                          <Tooltip content="Notes">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenNotesModal(repair)}
                              className="h-8 px-2 rounded-lg"
                              aria-label="Notes"
                            >
                              <MessageSquare className="h-3.5 w-3.5" />
                            </Button>
                          </Tooltip>
                          <Tooltip content="View Details">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => navigate(`/dashboard/repairs/${repair.id}`)}
                              className="h-8 px-2 rounded-lg"
                              aria-label="View Details"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                          </Tooltip>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="p-4 border-t border-[var(--border-subtle)]">
            <Pagination
              currentPage={safeCurrentPage}
              totalItems={totalFilteredCount}
              pageSize={REPAIRS_PER_PAGE}
              onPageChange={setCurrentPage}
              itemLabel="assigned repair"
              itemsLabel="assigned repairs"
            />
          </div>
        </div>
      )}

      {/* Modal A: Update Status */}
      <Dialog open={isUpdateModalOpen} onOpenChange={setIsUpdateModalOpen}>
        <DialogContent className="mts-modal-surface max-w-md w-full rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-[var(--text-primary)]">
              Update Repair #{selectedRepair?.repairNumber}
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--text-muted)]">
              Update status, parts, due date, and notes.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Status</Label>
              <Select value={updateForm.status} onValueChange={(val) => setUpdateForm(prev => ({ ...prev, status: val }))}>
                <SelectTrigger className="mts-input-surface h-11 rounded-xl text-xs font-semibold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="mts-modal-surface rounded-xl">
                  {TECHNICIAN_ALLOWED_STATUSES.map(s => (
                    <SelectItem key={s.value} value={s.value} className="text-xs font-semibold py-2">
                      <div className="flex flex-col">
                        <span>{s.label}</span>
                        <span className="text-[10px] text-[var(--text-muted)] font-normal">{s.desc}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Due Date</Label>
              <Input
                type="date"
                value={updateForm.expectedCompletionDate}
                onChange={e => setUpdateForm(prev => ({ ...prev, expectedCompletionDate: e.target.value }))}
                className="mts-input-surface h-10 rounded-xl text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Parts Used</Label>
              <Input
                placeholder="e.g. OLED screen, charging port"
                value={updateForm.partsUsed}
                onChange={e => setUpdateForm(prev => ({ ...prev, partsUsed: e.target.value }))}
                className="mts-input-surface h-10 rounded-xl text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Notes</Label>
              <Textarea
                placeholder="Add repair notes..."
                value={updateForm.remarks}
                onChange={e => setUpdateForm(prev => ({ ...prev, remarks: e.target.value }))}
                className="mts-input-surface rounded-xl text-xs min-h-[80px]"
              />
            </div>
          </div>

          <DialogFooter className="flex items-center gap-2 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsUpdateModalOpen(false)}
              className="rounded-xl text-xs font-semibold h-10"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              disabled={submittingUpdate}
              onClick={submitStatusUpdate}
              className="rounded-xl text-xs font-semibold h-10"
            >
              {submittingUpdate ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal B: Notes */}
      <Dialog open={isNotesModalOpen} onOpenChange={setIsNotesModalOpen}>
        <DialogContent className="mts-modal-surface max-w-lg w-full max-h-[85vh] overflow-y-auto rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-[var(--text-primary)]">
              Notes — Job #{selectedRepair?.repairNumber}
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--text-muted)]">
              Internal notes for this job.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="max-h-60 overflow-y-auto space-y-2 pr-1 divide-y divide-[var(--border-subtle)]">
              {loadingNotes ? (
                <SkeletonRegion
                  label="Loading technical remarks..."
                  ariaLabel="Loading technical remarks"
                  className="py-1 motion-reduce:animate-none"
                >
                  <SkeletonList hasHeader={false} compact rows={3} />
                </SkeletonRegion>
              ) : repairNotes.length === 0 ? (
                <div className="py-6 text-center text-[var(--text-muted)] text-xs">
                  No notes yet.
                </div>
              ) : (
                repairNotes.map((note, idx) => (
                  <div key={note.id || idx} className="pt-2 first:pt-0">
                    <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] mb-1">
                      <strong className="text-[var(--text-primary)]">{note.authorName || 'Technician'}</strong>
                      <span>{note.createdAt ? formatTimeAgo(note.createdAt) : ''}</span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)] bg-[var(--surface-secondary)] p-2.5 rounded-xl border border-[var(--border-default)]">
                      {note.note || note.content}
                    </p>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-1.5 pt-2 border-t border-[var(--border-subtle)]">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Add Note</Label>
              <Textarea
                placeholder="Write a note..."
                value={newNoteContent}
                onChange={e => setNewNoteContent(e.target.value)}
                className="mts-input-surface rounded-xl text-xs min-h-[70px]"
              />
            </div>
          </div>

          <DialogFooter className="flex items-center gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsNotesModalOpen(false)}
              className="rounded-xl text-xs font-semibold h-9"
            >
              Close
            </Button>
            <Button
              type="button"
              variant="accent"
              disabled={submittingNote || !newNoteContent.trim()}
              onClick={submitNote}
              className="rounded-xl text-xs font-semibold h-9"
            >
              {submittingNote ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Save Note'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal C: Transfer */}
      <Dialog open={isTransferModalOpen} onOpenChange={setIsTransferModalOpen}>
        <DialogContent className="mts-modal-surface max-w-md w-full rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
              <ArrowRightLeft className="h-5 w-5 text-[var(--status-warning)]" />
              <span>Transfer Repair #{selectedRepair?.repairNumber}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--text-muted)]">
              Send this job to another technician.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Send To</Label>
              <Select
                value={transferForm.targetTechnicianId}
                onValueChange={(val) => setTransferForm(prev => ({ ...prev, targetTechnicianId: val }))}
              >
                <SelectTrigger className="mts-input-surface h-11 rounded-xl text-xs font-semibold">
                  <SelectValue placeholder="Choose technician" />
                </SelectTrigger>
                <SelectContent className="mts-modal-surface rounded-xl">
                  {technicians.map(t => (
                    <SelectItem key={t.id} value={t.id} className="text-xs font-semibold py-2">
                      <div className="flex flex-col">
                        <span>{t.name}</span>
                        <span className="text-[10px] text-[var(--text-muted)]">{t.role?.replace(/_/g, ' ')} • {t.email}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Reason</Label>
              <Textarea
                placeholder="Why are you transferring this job?"
                value={transferForm.reason}
                onChange={e => setTransferForm(prev => ({ ...prev, reason: e.target.value }))}
                className="mts-input-surface rounded-xl text-xs min-h-[90px]"
              />
            </div>
          </div>

          <DialogFooter className="flex items-center gap-2 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsTransferModalOpen(false)}
              className="rounded-xl text-xs font-semibold h-10"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              disabled={submittingTransfer || !transferForm.targetTechnicianId || !transferForm.reason.trim()}
              onClick={submitTransfer}
              className="rounded-xl text-xs font-semibold h-10"
            >
              {submittingTransfer ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send Transfer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
