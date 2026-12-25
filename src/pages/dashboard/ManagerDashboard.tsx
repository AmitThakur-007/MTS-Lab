import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { isTechnicianRole } from '@/lib/roles';
import { formatDeviceName, matchesDeviceSearchQuery } from '@/lib/device';
import { motion, AnimatePresence } from 'motion/react';
import {
  Briefcase,
  Users,
  Wrench,
  Clock,
  CircleCheck as CheckCircle2,
  AlertCircle,
  Smartphone,
  Search,
  Filter,
  Plus,
  ArrowRightLeft,
  UserCheck,
  UserX,
  FileSpreadsheet,
  RefreshCw,
  Phone,
  Flame,
  ShieldCheck,
  Send,
  Eye,
  Check,
  X,
  Loader2,
  Calendar,
  Layers,
  ChevronDown,
  AlertTriangle,
  RotateCcw,
  Zap,
  MoreVertical,
  Activity,
  SlidersHorizontal,
  BatteryCharging,
  Package,
  ArrowRight,
  FileWarning
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tooltip } from '@/components/ui/tooltip';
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel
} from '@/components/ui/dropdown-menu';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRepairCache } from '@/store/repairCache';
import { useDashboardCache } from '@/store/dashboardCache';
import { useRealtimeSync } from '@/services/realtime';
import { toast } from 'sonner';
import {
  format,
  isToday,
  isYesterday,
  isThisWeek,
  isThisMonth,
  parseISO,
  startOfDay,
  endOfDay
} from 'date-fns';
import { cn } from '@/lib/utils';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import UserOverviewCards from '@/components/dashboard/UserOverviewCards';
import { formatNPR } from '@/lib/format';
import { Pagination } from '@/components/common/Pagination';
import { REPAIRS_PER_PAGE, clampPage } from '@/lib/pagination';
import {
  RepairTimelineTableCell,
  RepairTimelineCardSection,
  RepairTimelineOverviewBanner
} from '@/components/repair/RepairTimelineTracker';
import { getRepairTimelineMetrics } from '@/lib/repairTimeline';
import { calculateRepairMetrics, REPAIR_STATUS_LABELS } from '@/lib/repairStatus';
import { StatCardSkeleton, ManagerWorkloadTrackerSkeleton } from '@/components/common/SkeletonLoaders';
import { SkeletonRegion, SkeletonResponsiveTable } from '@/components/common/SkeletonShapes';
import { Skeleton } from '@/components/ui/skeleton';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { ErrorState } from '@/components/common/ErrorState';
import { isSessionExpiredError, toLoadErrorState, type LoadErrorState } from '@/lib/loadError';


