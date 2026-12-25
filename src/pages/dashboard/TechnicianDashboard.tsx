import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Smartphone,
  Clock,
  CircleCheck as CheckCircle2,
  MessageSquare,
  Wrench,
  Loader2,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  History,
  ArrowRightLeft,
  Bell,
  Check,
  X,
  Search,
  Flame,
  ShieldCheck,
  Zap,
  Package,
  Eye,
  Calendar,
  CalendarDays,
  CalendarRange,
  Activity,
  Cpu,
  AlertTriangle,
  RotateCcw,
  CheckCheck,
  Filter,
  Layers,
  Truck,
  UserCheck,
  LayoutDashboard,
  ClipboardList,
  CheckSquare,
  TrendingUp,
  AlertCircle,
  FileText,
  ArrowUpRight,
  User,
  Phone,
  Tag,
  List,
  Grid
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
import { useDashboardCache } from '@/store/dashboardCache';
import { useRealtimeSync } from '@/services/realtime';
import { syncRepairToSupabase as syncRepairToRtdb } from '@/lib/supabase';
import { formatTimeAgo, formatShortTimeAgo } from '@/lib/timeUtils';
import { getNepalCalendarInfo, toNepalDateString } from '@/lib/nepalDate';
import { toast } from 'sonner';
import { format, parseISO } from 'date-fns';
import { cn } from '@/lib/utils';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import UserOverviewCards from '@/components/dashboard/UserOverviewCards';
import { Pagination } from '@/components/common/Pagination';
import { REPAIRS_PER_PAGE, DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { detectDeviceCategory } from '@/pages/technician/types';
import { formatDeviceName, matchesDeviceSearchQuery } from '@/lib/device';
import {
  TechnicianOverviewSkeleton,
  TechnicianRepairsSkeleton,
  TechnicianTransfersSkeleton,
  TechnicianTableSkeleton
} from '@/pages/technician/TechnicianSkeletons';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { Tooltip } from '@/components/ui/tooltip';

export type MainWorkspaceSection = 'OVERVIEW' | 'REPAIRS' | 'COMPLETED' | 'TRANSFERS';

export type DatePreset = 'ALL' | 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM';

export type StatusFilterTab =
  | 'ACTIVE'
  | 'PENDING'
  | 'IN_PROCESS'
  | 'WAITING_FOR_PARTS'
  | 'TESTING'
  | 'PRIORITY'
  | 'REPAIRED';

/**
 * Strictly authorized technician status flow.
 * Note: Delivered, Ready for Pickup, and Re-Problem (Warranty) are reserved for Managers / Receptionists.
 */
export const TECHNICIAN_ALLOWED_STATUSES = [
  { value: 'PENDING', label: 'Pending', desc: 'Awaiting diagnosis or bench inspection' },
  { value: 'DIAGNOSING', label: 'Diagnosing', desc: 'Inspecting device & identifying faults' },
  { value: 'IN_PROCESS', label: 'In Progress', desc: 'Active hardware or board level repair' },
  { value: 'WAITING_FOR_PARTS', label: 'Waiting for Parts', desc: 'Awaiting replacement components' },
  { value: 'TESTING', label: 'Testing QA', desc: 'Post-repair functional & hardware testing' },
  { value: 'REPAIRED', label: 'Repaired', desc: 'Work complete; ready for handover to reception' },
  { value: 'REPROBLEM_FIXED', label: 'Warranty Fixed', desc: 'Warranty rework completed' },
  { value: 'CANNOT_REPAIR', label: 'Cannot Repair', desc: 'Unfixable or customer refused estimate' }
];

export const statusStyles: Record<string, { label: string; badge: string; bgSoft: string; border: string }> = {
  PENDING: { label: 'Pending', badge: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line-strong)]', bgSoft: 'bg-[var(--raised)]', border: 'border-[var(--line)]' },
  RECEIVED: { label: 'Received', badge: 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30', bgSoft: 'bg-[var(--warn-soft)]', border: 'border-[var(--warn)]/30' },
  DIAGNOSING: { label: 'Diagnosing', badge: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--info)]/30', bgSoft: 'bg-[var(--info-soft)]', border: 'border-[var(--info)]/30' },
  IN_PROCESS: { label: 'In Progress', badge: 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30', bgSoft: 'bg-[var(--brand-soft)]', border: 'border-[var(--brand)]/30' },
  WAITING_FOR_PARTS: { label: 'Waiting for Parts', badge: 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30', bgSoft: 'bg-[var(--brand-soft)]', border: 'border-[var(--brand)]/30' },
  TESTING: { label: 'Testing QA', badge: 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30', bgSoft: 'bg-[var(--warn-soft)]', border: 'border-[var(--warn)]/30' },
  REPAIRED: { label: 'Repaired', badge: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30', bgSoft: 'bg-[var(--ok-soft)]', border: 'border-[var(--ok)]/30' },
  READY_FOR_PICKUP: { label: 'Ready for Pickup', badge: 'bg-emerald-600 text-white border-transparent', bgSoft: 'bg-[var(--ok-soft)]', border: 'border-[var(--ok)]/30' },
  DELIVERED: { label: 'Delivered', badge: 'bg-[var(--line)] text-[var(--ink)] border-[var(--line-strong)]', bgSoft: 'bg-[var(--raised)]', border: 'border-[var(--line)]' },
  RE_PROBLEM: { label: 'Re-Problem (Warranty)', badge: 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 font-bold', bgSoft: 'bg-[var(--bad-soft)]', border: 'border-[var(--bad)]/30' },
  REPROBLEM: { label: 'Re-Problem (Warranty)', badge: 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30 font-bold', bgSoft: 'bg-[var(--bad-soft)]', border: 'border-[var(--bad)]/30' },
  REPROBLEM_FIXED: { label: 'Warranty Fixed', badge: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30', bgSoft: 'bg-[var(--ok-soft)]', border: 'border-[var(--ok)]/30' },
  CANNOT_REPAIR: { label: 'Cannot Repair', badge: 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30', bgSoft: 'bg-[var(--bad-soft)]', border: 'border-[var(--bad)]/30' }
};

export function getPriorityMeta(repair: any) {
  const p = String(repair?.priority || 'NORMAL').toUpperCase().trim();

  switch (p) {
    case 'URGENT':
      return {
        tier: 'URGENT' as const,
        label: 'Urgent',
        badgeClass: 'bg-[var(--bad-soft)] text-[var(--bad)] border border-[var(--line)] font-bold',
        cardBorder: 'border-[var(--bad)]',
        headerBg: 'bg-[var(--bad-soft)]',
        icon: Flame,
        iconColor: 'text-[var(--bad)]',
        tagColor: 'text-[var(--bad)]',
        indicatorText: 'Urgent'
      };
    case 'HIGH':
      return {
        tier: 'HIGH' as const,
        label: 'High',
        badgeClass: 'bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--line)] font-bold',
        cardBorder: 'border-[var(--warn)]',
        headerBg: 'bg-[var(--warn-soft)]',
        icon: Zap,
        iconColor: 'text-[var(--warn)]',
        tagColor: 'text-[var(--warn)]',
        indicatorText: 'High'
      };
    case 'MEDIUM':
      return {
        tier: 'MEDIUM' as const,
        label: 'Medium',
        badgeClass: 'bg-[var(--info-soft)] text-[var(--info)] border border-[var(--line)] font-semibold',
        cardBorder: 'border-[var(--line-strong)]',
        headerBg: 'bg-[var(--info-soft)]',
        icon: Clock,
        iconColor: 'text-[var(--info)]',
        tagColor: 'text-[var(--info)]',
        indicatorText: 'Medium'
      };
    default:
      return {
        tier: 'NORMAL' as const,
        label: 'Normal',
        badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)] font-medium',
        cardBorder: 'border-[var(--line)] hover:border-[var(--line-strong)]',
        headerBg: 'bg-transparent',
        icon: ShieldCheck,
        iconColor: 'text-[var(--ink-2)]',
        tagColor: 'text-[var(--ink-2)]',
        indicatorText: 'Normal'
      };
  }
}

export default function TechnicianDashboard() {
  const { isCollapsed } = useDashboardSidebar();
  const { token, user } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  // Calendar info in Nepal Timezone
  const nepalCalendar = useMemo(() => getNepalCalendarInfo(new Date()), []);

  // Determine initial workspace section from URL (e.g. /dashboard/repairs -> REPAIRS, /dashboard -> OVERVIEW)
  const isRepairsPath = location.pathname.endsWith('/repairs');
  const sectionParam = searchParams.get('section') as MainWorkspaceSection;
  const initialSection: MainWorkspaceSection = sectionParam || (isRepairsPath ? 'REPAIRS' : 'OVERVIEW');
  const [mainSection, setMainSection] = useState<MainWorkspaceSection>(initialSection);

  // Sync mainSection if URL pathname or params change externally
  useEffect(() => {
    if (isRepairsPath && mainSection !== 'REPAIRS') {
      setMainSection('REPAIRS');
    }
  }, [isRepairsPath]);

  // Date Filter State for active bench
  const initialPreset = (searchParams.get('datePreset') as DatePreset) ||
    (localStorage.getItem('mts_tech_date_preset') as DatePreset) ||
    'ALL';
  const initialStart = searchParams.get('startDate') || localStorage.getItem('mts_tech_start_date') || '';
  const initialEnd = searchParams.get('endDate') || localStorage.getItem('mts_tech_end_date') || '';
  const initialTab = (searchParams.get('tab') as StatusFilterTab) || 'ACTIVE';

  const [datePreset, setDatePreset] = useState<DatePreset>(initialPreset);
  const [customStartDate, setCustomStartDate] = useState<string>(initialStart);
  const [customEndDate, setCustomEndDate] = useState<string>(initialEnd);
  const [isCustomExpanded, setIsCustomExpanded] = useState(initialPreset === 'CUSTOM');

  // Status Tabs & Search for active bench
  const [activeTab, setActiveTab] = useState<StatusFilterTab>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [onlyOverdueFilter, setOnlyOverdueFilter] = useState<boolean>(false);
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'dueDate' | 'priority' | 'recentlyUpdated'>('newest');
  const [viewMode, setViewMode] = useState<'CARDS' | 'TABLE'>('CARDS');

  // Debounce search input to avoid re-rendering stalls
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 200);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Authoritative 40-record page state
  const [currentPage, setCurrentPage] = useState(1);

  // Reset pagination to page 1 whenever any filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, datePreset, customStartDate, customEndDate, debouncedSearch, priorityFilter, onlyOverdueFilter, sortBy]);

  // Core Data
  const [repairs, setRepairs] = useState<any[]>([]);
  const [serverStats, setServerStats] = useState<any>(null);
  const [technicians, setTechnicians] = useState<any[]>([]);
  const [transferRequests, setTransferRequests] = useState<{ incoming: any[]; outgoing: any[]; pendingIncomingCount: number }>({
    incoming: [],
    outgoing: [],
    pendingIncomingCount: 0
  });
  const [notifications, setNotifications] = useState<any[]>([]);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [loading, setLoading] = useState(true);

  // Attendance Integration State
  const [attendanceOverview, setAttendanceOverview] = useState<{
    todayRecord: any | null;
    stats: any | null;
    serverTime: any | null;
    loading: boolean;
  }>({
    todayRecord: null,
    stats: null,
    serverTime: null,
    loading: true
  });

  // Dedicated "My Completed Work" State
  const [completedWorkList, setCompletedWorkList] = useState<any[]>([]);
  const [completedWorkTotal, setCompletedWorkTotal] = useState<number>(0);
  const [completedWorkLoading, setCompletedWorkLoading] = useState<boolean>(false);
  const [completedPreset, setCompletedPreset] = useState<DatePreset>('THIS_MONTH');
  const [completedCustomStart, setCompletedCustomStart] = useState<string>('');
  const [completedCustomEnd, setCompletedCustomEnd] = useState<string>('');
  const [completedSearch, setCompletedSearch] = useState<string>('');
  const [completedPage, setCompletedPage] = useState<number>(1);
  const [completedTotalPages, setCompletedTotalPages] = useState<number>(1);
  const [incomingTransfersPage, setIncomingTransfersPage] = useState(1);
  const [outgoingTransfersPage, setOutgoingTransfersPage] = useState(1);
  const [notificationsPage, setNotificationsPage] = useState(1);
  const fetchSeqRef = useRef(0);
  const completedSeqRef = useRef(0);

  // Time Ticker for relative timestamps
  const [tickerTime, setTickerTime] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setTickerTime(Date.now());
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  // Expanded Problem Descriptions State
  const [expandedDescriptions, setExpandedDescriptions] = useState<Record<string, boolean>>({});
  const toggleDescription = (repairId: string) => {
    setExpandedDescriptions(prev => ({ ...prev, [repairId]: !prev[repairId] }));
  };

  // Modals
  const [selectedRepair, setSelectedRepair] = useState<any>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [isNotesModalOpen, setIsNotesModalOpen] = useState(false);
  const [isNotificationCenterOpen, setIsNotificationCenterOpen] = useState(false);

  // Submitting States
  const [submittingUpdate, setSubmittingUpdate] = useState(false);
  const [submittingTransfer, setSubmittingTransfer] = useState(false);
  const [submittingNote, setSubmittingNote] = useState(false);
  const [respondingTransferId, setRespondingTransferId] = useState<string | null>(null);

  // Update Status Form
  const [updateForm, setUpdateForm] = useState({
    status: '',
    note: '',
    partsUsed: '',
    expectedCompletionDate: ''
  });

  // Transfer Form
  const [transferForm, setTransferForm] = useState({
    targetTechnicianId: '',
    reason: ''
  });

  // Notes
  const [repairNotes, setRepairNotes] = useState<any[]>([]);
  const [newNoteContent, setNewNoteContent] = useState('');
  const [loadingNotes, setLoadingNotes] = useState(false);

  // ============================================================================
  // DATA FETCHING: Active Bench, Attendance, Completed Work, Stats
  // ============================================================================

  const fetchDashboardData = useCallback(async (isBackground = false) => {
    const reqSeq = ++fetchSeqRef.current;
    if (!isBackground) setLoading(true);
    try {
      const params: Record<string, string> = {
        preset: datePreset,
        assignedToMeOnly: 'true',
        technicianId: user?.id || ''
      };

      if (datePreset === 'CUSTOM') {
        if (customStartDate) params.startDate = customStartDate;
        if (customEndDate) params.endDate = customEndDate;
      }

      if (activeTab === 'REPAIRED') {
        params.status = 'REPAIRED,READY_FOR_PICKUP,DELIVERED,REPROBLEM_FIXED';
        params.includeCompleted = 'true';
      } else {
        params.scope = 'active';
      }

      const [repairsData, staffData, transfersData, notifsData, statsData] = await Promise.allSettled([
        api.get('/repairs', { params }),
        api.get('/staff'),
        api.get('/repair-transfers/my-requests'),
        api.get('/notifications'),
        api.get('/repairs/stats', {
          params: {
            preset: datePreset,
            startDate: customStartDate || undefined,
            endDate: customEndDate || undefined,
            technicianId: user?.id
          }
        })
      ]);

      if (reqSeq !== fetchSeqRef.current) return;

      let isolatedRepairs: any[] = [];
      if (repairsData.status === 'fulfilled') {
        const rawList = Array.isArray(repairsData.value) ? repairsData.value : [];
        isolatedRepairs = user?.id
          ? rawList.filter((r: any) => r.technicianId === user.id || r.technician?.id === user.id)
          : rawList;
        setRepairs(isolatedRepairs);
      }

      let parsedStats: any = null;
      if (statsData.status === 'fulfilled' && statsData.value) {
        parsedStats = statsData.value;
        setServerStats(parsedStats);
      }

      if (staffData.status === 'fulfilled') {
        const techStaff = (Array.isArray(staffData.value) ? staffData.value : []).filter(
          (s: any) => ['TECHNICIAN', 'LEAD_TECHNICIAN'].includes(s.role) && s.id !== user?.id && s.isActive !== false
        );
        setTechnicians(techStaff);
      }

      let transfersPayload: any = null;
      if (transfersData.status === 'fulfilled' && transfersData.value) {
        transfersPayload = {
          incoming: transfersData.value.incoming || [],
          outgoing: transfersData.value.outgoing || [],
          pendingIncomingCount: transfersData.value.pendingIncomingCount || 0
        };
        setTransferRequests(transfersPayload);
      }

      let notifsList: any[] = [];
      if (notifsData.status === 'fulfilled' && notifsData.value) {
        notifsList = Array.isArray(notifsData.value) ? notifsData.value : (notifsData.value.notifications || []);
        setNotifications(notifsList);
        setUnreadNotificationCount(typeof notifsData.value.unreadCount === 'number' ? notifsData.value.unreadCount : notifsList.filter((n: any) => !n.isRead).length);
      }

      // Save to client-side SWR cache
      if (datePreset === 'ALL' && activeTab === 'ACTIVE') {
        useDashboardCache.getState().setTechnician({
          repairs: isolatedRepairs,
          stats: parsedStats,
          transfers: transfersPayload,
          notifications: notifsList,
        }, user?.id);
      }
    } catch (err: any) {
      if (reqSeq !== fetchSeqRef.current) return;
      console.error("[TECHNICIAN DASHBOARD FETCH ERROR]", err);
    } finally {
      if (reqSeq === fetchSeqRef.current && !isBackground) setLoading(false);
    }
  }, [datePreset, customStartDate, customEndDate, activeTab, user?.id]);

  // Fetch Attendance Integration
  const fetchMyAttendance = useCallback(async () => {
    try {
      setAttendanceOverview(prev => ({ ...prev, loading: true }));
      const [res, timeRes] = await Promise.allSettled([
        api.get('/attendance/my'),
        api.get('/attendance/server-time')
      ]);

      let attData = null;
      let serverTime = null;

      if (res.status === 'fulfilled' && res.value) {
        attData = res.value;
      }
      if (timeRes.status === 'fulfilled' && timeRes.value) {
        serverTime = timeRes.value;
      }

      setAttendanceOverview({
        todayRecord: attData?.todayRecord || null,
        stats: attData?.stats || null,
        serverTime: serverTime || null,
        loading: false
      });
    } catch (err) {
      console.warn('[FETCH MY ATTENDANCE ERROR]', err);
      setAttendanceOverview(prev => ({ ...prev, loading: false }));
    }
  }, []);

  // Fetch Authoritative Completed Work
  const fetchCompletedWork = useCallback(async () => {
    const reqSeq = ++completedSeqRef.current;
    try {
      setCompletedWorkLoading(true);
      const params: any = {
        preset: completedPreset,
        page: completedPage,
        limit: 15,
      };

      if (completedPreset === 'CUSTOM') {
        if (completedCustomStart) params.startDate = completedCustomStart;
        if (completedCustomEnd) params.endDate = completedCustomEnd;
      }

      if (completedSearch.trim()) {
        params.search = completedSearch.trim();
      }

      const res: any = await api.get('/repairs/technician/completed-work', { params });
      if (reqSeq !== completedSeqRef.current) return;
      if (res && res.success) {
        setCompletedWorkList(res.items || []);
        setCompletedWorkTotal(res.total || 0);
        setCompletedTotalPages(res.totalPages || 1);
      }
    } catch (err) {
      if (reqSeq !== completedSeqRef.current) return;
      console.warn('[FETCH COMPLETED WORK WARN]', err);
    } finally {
      if (reqSeq === completedSeqRef.current) {
        setCompletedWorkLoading(false);
      }
    }
  }, [completedPreset, completedCustomStart, completedCustomEnd, completedSearch, completedPage]);

  // Initial Prehydration from Cache & Mount
  useEffect(() => {
    const cached = useDashboardCache.getState().technician;
    const isCachedValid = cached.userId === user?.id && cached.repairs && cached.repairs.length > 0;
    if (isCachedValid && datePreset === 'ALL' && activeTab === 'ACTIVE') {
      setRepairs(cached.repairs);
      if (cached.stats) setServerStats(cached.stats);
      if (cached.transfers) setTransferRequests(cached.transfers);
      if (cached.notifications) setNotifications(cached.notifications);
      setLoading(false);
      // Quiet background revalidation
      if (useDashboardCache.getState().isStale('technician', user?.id, 60 * 1000)) {
        fetchDashboardData(true);
      }
    } else {
      fetchDashboardData(false);
    }

    fetchMyAttendance();
    fetchCompletedWork();
  }, [fetchDashboardData, fetchMyAttendance, fetchCompletedWork, token, user?.id]);

  // Refetch completed work when its tab or filters change
  useEffect(() => {
    if (mainSection === 'COMPLETED' || mainSection === 'OVERVIEW') {
      fetchCompletedWork();
    }
  }, [mainSection, completedPreset, completedCustomStart, completedCustomEnd, completedSearch, completedPage, fetchCompletedWork]);

  // ============================================================================
  // REAL-TIME SYNCHRONIZATION
  // ============================================================================

  useRealtimeSync(
    ['repair', 'technicianNote', 'repairLog', 'notification', 'repairTransfer', 'attendance', 'user', 'sync'],
    (event) => {
      const eventTechId = event?.data?.technicianId || event?.data?.metadata?.technicianId;
      const eventUserId = event?.data?.userId;
      const isDirectlyForMe = (eventTechId && eventTechId === user?.id) || (eventUserId && eventUserId === user?.id);

      // Priority Toast Notification for assigned technician
      if (isDirectlyForMe) {
        const eventPriority = String(event?.data?.priority || event?.data?.metadata?.priority || '').toUpperCase();
        const jobNum = event?.data?.repairNumber || event?.data?.metadata?.repairNumber || 'Ticket';
        const deviceName = formatDeviceName(event?.data?.deviceBrand, event?.data?.deviceModel).fullName || 'Device';

        if (event?.data?.type === 'REPAIR_URGENT' || eventPriority === 'URGENT') {
          toast.error(`🚨 Urgent Priority Assigned: #${jobNum} (${deviceName})`, {
            description: 'Immediate action required for this job.',
            duration: 9000,
            action: {
              label: "View Job",
              onClick: () => {
                const targetId = event?.data?.repairId || event?.data?.id;
                if (targetId) navigate(`/dashboard/repairs/${targetId}`);
                else fetchDashboardData();
              }
            }
          });
        } else if (eventPriority === 'HIGH' || eventPriority === 'MEDIUM') {
          toast.warning(`⚠️ ${eventPriority} Priority Assigned: #${jobNum} (${deviceName})`, {
            duration: 7000,
            action: {
              label: "View Job",
              onClick: () => {
                const targetId = event?.data?.repairId || event?.data?.id;
                if (targetId) navigate(`/dashboard/repairs/${targetId}`);
                else fetchDashboardData();
              }
            }
          });
        }
      }

      // Refresh relevant datasets
      fetchDashboardData(true);
      if (event.entity === 'attendance') fetchMyAttendance();
      if (['repair', 'repairLog'].includes(event.entity)) fetchCompletedWork();

      if (selectedRepair && isNotesModalOpen && event.entity === 'technicianNote') {
        fetchNotesForRepair(selectedRepair.id);
      }
    }
  );

  const fetchNotesForRepair = async (repairId: string) => {
    setLoadingNotes(true);
    try {
      const notes = await api.get(`/repairs/${repairId}/notes`);
      setRepairNotes(Array.isArray(notes) ? notes : []);
    } catch (err) {
      console.error("[FETCH NOTES ERROR]", err);
    } finally {
      setLoadingNotes(false);
    }
  };

  // ============================================================================
  // STATS & FILTERING COMPUTATION
  // ============================================================================

  const urgentRepairs = useMemo(() => {
    return repairs.filter(r => {
      const meta = getPriorityMeta(r);
      return meta.tier === 'URGENT' && !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(r.status);
    });
  }, [repairs]);

  const highRepairs = useMemo(() => {
    return repairs.filter(r => {
      const meta = getPriorityMeta(r);
      return meta.tier === 'HIGH' && !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(r.status);
    });
  }, [repairs]);

  const mediumRepairs = useMemo(() => {
    return repairs.filter(r => {
      const meta = getPriorityMeta(r);
      return meta.tier === 'MEDIUM' && !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(r.status);
    });
  }, [repairs]);

  // Overdue repairs detection (expectedCompletionDate < now and not completed)
  const overdueRepairs = useMemo(() => {
    const now = Date.now();
    return repairs.filter(r => {
      if (['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(r.status)) return false;
      if (!r.expectedCompletionDate) return false;
      const due = new Date(r.expectedCompletionDate).getTime();
      return !isNaN(due) && due < now;
    });
  }, [repairs]);

  // Comprehensive active stats calculated from real database records
  const stats = useMemo(() => {
    const active = repairs.filter(r => !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(r.status));
    const pending = repairs.filter(r => r.status === 'PENDING');
    const inProgress = repairs.filter(r => r.status === 'IN_PROCESS' || r.status === 'DIAGNOSING');
    const waitingParts = repairs.filter(r => r.status === 'WAITING_FOR_PARTS');
    const testing = repairs.filter(r => r.status === 'TESTING');
    const repaired = repairs.filter(r => ['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'REPROBLEM_FIXED'].includes(r.status));

    const priorityTotal = urgentRepairs.length + highRepairs.length + mediumRepairs.length;

    return {
      activeCount: active.length,
      assignedTotal: active.length + repaired.length,
      pendingCount: pending.length,
      inProgressCount: inProgress.length,
      waitingPartsCount: waitingParts.length,
      testingCount: testing.length,
      repairedCount: repaired.length,
      urgentCount: urgentRepairs.length,
      highCount: highRepairs.length,
      mediumCount: mediumRepairs.length,
      priorityTotal,
      overdueCount: overdueRepairs.length,
      pendingTransfersCount: transferRequests.pendingIncomingCount
    };
  }, [repairs, urgentRepairs, highRepairs, mediumRepairs, overdueRepairs, transferRequests]);

  // Filtered repairs list for the Repairs section
  const filteredRepairs = useMemo(() => {
    let list = user?.id
      ? repairs.filter(r => (r.technicianId === user.id || r.technician?.id === user.id) && r.status !== 'CANCELLED')
      : repairs.filter(r => r.status !== 'CANCELLED');

    // Status / Priority Tab Filter
    if (activeTab === 'ACTIVE') {
      list = list.filter(r => !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(r.status));
    } else if (activeTab === 'PENDING') {
      list = list.filter(r => r.status === 'PENDING');
    } else if (activeTab === 'IN_PROCESS') {
      list = list.filter(r => r.status === 'IN_PROCESS' || r.status === 'DIAGNOSING');
    } else if (activeTab === 'WAITING_FOR_PARTS') {
      list = list.filter(r => r.status === 'WAITING_FOR_PARTS');
    } else if (activeTab === 'TESTING') {
      list = list.filter(r => r.status === 'TESTING');
    } else if (activeTab === 'PRIORITY') {
      list = list.filter(r => ['URGENT', 'HIGH', 'MEDIUM'].includes(getPriorityMeta(r).tier) && r.status !== 'CANCELLED');
    } else if (activeTab === 'REPAIRED') {
      list = list.filter(r => ['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'REPROBLEM_FIXED'].includes(r.status));
    }

    // Priority Dropdown Filter
    if (priorityFilter !== 'ALL') {
      list = list.filter(r => getPriorityMeta(r).tier === priorityFilter);
    }

    // Only Overdue Filter
    if (onlyOverdueFilter) {
      const now = Date.now();
      list = list.filter(r => {
        if (!r.expectedCompletionDate) return false;
        const due = new Date(r.expectedCompletionDate).getTime();
        return !isNaN(due) && due < now && !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(r.status);
      });
    }

    // Debounced Search filter
    if (debouncedSearch.trim()) {
      const q = debouncedSearch.toLowerCase().trim();
      list = list.filter(r =>
        (r.repairNumber && r.repairNumber.toLowerCase().includes(q)) ||
        (r.customerName && r.customerName.toLowerCase().includes(q)) ||
        (r.customerPhone && r.customerPhone.toLowerCase().includes(q)) ||
        matchesDeviceSearchQuery(r.deviceBrand, r.deviceModel, debouncedSearch) ||
        (r.imeiNumber && r.imeiNumber.toLowerCase().includes(q)) ||
        (r.problemDescription && r.problemDescription.toLowerCase().includes(q)) ||
        (r.status && r.status.toLowerCase().includes(q))
      );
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
  }, [repairs, activeTab, priorityFilter, onlyOverdueFilter, debouncedSearch, sortBy, user?.id]);

  // Global 40-record page bounds calculation
  const totalFilteredCount = filteredRepairs.length;
  const totalPages = Math.max(1, Math.ceil(totalFilteredCount / REPAIRS_PER_PAGE));
  const safeCurrentPage = clampPage(currentPage, totalFilteredCount, REPAIRS_PER_PAGE);

  useEffect(() => {
    setCurrentPage((prev) => clampPage(prev, totalFilteredCount, REPAIRS_PER_PAGE));
  }, [totalFilteredCount]);

  useEffect(() => {
    setCompletedPage((prev) => clampPage(prev, completedWorkTotal, 15));
  }, [completedWorkTotal]);

  useEffect(() => {
    setIncomingTransfersPage((prev) => clampPage(prev, transferRequests.incoming.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [transferRequests.incoming.length]);

  useEffect(() => {
    setOutgoingTransfersPage((prev) => clampPage(prev, transferRequests.outgoing.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [transferRequests.outgoing.length]);

  useEffect(() => {
    setNotificationsPage((prev) => clampPage(prev, notifications.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [notifications.length]);

  const { data: paginatedIncomingTransfers } = useMemo(
    () => paginateArray(transferRequests.incoming, incomingTransfersPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [transferRequests.incoming, incomingTransfersPage]
  );

  const { data: paginatedOutgoingTransfers } = useMemo(
    () => paginateArray(transferRequests.outgoing, outgoingTransfersPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [transferRequests.outgoing, outgoingTransfersPage]
  );

  const { data: paginatedNotifications } = useMemo(
    () => paginateArray(notifications, notificationsPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [notifications, notificationsPage]
  );

  const paginatedRepairs = useMemo(() => {
    const start = (safeCurrentPage - 1) * REPAIRS_PER_PAGE;
    return filteredRepairs.slice(start, start + REPAIRS_PER_PAGE);
  }, [filteredRepairs, safeCurrentPage]);

  // Priority repairs for Overview section
  const priorityOverviewList = useMemo(() => {
    return repairs.filter(r => {
      const tier = getPriorityMeta(r).tier;
      return (tier === 'URGENT' || tier === 'HIGH') && !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(r.status);
    }).slice(0, 6);
  }, [repairs]);

  // Reset all filters in Repairs view
  const handleResetFilters = () => {
    setActiveTab('ACTIVE');
    setDatePreset('ALL');
    setCustomStartDate('');
    setCustomEndDate('');
    setIsCustomExpanded(false);
    setSearchQuery('');
    setPriorityFilter('ALL');
    setOnlyOverdueFilter(false);
    setSortBy('newest');
    setCurrentPage(1);
    toast.info('Filters Reset', { description: 'Showing all active assigned repairs.' });
  };

  // ============================================================================
  // MODAL ACTIONS & SUBMISSIONS
  // ============================================================================

  const handleOpenUpdateModal = (repair: any) => {
    setSelectedRepair(repair);
    const defaultStatus = TECHNICIAN_ALLOWED_STATUSES.some(s => s.value === repair.status)
      ? repair.status
      : 'IN_PROCESS';

    setUpdateForm({
      status: defaultStatus,
      note: '',
      partsUsed: repair.partsUsed || '',
      expectedCompletionDate: repair.expectedCompletionDate ? new Date(repair.expectedCompletionDate).toISOString().split('T')[0] : ''
    });
    setIsUpdateModalOpen(true);
  };

  const handleOpenTransferModal = (repair: any) => {
    setSelectedRepair(repair);
    setTransferForm({
      targetTechnicianId: '',
      reason: ''
    });
    setIsTransferModalOpen(true);
  };

  const handleOpenNotesModal = (repair: any) => {
    setSelectedRepair(repair);
    setNewNoteContent('');
    setIsNotesModalOpen(true);
    fetchNotesForRepair(repair.id);
  };

  const submitStatusUpdate = async () => {
    if (!selectedRepair || submittingUpdate) return;
    setSubmittingUpdate(true);
    try {
      const updated = await api.patch(`/repairs/${selectedRepair.id}/technician-update`, updateForm);
      await syncRepairToRtdb(updated);

      if (updateForm.status === 'REPAIRED') {
        toast.success(`Job #${selectedRepair.repairNumber} Repaired`, {
          description: 'Moved to Completed handover for Reception / Management.'
        });
      } else {
        toast.success(`Job #${selectedRepair.repairNumber} Progress Saved`, {
          description: `Status updated to ${statusStyles[updateForm.status]?.label || updateForm.status}.`
        });
      }

      setIsUpdateModalOpen(false);
      setSelectedRepair(null);
      await fetchDashboardData();
      await fetchCompletedWork();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || "Failed to update repair status");
    } finally {
      setSubmittingUpdate(false);
    }
  };

  const submitTransferRequest = async () => {
    if (!selectedRepair || submittingTransfer) return;
    if (!transferForm.targetTechnicianId) {
      toast.error("Please select a target technician.");
      return;
    }
    if (!transferForm.reason || transferForm.reason.trim().length < 3) {
      toast.error("Please provide a clear reason for the transfer.");
      return;
    }

    setSubmittingTransfer(true);
    try {
      await api.post(`/repairs/${selectedRepair.id}/transfer-request`, {
        targetTechnicianId: transferForm.targetTechnicianId,
        reason: transferForm.reason.trim()
      });
      toast.success("Transfer request dispatched successfully.");
      setIsTransferModalOpen(false);
      fetchDashboardData();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || "Failed to submit transfer request.");
    } finally {
      setSubmittingTransfer(false);
    }
  };

  const submitNote = async () => {
    if (!selectedRepair || !newNoteContent.trim() || submittingNote) return;
    setSubmittingNote(true);
    try {
      await api.post(`/repairs/${selectedRepair.id}/notes`, {
        note: newNoteContent.trim(),
        isInternal: true
      });
      setNewNoteContent('');
      toast.success("Note logged to repair record.");
      fetchNotesForRepair(selectedRepair.id);
      fetchDashboardData();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || "Failed to add communication note.");
    } finally {
      setSubmittingNote(false);
    }
  };

  const handleRespondTransfer = async (transferId: string, action: 'ACCEPT' | 'REJECT') => {
    setRespondingTransferId(transferId);
    try {
      await api.post(`/repair-transfers/${transferId}/respond`, { action });
      toast.success(action === 'ACCEPT' ? "Transfer accepted into your queue." : "Transfer request declined.");
      fetchDashboardData();
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || "Failed to respond to transfer request.");
    } finally {
      setRespondingTransferId(null);
    }
  };

  const handleMarkNotificationRead = async (notifId: string) => {
    try {
      await api.post(`/notifications/${notifId}/read`, {});
      setNotifications(prev => prev.map(n => n.id === notifId ? { ...n, isRead: true } : n));
      setUnreadNotificationCount(prev => Math.max(0, prev - 1));
    } catch {
      // silent
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      await api.post('/notifications/mark-all-read', {});
      setNotifications(prev => prev.map(n => ({ ...n, isRead: true })));
      setUnreadNotificationCount(0);
      toast.success("All notifications marked as read");
    } catch {
      // silent
    }
  };

  if (loading && repairs.length === 0) {
    if (mainSection === 'REPAIRS') return <TechnicianRepairsSkeleton viewMode={viewMode} />;
    if (mainSection === 'TRANSFERS') return <TechnicianTransfersSkeleton />;
    return <TechnicianOverviewSkeleton />;
  }

  return (
    <div className="space-y-6 pb-24 max-w-7xl mx-auto px-2 sm:px-4">

      {/* 1. Header with Technician Branding, Nepal Clock, and Actions */}
      <div className="mts-surface-card flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-[var(--surface)] p-5 sm:p-7 md:p-8 rounded-[28px] sm:rounded-3xl border border-[var(--line)] shadow-sm transition-colors">
        <div className="space-y-1.5 max-w-2xl min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-black text-[var(--ink)] tracking-tight flex items-center gap-2.5">
              <Wrench className="h-7 w-7 text-[var(--accent-primary)] shrink-0" />
              <span>Technician Workspace</span>
            </h1>
            <Badge variant="outline" className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 font-bold text-[11px] px-2.5 py-0.5 rounded-full flex items-center gap-1.5 shrink-0">
              <span className="w-2 h-2 rounded-full bg-[var(--ok)] animate-pulse" />
              Bench Active
            </Badge>
          </div>
          <p className="text-[var(--ink-2)] text-xs sm:text-sm font-medium leading-relaxed break-words">
            Welcome back, <span className="font-bold text-[var(--ink)]">{user?.name}</span>. Diagnostic bench, repair queue, and performance analytics.
          </p>
          <div className="flex items-center gap-2 text-[11px] text-[var(--ink-2)] pt-0.5">
            <Calendar className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
            <span className="font-semibold text-[var(--ink-2)]">Nepal Standard Time (NPT, UTC+5:45):</span>
            <span className="font-bold text-[var(--accent-primary)]">{nepalCalendar.formattedTodayNpt}</span>
          </div>
        </div>

        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5 w-full lg:w-auto justify-start sm:justify-end shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => setIsNotificationCenterOpen(true)}
            className="mts-btn-secondary flex-1 sm:flex-initial rounded-2xl border-[var(--line)] h-10 sm:h-11 px-3.5 sm:px-4 relative flex items-center justify-center gap-2 bg-[var(--surface)] hover:bg-[var(--raised)] text-[var(--ink)] shadow-xs cursor-pointer"
          >
            <Bell className="h-4 w-4 text-[var(--ink-2)]" />
            <span className="font-bold text-xs text-[var(--ink)]">Alerts</span>
            {unreadNotificationCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 bg-rose-500 text-white rounded-full flex items-center justify-center text-[10px] font-black shadow-xs">
                {unreadNotificationCount}
              </span>
            )}
          </Button>

          <DashboardRefreshButton
            onRefresh={() => {
              fetchDashboardData();
              fetchMyAttendance();
              fetchCompletedWork();
            }}
            showLiveBadge={false}
            showLastUpdated={false}
            size="sm"
            label="Refresh"
            variant="outline"
            className="mts-btn-secondary h-10 sm:h-11 rounded-2xl border-[var(--line)] font-bold text-xs shrink-0 text-[var(--ink)] bg-[var(--surface)] hover:bg-[var(--raised)]"
          />
        </div>
      </div>

      {/* 2. Top-Level Workspace Section Switcher */}
      <div className="mts-surface-secondary flex items-center gap-2 p-1.5 bg-[var(--line)] rounded-2xl border border-[var(--line)] overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setMainSection('OVERVIEW')}
          className={cn(
            "flex-1 min-w-[120px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer",
            mainSection === 'OVERVIEW'
              ? "mts-surface-card bg-[var(--surface)] text-[var(--accent-primary)] shadow-sm"
              : "text-[var(--ink-2)] hover:text-[var(--ink)]"
          )}
        >
          <LayoutDashboard className="h-4 w-4 shrink-0" />
          <span>Overview</span>
        </button>

        <button
          type="button"
          onClick={() => setMainSection('REPAIRS')}
          className={cn(
            "flex-1 min-w-[140px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer relative",
            mainSection === 'REPAIRS'
              ? "mts-surface-card bg-[var(--surface)] text-[var(--accent-primary)] shadow-sm"
              : "text-[var(--ink-2)] hover:text-[var(--ink)]"
          )}
        >
          <Wrench className="h-4 w-4 shrink-0" />
          <span>Repairs Bench</span>
          <span className={cn(
            "text-[10px] px-2 py-0.5 rounded-full font-mono font-bold",
            mainSection === 'REPAIRS' ? "bg-[var(--accent-subtle)] text-[var(--accent-primary)]" : "bg-[var(--line-strong)] text-[var(--ink-2)]"
          )}>
            {stats.activeCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMainSection('COMPLETED')}
          className={cn(
            "flex-1 min-w-[150px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer relative",
            mainSection === 'COMPLETED'
              ? "mts-surface-card bg-[var(--surface)] text-[var(--accent-primary)] shadow-sm"
              : "text-[var(--ink-2)] hover:text-[var(--ink)]"
          )}
        >
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>My Completed Work</span>
          <span className={cn(
            "text-[10px] px-2 py-0.5 rounded-full font-mono font-bold",
            mainSection === 'COMPLETED' ? "bg-[var(--ok-soft)] text-[var(--ok)]" : "bg-[var(--line-strong)] text-[var(--ink-2)]"
          )}>
            {serverStats?.userAssigned?.completedTotal ?? stats.repairedCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setMainSection('TRANSFERS')}
          className={cn(
            "flex-1 min-w-[130px] py-2.5 px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer relative",
            mainSection === 'TRANSFERS'
              ? "mts-surface-card bg-[var(--surface)] text-[var(--accent-primary)] shadow-sm"
              : "text-[var(--ink-2)] hover:text-[var(--ink)]"
          )}
        >
          <ArrowRightLeft className="h-4 w-4 shrink-0" />
          <span>Transfers</span>
          {transferRequests.pendingIncomingCount > 0 && (
            <span className="min-w-[18px] h-[18px] px-1 bg-[var(--warn)] text-[var(--ink)] rounded-full flex items-center justify-center text-[10px] font-black">
              {transferRequests.pendingIncomingCount}
            </span>
          )}
        </button>
      </div>

      {/* ========================================================================= */}
      {/* 3. SECTION: OVERVIEW                                                      */}
      {/* ========================================================================= */}
      {mainSection === 'OVERVIEW' && (
        <div className="space-y-6">

          {/* A. 9-Card Executive Dashboard Statistics */}
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4 min-w-0">
            {/* Total Assigned */}
            <div className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-sm bg-[var(--brand-soft)] border-[var(--brand)]/30">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-xs">
                  <Wrench className="h-4 w-4" />
                </div>
                <Badge variant="outline" className="text-[10px] font-bold bg-[var(--surface)] text-[var(--brand)] border-[var(--brand)]/30">
                  Total Assigned
                </Badge>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-black text-[var(--ink)] tabular-nums">
                  {serverStats?.userAssigned?.assignedTotal ?? stats.assignedTotal}
                </div>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--ink-2)]">Total Workorders</div>
              </div>
            </div>

            {/* In-Progress Bench */}
            <div className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-sm bg-[var(--info-soft)] border-[var(--info)]/30">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center shadow-xs">
                  <Cpu className="h-4 w-4" />
                </div>
                <Badge variant="outline" className="text-[10px] font-bold bg-[var(--surface)] text-[var(--info)] border-[var(--info)]/30">
                  Bench Active
                </Badge>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-black text-[var(--ink)] tabular-nums">
                  {stats.inProgressCount + stats.testingCount}
                </div>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--ink-2)]">In Progress / QA</div>
              </div>
            </div>

            {/* Pending Unstarted */}
            <div className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-sm bg-[var(--raised)] border-[var(--line)]">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-xl bg-[var(--ink-3)] text-white flex items-center justify-center shadow-xs">
                  <Clock className="h-4 w-4" />
                </div>
                <Badge variant="outline" className="text-[10px] font-bold bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)]">
                  Unstarted
                </Badge>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-black text-[var(--ink)] tabular-nums">
                  {stats.pendingCount}
                </div>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--ink-2)]">Pending Intake</div>
              </div>
            </div>

            {/* Priority Tasks */}
            <div className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-sm bg-[var(--bad-soft)] border-[var(--bad)]/30">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-xs">
                  <Flame className="h-4 w-4" />
                </div>
                <span className="text-[10px] font-extrabold text-[var(--bad)] bg-[var(--surface)] px-2 py-0.5 rounded-full border border-[var(--bad)]/30">
                  {stats.urgentCount} Urgent
                </span>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-black text-[var(--ink)] tabular-nums">
                  {stats.priorityTotal}
                </div>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--ink-2)]">Priority Queue</div>
              </div>
            </div>

            {/* Overdue Repairs */}
            <div className={cn(
              "mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-sm transition-all",
              stats.overdueCount > 0
                ? "bg-amber-500/15 border-[var(--warn)]/50 ring-2 ring-[var(--warn)]/30"
                : "bg-[var(--raised)] border-[var(--line)]"
            )}>
              <div className="flex items-center justify-between">
                <div className={cn(
                  "w-9 h-9 rounded-xl flex items-center justify-center shadow-xs text-white",
                  stats.overdueCount > 0 ? "bg-[var(--warn)]" : "bg-[var(--ink-3)]"
                )}>
                  <AlertTriangle className="h-4 w-4" />
                </div>
                <Badge variant="outline" className={cn(
                  "text-[10px] font-bold border",
                  stats.overdueCount > 0
                    ? "bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30 animate-pulse"
                    : "bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)]"
                )}>
                  Target Due
                </Badge>
              </div>
              <div>
                <div className={cn(
                  "text-2xl sm:text-3xl font-black tabular-nums",
                  stats.overdueCount > 0 ? "text-[var(--warn)]" : "text-[var(--ink)]"
                )}>
                  {stats.overdueCount}
                </div>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--ink-2)]">Overdue Bench</div>
              </div>
            </div>

            {/* Completed Today */}
            <div className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-sm bg-[var(--ok-soft)] border-[var(--ok)]/30">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                  <Calendar className="h-4 w-4" />
                </div>
                <Badge variant="outline" className="text-[10px] font-bold bg-[var(--surface)] text-[var(--ok)] border-[var(--ok)]/30">
                  Today (NPT)
                </Badge>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-black text-[var(--ink)] tabular-nums">
                  {serverStats?.userAssigned?.completedToday ?? 0}
                </div>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--ink-2)]">Repaired Today</div>
              </div>
            </div>

            {/* Completed This Week */}
            <div className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-sm bg-[var(--ok-soft)] border-[var(--ok)]/30">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shadow-xs">
                  <CalendarDays className="h-4 w-4" />
                </div>
                <Badge variant="outline" className="text-[10px] font-bold bg-[var(--surface)] text-[var(--ok)] border-[var(--ok)]/30">
                  This Week
                </Badge>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-black text-[var(--ink)] tabular-nums">
                  {serverStats?.userAssigned?.completedThisWeek ?? 0}
                </div>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--ink-2)]">Done This Week</div>
              </div>
            </div>

            {/* Completed This Month */}
            <div className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-sm bg-[var(--info-soft)] border-[var(--info)]/30">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-xl bg-cyan-600 text-white flex items-center justify-center shadow-xs">
                  <Layers className="h-4 w-4" />
                </div>
                <Badge variant="outline" className="text-[10px] font-bold bg-[var(--surface)] text-[var(--info)] border-[var(--info)]/30">
                  This Month
                </Badge>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-black text-[var(--ink)] tabular-nums">
                  {serverStats?.userAssigned?.completedThisMonth ?? 0}
                </div>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--ink-2)]">Done This Month</div>
              </div>
            </div>

            {/* Total Completed Jobs */}
            <div className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-sm bg-emerald-500/10 border-[var(--ok)]/30 col-span-2 sm:col-span-1">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                  <CheckCheck className="h-4 w-4" />
                </div>
                <Badge variant="outline" className="text-[10px] font-bold bg-[var(--surface)] text-[var(--ok)] border-[var(--ok)]/30">
                  Lifetime
                </Badge>
              </div>
              <div>
                <div className="text-2xl sm:text-3xl font-black text-[var(--ink)] tabular-nums">
                  {serverStats?.userAssigned?.completedTotal ?? stats.repairedCount}
                </div>
                <div className="text-xs font-bold uppercase tracking-wider text-[var(--ink-2)]">Completed Work</div>
              </div>
            </div>
          </div>

          {/* B. Integrated Attendance Overview Card */}
          <Card className="mts-surface-card rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-sm overflow-hidden">
            <CardHeader className="p-5 sm:p-6 pb-3 border-b border-[var(--line)] flex flex-row items-center justify-between gap-3 space-y-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-[var(--brand-soft)] border border-[var(--brand)]/30 flex items-center justify-center text-[var(--brand)] shrink-0">
                  <UserCheck className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-black text-[var(--ink)] tracking-tight flex items-center gap-2">
                    <span>Attendance Status</span>
                    <Badge variant="outline" className="text-[10px] bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30 font-bold">
                      {format(new Date(), 'MMMM yyyy')}
                    </Badge>
                  </h3>
                  <p className="text-xs text-[var(--ink-2)] font-medium truncate">
                    Daily check-in and monthly duty record for {user?.name}
                  </p>
                </div>
              </div>

              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate('/dashboard/attendance')}
                className="mts-btn-secondary rounded-xl border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--raised)] font-bold text-xs h-9 cursor-pointer gap-1.5"
              >
                <span>Attendance Hub</span>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-3)]" />
              </Button>
            </CardHeader>

            <CardContent className="p-5 sm:p-6 pt-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                {/* Today's Presence Status */}
                <div className="mts-surface-secondary p-4 rounded-2xl bg-[var(--raised)] border border-[var(--line)] flex flex-col justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-3)]">
                    Today's Status ({nepalCalendar.todayNpt})
                  </span>
                  <div className="flex items-center gap-2">
                    {attendanceOverview.todayRecord?.status === 'PRESENT' ? (
                      <Badge className="bg-emerald-600 text-white font-black text-xs px-2.5 py-1 rounded-xl">
                        ✓ Present (On Duty)
                      </Badge>
                    ) : attendanceOverview.todayRecord?.status === 'LATE' ? (
                      <Badge className="bg-amber-600 text-white font-black text-xs px-2.5 py-1 rounded-xl">
                        Late Arrival
                      </Badge>
                    ) : attendanceOverview.todayRecord?.status === 'PENDING' ? (
                      <Badge className="bg-blue-600 text-white font-black text-xs px-2.5 py-1 rounded-xl">
                        Pending Verification
                      </Badge>
                    ) : attendanceOverview.todayRecord?.status === 'ABSENT' ? (
                      <Badge className="bg-rose-600 text-white font-black text-xs px-2.5 py-1 rounded-xl">
                        Absent
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="bg-[var(--line)] text-[var(--ink-2)] border-[var(--line-strong)] font-bold text-xs px-2.5 py-1 rounded-xl">
                        Not Yet Marked
                      </Badge>
                    )}
                  </div>
                  <span className="text-[11px] text-[var(--ink-2)] font-medium">
                    {attendanceOverview.todayRecord?.notes || 'Management daily verification'}
                  </span>
                </div>

                {/* Check-in / Check-out */}
                <div className="mts-surface-secondary p-4 rounded-2xl bg-[var(--raised)] border border-[var(--line)] flex flex-col justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-3)]">
                    Punch In / Out (NPT)
                  </span>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--ink-2)] font-medium">Check-In:</span>
                      <strong className="text-[var(--ink)] font-mono">
                        {attendanceOverview.todayRecord?.checkInTime || '—'}
                      </strong>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--ink-2)] font-medium">Check-Out:</span>
                      <strong className="text-[var(--ink)] font-mono">
                        {attendanceOverview.todayRecord?.checkOutTime || '—'}
                      </strong>
                    </div>
                  </div>
                  <span className="text-[11px] text-[var(--ink-2)] font-medium">
                    Standard shift: 10:00 AM - 07:00 PM
                  </span>
                </div>

                {/* Days Present this Month */}
                <div className="mts-surface-secondary p-4 rounded-2xl bg-[var(--raised)] border border-[var(--line)] flex flex-col justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-3)]">
                    Present Days (Month)
                  </span>
                  <div className="text-2xl font-black text-[var(--ok)]">
                    {attendanceOverview.stats?.presentCount ?? 0} <span className="text-xs text-[var(--ink-3)] font-normal">days</span>
                  </div>
                  <span className="text-[11px] text-[var(--ink-2)] font-medium">
                    Absent: <b className="text-[var(--ink-2)]">{attendanceOverview.stats?.absentCount ?? 0}</b> days
                  </span>
                </div>

                {/* Monthly Attendance Rate Score */}
                <div className="mts-surface-secondary p-4 rounded-2xl bg-[var(--raised)] border border-[var(--line)] flex flex-col justify-between gap-2">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-3)]">
                    Attendance Rate
                  </span>
                  <div className="text-2xl font-black text-[var(--accent-primary)]">
                    {attendanceOverview.stats?.attendanceRate !== null && attendanceOverview.stats?.attendanceRate !== undefined
                      ? `${attendanceOverview.stats.attendanceRate}%`
                      : '100%'}
                  </div>
                  <span className="text-[11px] text-[var(--ink-2)] font-medium">
                    Lab operational presence
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* C. Priority & Urgent Work Section */}
          <Card className="mts-surface-card rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-sm overflow-hidden">
            <CardHeader className="p-5 sm:p-6 pb-3 border-b border-[var(--line)] flex flex-row items-center justify-between gap-3 space-y-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-[var(--bad-soft)] border border-[var(--bad)]/30 flex items-center justify-center text-[var(--bad)] shrink-0">
                  <Flame className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-black text-[var(--ink)] tracking-tight flex items-center gap-2">
                    <span>Priority & Urgent Work</span>
                    <Badge className="bg-rose-600 text-white font-extrabold text-[10px] px-2 py-0.5 rounded-full">
                      {priorityOverviewList.length} Flagged
                    </Badge>
                  </h3>
                  <p className="text-xs text-[var(--ink-2)] font-medium truncate">
                    High-importance customer repairs requiring immediate technical focus
                  </p>
                </div>
              </div>

              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setMainSection('REPAIRS');
                  setActiveTab('PRIORITY');
                }}
                className="rounded-xl border-[var(--line)] text-[var(--bad)] hover:bg-[var(--bad-soft)] font-bold text-xs h-9 cursor-pointer"
              >
                <span>View Full Queue</span>
                <ChevronRight className="h-3.5 w-3.5 ml-1" />
              </Button>
            </CardHeader>

            <CardContent className="p-5 sm:p-6 pt-4">
              {priorityOverviewList.length === 0 ? (
                <div className="py-8 text-center border border-dashed border-[var(--line)] rounded-2xl bg-[var(--raised)] space-y-2">
                  <CheckCircle2 className="h-8 w-8 mx-auto text-[var(--ok)]" />
                  <p className="text-sm font-bold text-[var(--ink)]">No urgent priority repairs pending</p>
                  <p className="text-xs text-[var(--ink-2)] max-w-sm mx-auto">
                    All flagged priority repairs on your bench are completed or up to schedule.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {priorityOverviewList.map((repair) => {
                    const priorityMeta = getPriorityMeta(repair);
                    const PriorityIcon = priorityMeta.icon;
                    const statusInfo = statusStyles[repair.status] || {
                      label: repair.status.replace(/_/g, ' '),
                      badge: 'bg-[var(--raised)] text-[var(--ink)] border-[var(--line-strong)]'
                    };

                    return (
                      <div
                        key={repair.id}
                        className={cn(
                          "mts-surface-card rounded-2xl border p-4 bg-[var(--surface)] flex flex-col justify-between gap-3 shadow-xs hover:shadow-md transition-all",
                          priorityMeta.cardBorder
                        )}
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="font-mono font-black text-xs bg-[var(--brand-fill)] text-[var(--on-brand)] px-2 py-0.5 rounded-lg">
                              #{repair.repairNumber}
                            </span>
                            <Badge className={cn("text-[10px] font-extrabold px-2 py-0.5 rounded-full flex items-center gap-1", priorityMeta.badgeClass)}>
                              <PriorityIcon className="h-3 w-3" />
                              <span>{priorityMeta.label}</span>
                            </Badge>
                          </div>

                          <div className="flex items-center gap-2">
                            <Smartphone className="h-4 w-4 text-[var(--brand)] shrink-0" />
                            <h4 className="font-bold text-sm text-[var(--ink)] truncate">
                              {formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName}
                            </h4>
                          </div>

                          <p className="text-xs text-[var(--ink-2)] line-clamp-2 bg-[var(--raised)] p-2.5 rounded-xl border border-[var(--line)]">
                            {repair.problemDescription || 'Diagnosis required'}
                          </p>
                        </div>

                        <div className="space-y-2 pt-2 border-t border-[var(--line)]">
                          <div className="flex items-center justify-between text-[11px] text-[var(--ink-2)]">
                            <span>Status:</span>
                            <Badge className={cn("text-[9px] font-bold px-2 py-0.5 rounded-md", statusInfo.badge)}>
                              {statusInfo.label}
                            </Badge>
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-[var(--ink-2)]">
                            <span>Due Date:</span>
                            <strong className="text-[var(--ink-2)] font-mono">
                              {repair.expectedCompletionDate ? format(new Date(repair.expectedCompletionDate), 'dd MMM yyyy') : 'Unscheduled'}
                            </strong>
                          </div>

                          <div className="flex items-center gap-1.5 pt-1">
                            <Button
                              size="sm"
                              onClick={() => handleOpenUpdateModal(repair)}
                              className="mts-btn-primary flex-1 rounded-xl font-bold text-xs h-8 cursor-pointer"
                            >
                              <Wrench className="h-3 w-3 mr-1" /> Update
                            </Button>
                            <Tooltip content="Notes" side="top">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleOpenNotesModal(repair)}
                                className="rounded-xl border-[var(--line)] text-[var(--ink-2)] h-8 px-2.5 cursor-pointer"
                              >
                                <MessageSquare className="h-3 w-3" />
                              </Button>
                            </Tooltip>
                            <Tooltip content="View Details" side="top">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => navigate(`/dashboard/repairs/${repair.id}`)}
                                className="rounded-xl text-[var(--ink-3)] hover:text-[var(--ink)] h-8 px-2 cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </Button>
                            </Tooltip>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* D. My Completed Work Section Preview */}
          <Card className="mts-surface-card rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-sm overflow-hidden">
            <CardHeader className="p-5 sm:p-6 pb-3 border-b border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-[var(--ok-soft)] border border-[var(--ok)]/30 flex items-center justify-center text-[var(--ok)] shrink-0">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-base sm:text-lg font-black text-[var(--ink)] tracking-tight flex items-center gap-2">
                    <span>My Completed Work</span>
                    <Badge variant="outline" className="text-[10px] bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 font-bold">
                      {completedWorkTotal} Finished Jobs
                    </Badge>
                  </h3>
                  <p className="text-xs text-[var(--ink-2)] font-medium truncate">
                    Repairs completed and validated by {user?.name}
                  </p>
                </div>
              </div>

              {/* Completed Work Filter Tabs */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full no-scrollbar">
                {[
                  { key: 'TODAY' as DatePreset, label: 'Today' },
                  { key: 'YESTERDAY' as DatePreset, label: 'Yesterday' },
                  { key: 'THIS_WEEK' as DatePreset, label: 'This Week' },
                  { key: 'THIS_MONTH' as DatePreset, label: 'This Month' },
                  { key: 'ALL' as DatePreset, label: 'All Time' },
                ].map(p => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setCompletedPreset(p.key)}
                    className={cn(
                      "px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer",
                      completedPreset === p.key
                        ? "bg-teal-600 text-white shadow-xs"
                        : "bg-[var(--raised)] text-[var(--ink-2)] hover:bg-[var(--line)]"
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </CardHeader>

            <CardContent className="p-5 sm:p-6 pt-4 space-y-4">
              {completedWorkLoading ? (
                <TechnicianTableSkeleton />
              ) : completedWorkList.length === 0 ? (
                <div className="py-10 text-center border border-dashed border-[var(--line)] rounded-2xl bg-[var(--raised)] space-y-2">
                  <Package className="h-8 w-8 mx-auto text-[var(--ink-3)]" />
                  <p className="text-sm font-bold text-[var(--ink)]">No completed jobs found for this timeframe</p>
                  <p className="text-xs text-[var(--ink-2)]">
                    Repairs marked as Repaired will appear here with precise completion logs.
                  </p>
                </div>
              ) : (
                <div className="mts-table-scroll rounded-2xl border border-[var(--line)]">
                  <table className={cn("w-full text-left text-xs text-[var(--ink-2)]", isCollapsed ? "min-w-[800px] lg:min-w-0" : "min-w-[860px] xl:min-w-0")}>
                    <thead className="mts-table-header-row bg-[var(--raised)] text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] border-b border-[var(--line)]">
                      <tr>
                        <th className="py-3 px-4">Repair #</th>
                        <th className="py-3 px-4">Device Model</th>
                        <th className="py-3 px-4">Customer</th>
                        <th className="py-3 px-4">Problem / Solution</th>
                        <th className="py-3 px-4">Completion Date (NPT)</th>
                        <th className="py-3 px-4">Parts Used</th>
                        <th className="py-3 px-4 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)] bg-transparent">
                      {completedWorkList.slice(0, 8).map((item) => (
                        <tr key={item.id} className="mts-table-body-row hover:bg-[var(--raised)] transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-[var(--ink)]">
                            #{item.repairNumber}
                          </td>
                          <td className="py-3.5 px-4 font-bold text-[var(--ink)]">
                            {formatDeviceName(item.deviceBrand, item.deviceModel).fullName}
                          </td>
                          <td className="py-3.5 px-4 font-medium text-[var(--ink-2)]">
                            {item.customerName || 'Customer'}
                          </td>
                          <td className="py-3.5 px-4 max-w-xs text-[var(--ink-2)]">
                            <Tooltip content={item.problemDescription} disabled={!item.problemDescription} side="top" maxWidth="320px">
                              <span className="block truncate">{item.problemDescription || 'Repaired'}</span>
                            </Tooltip>
                          </td>
                          <td className="py-3.5 px-4 font-mono font-semibold text-[var(--ok)]">
                            {item.completedAt ? format(new Date(item.completedAt), 'dd MMM yyyy, hh:mm a') : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-[var(--ink-2)] truncate max-w-[150px]">
                            {item.partsUsed || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => navigate(`/dashboard/repairs/${item.id}`)}
                              className="h-8 px-2.5 rounded-lg text-[var(--brand)] hover:bg-[var(--brand-soft)] font-bold text-xs cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5 mr-1" /> Details
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. SECTION: REPAIRS BENCH                                                 */}
      {/* ========================================================================= */}
      {mainSection === 'REPAIRS' && (
        <div className="space-y-6">

          {/* Date Filter & Preset Bar */}
          <div className="mts-surface-card bg-[var(--surface)] p-4 sm:p-5 rounded-3xl border border-[var(--line)] shadow-sm space-y-3 transition-colors">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-[var(--accent-subtle)] text-[var(--accent-primary)] flex items-center justify-center shrink-0">
                  <Filter className="h-4 w-4" />
                </div>
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-3)] block">Date Range Filter</span>
                  <span className="text-xs font-extrabold text-[var(--ink)]">
                    {datePreset === 'ALL' && 'Assigned Work (All Active Bench Queue)'}
                    {datePreset === 'TODAY' && `Today (${nepalCalendar.todayNpt})`}
                    {datePreset === 'YESTERDAY' && `Yesterday (${nepalCalendar.yesterdayNpt})`}
                    {datePreset === 'THIS_WEEK' && `This Week (${nepalCalendar.weekStartNpt} to ${nepalCalendar.weekEndNpt})`}
                    {datePreset === 'THIS_MONTH' && 'This Month'}
                    {datePreset === 'CUSTOM' && (customStartDate && customEndDate ? `${customStartDate} to ${customEndDate}` : 'Custom Date Range')}
                  </span>
                </div>
              </div>

              {/* Preset Buttons */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full no-scrollbar">
                {[
                  { key: 'ALL' as DatePreset, label: 'Assigned Work', icon: Wrench },
                  { key: 'TODAY' as DatePreset, label: 'Today', icon: Calendar },
                  { key: 'YESTERDAY' as DatePreset, label: 'Yesterday', icon: History },
                  { key: 'THIS_WEEK' as DatePreset, label: 'This Week', icon: CalendarDays },
                  { key: 'CUSTOM' as DatePreset, label: 'Custom Date', icon: CalendarRange }
                ].map(preset => {
                  const isSelected = datePreset === preset.key;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => {
                        setDatePreset(preset.key);
                        if (preset.key === 'CUSTOM') {
                          setIsCustomExpanded(true);
                        } else {
                          setIsCustomExpanded(false);
                        }
                      }}
                      className={cn(
                        "px-3 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-1.5 shrink-0 cursor-pointer",
                        isSelected
                          ? "mts-btn-primary shadow-sm ring-2 ring-[var(--focus-ring)]"
                          : "mts-surface-secondary bg-[var(--raised)] hover:bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)]"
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
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="pt-3 border-t border-[var(--line)] flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5"
              >
                <div className="flex-1 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <div className="flex-1 space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">From Date (YYYY-MM-DD)</Label>
                    <Input
                      type="date"
                      value={customStartDate}
                      onChange={e => setCustomStartDate(e.target.value)}
                      className="mts-input-surface h-9 rounded-xl border-[var(--line)] text-xs font-semibold bg-[var(--raised)] text-[var(--ink)]"
                    />
                  </div>
                  <div className="flex-1 space-y-1">
                    <Label className="text-[11px] font-bold text-[var(--ink-2)]">To Date (YYYY-MM-DD)</Label>
                    <Input
                      type="date"
                      value={customEndDate}
                      onChange={e => setCustomEndDate(e.target.value)}
                      className="mts-input-surface h-9 rounded-xl border-[var(--line)] text-xs font-semibold bg-[var(--raised)] text-[var(--ink)]"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-2 sm:pt-4">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      if (!customStartDate || !customEndDate) {
                        toast.error('Please choose both start and end dates.');
                        return;
                      }
                      fetchDashboardData();
                      toast.success(`Filter applied from ${customStartDate} to ${customEndDate}`);
                    }}
                    className="mts-btn-primary rounded-xl font-bold text-xs h-9 px-4 cursor-pointer"
                  >
                    Apply Filter
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setDatePreset('ALL');
                      setCustomStartDate('');
                      setCustomEndDate('');
                      setIsCustomExpanded(false);
                    }}
                    className="mts-btn-secondary rounded-xl border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--raised)] font-bold text-xs h-9 px-3 cursor-pointer"
                  >
                    Clear
                  </Button>
                </div>
              </motion.div>
            )}
          </div>

          {/* Filter Tabs, Multi-Criteria Toolbar, and Search */}
          <div className="mts-surface-card bg-[var(--surface)] p-4 sm:p-5 rounded-3xl border border-[var(--line)] shadow-sm space-y-4 transition-colors">
            {/* Status Queue Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full no-scrollbar">
                {[
                  { key: 'ACTIVE' as StatusFilterTab, label: 'Active Bench', count: stats.activeCount },
                  { key: 'PENDING' as StatusFilterTab, label: 'Pending', count: stats.pendingCount },
                  { key: 'IN_PROCESS' as StatusFilterTab, label: 'In Progress', count: stats.inProgressCount },
                  { key: 'WAITING_FOR_PARTS' as StatusFilterTab, label: 'Waiting for Parts', count: stats.waitingPartsCount },
                  { key: 'TESTING' as StatusFilterTab, label: 'Testing QA', count: stats.testingCount },
                  { key: 'PRIORITY' as StatusFilterTab, label: 'Priority Queue', count: stats.priorityTotal },
                  { key: 'REPAIRED' as StatusFilterTab, label: 'Completed / Repaired', count: stats.repairedCount }
                ].map(tab => {
                  const isSelected = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveTab(tab.key)}
                      className={cn(
                        "px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all flex items-center gap-1.5 shrink-0 cursor-pointer",
                        isSelected
                          ? "bg-[var(--ink)] text-[var(--surface)] shadow-sm"
                          : "bg-[var(--raised)] hover:bg-[var(--line)] text-[var(--ink-2)]"
                      )}
                    >
                      <span>{tab.label}</span>
                      <span className={cn(
                        "text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold",
                        isSelected ? "bg-white/20 text-white" : "bg-[var(--line)] text-[var(--ink)]"
                      )}>
                        {tab.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* View Mode & Reset Controls */}
              <div className="flex items-center gap-2 shrink-0">
                <div className="flex items-center bg-[var(--raised)] p-0.5 rounded-xl border border-[var(--line)]">
                  <Tooltip content="Card Grid View" side="top">
                    <button
                      type="button"
                      onClick={() => setViewMode('CARDS')}
                      className={cn(
                        "p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                        viewMode === 'CARDS'
                          ? "bg-[var(--surface)] text-[var(--brand)] shadow-xs"
                          : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                      )}
                      aria-label="Card Grid View"
                    >
                      <Grid className="h-4 w-4" />
                    </button>
                  </Tooltip>
                  <Tooltip content="Compact Table View" side="top">
                    <button
                      type="button"
                      onClick={() => setViewMode('TABLE')}
                      className={cn(
                        "p-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer",
                        viewMode === 'TABLE'
                          ? "bg-[var(--surface)] text-[var(--brand)] shadow-xs"
                          : "text-[var(--ink-2)] hover:text-[var(--ink)]"
                      )}
                      aria-label="Compact Table View"
                    >
                      <List className="h-4 w-4" />
                    </button>
                  </Tooltip>
                </div>

                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleResetFilters}
                  className="rounded-xl border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--raised)] text-xs font-bold h-9"
                >
                  <RotateCcw className="h-3.5 w-3.5 mr-1" /> Reset
                </Button>
              </div>
            </div>

            {/* Search and Secondary Filter Row */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5 pt-1">
              {/* Search Bar */}
              <div className="relative md:col-span-2">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-3)]" />
                <Input
                  placeholder="Search by Repair #, Customer, Phone, Model, IMEI, Fault..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="mts-input-surface pl-10 pr-9 h-10 rounded-2xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs sm:text-sm font-medium focus:bg-[var(--surface)]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--ink-3)] hover:text-[var(--ink-2)]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              {/* Priority Filter */}
              <div>
                <Select value={priorityFilter} onValueChange={setPriorityFilter}>
                  <SelectTrigger className="mts-input-surface h-10 rounded-2xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-bold">
                    <SelectValue placeholder="Priority: All" />
                  </SelectTrigger>
                  <SelectContent className="mts-modal-surface rounded-2xl">
                    <SelectItem value="ALL" className="text-xs font-bold">Priority: All</SelectItem>
                    <SelectItem value="URGENT" className="text-xs font-bold text-[var(--bad)]">Urgent Only</SelectItem>
                    <SelectItem value="HIGH" className="text-xs font-bold text-[var(--warn)]">High Only</SelectItem>
                    <SelectItem value="MEDIUM" className="text-xs font-bold text-[var(--info)]">Medium Only</SelectItem>
                    <SelectItem value="NORMAL" className="text-xs font-bold">Normal Only</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Sort Order */}
              <div>
                <Select value={sortBy} onValueChange={(val: any) => setSortBy(val)}>
                  <SelectTrigger className="mts-input-surface h-10 rounded-2xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-bold">
                    <SelectValue placeholder="Sort Order" />
                  </SelectTrigger>
                  <SelectContent className="mts-modal-surface rounded-2xl">
                    <SelectItem value="newest" className="text-xs font-bold">Newest First</SelectItem>
                    <SelectItem value="oldest" className="text-xs font-bold">Oldest First</SelectItem>
                    <SelectItem value="dueDate" className="text-xs font-bold">By Due Date</SelectItem>
                    <SelectItem value="priority" className="text-xs font-bold">By Priority (Highest)</SelectItem>
                    <SelectItem value="recentlyUpdated" className="text-xs font-bold">Recently Updated</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Overdue Quick Filter Checkbox */}
            <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--line)] text-[var(--ink-2)]">
              <label className="flex items-center gap-2 cursor-pointer font-medium select-none">
                <input
                  type="checkbox"
                  checked={onlyOverdueFilter}
                  onChange={e => setOnlyOverdueFilter(e.target.checked)}
                  className="rounded-md border-[var(--line-strong)] text-[var(--brand)] focus:ring-[var(--brand)]/30 h-4 w-4"
                />
                <span className={onlyOverdueFilter ? "font-bold text-[var(--warn)]" : ""}>
                  Show only overdue repairs past expected delivery
                </span>
                {stats.overdueCount > 0 && (
                  <Badge variant="outline" className="text-[10px] bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30">
                    {stats.overdueCount} Overdue
                  </Badge>
                )}
              </label>

              <span className="font-semibold text-[var(--ink-2)]">
                Showing {paginatedRepairs.length} of {totalFilteredCount} matching jobs
              </span>
            </div>
          </div>

          {/* Repairs List: Cards vs Table View */}
          {filteredRepairs.length === 0 ? (
            <div className="mts-surface-card bg-[var(--surface)] rounded-3xl p-12 text-center border border-dashed border-[var(--line-strong)] space-y-3 transition-colors">
              <div className="w-12 h-12 rounded-2xl bg-[var(--raised)] text-[var(--ink-3)] flex items-center justify-center mx-auto">
                <Package className="h-6 w-6" />
              </div>
              <h3 className="font-bold text-[var(--ink)] text-base">No repairs matching this criteria</h3>
              <p className="text-xs text-[var(--ink-2)] max-w-sm mx-auto">
                {activeTab === 'REPAIRED'
                  ? 'No completed repairs found for the selected filters.'
                  : 'All caught up! There are no active repair jobs waiting in this view.'}
              </p>
              <Button
                size="sm"
                variant="outline"
                onClick={handleResetFilters}
                className="rounded-xl border-[var(--line)] text-xs font-bold"
              >
                Reset All Filters
              </Button>
            </div>
          ) : viewMode === 'CARDS' ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-5">
                <AnimatePresence>
                  {paginatedRepairs.map((repair) => {
                    const statusInfo = statusStyles[repair.status] || {
                      label: repair.status.replace(/_/g, ' '),
                      badge: 'bg-[var(--raised)] text-[var(--ink)] border-[var(--line-strong)]',
                      bgSoft: 'bg-[var(--raised)]',
                      border: 'border-[var(--line)]'
                    };

                    const priorityMeta = getPriorityMeta(repair);
                    const PriorityIcon = priorityMeta.icon;
                    const isDescExpanded = !!expandedDescriptions[repair.id];
                    const desc = repair.problemDescription || 'Inspection & diagnosis requested';
                    const isLongDesc = desc.length > 110;

                    // Overdue check
                    const isOverdue = repair.expectedCompletionDate &&
                      new Date(repair.expectedCompletionDate).getTime() < Date.now() &&
                      !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(repair.status);

                    return (
                      <motion.div
                        key={repair.id}
                        layout
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95 }}
                        transition={{ duration: 0.2 }}
                      >
                        <Card className={cn(
                          "mts-surface-card rounded-3xl border transition-all hover:shadow-xl overflow-hidden flex flex-col justify-between bg-[var(--surface)] min-w-0",
                          priorityMeta.cardBorder
                        )}>
                          <CardHeader className={cn("p-4 sm:p-5 pb-3 space-y-2.5", priorityMeta.headerBg)}>
                            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 min-w-0">
                                <span className="font-mono font-black text-xs bg-[var(--brand-fill)] text-[var(--on-brand)] px-2.5 py-1 rounded-xl shadow-xs shrink-0">
                                  #{repair.repairNumber}
                                </span>
                                <Badge variant="outline" className="text-[10px] font-bold px-2.5 py-1 rounded-md border-[var(--line)] bg-[var(--surface)] shrink-0">
                                  {detectDeviceCategory(repair)}
                                </Badge>
                                <Badge className={cn("text-[10px] uppercase px-2.5 py-1 rounded-full flex items-center gap-1 shrink-0", priorityMeta.badgeClass)}>
                                  <PriorityIcon className="h-3 w-3" />
                                  <span>{priorityMeta.label}</span>
                                </Badge>
                                {repair.isCourierIn && (
                                  <Badge variant="outline" className="text-[9px] bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30 flex items-center gap-1 font-bold px-2 py-0.5 shrink-0">
                                    <Truck className="h-2.5 w-2.5" />
                                    Courier
                                  </Badge>
                                )}
                                {isOverdue && (
                                  <Badge className="text-[9px] bg-rose-600 text-white font-extrabold px-2 py-0.5 rounded-full animate-pulse shrink-0">
                                    Overdue
                                  </Badge>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                <Badge className={cn("text-[10px] font-bold uppercase tracking-wider px-3 py-1 rounded-full border whitespace-nowrap inline-flex items-center shrink-0 shadow-2xs", statusInfo.badge)}>
                                  {statusInfo.label}
                                </Badge>
                              </div>
                            </div>

                            <div className="space-y-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <div className="w-8 h-8 rounded-xl bg-[var(--raised)] text-[var(--ink-2)] flex items-center justify-center shrink-0">
                                  <Smartphone className="h-4 w-4 text-[var(--brand)]" />
                                </div>
                                <h3 className="font-black text-[var(--ink)] text-base sm:text-lg leading-tight truncate">
                                  {formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName}
                                </h3>
                              </div>

                              {/* Customer Fault Issue Description */}
                              <div className="bg-[var(--raised)] p-3 rounded-2xl border border-[var(--line)] space-y-1 mt-2">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-3)] block">
                                  Customer Fault / Problem:
                                </span>
                                <p className={cn(
                                  "text-xs text-[var(--ink-2)] font-medium leading-relaxed break-words",
                                  !isDescExpanded && isLongDesc && "line-clamp-2"
                                )}>
                                  {desc}
                                </p>

                                {isLongDesc && (
                                  <button
                                    type="button"
                                    onClick={() => toggleDescription(repair.id)}
                                    className="text-[11px] font-bold text-[var(--brand)] hover:underline flex items-center gap-1 pt-1 cursor-pointer"
                                  >
                                    {isDescExpanded ? <><span>View Less</span> <ChevronUp className="h-3 w-3" /></> : <><span>View More</span> <ChevronDown className="h-3 w-3" /></>}
                                  </button>
                                )}
                              </div>
                            </div>
                          </CardHeader>

                          <CardContent className="p-4 sm:p-5 pt-0 space-y-3.5">
                            {/* Assigned Timeline Banner */}
                            <div className="bg-[var(--raised)] p-3 rounded-2xl border border-[var(--line)] space-y-1.5">
                              <div className="flex items-center justify-between text-xs gap-2">
                                <span className="text-[var(--ink-2)] font-medium flex items-center gap-1.5 shrink-0">
                                  <Clock className="h-3.5 w-3.5 text-[var(--brand)] shrink-0" />
                                  <span className="font-bold text-[var(--ink-2)]">Assigned:</span>
                                </span>
                                <span className="font-bold text-[var(--brand)] text-[11px] sm:text-xs truncate font-mono">
                                  {formatTimeAgo(repair.assignedAt || repair.createdAt, tickerTime)}
                                </span>
                              </div>
                            </div>

                            {/* Customer, Intake, Due date strip */}
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs bg-[var(--raised)] p-3 rounded-2xl border border-[var(--line)]">
                              <div className="min-w-0">
                                <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider block truncate">Customer</span>
                                <span className="font-bold text-[var(--ink)] truncate block">{repair.customerName || 'Customer'}</span>
                              </div>
                              <div className="min-w-0">
                                <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider block truncate">Intake Date</span>
                                <span className="font-semibold text-[var(--ink-2)] block truncate font-mono">
                                  {repair.createdAt ? format(new Date(repair.createdAt), 'dd MMM yyyy') : 'N/A'}
                                </span>
                              </div>
                              <div className="col-span-2 sm:col-span-1 min-w-0">
                                <span className="text-[10px] font-bold text-[var(--ink-3)] uppercase tracking-wider block truncate">Target Due</span>
                                <span className={cn(
                                  "font-bold block truncate font-mono",
                                  isOverdue ? "text-[var(--bad)]" : repair.expectedCompletionDate ? "text-[var(--brand)]" : "text-[var(--ink-3)] font-normal"
                                )}>
                                  {repair.expectedCompletionDate ? format(new Date(repair.expectedCompletionDate), 'dd MMM yyyy') : 'Not scheduled'}
                                </span>
                              </div>
                            </div>

                            {/* Action Buttons */}
                            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--line)]">
                              {repair.status !== 'DELIVERED' && (
                                <Button
                                  size="sm"
                                  onClick={() => handleOpenUpdateModal(repair)}
                                  className="mts-btn-primary flex-1 min-w-[120px] rounded-xl font-bold text-xs h-9 shadow-sm cursor-pointer"
                                >
                                  <Wrench className="h-3.5 w-3.5 mr-1.5" />
                                  Update Status
                                </Button>
                              )}

                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleOpenNotesModal(repair)}
                                className="rounded-xl border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--raised)] font-bold text-xs h-9 px-3 cursor-pointer shrink-0"
                              >
                                <MessageSquare className="h-3.5 w-3.5 mr-1 text-[var(--ink-2)]" />
                                Notes
                              </Button>

                              {repair.status !== 'REPAIRED' && repair.status !== 'DELIVERED' && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleOpenTransferModal(repair)}
                                  className="rounded-xl border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--warn-soft)] hover:text-[var(--warn)] font-bold text-xs h-9 px-3 cursor-pointer shrink-0"
                                >
                                  <ArrowRightLeft className="h-3.5 w-3.5 mr-1 text-[var(--warn)]" />
                                  Transfer
                                </Button>
                              )}

                              <Tooltip content="View Full Ticket" side="top">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => navigate(`/dashboard/repairs/${repair.id}`)}
                                  className="rounded-xl text-[var(--ink-3)] hover:text-[var(--ink)] hover:bg-[var(--raised)] h-9 px-2.5 cursor-pointer shrink-0"
                                  aria-label="View Full Ticket"
                                >
                                  <Eye className="h-4 w-4" />
                                </Button>
                              </Tooltip>
                            </div>
                          </CardContent>
                        </Card>
                      </motion.div>
                    );
                  })}
                </AnimatePresence>
              </div>

              {/* Pagination */}
              <Pagination
                currentPage={safeCurrentPage}
                totalItems={totalFilteredCount}
                pageSize={REPAIRS_PER_PAGE}
                onPageChange={setCurrentPage}
                className="mt-6"
                itemLabel="assigned repair"
                itemsLabel="assigned repairs"
              />
            </div>
          ) : (
            /* Table View */
            <div className="mts-surface-card bg-[var(--surface)] rounded-3xl border border-[var(--line)] overflow-hidden shadow-sm min-w-0">
              <div className="mts-table-scroll">
                <table className={cn("w-full text-left text-xs text-[var(--ink-2)]", isCollapsed ? "min-w-[800px] lg:min-w-0" : "min-w-[860px] xl:min-w-0")}>
                  <thead className="mts-table-header-row bg-[var(--raised)] text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] border-b border-[var(--line)]">
                    <tr>
                      <th className="py-3 px-4">Repair #</th>
                      <th className="py-3 px-4">Device</th>
                      <th className="py-3 px-4">Customer</th>
                      <th className="py-3 px-4">Problem</th>
                      <th className="py-3 px-4">Priority</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Target Due</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)] bg-transparent">
                    {paginatedRepairs.map((repair) => {
                      const priorityMeta = getPriorityMeta(repair);
                      const statusInfo = statusStyles[repair.status] || {
                        label: repair.status.replace(/_/g, ' '),
                        badge: 'bg-[var(--raised)] text-[var(--ink)] border-[var(--line-strong)]'
                      };

                      return (
                        <tr key={repair.id} className="mts-table-body-row hover:bg-[var(--raised)] transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-[var(--ink)]">
                            #{repair.repairNumber}
                          </td>
                          <td className="py-3.5 px-4 font-bold text-[var(--ink)] max-w-[180px]">
                            <Tooltip content={formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName} side="top">
                              <span className="block truncate">{formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName}</span>
                            </Tooltip>
                          </td>
                          <td className="py-3.5 px-4 text-[var(--ink-2)] max-w-[160px]">
                            <Tooltip content={repair.customerName || 'Customer'} side="top">
                              <span className="block truncate">{repair.customerName || 'Customer'}</span>
                            </Tooltip>
                          </td>
                          <td className="py-3.5 px-4 max-w-xs text-[var(--ink-2)]">
                            <Tooltip content={repair.problemDescription} disabled={!repair.problemDescription} side="top" maxWidth="320px">
                              <span className="block truncate">{repair.problemDescription || 'Inspection'}</span>
                            </Tooltip>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <Badge className={cn("text-[10px] font-bold px-2.5 py-1 rounded-full whitespace-nowrap inline-flex items-center", priorityMeta.badgeClass)}>
                              {priorityMeta.label}
                            </Badge>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <Badge className={cn("text-[10px] font-bold px-3 py-1 rounded-full border whitespace-nowrap inline-flex items-center shrink-0 shadow-2xs", statusInfo.badge)}>
                              {statusInfo.label}
                            </Badge>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[var(--ink-2)] whitespace-nowrap">
                            {repair.expectedCompletionDate ? format(new Date(repair.expectedCompletionDate), 'dd MMM yyyy') : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                size="sm"
                                onClick={() => handleOpenUpdateModal(repair)}
                                className="mts-btn-primary h-8 px-2.5 rounded-lg font-bold text-xs"
                              >
                                Update
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => handleOpenNotesModal(repair)}
                                className="h-8 px-2 rounded-lg border-[var(--line)]"
                              >
                                <MessageSquare className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => navigate(`/dashboard/repairs/${repair.id}`)}
                                className="h-8 px-2 rounded-lg"
                              >
                                <Eye className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pagination */}
              <div className="p-4 border-t border-[var(--line)]">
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
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. SECTION: COMPLETED WORK (FULL DEDICATED VIEW)                          */}
      {/* ========================================================================= */}
      {mainSection === 'COMPLETED' && (
        <div className="space-y-6">
          <Card className="mts-surface-card rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-sm overflow-hidden">
            <CardHeader className="p-5 sm:p-6 pb-4 border-b border-[var(--line)] flex flex-col md:flex-row md:items-center justify-between gap-4 space-y-0">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-[var(--ok-soft)] border border-[var(--ok)]/30 flex items-center justify-center text-[var(--ok)] shrink-0">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-[var(--ink)] tracking-tight flex items-center gap-2">
                    <span>Technician Completed Work Archive</span>
                    <Badge className="bg-teal-600 text-white font-extrabold text-xs px-2.5 py-0.5 rounded-full">
                      {completedWorkTotal} Total
                    </Badge>
                  </h3>
                  <p className="text-xs text-[var(--ink-2)] font-medium">
                    Verified repairs completed by {user?.name}. Calculated using exact completion timestamps from the lab audit log.
                  </p>
                </div>
              </div>

              {/* Presets */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 max-w-full no-scrollbar">
                {[
                  { key: 'ALL' as DatePreset, label: 'All Completed' },
                  { key: 'TODAY' as DatePreset, label: 'Today' },
                  { key: 'YESTERDAY' as DatePreset, label: 'Yesterday' },
                  { key: 'THIS_WEEK' as DatePreset, label: 'This Week' },
                  { key: 'THIS_MONTH' as DatePreset, label: 'This Month' },
                  { key: 'CUSTOM' as DatePreset, label: 'Custom Range' },
                ].map(p => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => {
                      setCompletedPreset(p.key);
                      setCompletedPage(1);
                    }}
                    className={cn(
                      "px-3 py-2 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer",
                      completedPreset === p.key
                        ? "bg-teal-600 text-white shadow-xs"
                        : "bg-[var(--raised)] text-[var(--ink-2)] hover:bg-[var(--line)] border border-[var(--line)]"
                    )}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </CardHeader>

            <CardContent className="p-5 sm:p-6 space-y-4">
              {/* Custom Date Inputs if CUSTOM selected */}
              {completedPreset === 'CUSTOM' && (
                <div className="p-4 rounded-2xl bg-[var(--raised)] border border-[var(--line)] flex flex-col sm:flex-row items-center gap-3">
                  <div className="flex-1 space-y-1 w-full sm:w-auto">
                    <Label className="text-xs font-bold text-[var(--ink-2)]">Start Date</Label>
                    <Input
                      type="date"
                      value={completedCustomStart}
                      onChange={e => setCompletedCustomStart(e.target.value)}
                      className="h-9 rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] text-xs font-bold"
                    />
                  </div>
                  <div className="flex-1 space-y-1 w-full sm:w-auto">
                    <Label className="text-xs font-bold text-[var(--ink-2)]">End Date</Label>
                    <Input
                      type="date"
                      value={completedCustomEnd}
                      onChange={e => setCompletedCustomEnd(e.target.value)}
                      className="h-9 rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] text-xs font-bold"
                    />
                  </div>
                  <Button
                    onClick={() => {
                      setCompletedPage(1);
                      fetchCompletedWork();
                    }}
                    className="h-9 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold mt-0 sm:mt-5"
                  >
                    Apply Range
                  </Button>
                </div>
              )}

              {/* Search in Completed Work */}
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--ink-3)]" />
                <Input
                  placeholder="Filter completed work by Repair #, Customer, Device, Problem Description..."
                  value={completedSearch}
                  onChange={e => {
                    setCompletedSearch(e.target.value);
                    setCompletedPage(1);
                  }}
                  className="pl-10 h-10 rounded-2xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-medium"
                />
              </div>

              {/* Completed Work Table */}
              {completedWorkLoading ? (
                <TechnicianTableSkeleton />
              ) : completedWorkList.length === 0 ? (
                <div className="py-12 text-center border border-dashed border-[var(--line)] rounded-3xl bg-[var(--raised)] space-y-2">
                  <CheckCircle2 className="h-10 w-10 mx-auto text-[var(--ink-3)]" />
                  <h4 className="font-bold text-[var(--ink)] text-base">No completed repairs found</h4>
                  <p className="text-xs text-[var(--ink-2)] max-w-sm mx-auto">
                    Try selecting a wider date preset or clearing your search filter.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="mts-table-scroll rounded-2xl border border-[var(--line)]">
                    <table className={cn("w-full text-left text-xs text-[var(--ink-2)]", isCollapsed ? "min-w-[800px] lg:min-w-0" : "min-w-[860px] xl:min-w-0")}>
                      <thead className="mts-table-header-row bg-[var(--raised)] text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] border-b border-[var(--line)]">
                        <tr>
                          <th className="py-3 px-4">Repair #</th>
                          <th className="py-3 px-4">Device Model</th>
                          <th className="py-3 px-4">Customer</th>
                          <th className="py-3 px-4">Problem Fixed</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4">Completion Timestamp</th>
                          <th className="py-3 px-4">Parts Used</th>
                          <th className="py-3 px-4">Remarks</th>
                          <th className="py-3 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border-subtle)] bg-transparent">
                        {completedWorkList.map((item) => (
                          <tr key={item.id} className="mts-table-body-row hover:bg-[var(--raised)] transition-colors">
                            <td className="py-3.5 px-4 font-mono font-bold text-[var(--ink)]">
                              #{item.repairNumber}
                            </td>
                            <td className="py-3.5 px-4 font-bold text-[var(--ink)]">
                              {formatDeviceName(item.deviceBrand, item.deviceModel).fullName}
                            </td>
                            <td className="py-3.5 px-4 font-medium text-[var(--ink-2)]">
                              {item.customerName || 'Customer'}
                            </td>
                            <td className="py-3.5 px-4 max-w-xs text-[var(--ink-2)]">
                              <Tooltip content={item.problemDescription} disabled={!item.problemDescription} side="top" maxWidth="320px">
                                <span className="block truncate">{item.problemDescription || 'Repaired'}</span>
                              </Tooltip>
                            </td>
                            <td className="py-3.5 px-4">
                              <Badge className="bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30 text-[10px] font-bold">
                                {item.status.replace(/_/g, ' ')}
                              </Badge>
                            </td>
                            <td className="py-3.5 px-4 font-mono font-semibold text-[var(--ok)]">
                              {item.completedAt ? format(new Date(item.completedAt), 'dd MMM yyyy, hh:mm a') : '—'}
                            </td>
                            <td className="py-3.5 px-4 text-[var(--ink-2)] truncate max-w-[140px]">
                              {item.partsUsed || '—'}
                            </td>
                            <td className="py-3.5 px-4 text-[var(--ink-2)] truncate max-w-[140px]">
                              {item.remarks || '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => navigate(`/dashboard/repairs/${item.id}`)}
                                className="h-8 px-2.5 rounded-lg border-[var(--line)] text-[var(--brand)] hover:bg-[var(--brand-soft)] font-bold text-xs cursor-pointer"
                              >
                                <Eye className="h-3.5 w-3.5 mr-1" /> View Ticket
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {/* Completed Work Pagination */}
                  <Pagination
                    currentPage={completedPage}
                    totalItems={completedWorkTotal}
                    pageSize={15}
                    onPageChange={setCompletedPage}
                    itemLabel="completed job"
                    itemsLabel="completed jobs"
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. SECTION: TRANSFERS QUEUE                                               */}
      {/* ========================================================================= */}
      {mainSection === 'TRANSFERS' && (
        <div className="space-y-6">
          <Card className="mts-surface-card rounded-3xl border border-[var(--line)] bg-[var(--surface)] shadow-sm overflow-hidden">
            <CardHeader className="p-5 sm:p-6 pb-4 border-b border-[var(--line)]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[var(--warn-soft)] border border-[var(--warn)]/30 flex items-center justify-center text-[var(--warn)] shrink-0">
                  <ArrowRightLeft className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-xl font-black text-[var(--ink)] tracking-tight flex items-center gap-2">
                    <span>Job Transfer Requests</span>
                    {transferRequests.pendingIncomingCount > 0 && (
                      <Badge className="bg-[var(--warn)] text-[var(--ink)] font-black text-xs px-2.5 py-0.5 rounded-full">
                        {transferRequests.pendingIncomingCount} Action Required
                      </Badge>
                    )}
                  </h3>
                  <p className="text-xs text-[var(--ink-2)] font-medium">
                    Handover requests between technicians for micro-soldering, board rework, or scheduling assistance
                  </p>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-5 sm:p-6 space-y-6">
              {/* Incoming Requests */}
              <div className="space-y-3">
                <h4 className="font-extrabold text-sm text-[var(--ink)] flex items-center gap-2">
                  <span>Incoming Transfers Awaiting Your Decision</span>
                  <Badge variant="outline" className="text-[10px] font-bold">
                    {transferRequests.incoming.length}
                  </Badge>
                </h4>

                {transferRequests.incoming.length === 0 ? (
                  <div className="py-8 text-center border border-dashed border-[var(--line)] rounded-2xl bg-[var(--raised)] text-[var(--ink-3)] text-xs">
                    No incoming transfer requests.
                  </div>
                ) : (
                  <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {paginatedIncomingTransfers.map((transfer) => {
                      const isPending = transfer.status === 'PENDING';
                      return (
                        <div
                          key={transfer.id}
                          className="mts-surface-secondary bg-[var(--surface)] rounded-2xl p-4 border border-[var(--line)] shadow-sm flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-bold text-xs bg-[var(--ink)] text-[var(--surface)] px-2.5 py-0.5 rounded-md">
                                #{transfer.repairNumber}
                              </span>
                              <Badge className={cn(
                                "text-[10px] font-bold px-2 py-0.5 rounded-full",
                                isPending
                                  ? "bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30"
                                  : transfer.status === 'ACCEPTED'
                                    ? "bg-[var(--ok-soft)] text-[var(--ok)]"
                                    : "bg-[var(--bad-soft)] text-[var(--bad)]"
                              )}>
                                {transfer.status}
                              </Badge>
                            </div>

                            <div className="text-xs text-[var(--ink-2)]">
                              <span className="font-semibold text-[var(--ink-3)]">Transferred from:</span>{' '}
                              <strong className="text-[var(--ink)]">{transfer.senderTechnicianName || 'Technician'}</strong>
                            </div>

                            <p className="text-xs text-[var(--ink-2)] bg-[var(--raised)] p-2.5 rounded-xl border border-[var(--line)]">
                              <b className="text-[var(--ink)]">Reason:</b> {transfer.reason}
                            </p>
                          </div>

                          {isPending && (
                            <div className="flex items-center gap-2 pt-2 border-t border-[var(--line)]">
                              <Button
                                size="sm"
                                disabled={respondingTransferId === transfer.id}
                                onClick={() => handleRespondTransfer(transfer.id, 'ACCEPT')}
                                className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-9 cursor-pointer"
                              >
                                {respondingTransferId === transfer.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}
                                Accept Job
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={respondingTransferId === transfer.id}
                                onClick={() => handleRespondTransfer(transfer.id, 'REJECT')}
                                className="flex-1 rounded-xl border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--bad-soft)] hover:text-[var(--bad)] font-bold text-xs h-9 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5 mr-1" />
                                Decline
                              </Button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <Pagination
                    currentPage={incomingTransfersPage}
                    totalItems={transferRequests.incoming.length}
                    pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                    onPageChange={setIncomingTransfersPage}
                    itemLabel="incoming transfer"
                    itemsLabel="incoming transfers"
                    hideNavigationOnSinglePage
                  />
                  </div>
                )}
              </div>

              {/* Outgoing Requests */}
              <div className="space-y-3 pt-4 border-t border-[var(--line)]">
                <h4 className="font-extrabold text-sm text-[var(--ink)] flex items-center gap-2">
                  <span>Your Outgoing Transfer Requests</span>
                  <Badge variant="outline" className="text-[10px] font-bold">
                    {transferRequests.outgoing.length}
                  </Badge>
                </h4>

                {transferRequests.outgoing.length === 0 ? (
                  <div className="py-6 text-center border border-dashed border-[var(--line)] rounded-2xl bg-[var(--raised)] text-[var(--ink-3)] text-xs">
                    No outgoing transfer requests logged.
                  </div>
                ) : (
                  <div className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {paginatedOutgoingTransfers.map((transfer) => (
                      <div
                        key={transfer.id}
                        className="mts-surface-secondary bg-[var(--surface)] rounded-2xl p-4 border border-[var(--line)] shadow-sm space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-xs bg-[var(--ink)] text-[var(--surface)] px-2.5 py-0.5 rounded-md">
                            #{transfer.repairNumber}
                          </span>
                          <Badge className="text-[10px] font-bold">
                            {transfer.status}
                          </Badge>
                        </div>
                        <div className="text-xs text-[var(--ink-2)]">
                          <span className="text-[var(--ink-3)]">Target Specialist:</span>{' '}
                          <strong className="text-[var(--ink)]">{transfer.targetTechnicianName || 'Specialist'}</strong>
                        </div>
                        <p className="text-xs text-[var(--ink-2)] bg-[var(--raised)] p-2.5 rounded-xl border border-[var(--line)]">
                          {transfer.reason}
                        </p>
                      </div>
                    ))}
                  </div>
                  <Pagination
                    currentPage={outgoingTransfersPage}
                    totalItems={transferRequests.outgoing.length}
                    pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                    onPageChange={setOutgoingTransfersPage}
                    itemLabel="outgoing transfer"
                    itemsLabel="outgoing transfers"
                    hideNavigationOnSinglePage
                  />
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 7. MODALS                                                                 */}
      {/* ========================================================================= */}

      {/* A. Update Repair Progress Modal */}
      <Dialog open={isUpdateModalOpen} onOpenChange={setIsUpdateModalOpen}>
        <DialogContent className="mts-modal-surface max-w-md w-full max-h-[90vh] overflow-y-auto rounded-3xl p-5 sm:p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)] text-[var(--ink)] space-y-4">
          <DialogHeader>
            <DialogTitle className="text-xl font-extrabold text-[var(--ink)]">
              Update Repair #{selectedRepair?.repairNumber}
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Log technical progress, spare parts used, target due date, and updated status.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Repair Status</Label>
              <Select value={updateForm.status} onValueChange={(val) => setUpdateForm(prev => ({ ...prev, status: val }))}>
                <SelectTrigger className="mts-input-surface h-11 rounded-2xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-bold">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="mts-modal-surface rounded-2xl">
                  {TECHNICIAN_ALLOWED_STATUSES.map(s => (
                    <SelectItem key={s.value} value={s.value} className="text-xs font-bold py-2">
                      <div className="flex flex-col">
                        <span>{s.label}</span>
                        <span className="text-[10px] text-[var(--ink-3)] font-normal">{s.desc}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Repaired Callout Note */}
            {updateForm.status === 'REPAIRED' && (
              <div className="bg-[var(--ok-soft)] border border-[var(--ok)]/30 rounded-2xl p-3.5 text-xs text-[var(--ok)] space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-[var(--ok)]">
                  <CheckCircle2 className="h-4 w-4 text-[var(--ok)] shrink-0" />
                  <span>Technical Work Complete</span>
                </div>
                <p className="text-[11px] text-[var(--ok)] leading-relaxed">
                  Marking as <strong>Repaired</strong> completes bench diagnostic work. This job will move to your Completed list and hand over to Reception / Management for delivery notification.
                </p>
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Estimated Target Due Date</Label>
              <Input
                type="date"
                value={updateForm.expectedCompletionDate}
                onChange={e => setUpdateForm(prev => ({ ...prev, expectedCompletionDate: e.target.value }))}
                className="mts-input-surface h-11 rounded-2xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-medium"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Spare Parts Used</Label>
              <Input
                placeholder="e.g. OLED Display Panel, Battery 4000mAh, PMIC chip"
                value={updateForm.partsUsed}
                onChange={e => setUpdateForm(prev => ({ ...prev, partsUsed: e.target.value }))}
                className="mts-input-surface h-11 rounded-2xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-medium"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Technical Progress Remarks</Label>
              <Textarea
                placeholder="Notes on component replacements, soldering, current consumption, testing results..."
                value={updateForm.note}
                onChange={e => setUpdateForm(prev => ({ ...prev, note: e.target.value }))}
                className="mts-input-surface min-h-[90px] rounded-2xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-medium p-3"
              />
            </div>
          </div>

          <DialogFooter className="flex flex-row items-center gap-2 pt-3 border-t border-[var(--line)]">
            <Button
              variant="outline"
              onClick={() => setIsUpdateModalOpen(false)}
              className="mts-btn-secondary flex-1 rounded-2xl h-11 text-xs font-bold border-[var(--line)] text-[var(--ink-2)]"
            >
              Cancel
            </Button>
            <Button
              disabled={submittingUpdate}
              onClick={submitStatusUpdate}
              className="mts-btn-primary flex-1 rounded-2xl h-11 text-xs font-bold cursor-pointer"
            >
              {submittingUpdate ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save Progress"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* B. Transfer Modal */}
      <Dialog open={isTransferModalOpen} onOpenChange={setIsTransferModalOpen}>
        <DialogContent className="mts-modal-surface max-w-md w-full rounded-3xl p-5 sm:p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)] text-[var(--ink)] space-y-4">
          <DialogHeader>
            <DialogTitle className="text-xl font-extrabold text-[var(--ink)]">
              Transfer Repair Case
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Request handover of job #{selectedRepair?.repairNumber} to another technician.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Target Specialist</Label>
              <Select value={transferForm.targetTechnicianId} onValueChange={(val) => setTransferForm(prev => ({ ...prev, targetTechnicianId: val }))}>
                <SelectTrigger className="h-11 rounded-2xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-bold">
                  <SelectValue placeholder="Select Technician" />
                </SelectTrigger>
                <SelectContent className="rounded-2xl">
                  {technicians.map(t => (
                    <SelectItem key={t.id} value={t.id} className="text-xs font-bold py-2">
                      {t.name} ({t.role.replace(/_/g, ' ')})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold text-[var(--ink-2)]">Reason for Transfer</Label>
              <Textarea
                placeholder="Reason for transferring (e.g. specialized micro-soldering or thermal imaging required)..."
                value={transferForm.reason}
                onChange={e => setTransferForm(prev => ({ ...prev, reason: e.target.value }))}
                className="min-h-[100px] rounded-2xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-medium p-3"
              />
            </div>
          </div>

          <DialogFooter className="flex flex-row items-center gap-2 pt-3 border-t border-[var(--line)]">
            <Button
              variant="outline"
              onClick={() => setIsTransferModalOpen(false)}
              className="flex-1 rounded-2xl h-11 text-xs font-bold border-[var(--line)] text-[var(--ink-2)]"
            >
              Cancel
            </Button>
            <Button
              disabled={submittingTransfer}
              onClick={submitTransferRequest}
              className="flex-1 rounded-2xl bg-[var(--warn)] hover:bg-[var(--warn)] text-[var(--ink)] font-black h-11 text-xs cursor-pointer"
            >
              {submittingTransfer ? <Loader2 className="h-4 w-4 animate-spin" /> : "Dispatch Transfer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* C. Notes Modal */}
      <Dialog open={isNotesModalOpen} onOpenChange={setIsNotesModalOpen}>
        <DialogContent className="mts-modal-surface max-w-lg w-full max-h-[90vh] flex flex-col rounded-3xl p-5 sm:p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)] text-[var(--ink)] space-y-4">
          <DialogHeader>
            <DialogTitle className="text-xl font-extrabold text-[var(--ink)]">
              Diagnostic Notes — #{selectedRepair?.repairNumber}
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--ink-2)]">
              Internal workbench notes, test findings, and technical remarks.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto max-h-[300px] space-y-2.5 pr-1">
            {loadingNotes ? (
              <div className="py-8 text-center text-xs text-[var(--ink-3)]">Loading diagnostic notes...</div>
            ) : repairNotes.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--ink-3)] bg-[var(--raised)] rounded-2xl">
                No diagnostic notes logged yet.
              </div>
            ) : (
              repairNotes.map((note: any) => (
                <div key={note.id} className="mts-surface-secondary bg-[var(--raised)] p-3 rounded-2xl border border-[var(--line)] space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-[var(--ink)]">{note.technician?.name || note.authorName || 'Staff'}</span>
                    <span className="text-[10px] text-[var(--ink-3)]">{formatTimeAgo(note.createdAt, tickerTime)}</span>
                  </div>
                  <p className="text-xs text-[var(--ink-2)] font-medium whitespace-pre-wrap">{note.note}</p>
                </div>
              ))
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-[var(--line)]">
            <Textarea
              placeholder="Type internal diagnostic or repair note..."
              value={newNoteContent}
              onChange={e => setNewNoteContent(e.target.value)}
              className="mts-input-surface min-h-[80px] rounded-2xl border-[var(--line)] bg-[var(--raised)] text-[var(--ink)] text-xs font-medium p-3"
            />
            <Button
              disabled={submittingNote || !newNoteContent.trim()}
              onClick={submitNote}
              className="mts-btn-primary w-full rounded-2xl h-11 text-xs font-bold cursor-pointer"
            >
              {submittingNote ? <Loader2 className="h-4 w-4 animate-spin" /> : "Post Note"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* D. Notification Center Modal */}
      <Dialog open={isNotificationCenterOpen} onOpenChange={setIsNotificationCenterOpen}>
        <DialogContent className="mts-modal-surface max-w-lg w-full max-h-[85vh] flex flex-col rounded-3xl p-5 sm:p-6 border border-[var(--line)] shadow-2xl bg-[var(--surface)] text-[var(--ink)] space-y-4">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <DialogTitle className="text-xl font-extrabold text-[var(--ink)]">Alerts & Priority Feed</DialogTitle>
              {unreadNotificationCount > 0 && (
                <Button size="sm" variant="ghost" onClick={handleMarkAllNotificationsRead} className="rounded-xl text-[11px] font-bold text-[var(--brand)]">
                  Mark all read
                </Button>
              )}
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 max-h-[420px]">
            {notifications.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--ink-3)] bg-[var(--raised)] rounded-2xl">
                No notifications recorded.
              </div>
            ) : (
              paginatedNotifications.map((notif: any) => {
                const isUrgent = notif.type === 'REPAIR_URGENT' || String(notif.title || '').includes('Urgent');
                return (
                  <div
                    key={notif.id}
                    onClick={() => {
                      if (!notif.isRead) handleMarkNotificationRead(notif.id);
                      if (notif.repairId) {
                        setIsNotificationCenterOpen(false);
                        navigate(`/dashboard/repairs/${notif.repairId}`);
                      }
                    }}
                    className={cn(
                      "p-3.5 rounded-2xl border transition-all cursor-pointer flex items-start gap-3",
                      notif.isRead
                        ? "bg-[var(--surface)] border-[var(--line)] opacity-80"
                        : "bg-[var(--brand-soft)] border-[var(--brand)]/30 shadow-xs"
                    )}
                  >
                    <div className={cn(
                      "w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-0.5",
                      isUrgent ? "bg-rose-600 text-white" : "bg-[var(--brand-soft)] text-[var(--brand)]"
                    )}>
                      <Bell className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-xs font-black truncate text-[var(--ink)]">{notif.title}</h4>
                        <span className="text-[10px] text-[var(--ink-3)] shrink-0 font-mono">{formatTimeAgo(notif.createdAt, tickerTime)}</span>
                      </div>
                      <p className="text-xs text-[var(--ink-2)] font-medium break-words">{notif.message}</p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {notifications.length > 0 && (
            <Pagination
              compact
              hideNavigationOnSinglePage
              currentPage={notificationsPage}
              totalItems={notifications.length}
              pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
              onPageChange={setNotificationsPage}
              itemLabel="alert"
              itemsLabel="alerts"
            />
          )}

          <DialogFooter className="pt-2 border-t border-[var(--line)]">
            <Button
              variant="outline"
              onClick={() => setIsNotificationCenterOpen(false)}
              className="w-full rounded-2xl h-10 text-xs font-bold border-[var(--line)] text-[var(--ink-2)]"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
