import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  UserCheck,
  Users,
  Calendar,
  History,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { useAuthStore } from '@/store/authStore';
import { useDashboardCache } from '@/store/dashboardCache';
import { useRealtimeSync } from '@/services/realtime';
import { api } from '@/services/api';
import { cn } from '@/lib/utils';
import { normalizeRole, isManagementRole, isSuperAdminRole } from '@/lib/roles';
import { DestructiveConfirmDialog } from '@/components/common/DestructiveConfirmDialog';

// Subcomponents
import { AttendanceHeader } from '@/components/attendance/AttendanceHeader';
import { AttendanceStats } from '@/components/attendance/AttendanceStats';
import { TodayRosterView, StaffRosterItem } from '@/components/attendance/TodayRosterView';
import { MonthlyMatrixView, MonthlyStaffReport } from '@/components/attendance/MonthlyMatrixView';
import { AttendanceHistoryView, AttendanceHistoryRecord, AuditLogItem } from '@/components/attendance/AttendanceHistoryView';
import { PersonalAttendanceView, PersonalDailyLog } from '@/components/attendance/PersonalAttendanceView';
import {
  EditRecordModal,
  StaffHistoryModal,
  BulkMarkModal,
  PurgeStaffModal,
} from '@/components/attendance/AttendanceModals';