const statusConfig: Record<string, { label: string; badge: string; bgSoft: string; textClass: string }> = {
  PENDING: { label: REPAIR_STATUS_LABELS.PENDING, badge: 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30', bgSoft: 'bg-[var(--warn-soft)]', textClass: 'text-[var(--warn)]' },
  RECEIVED: { label: 'Received', badge: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30', bgSoft: 'bg-[var(--info-soft)]', textClass: 'text-[var(--info)]' },
  DIAGNOSING: { label: REPAIR_STATUS_LABELS.DIAGNOSING, badge: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30', bgSoft: 'bg-[var(--info-soft)]', textClass: 'text-[var(--info)]' },
  IN_PROCESS: { label: REPAIR_STATUS_LABELS.IN_PROCESS, badge: 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30', bgSoft: 'bg-[var(--brand-soft)]', textClass: 'text-[var(--brand)]' },
  WAITING_FOR_PARTS: { label: REPAIR_STATUS_LABELS.WAITING_FOR_PARTS, badge: 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30', bgSoft: 'bg-[var(--brand-soft)]', textClass: 'text-[var(--brand)]' },
  TESTING: { label: REPAIR_STATUS_LABELS.TESTING, badge: 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30', bgSoft: 'bg-[var(--warn-soft)]', textClass: 'text-[var(--warn)]' },
  REPAIRED: { label: REPAIR_STATUS_LABELS.REPAIRED, badge: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30', bgSoft: 'bg-[var(--ok-soft)]', textClass: 'text-[var(--ok)]' },
  READY_FOR_PICKUP: { label: 'Ready for Pickup', badge: 'bg-emerald-600 text-white border-transparent', bgSoft: 'bg-[var(--ok-soft)]', textClass: 'text-[var(--ok)]' },
  DELIVERED: { label: 'Delivered', badge: 'bg-[var(--line)] text-[var(--ink)] border-[var(--line-strong)]', bgSoft: 'bg-[var(--raised)]', textClass: 'text-[var(--ink-2)]' },
  RE_PROBLEM: { label: 'Re-Problem (Warranty)', badge: 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 font-bold', bgSoft: 'bg-[var(--bad-soft)]', textClass: 'text-[var(--bad)]' },
  REPROBLEM: { label: 'Re-Problem (Warranty)', badge: 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 font-bold', bgSoft: 'bg-[var(--bad-soft)]', textClass: 'text-[var(--bad)]' },
  REPROBLEM_FIXED: { label: REPAIR_STATUS_LABELS.REPROBLEM_FIXED, badge: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30', bgSoft: 'bg-[var(--ok-soft)]', textClass: 'text-[var(--ok)]' },
  CANNOT_REPAIR: { label: REPAIR_STATUS_LABELS.CANNOT_REPAIR, badge: 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30', bgSoft: 'bg-[var(--bad-soft)]', textClass: 'text-[var(--bad)]' },
};

type DateFilterOption = 'ALL' | 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM';

// Static array to ensure stable hook dependencies across renders
const MANAGER_REALTIME_ENTITIES = ['repair', 'technicianNote', 'repairTransfer', 'repairLog', 'notification', 'user'];

export default function ManagerDashboard() {
  const { isCollapsed } = useDashboardSidebar();
  const { user } = useAuthStore();
  const navigate = useNavigate();

  const cachedRepairs = useRepairCache.getState().repairs;
  const hasCachedRepairs = Boolean(cachedRepairs && cachedRepairs.length > 0 && useRepairCache.getState().userId === user?.id);
  const cachedManager = useDashboardCache.getState().manager;
  const hasCachedManager = Boolean(cachedManager?.stats && cachedManager.userId === user?.id);

  // Core Data States
  const [repairs, setRepairs] = useState<any[]>(hasCachedRepairs ? cachedRepairs : []);
  const [technicians, setTechnicians] = useState<any[]>([]);
  const [workload, setWorkload] = useState<any[]>(() => (hasCachedManager && Array.isArray(cachedManager.workload)) ? cachedManager.workload : []);
  const [repairsLoaded, setRepairsLoaded] = useState<boolean>(hasCachedRepairs);
  const [statsLoaded, setStatsLoaded] = useState<boolean>(hasCachedManager || hasCachedRepairs);
  const [workloadLoaded, setWorkloadLoaded] = useState<boolean>(() => Boolean(hasCachedManager && Array.isArray(cachedManager.workload) && cachedManager.workload.length > 0));
  const [repairsError, setRepairsError] = useState<LoadErrorState | null>(null);
  const [statsError, setStatsError] = useState<LoadErrorState | null>(null);
  const [workloadError, setWorkloadError] = useState<LoadErrorState | null>(null);
  const [stats, setStats] = useState<any>(() => {
    if (hasCachedManager && cachedManager.stats) {
      return cachedManager.stats;
    }
    if (hasCachedRepairs) {
      const m = calculateRepairMetrics(cachedRepairs);
      return {
        totalRepairs: m.totalRecords,
        pending: m.pending + m.received,
        assigned: m.assigned,
        inProgress: m.inProgress,
        repaired: m.repaired - m.ready,
        ready: m.ready,
        delivered: m.delivered,
        reproblem: m.reProblem,
        unassigned: m.unassigned,
        urgentCount: m.urgentCount,
        highCount: m.highCount,
        totalRevenue: m.totalRevenue
      };
    }
    return {
      totalRepairs: 0,
      pending: 0,
      assigned: 0,
      inProgress: 0,
      repaired: 0,
      ready: 0,
      delivered: 0,
      reproblem: 0,
      unassigned: 0,
      urgentCount: 0,
      highCount: 0
    };
  });
  const [loading, setLoading] = useState(!hasCachedRepairs);

  // Filters and Search
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [techFilter, setTechFilter] = useState<string>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [dateFilter, setDateFilter] = useState<DateFilterOption>('ALL');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'repairNumber' | 'customer' | 'priority' | 'longestWaiting' | 'longestUnassigned' | 'recentlyAssigned'>('newest');

  // Shared lightweight timer to continuously update elapsed-time calculations without row-level intervals
  const [currentTime, setCurrentTime] = useState<Date>(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // Authoritative 40-record page state
  const [currentPage, setCurrentPage] = useState(1);

  // Reset pagination to page 1 whenever any filter or search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, techFilter, priorityFilter, dateFilter, customStartDate, customEndDate, sortBy]);

  // Modals & Action States
  const [selectedRepair, setSelectedRepair] = useState<any | null>(null);

  // Assign Modal
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [assignTechId, setAssignTechId] = useState('');
  const [assignPriority, setAssignPriority] = useState('NORMAL');
  const [assigning, setAssigning] = useState(false);

  // Transfer Modal
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [transferTechId, setTransferTechId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [transferPriority, setTransferPriority] = useState('NORMAL');
  const [transferring, setTransferring] = useState(false);

  // Note Modal
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
  const [noteContent, setNoteContent] = useState('');
  const [submittingNote, setSubmittingNote] = useState(false);

  // Status Change Modal
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [newStatus, setNewStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Export state
  const [exportingExcel, setExportingExcel] = useState(false);

  // Repair-Related Damage team overview
  const [damageOverview, setDamageOverview] = useState<any>(null);
  const fetchSeqRef = useRef(0);

  // Fetch all core manager data with optional silent background execution
  const fetchData = useCallback(async (silent = false) => {
    const seq = ++fetchSeqRef.current;
    try {
      if (!silent) {
        setLoading(true);
        setRepairsError(null);
        setStatsError(null);
        setWorkloadError(null);
      }
      const [repairsSettled, statsSettled, workloadSettled, staffSettled, damageSettled] = await Promise.allSettled([
        api.get('/repairs'),
        api.get('/manager/stats'),
        api.get('/manager/workload'),
        api.get('/staff'),
        api.get('/repair-damage/overview'),
      ]);
      if (seq !== fetchSeqRef.current) return;

      const anyExpired = [repairsSettled, statsSettled, workloadSettled, staffSettled, damageSettled].some(
        (res) => res.status === 'rejected' && isSessionExpiredError(res.reason)
      );
      if (anyExpired || !useAuthStore.getState().token) {
        return;
      }

      if (damageSettled.status === 'fulfilled' && damageSettled.value) {
        setDamageOverview(damageSettled.value);
      }

      let nextRepairList: any[] | null = null;
      if (repairsSettled.status === 'fulfilled') {
        const repairsRes = repairsSettled.value;
        nextRepairList = Array.isArray(repairsRes) ? repairsRes : (repairsRes?.repairs || []);
        setRepairs(nextRepairList);
        setRepairsLoaded(true);
        setRepairsError(null);
        useRepairCache.getState().setRepairs(nextRepairList, user?.id);
      } else {
        setRepairsError(toLoadErrorState(repairsSettled.reason));
      }

      const statsRes = statsSettled.status === 'fulfilled' ? statsSettled.value : null;
      if (statsRes) {
        setStats(statsRes);
        setStatsLoaded(true);
        setStatsError(null);
      } else if (nextRepairList !== null) {
        // Local fallback computation is only valid when repairs actually succeeded
        const m = calculateRepairMetrics(nextRepairList);
        setStats({
          totalRepairs: m.totalRecords,
          pending: m.pending + m.received,
          assigned: m.assigned,
          inProgress: m.inProgress,
          repaired: m.repaired - m.ready,
          ready: m.ready,
          delivered: m.delivered,
          reproblem: m.reProblem,
          unassigned: m.unassigned,
          urgentCount: m.urgentCount,
          highCount: m.highCount,
          totalRevenue: m.totalRevenue
        });
        setStatsLoaded(true);
        setStatsError(null);
      } else if (statsSettled.status === 'rejected') {
        setStatsError(toLoadErrorState(statsSettled.reason));
      }

      const workloadRes = workloadSettled.status === 'fulfilled' ? workloadSettled.value : null;
      if (workloadSettled.status === 'fulfilled' && Array.isArray(workloadRes)) {
        setWorkload(workloadRes);
        setWorkloadLoaded(true);
        setWorkloadError(null);
      } else if (workloadSettled.status === 'rejected') {
        setWorkloadError(toLoadErrorState(workloadSettled.reason));
      }

      if (statsRes || Array.isArray(workloadRes)) {
        useDashboardCache.getState().setManager({
          stats: statsRes || stats,
          workload: Array.isArray(workloadRes) ? workloadRes : workload,
        }, user?.id);
      }

      if (staffSettled.status === 'fulfilled') {
        const activeTechs = (Array.isArray(staffSettled.value) ? staffSettled.value : []).filter(
          (s: any) => isTechnicianRole(s.role) && s.isActive !== false
        );
        setTechnicians(activeTechs);
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) {
        return;
      }
      console.error("[MANAGER DASHBOARD ERROR]", err);
      const loadErr = toLoadErrorState(err);
      setRepairsError(loadErr);
      setStatsError(loadErr);
      setWorkloadError(loadErr);
    } finally {
      if (!silent && seq === fetchSeqRef.current) setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    if (hasCachedRepairs) {
      if (useRepairCache.getState().isStale(user?.id, 60 * 1000)) {
        fetchData(true);
      }
    } else {
      fetchData(false);
    }
  }, [fetchData, hasCachedRepairs, user?.id]);

  // Debounced realtime synchronization to prevent infinite re-render cycles
  const realtimeDebounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    return () => {
      if (realtimeDebounceTimerRef.current) {
        clearTimeout(realtimeDebounceTimerRef.current);
      }
    };
  }, []);

  const handleRealtimeUpdate = useCallback(() => {
    if (realtimeDebounceTimerRef.current) {
      clearTimeout(realtimeDebounceTimerRef.current);
    }
    realtimeDebounceTimerRef.current = setTimeout(() => {
      fetchData(true);
    }, 500);
  }, [fetchData]);

  useRealtimeSync(MANAGER_REALTIME_ENTITIES, handleRealtimeUpdate);

  // Filtered & Sorted Repairs computation
  const filteredRepairs = useMemo(() => {
    return repairs.filter((r) => {
      // 1. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const repNum = (r.repairNumber || '').toLowerCase();
        const custName = (r.customerName || r.customer?.name || '').toLowerCase();
        const custPhone = (r.customerPhone || r.customer?.phone || '').toLowerCase();
        const imei = (r.imeiNumber || '').toLowerCase();

        const matches = repNum.includes(q) ||
          custName.includes(q) ||
          custPhone.includes(q) ||
          matchesDeviceSearchQuery(r.deviceBrand, r.deviceModel, searchQuery) ||
          imei.includes(q);

        if (!matches) return false;
      }

      // 2. Status Filter
      if (statusFilter === 'UNASSIGNED') {
        if (r.technicianId || r.status === 'DELIVERED' || r.status === 'CANCELLED') return false;
      } else if (statusFilter === 'IN_PROGRESS') {
        if (!['IN_PROCESS', 'DIAGNOSING', 'WAITING_FOR_PARTS', 'TESTING'].includes(r.status)) return false;
      } else if (statusFilter === 'REPAIRED') {
        if (!['REPAIRED', 'READY_FOR_PICKUP'].includes(r.status)) return false;
      } else if (statusFilter === 'RE_PROBLEM') {
        if (!['RE_PROBLEM', 'REPROBLEM'].includes(r.status)) return false;
      } else if (statusFilter !== 'ALL') {
        if (r.status !== statusFilter) return false;
      }

      // 3. Technician Filter
      if (techFilter === 'UNASSIGNED') {
        if (r.technicianId) return false;
      } else if (techFilter !== 'ALL') {
        if (r.technicianId !== techFilter) return false;
      }

      // 4. Priority Filter
      if (priorityFilter !== 'ALL') {
        if ((r.priority || 'NORMAL').toUpperCase() !== priorityFilter) return false;
      }

      // 5. Date Filter
      if (dateFilter !== 'ALL' && r.createdAt) {
        try {
          const date = typeof r.createdAt === 'string' ? parseISO(r.createdAt) : new Date(r.createdAt);
          if (dateFilter === 'TODAY' && !isToday(date)) return false;
          if (dateFilter === 'YESTERDAY' && !isYesterday(date)) return false;
          if (dateFilter === 'THIS_WEEK' && !isThisWeek(date, { weekStartsOn: 0 })) return false;
          if (dateFilter === 'THIS_MONTH' && !isThisMonth(date)) return false;
          if (dateFilter === 'CUSTOM') {
            if (customStartDate) {
              const start = startOfDay(parseISO(customStartDate));
              if (date < start) return false;
            }
            if (customEndDate) {
              const end = endOfDay(parseISO(customEndDate));
              if (date > end) return false;
            }
          }
        } catch (e) {
          // ignore date parse errors
        }
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === 'newest') {
        return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
      }
      if (sortBy === 'oldest') {
        return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
      }
      if (sortBy === 'longestWaiting') {
        const timeA = getRepairTimelineMetrics(a, currentTime).rawElapsedSinceReceivedMs;
        const timeB = getRepairTimelineMetrics(b, currentTime).rawElapsedSinceReceivedMs;
        return timeB - timeA;
      }
      if (sortBy === 'longestUnassigned') {
        const unassignedA = !a.technicianId;
        const unassignedB = !b.technicianId;
        if (unassignedA && !unassignedB) return -1;
        if (!unassignedA && unassignedB) return 1;
        const timeA = getRepairTimelineMetrics(a, currentTime).rawElapsedSinceReceivedMs;
        const timeB = getRepairTimelineMetrics(b, currentTime).rawElapsedSinceReceivedMs;
        return timeB - timeA;
      }
      if (sortBy === 'recentlyAssigned') {
        const assignA = a.technicianId ? (new Date(a.assignedAt || a.updatedAt || a.createdAt || 0).getTime()) : 0;
        const assignB = b.technicianId ? (new Date(b.assignedAt || b.updatedAt || b.createdAt || 0).getTime()) : 0;
        return assignB - assignA;
      }
      if (sortBy === 'repairNumber') {
        return (a.repairNumber || '').localeCompare(b.repairNumber || '');
      }
      if (sortBy === 'customer') {
        return (a.customerName || '').localeCompare(b.customerName || '');
      }
      if (sortBy === 'priority') {
        const prioScore: Record<string, number> = { URGENT: 3, HIGH: 2, NORMAL: 1 };
        return (prioScore[b.priority || 'NORMAL'] || 1) - (prioScore[a.priority || 'NORMAL'] || 1);
      }
      return 0;
    });
  }, [repairs, searchQuery, statusFilter, techFilter, priorityFilter, dateFilter, customStartDate, customEndDate, sortBy, currentTime]);

  // Global 40-record page bounds calculation
  const totalFilteredCount = filteredRepairs.length;
  const totalPages = Math.max(1, Math.ceil(totalFilteredCount / REPAIRS_PER_PAGE));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  useEffect(() => {
    setCurrentPage((prev) => clampPage(prev, totalFilteredCount, REPAIRS_PER_PAGE));
  }, [totalFilteredCount]);

  const paginatedRepairs = useMemo(() => {
    const start = (safeCurrentPage - 1) * REPAIRS_PER_PAGE;
    return filteredRepairs.slice(start, start + REPAIRS_PER_PAGE);
  }, [filteredRepairs, safeCurrentPage]);


  // Handlers for Manager Actions
  const handleOpenAssignModal = (repair: any) => {
    setSelectedRepair(repair);
    setAssignTechId(repair.technicianId || '');
    setAssignPriority(repair.priority || 'NORMAL');
    setIsAssignModalOpen(true);
  };

  const handleConfirmAssign = async () => {
    if (!selectedRepair) return;
    setAssigning(true);
    try {
      await api.post(`/repairs/${selectedRepair.id}/assign`, {
        technicianId: assignTechId || null
      });

      if (assignPriority !== (selectedRepair.priority || 'NORMAL')) {
        await api.patch(`/repairs/${selectedRepair.id}/priority`, {
          priority: assignPriority
        });
      }

      toast.success(assignTechId ? "Technician assigned successfully." : "Repair marked as unassigned.");
      setIsAssignModalOpen(false);
      setSelectedRepair(null);
      fetchData(true);
    } catch (err: any) {
      toast.error(err.message || "Failed to assign technician.");
    } finally {
      setAssigning(false);
    }
  };

  const handleOpenTransferModal = (repair: any) => {
    setSelectedRepair(repair);
    setTransferTechId('');
    setTransferReason('');
    setTransferPriority(repair.priority || 'NORMAL');
    setIsTransferModalOpen(true);
  };

  const handleConfirmTransfer = async () => {
    if (!selectedRepair || !transferTechId) {
      toast.error("Please select a target technician.");
      return;
    }
    if (!transferReason.trim()) {
      toast.error("Please provide a transfer reason or instruction.");
      return;
    }

    setTransferring(true);
    try {
      await api.post(`/repairs/${selectedRepair.id}/transfer`, {
        targetTechnicianId: transferTechId,
        reason: transferReason.trim(),
        priority: transferPriority
      });

      toast.success("Repair transferred and specialist notified.");
      setIsTransferModalOpen(false);
      setSelectedRepair(null);
      fetchData(true);
    } catch (err: any) {
      toast.error(err.message || "Failed to transfer repair.");
    } finally {
      setTransferring(false);
    }
  };

  const handleOpenNoteModal = (repair: any) => {
    setSelectedRepair(repair);
    setNoteContent('');
    setIsNoteModalOpen(true);
  };

  const handleConfirmNote = async () => {
    if (!selectedRepair || !noteContent.trim()) {
      toast.error("Please enter a note before submitting.");
      return;
    }

    setSubmittingNote(true);
    try {
      await api.post(`/repairs/${selectedRepair.id}/notes`, {
        note: noteContent.trim(),
        isInternal: true
      });

      toast.success("Managerial instruction / note added.");
      setIsNoteModalOpen(false);
      setSelectedRepair(null);
      fetchData(true);
    } catch (err: any) {
      toast.error(err.message || "Failed to add internal note.");
    } finally {
      setSubmittingNote(false);
    }
  };

  const handleOpenStatusModal = (repair: any) => {
    setSelectedRepair(repair);
    setNewStatus(repair.status);
    setStatusNote('');
    setIsStatusModalOpen(true);
  };

  const handleConfirmStatusUpdate = async () => {
    if (!selectedRepair || !newStatus) return;
    setUpdatingStatus(true);
    try {
      await api.patch(`/repairs/${selectedRepair.id}/status`, {
        status: newStatus,
        note: statusNote.trim() || undefined
      });

      toast.success(`Status updated to ${newStatus.replace(/_/g, ' ')}`);
      setIsStatusModalOpen(false);
      setSelectedRepair(null);
      fetchData(true);
    } catch (err: any) {
      toast.error(err.message || "Failed to update status.");
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleTogglePriority = async (repair: any, nextPriority: string) => {
    try {
      await api.patch(`/repairs/${repair.id}/priority`, { priority: nextPriority });
      toast.success(`Priority set to ${nextPriority}`);
      fetchData(true);
    } catch (err: any) {
      toast.error(err.message || "Failed to update priority.");
    }
  };

  const handleExportExcel = async () => {
    setExportingExcel(true);
    try {
      const queryParams = new URLSearchParams();
      if (statusFilter !== 'ALL') queryParams.set('status', statusFilter);
      if (techFilter !== 'ALL') queryParams.set('technicianId', techFilter);
      if (searchQuery.trim()) queryParams.set('search', searchQuery.trim());
      if (dateFilter === 'CUSTOM') {
        if (customStartDate) queryParams.set('startDate', customStartDate);
        if (customEndDate) queryParams.set('endDate', customEndDate);
      }

      const filename = `MTS_Lab_Manager_Repairs_${format(new Date(), 'yyyy-MM-dd')}.xlsx`;
      await api.download(`/repairs/export?${queryParams.toString()}`, filename);
      toast.success("Repair records exported successfully.");
    } catch (err: any) {
      toast.error(err.message || "Failed to export Excel.");
    } finally {
      setExportingExcel(false);
    }
  };

  return (
    <div className="min-w-0 w-full space-y-8 pb-32 max-w-7xl mx-auto px-2 sm:px-4">
      {/* 1. Header Banner */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-[var(--surface)] p-5 sm:p-7 md:p-8 rounded-[28px] sm:rounded-[32px] border border-[var(--line)] shadow-sm relative overflow-hidden min-w-0">
        <div className="space-y-1.5 z-10 max-w-2xl min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30 font-bold px-3 py-1 rounded-xl text-xs flex items-center gap-1.5">
              <Briefcase className="h-3.5 w-3.5 text-[var(--info)] shrink-0" />
              Repair Operations Hub
            </Badge>
            <Badge variant="outline" className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 font-bold px-2.5 py-1 rounded-xl text-xs flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[var(--ok)] shrink-0" />
              Operations Active
            </Badge>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-[var(--ink)]">
            Manager Control Center
          </h1>
          <p className="text-xs sm:text-sm text-[var(--ink-2)] font-medium leading-relaxed">
            Coordinate technicians, reassign workloads, track real-time diagnosis milestones, and enforce quality control across the repair floor.
          </p>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5 z-10 w-full lg:w-auto justify-start sm:justify-end shrink-0">
          <Button
            variant="outline"
            onClick={handleExportExcel}
            disabled={exportingExcel}
            className="flex-1 sm:flex-initial h-10 sm:h-11 px-3.5 sm:px-4 rounded-2xl border-[var(--line)] bg-[var(--surface)] hover:bg-[var(--raised)] text-[var(--ink-2)] font-bold text-xs shadow-xs flex items-center justify-center gap-1.5"
          >
            {exportingExcel ? <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--ok)] shrink-0" /> : <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--ok)] shrink-0" />}
            <span>Export Excel</span>
          </Button>

          <Button
            onClick={() => navigate('/dashboard/repairs/new')}
            className="flex-1 sm:flex-initial h-10 sm:h-11 px-4 sm:px-5 rounded-2xl bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)] font-bold text-xs shadow-md shadow-slate-900/10 flex items-center justify-center gap-1.5"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>New Ticket</span>
          </Button>

          <DashboardRefreshButton
            onRefresh={() => fetchData(false)}
            showLiveBadge={false}
            showLastUpdated={false}
            size="sm"
            label="Refresh"
            variant="outline"
            className="h-10 sm:h-11 rounded-2xl border-[var(--line)] font-bold text-xs shrink-0"
          />
        </div>
      </div>

      {/* Quick Access Hubs for Operations */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4">
        <div
          onClick={() => navigate('/dashboard/attendance')}
          className="group flex items-center justify-between p-4 sm:p-5 rounded-2xl bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow)] transition-colors cursor-pointer border border-[var(--line)] hover:border-[var(--line-strong)]"
        >
          <div className="flex items-center gap-3 sm:gap-4 min-w-0 pr-2">
            <div className="w-11 h-11 rounded-xl bg-[var(--raised)] border border-[var(--line)] flex items-center justify-center text-[var(--ink-2)] shrink-0">
              <UserCheck className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h3 className="font-bold text-sm tracking-tight text-[var(--ink)] truncate">Attendance</h3>
                <Badge className="bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)] text-[11px] font-semibold shrink-0">10:00–10:45 AM</Badge>
              </div>
              <p className="text-xs text-[var(--ink-2)] font-medium mt-0.5 line-clamp-1">Mark attendance &amp; confirm staff presence</p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 text-[var(--ink-2)] group-hover:text-[var(--ink)] transition-colors shrink-0" />
        </div>

        <div
          onClick={() => navigate('/dashboard/inventory')}
          className="group flex items-center justify-between p-4 sm:p-5 rounded-2xl bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow)] transition-colors cursor-pointer border border-[var(--line)] hover:border-[var(--line-strong)]"
        >
          <div className="flex items-center gap-3 sm:gap-4 min-w-0 pr-2">
            <div className="w-11 h-11 rounded-xl bg-[var(--raised)] border border-[var(--line)] flex items-center justify-center text-[var(--ink-2)] shrink-0">
              <Package className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h3 className="font-bold text-sm tracking-tight text-[var(--ink)] truncate">Inventory Hub</h3>
                <Badge className="bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)] text-[11px] font-semibold shrink-0">Parts &amp; Stock</Badge>
              </div>
              <p className="text-xs text-[var(--ink-2)] font-medium mt-0.5 line-clamp-1">Manage stock-in, stock-out &amp; parts catalog</p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 text-[var(--ink-2)] group-hover:text-[var(--ink)] transition-colors shrink-0" />
        </div>

        <div
          onClick={() => navigate('/dashboard/battery-warranty')}
          className="group flex items-center justify-between p-4 sm:p-5 rounded-2xl bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow)] transition-colors cursor-pointer border border-[var(--line)] hover:border-[var(--line-strong)] sm:col-span-2 lg:col-span-1"
        >
          <div className="flex items-center gap-3 sm:gap-4 min-w-0 pr-2">
            <div className="w-11 h-11 rounded-xl bg-[var(--raised)] border border-[var(--line)] flex items-center justify-center text-[var(--ink-2)] shrink-0">
              <BatteryCharging className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <h3 className="font-bold text-sm tracking-tight text-[var(--ink)] truncate">Battery Warranty Hub</h3>
                <Badge className="bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--line)] text-[11px] font-semibold shrink-0">Active Coverage</Badge>
              </div>
              <p className="text-xs text-[var(--ink-2)] font-medium mt-0.5 line-clamp-1">Track warranty claims &amp; certificates</p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 text-[var(--ink-2)] group-hover:text-[var(--ink)] transition-colors shrink-0" />
        </div>
      </div>

      {/* 2. Operations Overview KPI Metrics Grid */}
      {loading && !hasCachedRepairs ? (
        <SkeletonRegion
          label="Loading manager operations summary..."
          ariaLabel="Loading manager operations summary"
          className="motion-reduce:animate-none"
        >
          <div
            aria-hidden="true"
            className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4 min-w-0"
          >
            <StatCardSkeleton className="rounded-3xl" />
            <StatCardSkeleton className="rounded-3xl" />
            <StatCardSkeleton className="rounded-3xl" />
            <StatCardSkeleton className="rounded-3xl" />
            <StatCardSkeleton className="rounded-3xl" />
            <StatCardSkeleton className="rounded-3xl" />
          </div>
        </SkeletonRegion>
      ) : statsError && !statsLoaded ? (
        <ErrorState
          inline
          title="Couldn't load repair summary"
          message={statsError.message}
          onRetry={statsError.forbidden ? undefined : () => fetchData(false)}
        />
      ) : (
        <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-4 min-w-0">
          {/* Total Repairs */}
          <Card
            onClick={() => { setStatusFilter('ALL'); setTechFilter('ALL'); }}
            className={cn(
              "p-4 rounded-3xl border transition-all cursor-pointer hover:shadow-md",
              statusFilter === 'ALL' 
                ? "border-[var(--line-strong)] bg-[var(--brand-fill)] text-[var(--on-brand)] shadow-md" 
                : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
            )}
          >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider opacity-80">
            <span>Total Repairs</span>
            <Layers className="h-4 w-4" />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black">{statsLoaded ? stats.totalRepairs : '—'}</div>
          <p className="text-[11px] font-medium opacity-70 mt-1">All registered jobs</p>
        </Card>

        {/* Unassigned Attention Card */}
        <Card
          onClick={() => { setStatusFilter('UNASSIGNED'); }}
          className={cn(
            "p-4 rounded-3xl border transition-all cursor-pointer hover:shadow-md",
            statusFilter === 'UNASSIGNED'
              ? "border-amber-600 bg-amber-600 text-white shadow-md"
              : "border-[var(--warn)]/30 bg-[var(--warn-soft)] text-[var(--ink)]"
          )}
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[var(--warn)]">
            <span className={statusFilter === 'UNASSIGNED' ? 'text-white' : ''}>Unassigned</span>
            <AlertTriangle className={cn("h-4 w-4", statusFilter === 'UNASSIGNED' ? "text-white" : "text-[var(--warn)]")} />
          </div>
          <div className={cn("mt-2 text-2xl sm:text-3xl font-black", statusFilter === 'UNASSIGNED' ? "text-white" : "text-[var(--warn)]")}>
            {statsLoaded ? stats.unassigned : '—'}
          </div>
          <p className={cn("text-[11px] font-bold mt-1", statusFilter === 'UNASSIGNED' ? "text-amber-100" : "text-[var(--warn)]")}>
            Requires specialist
          </p>
        </Card>

        {/* In Progress */}
        <Card
          onClick={() => { setStatusFilter('IN_PROGRESS'); }}
          className={cn(
            "p-4 rounded-3xl border transition-all cursor-pointer hover:shadow-md",
            statusFilter === 'IN_PROGRESS'
              ? "border-indigo-600 bg-indigo-600 text-white shadow-md"
              : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
          )}
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[var(--brand)]">
            <span className={statusFilter === 'IN_PROGRESS' ? 'text-white' : ''}>{REPAIR_STATUS_LABELS.IN_PROCESS}</span>
            <Wrench className={cn("h-4 w-4", statusFilter === 'IN_PROGRESS' ? "text-white" : "text-[var(--brand)]")} />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black">{statsLoaded ? stats.inProgress : '—'}</div>
          <p className="text-[11px] font-medium text-[var(--ink-3)] mt-1">Bench diagnostics</p>
        </Card>

        {/* Repaired / Ready */}
        <Card
          onClick={() => { setStatusFilter('REPAIRED'); }}
          className={cn(
            "p-4 rounded-3xl border transition-all cursor-pointer hover:shadow-md",
            statusFilter === 'REPAIRED'
              ? "border-teal-600 bg-teal-600 text-white shadow-md"
              : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
          )}
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[var(--ok)]">
            <span className={statusFilter === 'REPAIRED' ? 'text-white' : ''}>Repaired</span>
            <CheckCircle2 className={cn("h-4 w-4", statusFilter === 'REPAIRED' ? "text-white" : "text-[var(--ok)]")} />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black">{statsLoaded ? (stats.repaired + stats.ready) : '—'}</div>
          <p className="text-[11px] font-medium text-[var(--ink-3)] mt-1">Ready for pickup</p>
        </Card>

        {/* Delivered */}
        <Card
          onClick={() => { setStatusFilter('DELIVERED'); }}
          className={cn(
            "p-4 rounded-3xl border transition-all cursor-pointer hover:shadow-md",
            statusFilter === 'DELIVERED'
              ? "border-[var(--line-strong)] bg-[var(--ink-3)] text-white shadow-md"
              : "border-[var(--line)] bg-[var(--surface)] text-[var(--ink)]"
          )}
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[var(--ink-2)]">
            <span className={statusFilter === 'DELIVERED' ? 'text-white' : ''}>Delivered</span>
            <ShieldCheck className={cn("h-4 w-4", statusFilter === 'DELIVERED' ? "text-white" : "text-[var(--ink-2)]")} />
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-black">{statsLoaded ? stats.delivered : '—'}</div>
          <p className="text-[11px] font-medium text-[var(--ink-3)] mt-1">Completed & billed</p>
        </Card>

        {/* Re-Problem / Warranty */}
        <Card
          onClick={() => { setStatusFilter('RE_PROBLEM'); }}
          className={cn(
            "p-4 rounded-3xl border transition-all cursor-pointer hover:shadow-md",
            statusFilter === 'RE_PROBLEM'
              ? "border-rose-600 bg-rose-600 text-white shadow-md"
              : "border-[var(--bad)]/30 bg-[var(--bad-soft)] text-[var(--ink)]"
          )}
        >
          <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-[var(--bad)]">
            <span className={statusFilter === 'RE_PROBLEM' ? 'text-white' : ''}>Warranty Issues</span>
            <RotateCcw className={cn("h-4 w-4", statusFilter === 'RE_PROBLEM' ? "text-white" : "text-[var(--bad)]")} />
          </div>
          <div className={cn("mt-2 text-2xl sm:text-3xl font-black", statusFilter === 'RE_PROBLEM' ? "text-white" : "text-[var(--bad)]")}>
            {statsLoaded ? stats.reproblem : '—'}
          </div>
          <p className={cn("text-[11px] font-bold mt-1", statusFilter === 'RE_PROBLEM' ? "text-rose-100" : "text-[var(--bad)]")}>
            Re-problem cases
          </p>
          </Card>
        </div>
      )}

      {/* ATTENDANCE & REPAIR-RELATED DAMAGE PERSONAL SUMMARY CARDS */}
      <UserOverviewCards />

      {/* 3. Technician Workload Hub */}
      <Card className="rounded-3xl sm:rounded-[36px] border-[var(--line)] shadow-sm bg-[var(--surface)] overflow-hidden min-w-0">
        <CardHeader className="p-4 sm:p-6 lg:p-8 bg-[var(--raised)] border-b border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <CardTitle className="text-lg sm:text-xl font-bold text-[var(--ink)] flex items-center gap-2.5">
              <Users className="h-5 w-5 text-[var(--brand)] shrink-0" />
              <span>Specialist Workload &amp; Capacity Tracker</span>
            </CardTitle>
            <CardDescription className="text-xs text-[var(--ink-2)] mt-1 leading-relaxed">
              Live distribution of active repair cases across technicians. Reassign tickets to prevent bottlenecks.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Badge variant="outline" className="bg-[var(--surface)] border-[var(--line)] text-xs font-bold text-[var(--ink-2)] px-3 py-1">
              {technicians.length} Active Specialists
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-6 lg:p-8 space-y-4">
          {workloadError && workload.length > 0 && (
            <ErrorState
              inline
              title="Couldn't load workload"
              message={workloadError.message}
              onRetry={workloadError.forbidden ? undefined : () => fetchData(false)}
            />
          )}
          {loading && !hasCachedRepairs && workload.length === 0 ? (
            <ManagerWorkloadTrackerSkeleton cards={6} />
          ) : workloadError && workload.length === 0 ? (
            <ErrorState
              inline
              title="Couldn't load workload"
              message={workloadError.message}
              onRetry={workloadError.forbidden ? undefined : () => fetchData(false)}
            />
          ) : !workloadLoaded ? (
            <ManagerWorkloadTrackerSkeleton cards={6} />
          ) : workload.length === 0 ? (
            <div className="text-center py-8 text-[var(--ink-3)] text-xs font-bold uppercase tracking-wider">
              No technician workload records detected.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {workload.map((item) => {
                const isSelected = techFilter === item.technician.id;
                const isOverloaded = item.totalActive >= 6;
                const isAvailable = item.totalActive <= 2;

                return (
                  <div
                    key={item.technician.id}
                    onClick={() => setTechFilter(isSelected ? 'ALL' : item.technician.id)}
                    className={cn(
                      "p-5 rounded-3xl border transition-all cursor-pointer relative overflow-hidden min-w-0",
                      isSelected
                        ? "border-indigo-600 bg-[var(--brand-soft)] shadow-md ring-2 ring-[var(--brand)]/30"
                        : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--line-strong)] hover:shadow-sm"
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-black flex items-center justify-center text-sm shadow-sm shrink-0">
                          {item.technician.name.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <h4 className="font-extrabold text-sm text-[var(--ink)] truncate">{item.technician.name}</h4>
                          <p className="text-[10px] font-black uppercase tracking-wider text-[var(--ink-3)] truncate">
                            {item.technician.role.replace(/_/g, ' ')}
                          </p>
                        </div>
                      </div>

                      {isOverloaded ? (
                        <Badge className="bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 text-[10px] font-black shrink-0">
                          High Load
                        </Badge>
                      ) : isAvailable ? (
                        <Badge className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 text-[10px] font-black shrink-0">
                          Available
                        </Badge>
                      ) : (
                        <Badge className="bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30 text-[10px] font-black shrink-0">
                          Balanced
                        </Badge>
                      )}
                    </div>

                    {/* Progress indicator */}
                    <div className="mt-4 pt-3 border-t border-[var(--line)] grid grid-cols-4 gap-2 text-center">
                      <div className="bg-[var(--raised)] p-2 rounded-xl">
                        <span className="text-[10px] font-bold text-[var(--ink-3)] block">Pending</span>
                        <span className="text-sm font-black text-[var(--warn)]">{item.pendingCount}</span>
                      </div>
                      <div className="bg-[var(--raised)] p-2 rounded-xl">
                        <span className="text-[10px] font-bold text-[var(--ink-3)] block">Process</span>
                        <span className="text-sm font-black text-[var(--brand)]">{item.inProgressCount}</span>
                      </div>
                      <div className="bg-[var(--raised)] p-2 rounded-xl">
                        <span className="text-[10px] font-bold text-[var(--ink-3)] block">Repaired</span>
                        <span className="text-sm font-black text-[var(--ok)]">{item.repairedCount + item.readyCount}</span>
                      </div>
                      <div className="bg-[var(--raised)] p-2 rounded-xl">
                        <span className="text-[10px] font-bold text-[var(--ink-3)] block">Active</span>
                        <span className="text-sm font-black text-[var(--ink)]">{item.totalActive}</span>
                      </div>
                    </div>

                    {item.urgentCount > 0 && (
                      <div className="mt-3 flex items-center justify-between bg-[var(--bad-soft)] px-3 py-1.5 rounded-xl border border-[var(--bad)]/30 text-[11px] font-bold text-[var(--bad)]">
                        <span className="flex items-center gap-1">
                          <Flame className="h-3.5 w-3.5 text-[var(--bad)] animate-pulse shrink-0" />
                          Urgent Priority Queue
                        </span>
                        <span>{item.urgentCount}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 4. Dedicated Repair Timeline & Bottleneck Monitor Banner */}
      {loading && !hasCachedRepairs ? (
        <SkeletonRegion
          label="Loading repair timeline metrics..."
          ariaLabel="Loading repair timeline metrics"
          className="motion-reduce:animate-none"
        >
          <div
            aria-hidden="true"
            className="mts-surface-card rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[var(--shadow)]"
          >
            <div className="flex items-center gap-3">
              <Skeleton className="w-9 h-9 rounded-xl shrink-0" />
              <div className="space-y-1.5">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-64 max-w-full" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-9 w-32 rounded-xl" />
              <Skeleton className="h-9 w-32 rounded-xl" />
            </div>
          </div>
        </SkeletonRegion>
      ) : (
        <RepairTimelineOverviewBanner
          repairs={repairs}
          now={currentTime}
          activeStatusFilter={statusFilter}
          onFilterUnassigned={() => {
            setStatusFilter('UNASSIGNED');
            setSortBy('longestUnassigned');
          }}
          onFilterProlonged={() => {
            setStatusFilter('UNASSIGNED');
            setSortBy('longestWaiting');
          }}
        />
      )}

      {/* 5. Filter Toolbar & Search */}
      <div className="bg-[var(--surface)] border border-[var(--line)] rounded-[24px] sm:rounded-[32px] p-4 sm:p-6 shadow-sm space-y-3.5 sm:space-y-4 min-w-0">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 sm:gap-4 min-w-0">
          {/* Search Input */}
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3.5 sm:left-4 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-3)] shrink-0" />
            <Input
              type="text"
              placeholder="Search by Repair #, Customer, Phone, IMEI, Device Model..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10 sm:pl-11 h-11 sm:h-12 rounded-xl sm:rounded-2xl border-[var(--line)] font-bold text-xs sm:text-sm bg-[var(--raised)] text-[var(--ink)] focus:bg-[var(--surface)] transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3.5 sm:right-4 top-1/2 -translate-y-1/2 text-[var(--ink-3)] hover:text-[var(--ink-2)] text-xs font-bold"
              >
                Clear
              </button>
            )}
          </div>

          {/* Quick Select Filters */}
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5">
            {/* Specialist Filter */}
            <Select value={techFilter} onValueChange={setTechFilter}>
              <SelectTrigger className="h-10 sm:h-12 flex-1 sm:w-44 rounded-xl sm:rounded-2xl border-[var(--line)] font-bold text-xs bg-[var(--surface)] text-[var(--ink)]">
                <SelectValue placeholder="All Specialists" />
              </SelectTrigger>
              <SelectContent className="rounded-2xl max-h-60">
                <SelectItem value="ALL" className="font-bold text-xs">All Specialists</SelectItem>
                <SelectItem value="UNASSIGNED" className="font-bold text-xs text-[var(--warn)]">Unassigned Only</SelectItem>
                {technicians.map((t) => (
                  <SelectItem key={t.id} value={t.id} className="font-bold text-xs">
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Priority Filter */}
            <Select value={priorityFilter} onValueChange={setPriorityFilter}>
              <SelectTrigger className="h-10 sm:h-12 flex-1 sm:w-36 rounded-xl sm:rounded-2xl border-[var(--line)] font-bold text-xs bg-[var(--surface)] text-[var(--ink)]">
                <SelectValue placeholder="All Priorities" />
              </SelectTrigger>
              <SelectContent className="rounded-2xl">
                <SelectItem value="ALL" className="font-bold text-xs">All Priorities</SelectItem>
                <SelectItem value="URGENT" className="font-bold text-xs text-[var(--bad)]">Urgent Only</SelectItem>
                <SelectItem value="HIGH" className="font-bold text-xs text-[var(--warn)]">High Only</SelectItem>
                <SelectItem value="NORMAL" className="font-bold text-xs">Normal Only</SelectItem>
              </SelectContent>
            </Select>

            {/* Date Filter */}
            <Select value={dateFilter} onValueChange={(v: DateFilterOption) => setDateFilter(v)}>
              <SelectTrigger className="h-10 sm:h-12 flex-1 sm:w-36 rounded-xl sm:rounded-2xl border-[var(--line)] font-bold text-xs bg-[var(--surface)] text-[var(--ink)]">
                <SelectValue placeholder="Date Range" />
              </SelectTrigger>
              <SelectContent className="rounded-2xl">
                <SelectItem value="ALL" className="font-bold text-xs">All Time</SelectItem>
                <SelectItem value="TODAY" className="font-bold text-xs">Today</SelectItem>
                <SelectItem value="YESTERDAY" className="font-bold text-xs">Yesterday</SelectItem>
                <SelectItem value="THIS_WEEK" className="font-bold text-xs">This Week</SelectItem>
                <SelectItem value="THIS_MONTH" className="font-bold text-xs">This Month</SelectItem>
                <SelectItem value="CUSTOM" className="font-bold text-xs">Custom Range</SelectItem>
              </SelectContent>
            </Select>

            {/* Sort Filter */}
            <Select value={sortBy} onValueChange={(v: any) => setSortBy(v)}>
              <SelectTrigger className="h-10 sm:h-12 flex-1 sm:w-44 rounded-xl sm:rounded-2xl border-[var(--line)] font-bold text-xs bg-[var(--surface)] text-[var(--ink)]">
                <SelectValue placeholder="Sort" />
              </SelectTrigger>
              <SelectContent className="rounded-2xl">
                <SelectItem value="newest" className="font-bold text-xs">Newest First</SelectItem>
                <SelectItem value="oldest" className="font-bold text-xs">Oldest First</SelectItem>
                <SelectItem value="longestWaiting" className="font-bold text-xs text-[var(--brand)]">Longest Waiting (Floor Time)</SelectItem>
                <SelectItem value="longestUnassigned" className="font-bold text-xs text-[var(--warn)]">Unassigned (Longest Delay First)</SelectItem>
                <SelectItem value="recentlyAssigned" className="font-bold text-xs text-[var(--ok)]">Recently Assigned</SelectItem>
                <SelectItem value="priority" className="font-bold text-xs">Priority (Highest)</SelectItem>
                <SelectItem value="repairNumber" className="font-bold text-xs">Repair #</SelectItem>
                <SelectItem value="customer" className="font-bold text-xs">Customer Name</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Custom Date Pickers */}
        {dateFilter === 'CUSTOM' && (
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 pt-3 border-t border-[var(--line)]">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[var(--ink-2)]">From:</span>
              <Input
                type="date"
                value={customStartDate}
                onChange={e => setCustomStartDate(e.target.value)}
                className="h-10 rounded-xl font-bold text-xs w-36 sm:w-40"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-[var(--ink-2)]">To:</span>
              <Input
                type="date"
                value={customEndDate}
                onChange={e => setCustomEndDate(e.target.value)}
                className="h-10 rounded-xl font-bold text-xs w-36 sm:w-40"
              />
            </div>
            {(customStartDate || customEndDate) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => { setCustomStartDate(''); setCustomEndDate(''); }}
                className="text-xs font-bold text-[var(--ink-3)] hover:text-[var(--ink-2)] h-8"
              >
                Reset Dates
              </Button>
            )}
          </div>
        )}

        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1.5 sm:gap-2 pt-2 overflow-x-auto no-scrollbar pb-1.5 flex-nowrap sm:flex-wrap">
          {[
            { key: 'ALL', label: 'All Jobs' },
            { key: 'UNASSIGNED', label: 'Unassigned', alert: true },
            { key: 'PENDING', label: 'Pending' },
            { key: 'RECEIVED', label: 'Received' },
            { key: 'IN_PROGRESS', label: 'In Progress' },
            { key: 'REPAIRED', label: 'Repaired & Ready' },
            { key: 'DELIVERED', label: 'Delivered' },
            { key: 'RE_PROBLEM', label: 'Warranty Claims' },
          ].map((tab) => {
            const isActive = statusFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={cn(
                  "whitespace-nowrap shrink-0 px-3 sm:px-3.5 py-1.5 rounded-xl font-bold text-xs transition-all flex items-center gap-1.5 cursor-pointer",
                  isActive
                    ? "bg-[var(--brand-fill)] text-[var(--on-brand)] shadow-xs"
                    : tab.alert
                      ? "bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--warn)]/30 hover:bg-[var(--warn-soft)]"
                      : "bg-[var(--raised)] hover:bg-[var(--line)] text-[var(--ink-2)]"
                )}
              >
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 5. Repairs List & Table */}
      <div className="space-y-4 min-w-0">
        <div className="flex flex-wrap items-center justify-between px-2 gap-2">
          <div className="flex items-center gap-2">
            <span className="text-sm font-extrabold text-[var(--ink)]">
              Showing {filteredRepairs.length} of {repairs.length} Repairs
            </span>
            {(searchQuery || statusFilter !== 'ALL' || techFilter !== 'ALL' || priorityFilter !== 'ALL' || dateFilter !== 'ALL') && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setSearchQuery('');
                  setStatusFilter('ALL');
                  setTechFilter('ALL');
                  setPriorityFilter('ALL');
                  setDateFilter('ALL');
                }}
                className="text-xs font-bold text-[var(--brand)] hover:text-[var(--brand)] h-7 px-2"
              >
                Reset All Filters
              </Button>
            )}
          </div>
        </div>

        {loading && !hasCachedRepairs ? (
          <SkeletonRegion
            label="Loading dispatch and repair records..."
            ariaLabel="Loading dispatch and repair records"
            className="motion-reduce:animate-none"
          >
            <SkeletonResponsiveTable
              rows={8}
              columns={8}
              breakpoint="lg"
              mobileCardsCount={4}
            />
          </SkeletonRegion>
        ) : repairsError && !repairsLoaded ? (
          <ErrorState
            title="Couldn't load repairs"
            message={repairsError.message}
            onRetry={repairsError.forbidden ? undefined : () => fetchData(false)}
            compact
          />
        ) : filteredRepairs.length === 0 ? (
          <Card className="rounded-[36px] border-[var(--line)] p-12 text-center bg-[var(--surface)]">
            <Smartphone className="h-12 w-12 text-[var(--ink-3)] mx-auto mb-3" />
            <h3 className="text-base font-bold text-[var(--ink)]">No matching repairs found</h3>
            <p className="text-xs text-[var(--ink-3)] max-w-sm mx-auto mt-1">
              Try adjusting your search query, status filters, specialist selection, or date range.
            </p>
          </Card>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden lg:block bg-[var(--surface)] rounded-[32px] border border-[var(--line)] shadow-sm overflow-hidden min-w-0">
              <div className="mts-table-scroll">
                <table className={cn(
                  "w-full text-left text-sm text-[var(--ink-2)]",
                  isCollapsed ? "min-w-[820px] lg:min-w-0" : "min-w-[900px] xl:min-w-0"
                )}>
                  <thead className="bg-[var(--raised)] border-b border-[var(--line)] text-[var(--ink-2)] text-[11px] font-bold uppercase tracking-wider">
                    <tr>
                      <th className="py-4 px-4">Job #</th>
                      <th className="py-4 px-4 min-w-[170px] xl:min-w-[200px]">Repair Timeline & Tracking</th>
                      <th className="py-4 px-4">Customer</th>
                      <th className="py-4 px-4">Device & Problem</th>
                      <th className="py-4 px-4">Priority</th>
                      <th className="py-4 px-4">Specialist</th>
                      <th className="py-4 px-4">Status</th>
                      <th className="py-4 px-4 text-right">Manager Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)] font-medium">
                    {paginatedRepairs.map((repair) => {
                      const statusInfo = statusConfig[repair.status] || {

                        label: repair.status?.replace(/_/g, ' ') || 'Unknown',
                        badge: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
                        bgSoft: 'bg-[var(--raised)]',
                        textClass: 'text-[var(--ink-2)]'
                      };

                      const isUrgent = repair.priority === 'URGENT';
                      const isHigh = repair.priority === 'HIGH';

                      return (
                        <tr key={repair.id} className="hover:bg-[var(--raised)] transition-colors">
                          {/* Job # */}
                          <td className="py-4 px-4 font-mono font-bold whitespace-nowrap">
                            <button
                              onClick={() => navigate(`/dashboard/repairs/${repair.id}`)}
                              className="text-[var(--brand)] hover:underline flex items-center gap-1.5"
                            >
                              <span>#{repair.repairNumber}</span>
                            </button>
                          </td>

                          {/* Repair Timeline & Elapsed Time Tracking */}
                          <td className="py-3 px-4">
                            <RepairTimelineTableCell repair={repair} now={currentTime} />
                          </td>

                          {/* Customer */}
                          <td className="py-4 px-4">
                            <Tooltip content={repair.customerName || repair.customer?.name} side="top" maxWidth={240}>
                              <div className="font-bold text-[var(--ink)] truncate max-w-[140px]">
                                {repair.customerName || repair.customer?.name}
                              </div>
                            </Tooltip>
                            <div className="text-xs text-[var(--ink-2)] font-mono flex items-center gap-1">
                              <Phone className="h-3 w-3 text-[var(--ink-3)] inline shrink-0" />
                              <span>{repair.customerPhone || repair.customer?.phone}</span>
                            </div>
                          </td>

                          {/* Device & Problem */}
                          <td className="py-4 px-4 max-w-[200px]">
                            <Tooltip content={formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName} side="top" maxWidth={260}>
                              <div className="font-bold text-[var(--ink)] truncate">
                                {formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName}
                              </div>
                            </Tooltip>
                            <Tooltip content={repair.problemDescription} side="top" maxWidth={300}>
                              <div className="text-xs text-[var(--ink-2)] truncate">
                                {repair.problemDescription}
                              </div>
                            </Tooltip>
                          </td>

                          {/* Priority */}
                          <td className="py-4 px-4 whitespace-nowrap">
                            <DropdownMenu>
                              <DropdownMenuTrigger className="outline-none flex items-center">
                                {isUrgent ? (
                                  <Badge className="bg-rose-600 text-white font-black text-[10px] px-2 py-0.5 animate-pulse cursor-pointer">
                                    URGENT
                                  </Badge>
                                ) : isHigh ? (
                                  <Badge className="bg-amber-500 text-white font-bold text-[10px] px-2 py-0.5 cursor-pointer">
                                    HIGH
                                  </Badge>
                                ) : (
                                  <Badge variant="outline" className="text-[var(--ink-2)] border-[var(--line)] text-[10px] font-semibold cursor-pointer">
                                    NORMAL
                                  </Badge>
                                )}
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start" className="rounded-2xl p-1.5 w-36">
                                <DropdownMenuItem
                                  onClick={() => handleTogglePriority(repair, 'URGENT')}
                                  className="font-bold text-xs text-[var(--bad)] rounded-xl"
                                >
                                  Urgent Priority
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleTogglePriority(repair, 'HIGH')}
                                  className="font-bold text-xs text-[var(--warn)] rounded-xl"
                                >
                                  High Priority
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleTogglePriority(repair, 'NORMAL')}
                                  className="font-bold text-xs text-[var(--ink-2)] rounded-xl"
                                >
                                  Normal Priority
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </td>

                          {/* Specialist Assignment */}
                          <td className="py-4 px-4 whitespace-nowrap">
                            {repair.technician ? (
                              <div className="flex items-center gap-2">
                                <div className="w-7 h-7 rounded-xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-black flex items-center justify-center text-[10px] shrink-0">
                                  {repair.technician.name.charAt(0)}
                                </div>
                                <div>
                                  <p className="font-bold text-xs text-[var(--ink)] truncate max-w-[110px]">
                                    {repair.technician.name}
                                  </p>
                                  <button
                                    onClick={() => handleOpenTransferModal(repair)}
                                    className="text-[10px] font-bold text-[var(--brand)] hover:underline flex items-center gap-0.5"
                                  >
                                    <ArrowRightLeft className="h-2.5 w-2.5 shrink-0" /> Transfer
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <Button
                                size="sm"
                                onClick={() => handleOpenAssignModal(repair)}
                                className="h-8 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs shadow-xs"
                              >
                                <UserCheck className="h-3 w-3 mr-1 shrink-0" /> Assign Tech
                              </Button>
                            )}
                          </td>

                          {/* Status Badge */}
                          <td className="py-4 px-4 whitespace-nowrap">
                            <Badge
                              onClick={() => handleOpenStatusModal(repair)}
                              className={cn(
                                "cursor-pointer font-bold text-[11px] px-2.5 py-0.5 rounded-lg border shadow-none",
                                statusInfo.badge
                              )}
                            >
                              {statusInfo.label}
                            </Badge>
                          </td>

                          {/* Actions */}
                          <td className="py-4 px-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <Tooltip content="Add Manager Instruction / Note" side="top">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleOpenNoteModal(repair)}
                                  className="h-8 px-2.5 rounded-xl text-[var(--ink-2)] hover:text-[var(--ink)] font-bold text-xs"
                                >
                                  <Send className="h-3.5 w-3.5 mr-1 text-[var(--info)] shrink-0" /> Note
                                </Button>
                              </Tooltip>

                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => navigate(`/dashboard/repairs/${repair.id}`)}
                                className="h-8 px-2.5 rounded-xl border-[var(--line)] text-[var(--ink-2)] font-bold text-xs"
                              >
                                <Eye className="h-3.5 w-3.5 mr-1 shrink-0" /> Details
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Mobile / Tablet Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:hidden gap-3.5 min-w-0">
              {paginatedRepairs.map((repair) => {
                const statusInfo = statusConfig[repair.status] || {

                  label: repair.status?.replace(/_/g, ' ') || 'Unknown',
                  badge: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
                  bgSoft: 'bg-[var(--raised)]',
                  textClass: 'text-[var(--ink-2)]'
                };

                return (
                  <Card key={repair.id} className="p-5 rounded-3xl border-[var(--line)] shadow-sm bg-[var(--surface)] space-y-4 min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-black text-sm text-[var(--brand)] whitespace-nowrap">
                            #{repair.repairNumber}
                          </span>
                          <DropdownMenu>
                            <DropdownMenuTrigger className="outline-none">
                              {repair.priority === 'URGENT' ? (
                                <Badge className="bg-rose-600 text-white font-black text-[9px] px-1.5 py-0.5 animate-pulse cursor-pointer">
                                  URGENT
                                </Badge>
                              ) : repair.priority === 'HIGH' ? (
                                <Badge className="bg-amber-500 text-white font-bold text-[9px] px-1.5 py-0.5 cursor-pointer">
                                  HIGH
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[var(--ink-2)] border-[var(--line)] text-[9px] font-bold cursor-pointer">
                                  NORMAL
                                </Badge>
                              )}
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="rounded-2xl p-1.5 w-36">
                              <DropdownMenuItem
                                onClick={() => handleTogglePriority(repair, 'URGENT')}
                                className="font-bold text-xs text-[var(--bad)] rounded-xl cursor-pointer"
                              >
                                Urgent Priority
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handleTogglePriority(repair, 'HIGH')}
                                className="font-bold text-xs text-[var(--warn)] rounded-xl cursor-pointer"
                              >
                                High Priority
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => handleTogglePriority(repair, 'NORMAL')}
                                className="font-bold text-xs text-[var(--ink-2)] rounded-xl cursor-pointer"
                              >
                                Normal Priority
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                        <h4 className="font-extrabold text-base text-[var(--ink)] mt-1 truncate">
                          {formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName}
                        </h4>
                        <p className="text-xs text-[var(--ink-2)] font-medium break-words">
                          Customer: <b>{repair.customerName}</b> ({repair.customerPhone})
                        </p>
                      </div>

                      <Badge className={cn("font-bold text-[10px] px-2 py-0.5 border shadow-none shrink-0", statusInfo.badge)}>
                        {statusInfo.label}
                      </Badge>
                    </div>

                    <div className="bg-[var(--raised)] p-3 rounded-2xl text-xs text-[var(--ink-2)] italic">
                      "{repair.problemDescription}"
                    </div>

                    {/* Dedicated Repair Timeline & Time Tracking Section */}
                    <RepairTimelineCardSection repair={repair} now={currentTime} />

                    <div className="pt-2 border-t border-[var(--line)] flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs">
                        <span className="text-[var(--ink-3)] block text-[10px] font-bold uppercase">Technician</span>
                        {repair.technician ? (
                          <span className="font-bold text-[var(--ink)]">{repair.technician.name}</span>
                        ) : (
                          <span className="font-bold text-[var(--warn)]">Unassigned</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {repair.technician ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenTransferModal(repair)}
                            className="h-8 px-2.5 rounded-xl border-[var(--line)] text-xs font-bold text-[var(--ink-2)]"
                          >
                            <ArrowRightLeft className="h-3 w-3 mr-1 shrink-0" /> Transfer
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            onClick={() => handleOpenAssignModal(repair)}
                            className="h-8 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs"
                          >
                            <UserCheck className="h-3 w-3 mr-1 shrink-0" /> Assign
                          </Button>
                        )}

                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleOpenNoteModal(repair)}
                          className="h-8 px-2 rounded-xl text-[var(--info)] font-bold text-xs"
                        >
                          <Send className="h-3.5 w-3.5 shrink-0" />
                        </Button>

                        <Button
                          size="sm"
                          onClick={() => navigate(`/dashboard/repairs/${repair.id}`)}
                          className="h-8 px-3 rounded-xl bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold text-xs"
                        >
                          Details
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>

            {/* Global 40-record Pagination */}
            <Pagination
              currentPage={safeCurrentPage}
              totalItems={totalFilteredCount}
              pageSize={REPAIRS_PER_PAGE}
              onPageChange={setCurrentPage}
              className="mt-6"
              itemLabel="repair job"
              itemsLabel="repair jobs"
            />
          </>
        )}

      </div>

      {/* ========================================================================= */}
      {/* 1. ASSIGN TECHNICIAN MODAL                                                */}
      {/* ========================================================================= */}
      <Dialog open={isAssignModalOpen} onOpenChange={setIsAssignModalOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] sm:w-full max-w-md rounded-3xl p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)] space-y-4 max-h-[90dvh] overflow-y-auto">
          <DialogHeader className="pr-8">
            <div className="w-10 h-10 rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] flex items-center justify-center mb-1 border border-[var(--brand)]/30">
              <UserCheck className="h-5 w-5 shrink-0" />
            </div>
            <DialogTitle className="text-xl font-bold text-[var(--ink)]">Assign Specialist</DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Assign diagnostic job <b>#{selectedRepair?.repairNumber}</b> to an active lab specialist.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Select Technician *</Label>
              <Select value={assignTechId} onValueChange={setAssignTechId}>
                <SelectTrigger className="rounded-xl h-11 border-[var(--line)] text-xs font-bold">
                  <SelectValue placeholder="Select technician..." />
                </SelectTrigger>
                <SelectContent className="rounded-2xl max-h-56">
                  {technicians.map((t) => (
                    <SelectItem key={t.id} value={t.id} className="text-xs font-bold py-2.5">
                      {t.name} ({t.role.replace(/_/g, ' ')})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Priority Level</Label>
              <Select value={assignPriority} onValueChange={setAssignPriority}>
                <SelectTrigger className="rounded-xl h-11 border-[var(--line)] text-xs font-bold">
                  <SelectValue placeholder="Select priority" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="NORMAL" className="font-bold text-xs">Normal Priority</SelectItem>
                  <SelectItem value="HIGH" className="font-bold text-xs text-[var(--warn)]">High Priority</SelectItem>
                  <SelectItem value="URGENT" className="font-bold text-xs text-[var(--bad)]">Urgent Priority</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter className="pt-2 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsAssignModalOpen(false)}
              className="rounded-xl text-xs font-bold text-[var(--ink-2)]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={assigning}
              onClick={handleConfirmAssign}
              className="rounded-xl h-10 px-5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md shadow-indigo-600/20"
            >
              {assigning ? <Loader2 className="h-4 w-4 animate-spin mr-1.5 shrink-0" /> : <UserCheck className="h-4 w-4 mr-1.5 shrink-0" />}
              Confirm Assignment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* 2. REPAIR TRANSFER MODAL                                                  */}
      {/* ========================================================================= */}
      <Dialog open={isTransferModalOpen} onOpenChange={setIsTransferModalOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] sm:w-full max-w-md rounded-3xl p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)] space-y-4 max-h-[90dvh] overflow-y-auto">
          <DialogHeader className="pr-8">
            <div className="w-10 h-10 rounded-2xl bg-[var(--warn-soft)] text-[var(--warn)] flex items-center justify-center mb-1 border border-[var(--warn)]/30">
              <ArrowRightLeft className="h-5 w-5 shrink-0" />
            </div>
            <DialogTitle className="text-xl font-bold text-[var(--ink)]">Transfer Repair Case</DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Transfer Job <b>#{selectedRepair?.repairNumber}</b> from {selectedRepair?.technician?.name || 'Unassigned'} to another specialist.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Target Specialist *</Label>
              <Select value={transferTechId} onValueChange={setTransferTechId}>
                <SelectTrigger className="rounded-xl h-11 border-[var(--line)] text-xs font-bold">
                  <SelectValue placeholder="Select target technician..." />
                </SelectTrigger>
                <SelectContent className="rounded-2xl max-h-56">
                  {technicians.filter(t => t.id !== selectedRepair?.technicianId).map((t) => (
                    <SelectItem key={t.id} value={t.id} className="text-xs font-bold py-2.5">
                      {t.name} ({t.role.replace(/_/g, ' ')})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Priority Level</Label>
              <Select value={transferPriority} onValueChange={setTransferPriority}>
                <SelectTrigger className="rounded-xl h-11 border-[var(--line)] text-xs font-bold">
                  <SelectValue placeholder="Select priority" />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  <SelectItem value="NORMAL" className="font-bold text-xs">Normal Priority</SelectItem>
                  <SelectItem value="HIGH" className="font-bold text-xs text-[var(--warn)]">High Priority</SelectItem>
                  <SelectItem value="URGENT" className="font-bold text-xs text-[var(--bad)]">Urgent Priority</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Transfer Reason / Special Instructions *</Label>
              <Textarea
                placeholder="e.g. Workload rebalance, specialized micro-soldering required..."
                value={transferReason}
                onChange={e => setTransferReason(e.target.value)}
                className="rounded-xl border-[var(--line)] min-h-[90px] text-xs font-medium"
              />
            </div>
          </div>

          <DialogFooter className="pt-2 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsTransferModalOpen(false)}
              className="rounded-xl text-xs font-bold text-[var(--ink-2)]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={transferring || !transferTechId || !transferReason.trim()}
              onClick={handleConfirmTransfer}
              className="rounded-xl h-10 px-5 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-md shadow-amber-600/20"
            >
              {transferring ? <Loader2 className="h-4 w-4 animate-spin mr-1.5 shrink-0" /> : <ArrowRightLeft className="h-4 w-4 mr-1.5 shrink-0" />}
              Transfer Case
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* 3. ADD INTERNAL MANAGERIAL NOTE MODAL                                     */}
      {/* ========================================================================= */}
      <Dialog open={isNoteModalOpen} onOpenChange={setIsNoteModalOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] sm:w-full max-w-md rounded-3xl p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)] space-y-4 max-h-[90dvh] overflow-y-auto">
          <DialogHeader className="pr-8">
            <div className="w-10 h-10 rounded-2xl bg-[var(--info-soft)] text-[var(--info)] flex items-center justify-center mb-1 border border-[var(--info)]/30">
              <Send className="h-5 w-5 shrink-0" />
            </div>
            <DialogTitle className="text-xl font-bold text-[var(--ink)]">Add Manager Note / Instruction</DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Attach managerial instruction to Job <b>#{selectedRepair?.repairNumber}</b>. Assigned specialist will be notified.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <Textarea
              placeholder="e.g. Priority customer requested expedite, please verify thermal paste and stress test for 30 minutes..."
              value={noteContent}
              onChange={e => setNoteContent(e.target.value)}
              className="rounded-xl border-[var(--line)] min-h-[110px] text-xs font-medium"
            />
          </div>

          <DialogFooter className="pt-2 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsNoteModalOpen(false)}
              className="rounded-xl text-xs font-bold text-[var(--ink-2)]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={submittingNote || !noteContent.trim()}
              onClick={handleConfirmNote}
              className="rounded-xl h-10 px-5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md shadow-blue-600/20"
            >
              {submittingNote ? <Loader2 className="h-4 w-4 animate-spin mr-1.5 shrink-0" /> : <Send className="h-4 w-4 mr-1.5 shrink-0" />}
              Send Instruction
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================================= */}
      {/* 4. UPDATE REPAIR STATUS MODAL                                             */}
      {/* ========================================================================= */}
      <Dialog open={isStatusModalOpen} onOpenChange={setIsStatusModalOpen}>
        <DialogContent className="w-[calc(100vw-1rem)] sm:w-full max-w-md rounded-3xl p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)] space-y-4 max-h-[90dvh] overflow-y-auto">
          <DialogHeader className="pr-8">
            <div className="w-10 h-10 rounded-2xl bg-[var(--ok-soft)] text-[var(--ok)] flex items-center justify-center mb-1 border border-[var(--ok)]/30">
              <Activity className="h-5 w-5 shrink-0" />
            </div>
            <DialogTitle className="text-xl font-bold text-[var(--ink)]">Update Operation Status</DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Update status for Job <b>#{selectedRepair?.repairNumber}</b>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Target Status *</Label>
              <Select value={newStatus} onValueChange={setNewStatus}>
                <SelectTrigger className="rounded-xl h-11 border-[var(--line)] text-xs font-bold">
                  <SelectValue placeholder="Select status..." />
                </SelectTrigger>
                <SelectContent className="rounded-2xl max-h-56">
                  {Object.entries(statusConfig).map(([key, info]) => (
                    <SelectItem key={key} value={key} className="text-xs font-bold py-2">
                      {info.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Status Update Note (Optional)</Label>
              <Textarea
                placeholder="e.g. Quality inspection passed, packaged and transferred to front counter..."
                value={statusNote}
                onChange={e => setStatusNote(e.target.value)}
                className="rounded-xl border-[var(--line)] min-h-[80px] text-xs font-medium"
              />
            </div>
          </div>

          <DialogFooter className="pt-2 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsStatusModalOpen(false)}
              className="rounded-xl text-xs font-bold text-[var(--ink-2)]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={updatingStatus}
              onClick={handleConfirmStatusUpdate}
              className="rounded-xl h-10 px-5 bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs shadow-md shadow-teal-600/20"
            >
              {updatingStatus ? <Loader2 className="h-4 w-4 animate-spin mr-1.5 shrink-0" /> : <Check className="h-4 w-4 mr-1.5 shrink-0" />}
              Save Status
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}