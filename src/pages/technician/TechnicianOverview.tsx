import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Wrench,
  Cpu,
  Clock,
  Flame,
  AlertTriangle,
  Calendar,
  CalendarDays,
  Layers,
  CheckCheck,
  CheckCircle2,
  ArrowRightLeft,
  Eye,
  Loader2,
  ArrowUpRight,
  TrendingUp,
  Package,
  AlertCircle,
  ExternalLink,
  Smartphone,
  Tablet,
  Laptop,
  Tv,
  HelpCircle,
  Zap,
  Check,
  X
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import { formatTimeAgo } from '@/lib/timeUtils';
import { getNepalCalendarInfo } from '@/lib/nepalDate';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import TechnicianHeader from './TechnicianHeader';
import { formatDeviceName } from '@/lib/device';
import {
  detectDeviceCategory,
  getPriorityMeta,
  STATUS_STYLES,
  TECHNICIAN_ALLOWED_STATUSES,
  DEVICE_CATEGORIES
} from './types';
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
import { TechnicianOverviewSkeleton } from './TechnicianSkeletons';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { Tooltip } from '@/components/ui/tooltip';

export default function TechnicianOverview() {
  const { user } = useAuthStore();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [repairs, setRepairs] = useState<any[]>([]);
  const [serverStats, setServerStats] = useState<any>(null);
  const [transferRequests, setTransferRequests] = useState<{ incoming: any[]; outgoing: any[]; pendingIncomingCount: number }>({
    incoming: [],
    outgoing: [],
    pendingIncomingCount: 0,
  });
  const [attendanceOverview, setAttendanceOverview] = useState<{
    todayStatus: string | null;
    checkInTime: string | null;
    checkOutTime: string | null;
    totalHoursWorked: string | null;
    monthlyStats: { presentDays: number; absentDays: number; totalDays: number; attendanceRate: number };
    loading: boolean;
    error: string | null;
  }>({
    todayStatus: null,
    checkInTime: null,
    checkOutTime: null,
    totalHoursWorked: null,
    monthlyStats: { presentDays: 0, absentDays: 0, totalDays: 0, attendanceRate: 100 },
    loading: true,
    error: null,
  });

  const [respondingTransferId, setRespondingTransferId] = useState<string | null>(null);
  const [pendingTransferPage, setPendingTransferPage] = useState(1);
  const fetchSeqRef = useRef(0);

  // Quick Action Modal states for urgent alerts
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

  // Fetch Dashboard Data
  const fetchOverviewData = useCallback(async (isBackground = false) => {
    if (!user?.id) return;
    const reqSeq = ++fetchSeqRef.current;
    try {
      if (!isBackground) {
        setLoading(true);
        setOverviewError(null);
      }

      const [repairsRes, statsRes, transfersRes] = await Promise.allSettled([
        api.get('/repairs', { params: { assignedToMe: 'true' } }),
        api.get('/repairs/stats'),
        api.get('/repair-transfers/my-requests'),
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
        setOverviewError(null);
      } else if (statsRes.status === 'rejected') {
        setOverviewError('Unable to load assigned workbench metrics. Please retry.');
      }

      if (statsRes.status === 'fulfilled' && statsRes.value) {
        setServerStats(statsRes.value);
      }

      if (transfersRes.status === 'fulfilled' && transfersRes.value) {
        setTransferRequests({
          incoming: transfersRes.value.incoming || [],
          outgoing: transfersRes.value.outgoing || [],
          pendingIncomingCount: transfersRes.value.pendingIncomingCount || 0,
        });
      }
    } catch (err: any) {
      if (reqSeq !== fetchSeqRef.current) return;
      if (err?.isSessionExpired || err?.status === 401 || !useAuthStore.getState().token) {
        return;
      }
      console.error('[TECHNICIAN OVERVIEW FETCH ERROR]', err);
      setOverviewError(err?.message || 'Failed to load technician overview.');
    } finally {
      if (reqSeq === fetchSeqRef.current && !isBackground) setLoading(false);
    }
  }, [user?.id]);

  // Fetch Attendance Integration
  const fetchMyAttendance = useCallback(async () => {
    try {
      setAttendanceOverview(prev => ({ ...prev, loading: true, error: null }));
      const [res, timeRes] = await Promise.allSettled([
        api.get('/attendance/my'),
        api.get('/attendance/server-time'),
      ]);

      if (res.status === 'fulfilled' && res.value) {
        const data = res.value;
        let todayStatus = data.todayRecord?.status || null;
        let checkInTime = data.todayRecord?.checkInTime || null;
        let checkOutTime = data.todayRecord?.checkOutTime || null;
        let totalHours = null;

        if (checkInTime && checkOutTime) {
          const diffMs = new Date(checkOutTime).getTime() - new Date(checkInTime).getTime();
          const hrs = (diffMs / (1000 * 60 * 60)).toFixed(1);
          totalHours = `${hrs} hrs`;
        } else if (checkInTime) {
          const nowTime = timeRes.status === 'fulfilled' && timeRes.value?.serverTimeUtc
            ? new Date(timeRes.value.serverTimeUtc).getTime()
            : Date.now();
          const diffMs = Math.max(0, nowTime - new Date(checkInTime).getTime());
          const hrs = (diffMs / (1000 * 60 * 60)).toFixed(1);
          totalHours = `${hrs} hrs (active)`;
        }

        const present = data.summary?.presentDays || 0;
        const total = data.summary?.workingDaysInMonth || 26;
        const absent = Math.max(0, (data.summary?.absentDays || 0));
        const rate = total > 0 ? Math.round((present / total) * 100) : 100;

        setAttendanceOverview({
          todayStatus,
          checkInTime,
          checkOutTime,
          totalHoursWorked: totalHours,
          monthlyStats: { presentDays: present, absentDays: absent, totalDays: total, attendanceRate: rate },
          loading: false,
          error: null,
        });
      } else {
        setAttendanceOverview(prev => ({
          ...prev,
          loading: false,
          error: 'Could not load attendance records.',
        }));
      }
    } catch {
      setAttendanceOverview(prev => ({
        ...prev,
        loading: false,
        error: 'Could not load attendance records.',
      }));
    }
  }, []);

  useEffect(() => {
    fetchOverviewData();
    fetchMyAttendance();
  }, [fetchOverviewData, fetchMyAttendance]);

  // Real-time synchronization
  useRealtimeSync(['repair', 'repair_log', 'repair_transfer', 'attendance'], () => {
    fetchOverviewData(true);
    fetchMyAttendance();
  });

  // Calculate High-level Dashboard Metrics
  const metrics = useMemo(() => {
    const activeList = repairs.filter(r =>
      !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(r.status)
    );

    const pendingCount = repairs.filter(r => r.status === 'PENDING').length;
    const inProgressCount = repairs.filter(r => ['IN_PROCESS', 'IN_PROGRESS', 'DIAGNOSING'].includes(r.status)).length;
    const waitingForPartsCount = repairs.filter(r => r.status === 'WAITING_FOR_PARTS').length;
    const testingCount = repairs.filter(r => r.status === 'TESTING').length;
    const repairedLifetime = serverStats?.userAssigned?.completedTotal ?? repairs.filter(r => ['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'REPROBLEM_FIXED'].includes(r.status)).length;
    const completedToday = serverStats?.userAssigned?.completedToday ?? 0;
    const completedThisWeek = serverStats?.userAssigned?.completedThisWeek ?? 0;
    const completedThisMonth = serverStats?.userAssigned?.completedThisMonth ?? 0;

    const overdueRepairs = activeList.filter(r => {
      if (!r.expectedCompletionDate) return false;
      return new Date(r.expectedCompletionDate).getTime() < Date.now();
    });

    const urgentRepairs = activeList.filter(r => {
      const tier = getPriorityMeta(r).tier;
      return tier === 'URGENT' || tier === 'HIGH';
    });

    // Category breakdown
    const categoryCounts: Record<string, number> = {
      IPHONE: 0,
      SMARTPHONE: 0,
      IPAD: 0,
      TABLET: 0,
      LAPTOP: 0,
      TV: 0,
    };

    activeList.forEach(r => {
      const cat = detectDeviceCategory(r);
      if (categoryCounts[cat] !== undefined) {
        categoryCounts[cat]++;
      }
    });

    return {
      totalActive: activeList.length,
      pendingCount,
      inProgressCount,
      waitingForPartsCount,
      testingCount,
      repairedLifetime,
      completedToday,
      completedThisWeek,
      completedThisMonth,
      overdueCount: overdueRepairs.length,
      overdueRepairs,
      urgentRepairs,
      categoryCounts,
      pendingTransfers: transferRequests.pendingIncomingCount,
    };
  }, [repairs, serverStats, transferRequests]);

  const pendingIncomingTransfers = useMemo(
    () => transferRequests.incoming.filter((t) => t.status === 'PENDING'),
    [transferRequests.incoming]
  );

  useEffect(() => {
    setPendingTransferPage((prev) => clampPage(prev, pendingIncomingTransfers.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [pendingIncomingTransfers.length]);

  const { data: paginatedPendingIncomingTransfers } = useMemo(
    () => paginateArray(pendingIncomingTransfers, pendingTransferPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [pendingIncomingTransfers, pendingTransferPage]
  );

  // Handle Transfer Responses
  const handleRespondTransfer = async (transferId: string, action: 'ACCEPT' | 'REJECT') => {
    setRespondingTransferId(transferId);
    try {
      await api.post(`/repair-transfers/${transferId}/respond`, { action });
      toast.success(action === 'ACCEPT' ? 'Transfer accepted into your bench.' : 'Transfer declined.');
      fetchOverviewData(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to respond to transfer.');
    } finally {
      setRespondingTransferId(null);
    }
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
      toast.success(`Repair #${selectedRepair.repairNumber} updated successfully.`);
      setIsUpdateModalOpen(false);
      fetchOverviewData(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to update repair.');
    } finally {
      setSubmittingUpdate(false);
    }
  };

  if (loading && repairs.length === 0) {
    return <TechnicianOverviewSkeleton />;
  }

  if (overviewError && repairs.length === 0) {
    return (
      <div className="space-y-6 pb-20 max-w-7xl mx-auto px-2 sm:px-4">
        <div className="mts-surface-card rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/30 p-8 text-center space-y-3">
          <AlertCircle className="h-9 w-9 mx-auto text-[var(--status-danger)]" />
          <h3 className="text-base font-bold text-[var(--text-primary)]">{overviewError}</h3>
          <Button
            variant="accent"
            size="sm"
            onClick={() => fetchOverviewData(false)}
            className="rounded-xl text-xs font-semibold h-9 px-4 cursor-pointer"
          >
            Retry Loading Bench
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-20 max-w-7xl mx-auto px-2 sm:px-4">
      {/* 1. Header with dynamic greeting, NPT live clock, Bench Active badge */}
      <TechnicianHeader
        title="Technician Dashboard Overview"
        subtitle="High-level operational metrics, performance summary, and urgent triage queue."
        onRefresh={() => fetchOverviewData(true)}
        isRefreshing={loading}
        actions={
          <Button
            variant="accent"
            onClick={() => navigate('/technician/repairs')}
            className="rounded-xl font-semibold text-xs h-9 px-3.5 shadow-xs cursor-pointer"
          >
            <Wrench className="h-3.5 w-3.5 mr-1.5" />
            <span>Repairs Bench</span>
            <ArrowRightLeft className="h-3.5 w-3.5 ml-1.5 opacity-70" />
          </Button>
        }
      />

      {/* 2. 6-Card Dashboard Metric Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4">
        {/* Total Active Repairs */}
        <div
          onClick={() => navigate('/technician/repairs?tab=ACTIVE')}
          className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-xs hover:border-[var(--accent-border)] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-subtle)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] border border-[var(--accent-border)] flex items-center justify-center group-hover:scale-105 transition-transform">
              <Wrench className="h-4 w-4" />
            </div>
            <Badge variant="outline" className="text-[10px] font-semibold bg-[var(--accent-subtle)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] border-[var(--accent-border)]">
              Active Bench
            </Badge>
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums">
              {metrics.totalActive}
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mt-0.5">Total Active Repairs</div>
          </div>
        </div>

        {/* Pending Repairs */}
        <div
          onClick={() => navigate('/technician/repairs?tab=PENDING')}
          className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-xs hover:border-[var(--accent-border)] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-9 h-9 rounded-xl bg-[var(--surface-secondary)] text-[var(--text-secondary)] border border-[var(--border-default)] flex items-center justify-center group-hover:scale-105 transition-transform">
              <Clock className="h-4 w-4" />
            </div>
            <Badge variant="outline" className="text-[10px] font-semibold bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--border-default)]">
              Unstarted
            </Badge>
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums">
              {metrics.pendingCount}
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mt-0.5">Pending Repairs</div>
          </div>
        </div>

        {/* In Progress */}
        <div
          onClick={() => navigate('/technician/repairs?tab=IN_PROCESS')}
          className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-xs hover:border-[var(--accent-border)] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-9 h-9 rounded-xl bg-[var(--status-info-bg)] text-[var(--status-info)] border border-[var(--status-info-border)] flex items-center justify-center group-hover:scale-105 transition-transform">
              <Cpu className="h-4 w-4" />
            </div>
            <Badge variant="outline" className="text-[10px] font-semibold bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]">
              Bench Active
            </Badge>
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums">
              {metrics.inProgressCount + metrics.testingCount}
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mt-0.5">In Progress / QA</div>
          </div>
        </div>

        {/* Completed Repairs */}
        <div
          onClick={() => navigate('/technician/repairs?tab=REPAIRED')}
          className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-xs hover:border-[var(--status-success-border)] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-9 h-9 rounded-xl bg-[var(--status-success-bg)] text-[var(--status-success)] border border-[var(--status-success-border)] flex items-center justify-center group-hover:scale-105 transition-transform">
              <CheckCheck className="h-4 w-4" />
            </div>
            <Badge variant="outline" className="text-[10px] font-semibold bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)] tabular-nums">
              {metrics.completedToday} Today
            </Badge>
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums">
              {metrics.repairedLifetime}
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mt-0.5">Completed Work</div>
          </div>
        </div>

        {/* Waiting for Parts */}
        <div
          onClick={() => navigate('/technician/repairs?tab=WAITING_FOR_PARTS')}
          className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-xs hover:border-[var(--status-warning-border)] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-9 h-9 rounded-xl bg-[var(--status-warning-bg)] text-[var(--status-warning)] border border-[var(--status-warning-border)] flex items-center justify-center group-hover:scale-105 transition-transform">
              <Package className="h-4 w-4" />
            </div>
            <Badge variant="outline" className="text-[10px] font-semibold bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]">
              Stock Wait
            </Badge>
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums">
              {metrics.waitingForPartsCount}
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mt-0.5">Waiting for Parts</div>
          </div>
        </div>

        {/* Pending Transfers */}
        <div
          onClick={() => navigate('/technician/transfers')}
          className={cn(
            "mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-xs transition-all cursor-pointer group",
            metrics.pendingTransfers > 0
              ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/40"
              : "hover:border-[var(--accent-border)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <div className={cn(
              "w-9 h-9 rounded-xl flex items-center justify-center border group-hover:scale-105 transition-transform",
              metrics.pendingTransfers > 0
                ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]"
                : "bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--border-default)]"
            )}>
              <ArrowRightLeft className="h-4 w-4" />
            </div>
            <Badge variant="outline" className={cn(
              "text-[10px] font-semibold border",
              metrics.pendingTransfers > 0
                ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]"
                : "bg-[var(--surface-secondary)] text-[var(--text-muted)] border-[var(--border-default)]"
            )}>
              {metrics.pendingTransfers > 0 ? 'Action Req' : 'Handoffs'}
            </Badge>
          </div>
          <div>
            <div className={cn(
              "text-2xl sm:text-3xl font-black tabular-nums",
              metrics.pendingTransfers > 0 ? "text-[var(--status-danger)]" : "text-[var(--text-primary)]"
            )}>
              {metrics.pendingTransfers}
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mt-0.5">Pending Transfers</div>
          </div>
        </div>
      </div>

      {/* 3. Urgent Alerts & Priority Action Queue */}
      {(metrics.urgentRepairs.length > 0 || metrics.overdueCount > 0 || metrics.pendingTransfers > 0) && (
        <Card className="mts-surface-card rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/20 shadow-xs overflow-hidden">
          <CardHeader className="p-4 sm:p-5 pb-3 border-b border-[var(--status-danger-border)] flex flex-row items-center justify-between gap-3 space-y-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[var(--status-danger)] text-white flex items-center justify-center shadow-xs">
                <AlertTriangle className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base sm:text-lg font-bold text-[var(--text-primary)] flex items-center gap-2">
                  <span>Urgent Action Required</span>
                  <Badge className="bg-[var(--status-danger)] text-white font-bold text-[10px] px-2 py-0.5 rounded-md border-0 tabular-nums">
                    {metrics.urgentRepairs.length + metrics.overdueCount + metrics.pendingTransfers} Items
                  </Badge>
                </CardTitle>
                <CardDescription className="text-xs text-[var(--status-danger)] font-medium">
                  High-priority tickets, delayed target deliveries, or incoming handoffs awaiting your response.
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-4 sm:p-5 space-y-4">
            {/* Incoming Transfers Banner */}
            {pendingIncomingTransfers.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--status-danger)]">
                  Transfer Handoffs Awaiting Decision:
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {paginatedPendingIncomingTransfers.map(t => (
                    <div
                      key={t.id}
                      className="mts-surface-card p-3.5 rounded-2xl border border-[var(--status-danger-border)] shadow-xs flex flex-col justify-between gap-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-xs bg-[var(--surface-secondary)] text-[var(--text-primary)] border border-[var(--border-default)] px-2.5 py-0.5 rounded-md">
                          #{t.repairNumber}
                        </span>
                        <span className="text-xs text-[var(--text-muted)]">
                          From: <strong className="text-[var(--text-primary)]">{t.senderTechnicianName || 'Technician'}</strong>
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)] bg-[var(--surface-secondary)] p-2.5 rounded-xl border border-[var(--border-subtle)]">
                        <strong className="text-[var(--text-primary)]">Reason:</strong> {t.reason}
                      </p>
                      <div className="flex items-center gap-2 pt-1">
                        <Button
                          size="sm"
                          disabled={respondingTransferId === t.id}
                          onClick={() => handleRespondTransfer(t.id, 'ACCEPT')}
                          className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-8 cursor-pointer"
                        >
                          {respondingTransferId === t.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}
                          Accept Job
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={respondingTransferId === t.id}
                          onClick={() => handleRespondTransfer(t.id, 'REJECT')}
                          className="flex-1 rounded-xl font-semibold text-xs h-8 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5 mr-1" />
                          Decline
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
                <Pagination
                  compact
                  hideNavigationOnSinglePage
                  currentPage={pendingTransferPage}
                  totalItems={pendingIncomingTransfers.length}
                  pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                  onPageChange={setPendingTransferPage}
                  itemLabel="handoff"
                  itemsLabel="handoffs"
                />
              </div>
            )}

            {/* Urgent & Overdue Repairs Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {metrics.urgentRepairs.slice(0, 6).map((repair) => {
                const priorityMeta = getPriorityMeta(repair);
                const isOverdue = repair.expectedCompletionDate && new Date(repair.expectedCompletionDate).getTime() < Date.now();
                const category = detectDeviceCategory(repair);
                const statusInfo = STATUS_STYLES[repair.status] || {
                  label: repair.status?.replace(/_/g, ' ') || 'Assigned',
                  badge: 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--border-default)]',
                };

                return (
                  <div
                    key={repair.id}
                    className="mts-surface-card p-4 rounded-2xl border shadow-xs flex flex-col justify-between gap-3 min-w-0"
                  >
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="font-mono font-bold text-xs bg-[var(--surface-secondary)] text-[var(--text-primary)] border border-[var(--border-default)] px-2.5 py-0.5 rounded-lg shrink-0">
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
                          {isOverdue && (
                            <Badge className="bg-[var(--status-warning-bg)] text-[var(--status-warning)] border border-[var(--status-warning-border)] font-bold text-[10px] px-2 py-0.5 rounded-md shrink-0">
                              Overdue
                            </Badge>
                          )}
                          <Badge className={cn("text-[10px] font-bold px-2.5 py-0.5 rounded-md border whitespace-nowrap inline-flex items-center shrink-0", statusInfo.badge)}>
                            {statusInfo.label}
                          </Badge>
                        </div>
                      </div>

                      <Tooltip content={formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName} maxWidth="260px">
                        <div className="font-bold text-xs text-[var(--text-primary)] truncate">
                          {formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName}
                        </div>
                      </Tooltip>

                      <Tooltip content={repair.problemDescription || 'Inspection & diagnosis'} maxWidth="300px">
                        <p className="text-xs text-[var(--text-secondary)] line-clamp-2 break-words">
                          {repair.problemDescription || 'Inspection & diagnosis'}
                        </p>
                      </Tooltip>

                      {repair.expectedCompletionDate && (
                        <div className="text-[11px] font-mono font-semibold text-[var(--text-muted)]">
                          Due: {format(new Date(repair.expectedCompletionDate), 'dd MMM yyyy')}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
                      <Button
                        size="sm"
                        variant="accent"
                        onClick={() => handleOpenUpdateModal(repair)}
                        className="flex-1 rounded-xl font-semibold text-xs h-8 cursor-pointer"
                      >
                        Update
                      </Button>
                      <Tooltip content="View Full Ticket">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => navigate(`/dashboard/repairs/${repair.id}`)}
                          className="rounded-xl h-8 px-2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                          aria-label="View Full Ticket"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </Tooltip>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {/* 4. Performance Analytics & Integrated Attendance */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* A. Performance Analytics Summary (2 columns) */}
        <Card className="mts-surface-card lg:col-span-2 rounded-2xl border shadow-xs overflow-hidden">
          <CardHeader className="p-4 sm:p-5 pb-3 border-b border-[var(--border-subtle)] flex flex-row items-center justify-between gap-3 space-y-0">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[var(--status-success-bg)] border border-[var(--status-success-border)] text-[var(--status-success)] flex items-center justify-center">
                <TrendingUp className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base sm:text-lg font-bold text-[var(--text-primary)]">
                  Technician Performance Analytics
                </CardTitle>
                <CardDescription className="text-xs text-[var(--text-muted)]">
                  Authoritative completed work count calculated using Asia/Kathmandu (NPT) time intervals.
                </CardDescription>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/technician/repairs?tab=REPAIRED')}
              className="rounded-xl text-xs font-semibold h-8 px-2.5 cursor-pointer"
            >
              <span>View Completed</span>
              <ArrowUpRight className="h-3.5 w-3.5 ml-1" />
            </Button>
          </CardHeader>

          <CardContent className="p-4 sm:p-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
              <div className="p-4 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border-default)]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--accent-primary)] dark:text-[var(--accent-light)] block">Today (NPT)</span>
                <span className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums block mt-1">
                  {metrics.completedToday}
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">Repaired today</span>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border-default)]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--status-info)] block">This Week</span>
                <span className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums block mt-1">
                  {metrics.completedThisWeek}
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">Monday to today</span>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border-default)]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-secondary)] block">This Month</span>
                <span className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums block mt-1">
                  {metrics.completedThisMonth}
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">Calendar month</span>
              </div>

              <div className="p-4 rounded-2xl bg-[var(--status-success-bg)] border border-[var(--status-success-border)]">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--status-success)] block">Lifetime Total</span>
                <span className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums block mt-1">
                  {metrics.repairedLifetime}
                </span>
                <span className="text-[10px] text-[var(--text-muted)]">Total jobs delivered</span>
              </div>
            </div>

            {/* Category Distribution Bar */}
            <div className="mt-5 pt-5 border-t border-[var(--border-subtle)] space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  Active Workload by Device Category
                </h4>
                <span className="text-xs font-bold text-[var(--accent-primary)] dark:text-[var(--accent-light)] tabular-nums">
                  {metrics.totalActive} Active Devices
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
                {DEVICE_CATEGORIES.filter(c => c.key !== 'ALL').map(cat => {
                  const count = metrics.categoryCounts[cat.key] || 0;
                  const Icon = cat.icon;
                  return (
                    <div
                      key={cat.key}
                      onClick={() => navigate(`/technician/repairs?category=${cat.key}`)}
                      className="p-2.5 rounded-xl border border-[var(--border-default)] hover:border-[var(--accent-border)] transition-all cursor-pointer flex flex-col items-center justify-center text-center gap-1 bg-[var(--surface-secondary)]"
                    >
                      <Icon className="h-4 w-4 text-[var(--text-muted)]" />
                      <span className="text-[10px] font-semibold text-[var(--text-secondary)] truncate w-full">{cat.label}</span>
                      <span className="font-black text-sm text-[var(--text-primary)] tabular-nums">{count}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* B. Integrated Attendance Overview Card */}
        <Card className="mts-surface-card rounded-2xl border shadow-xs overflow-hidden flex flex-col justify-between">
          <CardHeader className="p-4 sm:p-5 pb-3 border-b border-[var(--border-subtle)] flex flex-row items-center justify-between gap-3 space-y-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] flex items-center justify-center">
                <Calendar className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-[var(--text-primary)]">
                  Attendance Overview
                </CardTitle>
                <CardDescription className="text-xs text-[var(--text-muted)]">
                  Today's bench check-in & hours
                </CardDescription>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-4 sm:p-5 space-y-4 flex-1 flex flex-col justify-between">
            {attendanceOverview.loading ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="Loading attendance overview"
                className="space-y-3 flex-1 flex flex-col justify-between"
              >
                <span className="sr-only">Loading attendance overview...</span>
                <div className="space-y-3">
                  <Skeleton className="h-11 w-full rounded-2xl" />
                  <div className="grid grid-cols-2 gap-2">
                    <Skeleton className="h-14 rounded-xl" />
                    <Skeleton className="h-14 rounded-xl" />
                  </div>
                  <Skeleton className="h-14 w-full rounded-2xl" />
                </div>
                <Skeleton className="h-9 w-full rounded-xl mt-2" />
              </div>
            ) : attendanceOverview.error ? (
              <div className="flex-1 flex flex-col items-center justify-center p-4 rounded-2xl bg-[var(--status-danger-bg)]/30 border border-[var(--status-danger-border)] text-center space-y-2.5">
                <AlertCircle className="h-6 w-6 text-[var(--status-danger)]" />
                <p className="text-xs font-semibold text-[var(--status-danger)]">{attendanceOverview.error}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={fetchMyAttendance}
                  className="rounded-xl text-xs font-semibold h-8 cursor-pointer"
                >
                  Retry
                </Button>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  <div className="flex items-center justify-between p-3 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border-default)]">
                    <span className="text-xs font-semibold text-[var(--text-muted)]">Today's Status</span>
                    <Badge className={cn(
                      "font-bold text-xs px-2.5 py-0.5 rounded-md border",
                      attendanceOverview.todayStatus === 'PRESENT' ? "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]" :
                      attendanceOverview.todayStatus === 'HALF_DAY' ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]" :
                      "bg-[var(--surface-primary)] text-[var(--text-secondary)] border-[var(--border-default)]"
                    )}>
                      {attendanceOverview.todayStatus || 'NOT CHECKED IN'}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border-default)]">
                      <span className="text-[10px] text-[var(--text-muted)] font-bold uppercase block">Check In</span>
                      <span className="font-mono font-bold text-[var(--text-primary)] tabular-nums">
                        {attendanceOverview.checkInTime ? format(new Date(attendanceOverview.checkInTime), 'hh:mm a') : '—'}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border-default)]">
                      <span className="text-[10px] text-[var(--text-muted)] font-bold uppercase block">Working Hours</span>
                      <span className="font-mono font-bold text-[var(--text-primary)] tabular-nums">
                        {attendanceOverview.totalHoursWorked || '0 hrs'}
                      </span>
                    </div>
                  </div>

                  <div className="p-3 rounded-2xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent-primary)] dark:text-[var(--accent-light)] block">Monthly Rate</span>
                      <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                        {attendanceOverview.monthlyStats.presentDays} of {attendanceOverview.monthlyStats.totalDays} days
                      </span>
                    </div>
                    <span className="text-xl font-black text-[var(--accent-primary)] dark:text-[var(--accent-light)] font-mono tabular-nums">
                      {attendanceOverview.monthlyStats.attendanceRate}%
                    </span>
                  </div>
                </div>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => navigate('/dashboard/attendance')}
                  className="w-full rounded-xl text-xs font-semibold h-9 cursor-pointer mt-2"
                >
                  <ExternalLink className="h-3.5 w-3.5 mr-1.5" />
                  <span>Open Attendance Hub</span>
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Update Repair Modal */}
      <Dialog open={isUpdateModalOpen} onOpenChange={setIsUpdateModalOpen}>
        <DialogContent className="mts-modal-surface max-w-md w-full rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-[var(--text-primary)]">
              Update Repair #{selectedRepair?.repairNumber}
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--text-muted)]">
              Update status, remarks, and parts used for this device.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 pt-1">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Status</Label>
              <Select value={updateForm.status} onValueChange={(val) => setUpdateForm(prev => ({ ...prev, status: val }))}>
                <SelectTrigger className="mts-input-surface h-10 rounded-xl text-xs font-semibold">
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

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Target Completion Date</Label>
              <Input
                type="date"
                value={updateForm.expectedCompletionDate}
                onChange={e => setUpdateForm(prev => ({ ...prev, expectedCompletionDate: e.target.value }))}
                className="mts-input-surface h-10 rounded-xl text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Spare Parts Used</Label>
              <Input
                placeholder="e.g. OLED Display Assembly, Charging Port Flex"
                value={updateForm.partsUsed}
                onChange={e => setUpdateForm(prev => ({ ...prev, partsUsed: e.target.value }))}
                className="mts-input-surface h-10 rounded-xl text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Technician Remarks</Label>
              <Textarea
                placeholder="Diagnostic findings, rework details..."
                value={updateForm.remarks}
                onChange={e => setUpdateForm(prev => ({ ...prev, remarks: e.target.value }))}
                className="mts-input-surface rounded-xl text-xs min-h-[70px]"
              />
            </div>
          </div>

          <DialogFooter className="flex items-center gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsUpdateModalOpen(false)}
              className="rounded-xl text-xs font-semibold h-9"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              disabled={submittingUpdate}
              onClick={submitStatusUpdate}
              className="rounded-xl text-xs font-semibold h-9"
            >
              {submittingUpdate ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Save Changes'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