export default function Attendance() {
  const { user } = useAuthStore();
  const role = normalizeRole(user?.role) || 'STAFF';
  const isSuperAdmin = isSuperAdminRole(role);
  const isAdminOrSuperAdmin = isSuperAdmin || role === 'ADMIN';
  const isManager = role === 'MANAGER';
  const isManagement = isManagementRole(role);

  // Active Tab
  const [activeTab, setActiveTab] = useState<'roster' | 'monthly' | 'history' | 'personal'>('roster');

  // Dates
  const [serverDate, setServerDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [serverTime, setServerTime] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => new Date().toISOString().slice(0, 7));

  // Time window status
  const [isWithinWindow, setIsWithinWindow] = useState<boolean>(false);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(0);
  const [secondsUntilOpen, setSecondsUntilOpen] = useState<number>(0);

  // Data states
  const [roster, setRoster] = useState<StaffRosterItem[]>([]);
  const [stats, setStats] = useState({
    totalStaff: 0,
    presentCount: 0,
    absentCount: 0,
    lateCount: 0,
    halfDayCount: 0,
    notMarkedCount: 0,
    pendingCount: 0,
    attendanceRate: 100,
  });

  const [monthlyReport, setMonthlyReport] = useState<MonthlyStaffReport[]>([]);
  const [historyRecords, setHistoryRecords] = useState<AttendanceHistoryRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  // Personal state
  const [myTodayRecord, setMyTodayRecord] = useState<any>(null);
  const [myMonthlyStats, setMyMonthlyStats] = useState({
    presentCount: 0,
    absentCount: 0,
    pendingCount: 0,
    attendanceRate: 100,
  });
  const [myDailyLogs, setMyDailyLogs] = useState<PersonalDailyLog[]>([]);

  // Modal states
  const [editingRecord, setEditingRecord] = useState<any | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  const [selectedStaffHistory, setSelectedStaffHistory] = useState<{
    userId: string;
    staffName: string;
    dailyLogs: any[];
    stats: any;
    month: string;
  } | null>(null);
  const [isStaffHistoryOpen, setIsStaffHistoryOpen] = useState(false);
  const [isLoadingStaffHistory, setIsLoadingStaffHistory] = useState(false);

  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [isBulkSubmitting, setIsBulkSubmitting] = useState(false);

  const [purgingStaff, setPurgingStaff] = useState<{ userId: string; staffName: string } | null>(null);
  const [isPurgeModalOpen, setIsPurgeModalOpen] = useState(false);
  const [isPurging, setIsPurging] = useState(false);

  const [deletingRecord, setDeletingRecord] = useState<{ id: string; label: string } | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const hasLoadedInitialRef = useRef(false);

  // 1. Fetch Server Time and NPT status
  const fetchServerTime = useCallback(async () => {
    try {
      const data = await api.get<any>('/attendance/server-time');

      if (data) {
        const dateStr = data.dateString || data.serverDate || new Date().toISOString().split('T')[0];
        const timeStr = data.timeString || data.serverTime || '';
        setServerDate(dateStr);
        setServerTime(timeStr);
        setIsWithinWindow(Boolean(data.isWithinWindow));
        setSecondsRemaining(data.secondsRemaining ?? data.secondsRemainingInWindow ?? 0);
        setSecondsUntilOpen(data.secondsUntilOpen ?? data.secondsUntilWindowOpens ?? 0);
      }
    } catch (err) {
      console.warn('[SERVER TIME FETCH]', err);
    }
  }, []);

  // 2. Fetch Today Roster
  const fetchRoster = useCallback(async (targetDate: string) => {
    try {
      const data = await api.get<any>(`/attendance/roster?date=${targetDate}`);

      if (data && data.roster) {
        setRoster(data.roster);
        const statsData = data.stats || data.summary;
        if (statsData) {
          setStats({
            totalStaff: statsData.totalStaff ?? 0,
            presentCount: statsData.presentCount ?? 0,
            absentCount: statsData.absentCount ?? 0,
            lateCount: statsData.lateCount ?? 0,
            halfDayCount: statsData.halfDayCount ?? 0,
            notMarkedCount: statsData.notMarkedCount ?? 0,
            pendingCount: statsData.pendingCount ?? 0,
            attendanceRate: statsData.attendanceRate ?? statsData.overallRate ?? 100,
          });
        }
      }
    } catch (err) {
      console.error('[FETCH ROSTER ERROR]', err);
      toast.error('Failed to load attendance roster.');
    }
  }, []);

  // 3. Fetch Monthly Report
  const fetchMonthlyReport = useCallback(async (month: string) => {
    try {
      const data = await api.get<{
        success: boolean;
        report: MonthlyStaffReport[];
      }>(`/attendance/monthly-report?month=${month}`);

      if (data && data.report) {
        setMonthlyReport(data.report);
      }
    } catch (err) {
      console.error('[FETCH MONTHLY ERROR]', err);
    }
  }, []);

  // 4. Fetch Attendance History & Audit Logs
  const fetchHistory = useCallback(async () => {
    try {
      const res = await api.get<any>('/attendance/history');
      if (res && Array.isArray(res.records)) {
        setHistoryRecords(res.records);
      } else if (Array.isArray(res)) {
        setHistoryRecords(res);
      }

      if (isAdminOrSuperAdmin) {
        const audit = await api.get<{ success: boolean; auditLogs: AuditLogItem[] }>('/attendance/audit-logs');
        if (audit && audit.auditLogs) {
          setAuditLogs(audit.auditLogs);
        }
      }
    } catch (err) {
      console.error('[FETCH HISTORY ERROR]', err);
    }
  }, [isAdminOrSuperAdmin]);

  // 5. Fetch Personal Attendance
  const fetchPersonalData = useCallback(async () => {
    if (!user?.id) return;
    try {
      const myData = await api.get<{ success: boolean; today: any; recent: any[] }>('/attendance/my');
      if (myData) {
        setMyTodayRecord(myData.today || null);
      }

      const monthlyData = await api.get<{
        success: boolean;
        dailyLogs: PersonalDailyLog[];
        stats: any;
      }>(`/attendance/staff/${user.id}/monthly?month=${selectedMonth}`);

      if (monthlyData) {
        setMyDailyLogs(monthlyData.dailyLogs || []);
        if (monthlyData.stats) {
          setMyMonthlyStats(monthlyData.stats);
        }
      }
    } catch (err) {
      console.error('[FETCH PERSONAL ERROR]', err);
    }
  }, [user?.id, selectedMonth]);

  // Refresh all (with silent background support & SWR cache persistence)
  const refreshAllData = useCallback(async (isBackground = false) => {
    if (!isBackground && !hasLoadedInitialRef.current) {
      setIsLoading(true);
    }
    try {
      await Promise.all([
        fetchServerTime(),
        isManagement ? fetchRoster(selectedDate) : Promise.resolve(),
        isManagement ? fetchMonthlyReport(selectedMonth) : Promise.resolve(),
        isManagement ? fetchHistory() : Promise.resolve(),
        fetchPersonalData(),
      ]);
      hasLoadedInitialRef.current = true;
    } finally {
      setIsLoading(false);
    }
  }, [
    fetchServerTime,
    isManagement,
    fetchRoster,
    selectedDate,
    fetchMonthlyReport,
    selectedMonth,
    fetchHistory,
    fetchPersonalData,
  ]);

  // Realtime hook
  useRealtimeSync(['attendance'], () => {
    refreshAllData(true);
  });

  // Initial load with SWR cache check: render instantly if cached, revalidate in background
  useEffect(() => {
    const cached = useDashboardCache.getState().attendance;
    const isCachedValid = cached.userId === user?.id && cached.roster && cached.roster.length > 0;
    if (isCachedValid) {
      setRoster(cached.roster);
      if (cached.stats) setStats(cached.stats);
      if (cached.monthlyReport && cached.monthlyReport.length > 0) setMonthlyReport(cached.monthlyReport);
      if (cached.historyRecords && cached.historyRecords.length > 0) setHistoryRecords(cached.historyRecords);
      if (cached.auditLogs && cached.auditLogs.length > 0) setAuditLogs(cached.auditLogs);
      hasLoadedInitialRef.current = true;
      setIsLoading(false);
      // Quiet background revalidation
      refreshAllData(true);
    } else {
      refreshAllData(hasLoadedInitialRef.current);
    }
  }, [refreshAllData, user?.id]);

  // Sync state back to cache whenever roster or stats update
  useEffect(() => {
    if (roster.length > 0 || stats.totalStaff > 0) {
      useDashboardCache.getState().setAttendance({
        date: selectedDate,
        roster,
        stats,
        monthlyReport,
        historyRecords,
        auditLogs,
      }, user?.id);
    }
  }, [roster, stats, monthlyReport, historyRecords, auditLogs, selectedDate, user?.id]);

  // Smooth local second ticking for clock without hammering API
  useEffect(() => {
    const clockInterval = setInterval(() => {
      setSecondsRemaining((prev) => (prev > 0 ? prev - 1 : 0));
      setSecondsUntilOpen((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    return () => clearInterval(clockInterval);
  }, []);

  // Handle Quick Mark Action
  const handleQuickMark = async (
    userId: string,
    status: 'PRESENT' | 'LATE' | 'HALF_DAY' | 'ABSENT',
    staffName: string
  ) => {
    try {
      await api.post('/attendance/mark', {
        userId,
        date: selectedDate,
        status,
        notes: `Quick mark by ${user?.name || 'Administrator'}`,
      });

      toast.success(`${staffName} marked as ${status}.`);
      await fetchRoster(selectedDate);
      if (userId === user?.id) {
        await fetchPersonalData();
      }
    } catch (err: any) {
      console.error('[QUICK MARK ERROR]', err);
      toast.error(err?.response?.data?.error || err?.message || 'Failed to record attendance.');
    }
  };

  // Handle Save Edit Record
  const handleSaveRecord = async (payload: {
    userId: string;
    date: string;
    status: string;
    checkInTime?: string;
    notes?: string;
    reason?: string;
  }) => {
    try {
      await api.post('/attendance/mark', {
        userId: payload.userId,
        date: payload.date,
        status: payload.status,
        checkInTime: payload.checkInTime,
        notes: payload.notes,
        correctionReason: payload.reason,
      });

      toast.success('Attendance record updated.');
      await refreshAllData(true);
    } catch (err: any) {
      console.error('[SAVE RECORD ERROR]', err);
      toast.error(err?.response?.data?.error || err?.message || 'Failed to update record.');
      throw err;
    }
  };

  // Handle Open Staff Monthly History
  const handleOpenStaffHistory = async (userId: string, staffName: string) => {
    setSelectedStaffHistory({
      userId,
      staffName,
      dailyLogs: [],
      stats: { presentCount: 0, absentCount: 0, attendanceRate: 100 },
      month: selectedMonth,
    });
    setIsStaffHistoryOpen(true);
    setIsLoadingStaffHistory(true);

    try {
      const data = await api.get<{
        success: boolean;
        dailyLogs: any[];
        stats: any;
      }>(`/attendance/staff/${userId}/monthly?month=${selectedMonth}`);

      if (data) {
        setSelectedStaffHistory({
          userId,
          staffName,
          dailyLogs: data.dailyLogs || [],
          stats: data.stats || { presentCount: 0, absentCount: 0, attendanceRate: 100 },
          month: selectedMonth,
        });
      }
    } catch (err) {
      console.error('[STAFF HISTORY MODAL ERROR]', err);
      toast.error('Failed to load staff monthly calendar.');
    } finally {
      setIsLoadingStaffHistory(false);
    }
  };

  // Handle Month Change in Staff History Modal
  const handleStaffHistoryMonthChange = async (newMonth: string) => {
    if (!selectedStaffHistory) return;
    setIsLoadingStaffHistory(true);
    try {
      const data = await api.get<{
        success: boolean;
        dailyLogs: any[];
        stats: any;
      }>(`/attendance/staff/${selectedStaffHistory.userId}/monthly?month=${newMonth}`);

      if (data) {
        setSelectedStaffHistory((prev) =>
          prev
            ? {
                ...prev,
                month: newMonth,
                dailyLogs: data.dailyLogs || [],
                stats: data.stats || { presentCount: 0, absentCount: 0, attendanceRate: 100 },
              }
            : null
        );
      }
    } catch (err) {
      console.error('[STAFF HISTORY MONTH CHANGE]', err);
    } finally {
      setIsLoadingStaffHistory(false);
    }
  };

  // Handle Bulk Mark All Present
  const handleBulkMarkAll = async () => {
    setIsBulkSubmitting(true);
    try {
      const activeStaff = roster
        .filter((r) => r.status !== 'PRESENT')
        .filter((r) => (isManager ? (r.userId || r.id) !== user?.id : true));

      const items = activeStaff.map((s) => ({
        userId: s.userId || s.id,
        status: 'PRESENT',
        notes: `Bulk confirmation by ${user?.name || 'Management'}`,
      }));

      if (items.length === 0) {
        toast.info('All eligible staff members are already marked as Present.');
        setIsBulkModalOpen(false);
        return;
      }

      await api.post('/attendance/bulk-mark', {
        date: selectedDate,
        items,
      });

      toast.success(`Successfully marked ${items.length} staff member${items.length > 1 ? 's' : ''} as Present.`);
      setIsBulkModalOpen(false);
      await fetchRoster(selectedDate);
    } catch (err: any) {
      console.error('[BULK MARK ERROR]', err);
      toast.error(err?.response?.data?.error || err?.message || 'Failed to bulk mark attendance.');
    } finally {
      setIsBulkSubmitting(false);
    }
  };

  // Request Delete Record via in-app confirmation modal
  const handleRequestDeleteRecord = (recordId: string) => {
    const rec = historyRecords.find((r) => r.id === recordId);
    const label = rec
      ? `${rec.user?.name || 'Staff Member'} (${rec.date})`
      : `Record #${recordId.slice(0, 8)}`;
    setDeletingRecord({ id: recordId, label });
  };

  // Confirm Delete Record (Super Admin)
  const handleConfirmDeleteRecord = async () => {
    if (!deletingRecord) return;
    try {
      await api.delete(`/attendance/${deletingRecord.id}`);
      toast.success('Attendance record deleted.');
      setDeletingRecord(null);
      await fetchHistory();
      await fetchRoster(selectedDate);
    } catch (err: any) {
      console.error('[DELETE RECORD ERROR]', err);
      toast.error(err?.response?.data?.error || err?.message || 'Failed to delete record.');
      throw err;
    }
  };

  // Handle Purge Staff (Super Admin)
  const handlePurgeStaff = async () => {
    if (!purgingStaff) return;
    setIsPurging(true);
    try {
      await api.delete(`/attendance/staff/${purgingStaff.userId}`);
      toast.success(`${purgingStaff.staffName} and all associated records permanently deleted.`);
      setIsPurgeModalOpen(false);
      setPurgingStaff(null);
      await refreshAllData(true);
    } catch (err: any) {
      console.error('[PURGE STAFF ERROR]', err);
      toast.error(err?.response?.data?.error || err?.message || 'Failed to purge staff.');
    } finally {
      setIsPurging(false);
    }
  };

  // Handle Export CSV
  const handleExportCSV = async () => {
    try {
      const data = await api.get<{ success: boolean; rows: any[] }>(
        `/attendance/export?month=${selectedMonth}`
      );
      if (data && data.rows && data.rows.length > 0) {
        const escapeCsvCell = (value: unknown): string => {
          let str = value === null || value === undefined ? '' : String(value).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
          const trimmedStart = str.replace(/^[\s\uFEFF\xA0]+/, '');
          if (/^[=+\-@]/.test(trimmedStart) || /^[\t\r]/.test(str)) {
            str = `'${str}`;
          }
          return `"${str.replace(/"/g, '""')}"`;
        };
        const headers = Object.keys(data.rows[0]);
        const csvContent = '\uFEFF' + [
          headers.map(escapeCsvCell).join(','),
          ...data.rows.map((row) =>
            headers.map((h) => escapeCsvCell(row[h])).join(',')
          ),
        ].join('\n');

        const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.setAttribute('href', url);
        link.setAttribute('download', `MTS_Lab_Attendance_${selectedMonth}.csv`);
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        toast.success(`Exported ${data.rows.length} attendance rows to CSV.`);
      } else {
        toast.info('No records to export for the selected month.');
      }
    } catch (err) {
      console.error('[EXPORT CSV ERROR]', err);
      toast.error('Failed to export attendance records.');
    }
  };

  // If user is Staff (Non-Management), render dedicated Personal View directly
  if (!isManagement) {
    return (
      <div className="w-full min-w-0 max-w-full space-y-4 sm:space-y-6 overflow-x-clip">
        <AttendanceHeader
          role={role}
          serverTime={serverTime}
          serverDate={serverDate}
          isWithinWindow={isWithinWindow}
          secondsRemaining={secondsRemaining}
          secondsUntilOpen={secondsUntilOpen}
          selectedDate={selectedDate}
          onDateChange={setSelectedDate}
          onRefresh={() => refreshAllData(true)}
          onExport={handleExportCSV}
          onOpenBulkModal={() => {}}
          isLoading={isLoading}
          isManagement={false}
          isAdminOrSuperAdmin={false}
          isManager={false}
        />

        <PersonalAttendanceView
          userName={user?.name || 'Staff Member'}
          userRole={role}
          serverDate={serverDate}
          serverTime={serverTime}
          todayRecord={myTodayRecord}
          monthlyStats={myMonthlyStats}
          dailyLogs={myDailyLogs}
          selectedMonth={selectedMonth}
          onMonthChange={setSelectedMonth}
          isLoading={isLoading}
        />
      </div>
    );
  }

  return (
    <div className="w-full min-w-0 max-w-full space-y-4 sm:space-y-6 overflow-x-clip">
      {/* 1. Header with NPT Time & Quick Controls */}
      <AttendanceHeader
        role={role}
        serverTime={serverTime}
        serverDate={serverDate}
        isWithinWindow={isWithinWindow}
        secondsRemaining={secondsRemaining}
        secondsUntilOpen={secondsUntilOpen}
        selectedDate={selectedDate}
        onDateChange={(date) => {
          setSelectedDate(date);
          fetchRoster(date);
        }}
        onRefresh={() => refreshAllData(true)}
        onExport={handleExportCSV}
        onOpenBulkModal={() => setIsBulkModalOpen(true)}
        isLoading={isLoading}
        isManagement={true}
        isAdminOrSuperAdmin={isAdminOrSuperAdmin}
        isManager={isManager}
      />

      {/* 2. Executive KPI Cards */}
      <AttendanceStats stats={stats} isLoading={isLoading} />

      {/* 3. Responsive Navigation Tabs (Zero horizontal overflow) */}
      <div className="mts-surface-secondary w-full min-w-0 p-1.5 bg-slate-100/80 dark:bg-slate-900/80 rounded-2xl border border-slate-200/80 dark:border-slate-800">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-1.5 min-w-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setActiveTab('roster')}
            className={cn(
              'h-9 px-2.5 sm:px-3.5 rounded-xl text-xs font-bold gap-1.5 sm:gap-2 transition-all min-w-0 justify-center cursor-pointer',
              activeTab === 'roster'
                ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-400 shadow-2xs font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span className="truncate">Today&apos;s Roster</span>
            <Badge className="bg-indigo-100 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-300 text-[10px] font-mono tabular-nums font-bold px-1.5 py-0 shrink-0">
              {roster.length}
            </Badge>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setActiveTab('monthly');
              fetchMonthlyReport(selectedMonth);
            }}
            className={cn(
              'h-9 px-2.5 sm:px-3.5 rounded-xl text-xs font-bold gap-1.5 sm:gap-2 transition-all min-w-0 justify-center cursor-pointer',
              activeTab === 'monthly'
                ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-400 shadow-2xs font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <Calendar className="w-4 h-4 shrink-0" />
            <span className="truncate">Monthly Matrix</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setActiveTab('history');
              fetchHistory();
            }}
            className={cn(
              'h-9 px-2.5 sm:px-3.5 rounded-xl text-xs font-bold gap-1.5 sm:gap-2 transition-all min-w-0 justify-center cursor-pointer',
              activeTab === 'history'
                ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-400 shadow-2xs font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <History className="w-4 h-4 shrink-0" />
            <span className="truncate">{isAdminOrSuperAdmin ? 'Logs & Audit' : 'Attendance Logs'}</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setActiveTab('personal');
              fetchPersonalData();
            }}
            className={cn(
              'h-9 px-2.5 sm:px-3.5 rounded-xl text-xs font-bold gap-1.5 sm:gap-2 transition-all min-w-0 justify-center cursor-pointer',
              activeTab === 'personal'
                ? 'bg-white dark:bg-slate-800 text-indigo-700 dark:text-indigo-400 shadow-2xs font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            <UserCheck className="w-4 h-4 shrink-0" />
            <span className="truncate">My Attendance</span>
          </Button>
        </div>
      </div>

      {/* 4. Tab Views */}
      {activeTab === 'roster' && (
        <TodayRosterView
          roster={roster}
          isLoading={isLoading}
          selectedDate={selectedDate}
          serverDate={serverDate}
          isManager={isManager}
          isWithinWindow={isWithinWindow}
          isAdminOrSuperAdmin={isAdminOrSuperAdmin}
          isSuperAdmin={isSuperAdmin}
          currentUserId={user?.id || ''}
          onQuickMark={handleQuickMark}
          onOpenEditModal={(staff) => {
            setEditingRecord(staff);
            setIsEditModalOpen(true);
          }}
          onOpenStaffHistory={handleOpenStaffHistory}
          onOpenPurgeModal={(userId, staffName) => {
            setPurgingStaff({ userId, staffName });
            setIsPurgeModalOpen(true);
          }}
        />
      )}

      {activeTab === 'monthly' && (
        <MonthlyMatrixView
          report={monthlyReport}
          isLoading={isLoading}
          selectedMonth={selectedMonth}
          onMonthChange={(m) => {
            setSelectedMonth(m);
            fetchMonthlyReport(m);
          }}
          onOpenStaffDetail={handleOpenStaffHistory}
        />
      )}

      {activeTab === 'history' && (
        <AttendanceHistoryView
          records={historyRecords}
          auditLogs={auditLogs}
          staffList={roster}
          isLoading={isLoading}
          isAdminOrSuperAdmin={isAdminOrSuperAdmin}
          isSuperAdmin={isSuperAdmin}
          onOpenEditModal={(rec) => {
            setEditingRecord(rec);
            setIsEditModalOpen(true);
          }}
          onDeleteRecord={handleRequestDeleteRecord}
          onRefresh={fetchHistory}
        />
      )}

      {activeTab === 'personal' && (
        <PersonalAttendanceView
          userName={user?.name || 'Staff Member'}
          userRole={role}
          serverDate={serverDate}
          serverTime={serverTime}
          todayRecord={myTodayRecord}
          monthlyStats={myMonthlyStats}
          dailyLogs={myDailyLogs}
          selectedMonth={selectedMonth}
          onMonthChange={setSelectedMonth}
          isLoading={isLoading}
        />
      )}

      {/* 5. Interactive Modals */}
      <EditRecordModal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false);
          setEditingRecord(null);
        }}
        record={editingRecord}
        onSave={handleSaveRecord}
      />

      {selectedStaffHistory && (
        <StaffHistoryModal
          isOpen={isStaffHistoryOpen}
          onClose={() => {
            setIsStaffHistoryOpen(false);
            setSelectedStaffHistory(null);
          }}
          staffName={selectedStaffHistory.staffName}
          userId={selectedStaffHistory.userId}
          dailyLogs={selectedStaffHistory.dailyLogs}
          stats={selectedStaffHistory.stats}
          isLoading={isLoadingStaffHistory}
          selectedMonth={selectedStaffHistory.month}
          onMonthChange={handleStaffHistoryMonthChange}
        />
      )}

      <BulkMarkModal
        isOpen={isBulkModalOpen}
        onClose={() => setIsBulkModalOpen(false)}
        totalStaff={roster.length}
        targetDate={selectedDate}
        onConfirm={handleBulkMarkAll}
        isSubmitting={isBulkSubmitting}
      />

      {purgingStaff && (
        <PurgeStaffModal
          isOpen={isPurgeModalOpen}
          onClose={() => {
            setIsPurgeModalOpen(false);
            setPurgingStaff(null);
          }}
          staffName={purgingStaff.staffName}
          userId={purgingStaff.userId}
          onConfirm={handlePurgeStaff}
          isSubmitting={isPurging}
        />
      )}

      <DestructiveConfirmDialog
        open={Boolean(deletingRecord)}
        onOpenChange={(open) => {
          if (!open) setDeletingRecord(null);
        }}
        title="Delete Attendance Record"
        description="This action permanently removes the selected attendance entry and logs the deletion in the audit trail."
        itemName={deletingRecord?.label}
        onConfirm={handleConfirmDeleteRecord}
        confirmButtonText="Delete Record"
        destructiveActionLabel="Super Admin Attendance Action"
      />
    </div>
  );
}

