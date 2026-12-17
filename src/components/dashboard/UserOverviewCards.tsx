import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  UserCheck, 
  Calendar, 
  Clock, 
  TrendingUp, 
  CheckCircle2, 
  XCircle, 
  AlertCircle, 
  FileWarning, 
  Wrench, 
  Smartphone, 
  ChevronRight, 
  ArrowUpRight, 
  RotateCcw, 
  Loader2,
  ShieldCheck,
  Check,
  Percent,
  Layers,
  CalendarDays
} from 'lucide-react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/common/StatusBadge';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import { cn } from '@/lib/utils';
import { formatDeviceName } from '@/lib/device';
import { format, parseISO } from 'date-fns';

interface UserOverviewCardsProps {
  className?: string;
}

export default function UserOverviewCards({ className }: UserOverviewCardsProps) {
  const { user } = useAuthStore();
  const navigate = useNavigate();

  // Attendance State
  const [attendanceData, setAttendanceData] = useState<{
    stats: {
      presentCount: number;
      absentCount: number;
      pendingCount: number;
      rejectedCount: number;
      totalMonthRecords: number;
      attendanceRate: number | null;
    } | null;
    latestRecord: any | null;
  }>({
    stats: null,
    latestRecord: null
  });
  const [loadingAttendance, setLoadingAttendance] = useState(true);
  const [attendanceError, setAttendanceError] = useState<string | null>(null);

  // Repair Damage State
  const [damageData, setDamageData] = useState<{
    overview: {
      totalRecords: number;
      thisMonthRecords: number;
      todayRecords: number;
      totalEstimatedCost: number;
      componentBreakdown?: Record<string, number>;
      recentRecords?: any[];
    } | null;
    latestRecord: any | null;
    recentList: any[];
  }>({
    overview: null,
    latestRecord: null,
    recentList: []
  });
  const [loadingDamage, setLoadingDamage] = useState(true);
  const [damageError, setDamageError] = useState<string | null>(null);

  // ============================================================================
  // FETCH ATTENDANCE DATA
  // ============================================================================
  const fetchAttendance = useCallback(async () => {
    setAttendanceError(null);
    try {
      const res: any = await api.get('/attendance/my');
      if (res && (res.stats || res.history)) {
        const stats = res.stats || {
          presentCount: 0,
          absentCount: 0,
          pendingCount: 0,
          rejectedCount: 0,
          totalMonthRecords: 0,
          attendanceRate: 100
        };
        const historyList = Array.isArray(res.history) ? res.history : [];
        const latestRecord = historyList.length > 0 ? historyList[0] : null;

        setAttendanceData({
          stats,
          latestRecord
        });
      } else {
        setAttendanceData({
          stats: {
            presentCount: 0,
            absentCount: 0,
            pendingCount: 0,
            rejectedCount: 0,
            totalMonthRecords: 0,
            attendanceRate: 100
          },
          latestRecord: null
        });
      }
    } catch (err: any) {
      console.error("[USER OVERVIEW ATTENDANCE ERROR]", err);
      setAttendanceError(err?.message || "Unable to load attendance data.");
    } finally {
      setLoadingAttendance(false);
    }
  }, []);

  // ============================================================================
  // FETCH REPAIR DAMAGE DATA
  // ============================================================================
  const fetchDamage = useCallback(async () => {
    setDamageError(null);
    try {
      const [overviewRes, listRes] = await Promise.allSettled([
        api.get('/repair-damage/overview'),
        api.get('/repair-damage?limit=5')
      ]);

      let overview = null;
      let recentList: any[] = [];
      let latestRecord = null;

      if (overviewRes.status === 'fulfilled' && overviewRes.value) {
        overview = overviewRes.value;
      }

      if (listRes.status === 'fulfilled' && listRes.value) {
        const data = listRes.value;
        if (Array.isArray(data.records)) {
          recentList = data.records;
        } else if (Array.isArray(data)) {
          recentList = data;
        }
      }

      if (recentList.length > 0) {
        latestRecord = recentList[0];
      } else if (overview?.recentRecords && overview.recentRecords.length > 0) {
        latestRecord = overview.recentRecords[0];
      }

      setDamageData({
        overview,
        latestRecord,
        recentList
      });
    } catch (err: any) {
      console.error("[USER OVERVIEW DAMAGE ERROR]", err);
      setDamageError(err?.message || "Unable to load repair damage records.");
    } finally {
      setLoadingDamage(false);
    }
  }, []);

  // Initial Load
  useEffect(() => {
    fetchAttendance();
    fetchDamage();
  }, [fetchAttendance, fetchDamage]);

  // Real-time synchronization
  useRealtimeSync(['attendance', 'repairDamage', 'user', 'sync'], () => {
    fetchAttendance();
    fetchDamage();
  });

  // Current Month String
  const currentMonthName = format(new Date(), 'MMMM yyyy');

  // Format Date Safely
  const formatDateDisplay = (dateStr?: string) => {
    if (!dateStr) return '—';
    try {
      const parsed = parseISO(dateStr);
      return format(parsed, 'dd MMM yyyy');
    } catch {
      return dateStr;
    }
  };

  return (
    <div className={cn("grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5", className)}>
      
      {/* ========================================================================= */}
      {/* 1. ATTENDANCE OVERVIEW CARD                                               */}
      {/* ========================================================================= */}
      <Card className="rounded-2xl sm:rounded-3xl border border-[var(--border-default)] mts-shell-card overflow-hidden flex flex-col justify-between">
        <div>
          {/* Card Header */}
          <CardHeader className="p-4 sm:p-6 pb-3 sm:pb-4 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0">
            <div className="flex items-start sm:items-center gap-3 min-w-0 w-full sm:flex-1">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] flex items-center justify-center text-[var(--accent-primary)] dark:text-[var(--accent-light)] shadow-xs shrink-0">
                <UserCheck className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base sm:text-lg font-black text-[var(--text-primary)] tracking-tight break-words">
                    Attendance
                  </h3>
                  <StatusBadge tone="accent" showIcon={false} label={currentMonthName} />
                </div>
                <p className="text-xs text-[var(--text-muted)] font-medium break-words leading-snug mt-0.5">
                  Your verified monthly presence &amp; activity status
                </p>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/dashboard/attendance')}
              className="h-9 sm:h-8.5 px-3 rounded-xl font-bold text-xs gap-1 shrink-0 cursor-pointer w-full sm:w-auto justify-center"
            >
              <span>View Attendance</span>
              <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            </Button>
          </CardHeader>

          {/* Card Content */}
          <CardContent className="p-5 sm:p-6 pt-4 space-y-4">
            {loadingAttendance ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="Loading personal attendance summary"
                className="space-y-3 py-2"
              >
                <span className="sr-only">Loading personal attendance summary...</span>
                <div className="grid grid-cols-1 min-[400px]:grid-cols-3 gap-2.5">
                  <div className="h-18 bg-[var(--skeleton-bg)] rounded-2xl motion-safe:animate-pulse motion-reduce:animate-none" />
                  <div className="h-18 bg-[var(--skeleton-bg)] rounded-2xl motion-safe:animate-pulse motion-reduce:animate-none" />
                  <div className="h-18 bg-[var(--skeleton-bg)] rounded-2xl motion-safe:animate-pulse motion-reduce:animate-none" />
                </div>
                <div className="h-14 bg-[var(--skeleton-bg)] rounded-2xl motion-safe:animate-pulse motion-reduce:animate-none" />
              </div>
            ) : attendanceError ? (
              <div className="p-4 rounded-2xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-center space-y-2">
                <p className="text-xs font-bold text-[var(--status-danger)]">{attendanceError}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={fetchAttendance}
                  className="h-7 px-3 text-[11px] font-bold rounded-lg cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3 mr-1" /> Retry
                </Button>
              </div>
            ) : !attendanceData.stats || (attendanceData.stats.totalMonthRecords === 0 && !attendanceData.latestRecord) ? (
              <div className="p-6 text-center border border-dashed border-[var(--border-default)] rounded-2xl bg-[var(--surface-secondary)] space-y-1.5">
                <CalendarDays className="h-8 w-8 mx-auto text-[var(--text-muted)] opacity-60" />
                <p className="text-xs font-bold text-[var(--text-primary)]">No attendance records yet.</p>
                <p className="text-[11px] text-[var(--text-muted)] font-medium max-w-xs mx-auto">
                  Your daily presence records will appear here as soon as attendance is recorded for this month.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {/* 3 Metrics Grid */}
                <div className="grid grid-cols-1 min-[400px]:grid-cols-3 gap-2.5 sm:gap-3">
                  {/* Present Days */}
                  <div className="p-3 sm:p-3.5 rounded-2xl bg-[var(--status-success-bg)] border border-[var(--status-success-border)] text-center space-y-0.5 min-w-0">
                    <span className="text-[10px] font-extrabold text-[var(--status-success)] uppercase tracking-wider block">
                      Present
                    </span>
                    <strong className="text-xl sm:text-2xl font-black text-[var(--status-success)] tabular-nums block">
                      {attendanceData.stats.presentCount}
                    </strong>
                    <span className="text-[10px] font-semibold text-[var(--text-muted)] block">
                      Days on duty
                    </span>
                  </div>

                  {/* Absent Days */}
                  <div className="p-3 sm:p-3.5 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border-default)] text-center space-y-0.5 min-w-0">
                    <span className="text-[10px] font-extrabold text-[var(--text-muted)] uppercase tracking-wider block">
                      Absent
                    </span>
                    <strong className={cn(
                      "text-xl sm:text-2xl font-black tabular-nums block",
                      attendanceData.stats.absentCount > 0 ? "text-[var(--status-danger)]" : "text-[var(--text-primary)]"
                    )}>
                      {attendanceData.stats.absentCount}
                    </strong>
                    <span className="text-[10px] font-semibold text-[var(--text-muted)] block">
                      Days off duty
                    </span>
                  </div>

                  {/* Rate / Percentage */}
                  <div className="p-3 sm:p-3.5 rounded-2xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-center space-y-0.5 min-w-0">
                    <span className="text-[10px] font-extrabold text-[var(--accent-primary)] dark:text-[var(--accent-light)] uppercase tracking-wider block">
                      Rate
                    </span>
                    <strong className="text-xl sm:text-2xl font-black text-[var(--accent-primary)] dark:text-[var(--accent-light)] tabular-nums block">
                      {attendanceData.stats.attendanceRate !== null ? `${attendanceData.stats.attendanceRate}%` : '—'}
                    </strong>
                    <span className="text-[10px] font-semibold text-[var(--text-muted)] block">
                      Monthly score
                    </span>
                  </div>
                </div>

                {/* Latest Attendance Status Strip */}
                <div className="p-3 sm:p-3.5 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border-default)] flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-[var(--surface-primary)] border border-[var(--border-default)] flex items-center justify-center text-[var(--text-secondary)] shrink-0">
                      <Clock className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-extrabold text-[var(--text-muted)] uppercase tracking-wider block truncate">
                        Latest Attendance
                      </span>
                      <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                        {attendanceData.latestRecord?.date ? formatDateDisplay(attendanceData.latestRecord.date) : 'Today'}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 flex items-center gap-2">
                    <StatusBadge
                      status={attendanceData.latestRecord?.status || 'NOT MARKED'}
                      kind="generic"
                    />
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </div>
      </Card>

      {/* ========================================================================= */}
      {/* 2. REPAIR DAMAGE RECORD OVERVIEW CARD                                     */}
      {/* ========================================================================= */}
      <Card className="rounded-2xl sm:rounded-3xl border border-[var(--border-default)] mts-shell-card overflow-hidden flex flex-col justify-between">
        <div>
          {/* Card Header */}
          <CardHeader className="p-4 sm:p-6 pb-3 sm:pb-4 border-b border-[var(--border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 space-y-0">
            <div className="flex items-start sm:items-center gap-3 min-w-0 w-full sm:flex-1">
              <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] flex items-center justify-center text-[var(--status-danger)] shadow-xs shrink-0">
                <FileWarning className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base sm:text-lg font-black text-[var(--text-primary)] tracking-tight break-words">
                    Repair Damage Record
                  </h3>
                  {damageData.overview && (
                    <StatusBadge
                      tone="danger"
                      showIcon={false}
                      label={`${damageData.overview.thisMonthRecords ?? 0} This Month`}
                    />
                  )}
                </div>
                <p className="text-xs text-[var(--text-muted)] font-medium break-words leading-snug mt-0.5">
                  Tracked component damage &amp; quality control logs
                </p>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => navigate('/dashboard/repair-damage')}
              className="h-9 sm:h-8.5 px-3 rounded-xl font-bold text-xs gap-1 shrink-0 cursor-pointer w-full sm:w-auto justify-center"
            >
              <span>View Records</span>
              <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            </Button>
          </CardHeader>

          {/* Card Content */}
          <CardContent className="p-5 sm:p-6 pt-4 space-y-4">
            {loadingDamage ? (
              <div
                role="status"
                aria-busy="true"
                aria-label="Loading personal damage records"
                className="space-y-3 py-2"
              >
                <span className="sr-only">Loading personal damage records...</span>
                <div className="grid grid-cols-1 min-[400px]:grid-cols-3 gap-2.5">
                  <div className="h-18 bg-[var(--skeleton-bg)] rounded-2xl motion-safe:animate-pulse motion-reduce:animate-none" />
                  <div className="h-18 bg-[var(--skeleton-bg)] rounded-2xl motion-safe:animate-pulse motion-reduce:animate-none" />
                  <div className="h-18 bg-[var(--skeleton-bg)] rounded-2xl motion-safe:animate-pulse motion-reduce:animate-none" />
                </div>
                <div className="h-14 bg-[var(--skeleton-bg)] rounded-2xl motion-safe:animate-pulse motion-reduce:animate-none" />
              </div>
            ) : damageError ? (
              <div className="p-4 rounded-2xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-center space-y-2">
                <p className="text-xs font-bold text-[var(--status-danger)]">{damageError}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={fetchDamage}
                  className="h-7 px-3 text-[11px] font-bold rounded-lg cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3 mr-1" /> Retry
                </Button>
              </div>
            ) : !damageData.overview || (damageData.overview.totalRecords === 0 && !damageData.latestRecord) ? (
              <div className="p-6 text-center border border-dashed border-[var(--border-default)] rounded-2xl bg-[var(--surface-secondary)] space-y-1.5">
                <ShieldCheck className="h-8 w-8 mx-auto text-[var(--status-success)]" />
                <p className="text-xs font-bold text-[var(--text-primary)]">No repair damage records.</p>
                <p className="text-[11px] text-[var(--text-muted)] font-medium max-w-xs mx-auto">
                  Optimal quality control maintained. Zero repair-related damage recorded for your account.
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {/* 3 Metrics Grid */}
                <div className="grid grid-cols-1 min-[400px]:grid-cols-3 gap-2.5 sm:gap-3">
                  {/* Total Records */}
                  <div className="p-3 sm:p-3.5 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border-default)] text-center space-y-0.5 min-w-0">
                    <span className="text-[10px] font-extrabold text-[var(--text-muted)] uppercase tracking-wider block">
                      Total Records
                    </span>
                    <strong className="text-xl sm:text-2xl font-black text-[var(--text-primary)] tabular-nums block">
                      {damageData.overview.totalRecords ?? 0}
                    </strong>
                    <span className="text-[10px] font-semibold text-[var(--text-muted)] block">
                      All-time logged
                    </span>
                  </div>

                  {/* This Month */}
                  <div className="p-3 sm:p-3.5 rounded-2xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-center space-y-0.5 min-w-0">
                    <span className="text-[10px] font-extrabold text-[var(--status-danger)] uppercase tracking-wider block">
                      This Month
                    </span>
                    <strong className="text-xl sm:text-2xl font-black text-[var(--status-danger)] tabular-nums block">
                      {damageData.overview.thisMonthRecords ?? 0}
                    </strong>
                    <span className="text-[10px] font-semibold text-[var(--text-muted)] block">
                      Current cycle
                    </span>
                  </div>

                  {/* Today or Est Cost */}
                  <div className="p-3 sm:p-3.5 rounded-2xl bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-center space-y-0.5 min-w-0">
                    <span className="text-[10px] font-extrabold text-[var(--status-warning)] uppercase tracking-wider block">
                      Today Logged
                    </span>
                    <strong className="text-xl sm:text-2xl font-black text-[var(--status-warning)] tabular-nums block">
                      {damageData.overview.todayRecords ?? 0}
                    </strong>
                    <span className="text-[10px] font-semibold text-[var(--text-muted)] block">
                      Recent activity
                    </span>
                  </div>
                </div>

                {/* Latest Damage Record Strip */}
                {damageData.latestRecord ? (
                  <div className="p-3 sm:p-3.5 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border-default)] flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-xl bg-[var(--surface-primary)] border border-[var(--status-danger-border)] flex items-center justify-center text-[var(--status-danger)] shrink-0">
                        <Smartphone className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[10px] font-extrabold text-[var(--text-muted)] uppercase tracking-wider block truncate">
                          Latest Record: {damageData.latestRecord.damagedComponent || 'Component'}
                        </span>
                        <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                          {formatDeviceName(damageData.latestRecord.deviceBrand, damageData.latestRecord.deviceModel).fullName || 'Device Service'}
                          <span className="font-normal text-[var(--text-muted)] ml-1">
                            &bull; {formatDateDisplay(damageData.latestRecord.damageDate || damageData.latestRecord.createdAt)}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0">
                      <StatusBadge
                        tone="danger"
                        showIcon={false}
                        label={damageData.latestRecord.damagedComponent || 'Damaged Part'}
                        className="max-w-[120px] truncate"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border-default)] flex items-center justify-between text-xs text-[var(--text-secondary)] font-medium">
                    <span className="truncate">No recent repair damage incidents recorded.</span>
                    <span className="text-[var(--status-success)] font-bold shrink-0">Clean Record</span>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </div>
      </Card>

    </div>
  );
}
