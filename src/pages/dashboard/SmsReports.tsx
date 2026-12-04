import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  BarChart3,
  FileText,
  Calendar,
  Download,
  Users,
  Smartphone,
  MessageSquare,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  Search,
  RefreshCw,
  Info,
  TrendingUp,
  AlertTriangle,
  ArrowUpDown,
  RotateCcw,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';
import { hasAnyRole, normalizeRole } from '@/lib/roles';
import { Pagination } from '@/components/common/Pagination';
import {
  SmsKpiCardsSkeleton,
  StatCardSkeleton,
  SmsReportContainerSkeleton,
} from '@/components/common/SkeletonLoaders';
import { useDashboardSidebar } from '@/context/SidebarContext';

const SMS_REPORT_PAGE_SIZE = 20;
const AUTHORIZED_SMS_REPORT_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'] as const;

interface PaginationState {
  page: number;
  pageSize: number;
  totalRecords: number;
  totalPages: number;
}

interface StaffActivityItem {
  staffId: string;
  staffName: string;
  staffRole: string;
  smsSent: number;
  whatsappSent: number;
  failed: number;
  pending: number;
  totalActions: number;
}

interface DailyVolumeItem {
  date: string;
  smsSent: number;
  whatsappSent: number;
  failed: number;
  totalSent?: number;
}

const DEFAULT_PAGINATION: PaginationState = {
  page: 1,
  pageSize: SMS_REPORT_PAGE_SIZE,
  totalRecords: 0,
  totalPages: 1,
};

export default function SmsReports() {
  const { user } = useAuthStore();
  const { isCollapsed } = useDashboardSidebar();
  const userRole = normalizeRole(user?.role);
  const isAuthorized = hasAnyRole(user?.role, AUTHORIZED_SMS_REPORT_ROLES);

  const [filterPreset, setFilterPreset] = useState<string>('THIS_MONTH');
  const [customStart, setCustomStart] = useState<string>('');
  const [customEnd, setCustomEnd] = useState<string>('');
  const [appliedCustomRange, setAppliedCustomRange] = useState<{ start: string; end: string }>({
    start: '',
    end: '',
  });

  // Stats & breakdowns state
  const [statsLoading, setStatsLoading] = useState(true);
  const [staffPageLoading, setStaffPageLoading] = useState(false);
  const [dailyPageLoading, setDailyPageLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [dailyError, setDailyError] = useState<string | null>(null);

  const [staffPage, setStaffPage] = useState(1);
  const [dailyPage, setDailyPage] = useState(1);
  const [dailyOrder, setDailyOrder] = useState<'asc' | 'desc'>('desc');

  const [stats, setStats] = useState<{
    totalSmsSent: number;
    staffConfirmedSms: number;
    carrierConfirmedDelivered: number;
    failedSms: number;
    pendingSms: number;
    notSentSms: number;
    whatsappSent: number;
    whatsappPending: number;
    whatsappFailed: number;
    whatsappDelivered: number;
    whatsappRead: number;
    totalNotifications: number;
    totalSms: number;
    totalWhatsApp: number;
    totalStaffConfirmed: number;
    totalPending: number;
    totalFailed: number;
    totalDelivered: number;
    uniqueCustomersNotified: number;
    uniqueCustomersNotNotified: number;
    staffActivity: StaffActivityItem[];
    staffPagination: PaginationState;
    staffSummary: {
      totalStaff: number;
      totalSmsSent: number;
      totalWhatsappSent: number;
      totalFailed: number;
      totalPending: number;
      totalActions: number;
    };
    dailyStats: DailyVolumeItem[];
    dailyPagination: PaginationState;
    dailySummary: {
      totalDays: number;
      totalSmsSent: number;
      totalWhatsappSent: number;
      totalFailed: number;
      totalSent: number;
    };
  }>({
    totalSmsSent: 0,
    staffConfirmedSms: 0,
    carrierConfirmedDelivered: 0,
    failedSms: 0,
    pendingSms: 0,
    notSentSms: 0,
    whatsappSent: 0,
    whatsappPending: 0,
    whatsappFailed: 0,
    whatsappDelivered: 0,
    whatsappRead: 0,
    totalNotifications: 0,
    totalSms: 0,
    totalWhatsApp: 0,
    totalStaffConfirmed: 0,
    totalPending: 0,
    totalFailed: 0,
    totalDelivered: 0,
    uniqueCustomersNotified: 0,
    uniqueCustomersNotNotified: 0,
    staffActivity: [],
    staffPagination: DEFAULT_PAGINATION,
    staffSummary: {
      totalStaff: 0,
      totalSmsSent: 0,
      totalWhatsappSent: 0,
      totalFailed: 0,
      totalPending: 0,
      totalActions: 0,
    },
    dailyStats: [],
    dailyPagination: DEFAULT_PAGINATION,
    dailySummary: {
      totalDays: 0,
      totalSmsSent: 0,
      totalWhatsappSent: 0,
      totalFailed: 0,
      totalSent: 0,
    },
  });

  // Full Notification Audit Log state
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyList, setHistoryList] = useState<any[]>([]);
  const [historyPagination, setHistoryPagination] = useState<PaginationState>(DEFAULT_PAGINATION);
  const [historyPage, setHistoryPage] = useState(1);
  const [historySearchInput, setHistorySearchInput] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('ALL');
  const [historyChannelFilter, setHistoryChannelFilter] = useState('ALL');
  const [activeKpiKey, setActiveKpiKey] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  // Sequence guards to prevent out-of-order async updates across rapid clicks
  const statsSeqRef = useRef(0);
  const staffSeqRef = useRef(0);
  const dailySeqRef = useRef(0);
  const historySeqRef = useRef(0);

  const buildDateParams = useCallback(
    (preset = filterPreset, customRange = appliedCustomRange): Record<string, string> => {
      const params: Record<string, string> = {
        filterPreset: preset,
      };
      if (preset === 'CUSTOM') {
        if (customRange.start) params.startDate = customRange.start;
        if (customRange.end) params.endDate = customRange.end;
      }
      return params;
    },
    [filterPreset, appliedCustomRange]
  );

  const fetchStatsOverview = useCallback(
    async (opts?: {
      targetStaffPage?: number;
      targetDailyPage?: number;
      targetDailyOrder?: 'asc' | 'desc';
      forceFresh?: boolean;
      presetOverride?: string;
      customRangeOverride?: { start: string; end: string };
    }) => {
      if (!isAuthorized) return;
      const seq = ++statsSeqRef.current;
      const reqStaffPage = opts?.targetStaffPage ?? staffPage;
      const reqDailyPage = opts?.targetDailyPage ?? dailyPage;
      const reqDailyOrder = opts?.targetDailyOrder ?? dailyOrder;

      try {
        setStatsLoading(true);
        setStatsError(null);
        setStaffError(null);
        setDailyError(null);

        const dateParams = buildDateParams(opts?.presetOverride, opts?.customRangeOverride);
        const queryParams = {
          ...dateParams,
          staffPage: reqStaffPage,
          staffPageSize: SMS_REPORT_PAGE_SIZE,
          dailyPage: reqDailyPage,
          dailyPageSize: SMS_REPORT_PAGE_SIZE,
          dailyOrder: reqDailyOrder,
        };

        const res = await api.get('/sms/stats', {
          params: queryParams,
          forceFresh: opts?.forceFresh,
        });

        if (seq !== statsSeqRef.current) return;

        if (res) {
          const nextStaffPag: PaginationState = res.staffPagination || {
            page: 1,
            pageSize: SMS_REPORT_PAGE_SIZE,
            totalRecords: (res.staffActivity || []).length,
            totalPages: Math.max(1, Math.ceil((res.staffActivity || []).length / SMS_REPORT_PAGE_SIZE)),
          };
          const nextDailyPag: PaginationState = res.dailyPagination || {
            page: 1,
            pageSize: SMS_REPORT_PAGE_SIZE,
            totalRecords: (res.dailyStats || []).length,
            totalPages: Math.max(1, Math.ceil((res.dailyStats || []).length / SMS_REPORT_PAGE_SIZE)),
          };

          setStats({
            totalSmsSent: res.totalSmsSent || 0,
            staffConfirmedSms: res.staffConfirmedSms || 0,
            carrierConfirmedDelivered: res.carrierConfirmedDelivered || 0,
            failedSms: res.failedSms || 0,
            pendingSms: res.pendingSms || 0,
            notSentSms: res.notSentSms || 0,
            whatsappSent: res.whatsappSent || 0,
            whatsappPending: res.whatsappPending || 0,
            whatsappFailed: res.whatsappFailed || 0,
            whatsappDelivered: res.whatsappDelivered || 0,
            whatsappRead: res.whatsappRead || 0,
            totalNotifications: res.totalNotifications || 0,
            totalSms: res.totalSms || 0,
            totalWhatsApp: res.totalWhatsApp || 0,
            totalStaffConfirmed: res.totalStaffConfirmed || 0,
            totalPending: res.totalPending || 0,
            totalFailed: res.totalFailed || 0,
            totalDelivered: res.totalDelivered || 0,
            uniqueCustomersNotified: res.uniqueCustomersNotified || 0,
            uniqueCustomersNotNotified: res.uniqueCustomersNotNotified || 0,
            staffActivity: (res.staffActivity || []).slice(0, SMS_REPORT_PAGE_SIZE),
            staffPagination: nextStaffPag,
            staffSummary: res.staffSummary || {
              totalStaff: nextStaffPag.totalRecords,
              totalSmsSent: res.totalSmsSent || 0,
              totalWhatsappSent: res.whatsappSent || 0,
              totalFailed: res.totalFailed || 0,
              totalPending: res.totalPending || 0,
              totalActions: res.totalNotifications || 0,
            },
            dailyStats: (res.dailyStats || []).slice(0, SMS_REPORT_PAGE_SIZE),
            dailyPagination: nextDailyPag,
            dailySummary: res.dailySummary || {
              totalDays: nextDailyPag.totalRecords,
              totalSmsSent: res.totalSmsSent || 0,
              totalWhatsappSent: res.whatsappSent || 0,
              totalFailed: res.totalFailed || 0,
              totalSent: (res.totalSmsSent || 0) + (res.whatsappSent || 0),
            },
          });

          if (nextStaffPag.page !== reqStaffPage) {
            setStaffPage(nextStaffPag.page);
          }
          if (nextDailyPag.page !== reqDailyPage) {
            setDailyPage(nextDailyPag.page);
          }
        }
      } catch (err: any) {
        if (seq !== statsSeqRef.current) return;
        console.warn('[FETCH SMS REPORT STATS WARN]', err);
        const msg = err?.message || 'Failed to load SMS report analytics.';
        setStatsError(msg);
        setStaffError(msg);
        setDailyError(msg);
        toast.error(msg, { id: 'sms-reports-stats-error' });
      } finally {
        if (seq === statsSeqRef.current) {
          setStatsLoading(false);
        }
      }
    },
    [isAuthorized, buildDateParams, staffPage, dailyPage, dailyOrder]
  );

  // Independent pagination fetch for Staff-Wise Notification Activity only
  const fetchStaffActivityPage = useCallback(
    async (nextPage: number, forceFresh = false) => {
      if (!isAuthorized) return;
      const seq = ++staffSeqRef.current;
      try {
        setStaffPageLoading(true);
        setStaffError(null);
        const res = await api.get('/sms/stats', {
          params: {
            ...buildDateParams(),
            staffPage: nextPage,
            staffPageSize: SMS_REPORT_PAGE_SIZE,
            dailyPage,
            dailyPageSize: SMS_REPORT_PAGE_SIZE,
            dailyOrder,
          },
          forceFresh,
        });
        if (seq !== staffSeqRef.current) return;
        if (res) {
          const nextPag: PaginationState = res.staffPagination || DEFAULT_PAGINATION;
          setStats((prev) => ({
            ...prev,
            staffActivity: (res.staffActivity || []).slice(0, SMS_REPORT_PAGE_SIZE),
            staffPagination: nextPag,
            staffSummary: res.staffSummary || prev.staffSummary,
          }));
          setStaffPage(nextPag.page);
        }
      } catch (err: any) {
        if (seq !== staffSeqRef.current) return;
        setStaffError(err?.message || 'Failed to load staff activity page.');
      } finally {
        if (seq === staffSeqRef.current) {
          setStaffPageLoading(false);
        }
      }
    },
    [isAuthorized, buildDateParams, dailyPage, dailyOrder]
  );

  // Independent pagination & sort fetch for Daily Notification Volume only
  const fetchDailyVolumePage = useCallback(
    async (nextPage: number, nextOrder: 'asc' | 'desc' = dailyOrder, forceFresh = false) => {
      if (!isAuthorized) return;
      const seq = ++dailySeqRef.current;
      try {
        setDailyPageLoading(true);
        setDailyError(null);
        const res = await api.get('/sms/stats', {
          params: {
            ...buildDateParams(),
            staffPage,
            staffPageSize: SMS_REPORT_PAGE_SIZE,
            dailyPage: nextPage,
            dailyPageSize: SMS_REPORT_PAGE_SIZE,
            dailyOrder: nextOrder,
          },
          forceFresh,
        });
        if (seq !== dailySeqRef.current) return;
        if (res) {
          const nextPag: PaginationState = res.dailyPagination || DEFAULT_PAGINATION;
          setStats((prev) => ({
            ...prev,
            dailyStats: (res.dailyStats || []).slice(0, SMS_REPORT_PAGE_SIZE),
            dailyPagination: nextPag,
            dailySummary: res.dailySummary || prev.dailySummary,
          }));
          setDailyPage(nextPag.page);
        }
      } catch (err: any) {
        if (seq !== dailySeqRef.current) return;
        setDailyError(err?.message || 'Failed to load daily notification volume.');
      } finally {
        if (seq === dailySeqRef.current) {
          setDailyPageLoading(false);
        }
      }
    },
    [isAuthorized, buildDateParams, staffPage, dailyOrder]
  );

  // Independent fetch for Full Notification Audit Log (strictly max 20/page)
  const fetchHistoryPage = useCallback(
    async (opts?: {
      pageOverride?: number;
      forceFresh?: boolean;
      presetOverride?: string;
      customRangeOverride?: { start: string; end: string };
      searchOverride?: string;
      statusOverride?: string;
      channelOverride?: string;
    }) => {
      if (!isAuthorized) return;
      const seq = ++historySeqRef.current;
      const targetPage = opts?.pageOverride ?? historyPage;
      const activeSearch = opts?.searchOverride !== undefined ? opts.searchOverride : historySearch;
      const activeStatus = opts?.statusOverride !== undefined ? opts.statusOverride : historyStatusFilter;
      const activeChannel = opts?.channelOverride !== undefined ? opts.channelOverride : historyChannelFilter;

      try {
        setHistoryLoading(true);
        setHistoryError(null);

        const params: Record<string, string | number> = {
          ...buildDateParams(opts?.presetOverride, opts?.customRangeOverride),
          page: targetPage,
          pageSize: SMS_REPORT_PAGE_SIZE,
        };
        if (activeSearch.trim()) params.search = activeSearch.trim();
        if (activeStatus !== 'ALL') params.status = activeStatus;
        if (activeChannel !== 'ALL') params.channel = activeChannel;

        const res = await api.get('/sms/notifications', {
          params,
          forceFresh: opts?.forceFresh,
        });

        if (seq !== historySeqRef.current) return;

        if (res) {
          const nextPag: PaginationState = res.pagination || {
            page: res.page || targetPage,
            pageSize: res.pageSize || SMS_REPORT_PAGE_SIZE,
            totalRecords: res.totalRecords ?? res.total ?? 0,
            totalPages: res.totalPages || Math.max(1, Math.ceil((res.total || 0) / SMS_REPORT_PAGE_SIZE)),
          };
          setHistoryList((res.items || []).slice(0, SMS_REPORT_PAGE_SIZE));
          setHistoryPagination(nextPag);
          if (nextPag.page !== targetPage) {
            setHistoryPage(nextPag.page);
          }
        }
      } catch (err: any) {
        if (seq !== historySeqRef.current) return;
        console.warn('[FETCH SMS AUDIT LOG WARN]', err);
        setHistoryError(err?.message || 'Failed to load notification audit log.');
      } finally {
        if (seq === historySeqRef.current) {
          setHistoryLoading(false);
        }
      }
    },
    [
      isAuthorized,
      buildDateParams,
      historyPage,
      historySearch,
      historyStatusFilter,
      historyChannelFilter,
    ]
  );

  // Debounce audit log search input and reset to page 1 on search change
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (historySearchInput !== historySearch) {
        setHistoryPage(1);
        setHistorySearch(historySearchInput);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [historySearchInput, historySearch]);

  // Load stats when date filter preset or applied custom range changes (skip CUSTOM until user clicks Apply)
  useEffect(() => {
    if (!isAuthorized) return;
    if (filterPreset === 'CUSTOM' && !appliedCustomRange.start && !appliedCustomRange.end) {
      return;
    }
    setStaffPage(1);
    setDailyPage(1);
    fetchStatsOverview({ targetStaffPage: 1, targetDailyPage: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterPreset, appliedCustomRange, isAuthorized]);

  // Load audit log when date filters, audit filters, or historyPage change
  useEffect(() => {
    if (!isAuthorized) return;
    if (filterPreset === 'CUSTOM' && !appliedCustomRange.start && !appliedCustomRange.end) {
      return;
    }
    fetchHistoryPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    filterPreset,
    appliedCustomRange,
    historyPage,
    historySearch,
    historyStatusFilter,
    historyChannelFilter,
    isAuthorized,
  ]);

  const handlePresetClick = (presetValue: string) => {
    setHistoryPage(1);
    setStaffPage(1);
    setDailyPage(1);
    setFilterPreset(presetValue);
  };

  const handleApplyCustomDates = () => {
    if (customStart && customEnd && customStart > customEnd) {
      toast.error('Start date cannot be after end date.');
      return;
    }
    setStaffPage(1);
    setDailyPage(1);
    setHistoryPage(1);
    setAppliedCustomRange({ start: customStart, end: customEnd });
  };

  const handleRefreshAll = () => {
    fetchStatsOverview({ forceFresh: true });
    fetchHistoryPage({ forceFresh: true });
  };

  const handleStaffPageChange = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), Math.max(1, stats.staffPagination.totalPages));
    if (clamped === staffPage) return;
    setStaffPage(clamped);
    fetchStaffActivityPage(clamped);
  };

  const handleDailyPageChange = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), Math.max(1, stats.dailyPagination.totalPages));
    if (clamped === dailyPage) return;
    setDailyPage(clamped);
    fetchDailyVolumePage(clamped, dailyOrder);
  };

  const handleToggleDailyOrder = () => {
    const nextOrder = dailyOrder === 'desc' ? 'asc' : 'desc';
    setDailyOrder(nextOrder);
    setDailyPage(1);
    fetchDailyVolumePage(1, nextOrder);
  };

  const handleHistoryPageChange = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), Math.max(1, historyPagination.totalPages));
    if (clamped === historyPage) return;
    setHistoryPage(clamped);
  };

  const handleKpiFilterClick = (kpiKey: string, channel: string, status: string) => {
    setActiveKpiKey(kpiKey);
    setHistoryChannelFilter(channel);
    setHistoryStatusFilter(status);
    setHistoryPage(1);
    const el = document.getElementById('audit-log-section');
    if (el) {
      const reducedMotion =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const handleResetAuditFilters = () => {
    setActiveKpiKey(null);
    setHistorySearchInput('');
    setHistorySearch('');
    setHistoryStatusFilter('ALL');
    setHistoryChannelFilter('ALL');
    setHistoryPage(1);
  };

  const hasActiveAuditFilters =
    historySearchInput.trim() !== '' ||
    historyStatusFilter !== 'ALL' ||
    historyChannelFilter !== 'ALL';

  // Export filtered report summary to CSV (fetches full filtered set up to export limit)
  const handleExportCsv = async () => {
    try {
      setExportingCsv(true);
      const exportParams: Record<string, string> = {
        ...buildDateParams(),
      };
      if (historySearch.trim()) exportParams.search = historySearch.trim();
      if (historyStatusFilter !== 'ALL') exportParams.status = historyStatusFilter;
      if (historyChannelFilter !== 'ALL') exportParams.channel = historyChannelFilter;

      let exportItems = historyList;
      try {
        const res = await api.get('/sms/notifications/export', {
          params: exportParams,
          forceFresh: true,
        });
        if (res && Array.isArray(res.items)) {
          exportItems = res.items;
        }
      } catch {
        // Fallback to current page items if export endpoint fails
      }

      const escapeCell = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
      const rows = [
        ['Repair Number', 'Customer Name', 'Phone', 'Channel', 'Status', 'Staff Member', 'Role', 'Message', 'Date'],
        ...exportItems.map((h) => [
          escapeCell(`#${h.repairNumber || ''}`),
          escapeCell(h.customerName || ''),
          escapeCell(h.customerPhoneNormalized || h.customerPhoneRaw || ''),
          escapeCell(h.channel || 'SMS'),
          escapeCell(h.status || 'UNKNOWN'),
          escapeCell(h.senderStaffName || ''),
          escapeCell(h.senderStaffRole || ''),
          escapeCell(h.messageContent || ''),
          escapeCell(h.createdAt || ''),
        ]),
      ];

      const csvContent = '\uFEFF' + rows.map((e) => e.join(',')).join('\n');
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.setAttribute('href', url);
      link.setAttribute('download', `MTS_Lab_SMS_Report_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success(`Exported ${exportItems.length} SMS report records to CSV.`);
    } catch {
      toast.error('Failed to export CSV report.');
    } finally {
      setExportingCsv(false);
    }
  };

  if (!isAuthorized) {
    return (
      <div className="p-6 sm:p-8 max-w-lg mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center mx-auto border border-rose-200 dark:border-rose-800/60">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">Access Restricted</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          SMS Reports are accessible exclusively to Super Admin, Admin, Manager, and Receptionist roles.
        </p>
      </div>
    );
  }

  const isAnyRefreshing = statsLoading || staffPageLoading || dailyPageLoading || historyLoading;

  return (
    <div className="w-full max-w-full min-w-0 space-y-6 pb-12 overflow-x-clip">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-600 text-white flex items-center justify-center shadow-lg shadow-indigo-500/20 border border-indigo-400/40 shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
                SMS & Messaging Reports
              </h1>
              <Badge
                variant="outline"
                className="text-[10px] font-bold border-amber-300 dark:border-amber-700/80 text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40"
              >
                Strictly Read-Only
              </Badge>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Operational analytics, staff-wise notification volume, and delivery compliance audit.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            disabled={isAnyRefreshing}
            className="h-9 sm:h-8 px-3 text-xs border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-cyan-500"
          >
            <RefreshCw className={cn('w-3.5 h-3.5 mr-1.5', isAnyRefreshing && 'motion-safe:animate-spin')} />
            Refresh
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleExportCsv}
            disabled={historyPagination.totalRecords === 0 || exportingCsv}
            className="h-9 sm:h-8 px-3 text-xs border-slate-900 dark:border-slate-200 bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 font-bold focus-visible:ring-2 focus-visible:ring-cyan-500 disabled:border-slate-300 dark:disabled:border-slate-700"
          >
            <Download className="w-3.5 h-3.5 mr-1.5" />
            {exportingCsv ? 'Exporting...' : 'Export CSV'}
          </Button>
        </div>
      </div>

      {/* Strict Read-Only Governance Notice */}
      <div className="p-3 sm:p-3.5 bg-slate-50/90 dark:bg-slate-900/80 rounded-xl border border-slate-200 dark:border-slate-700/80 text-xs flex items-center justify-between flex-wrap gap-2 text-slate-700 dark:text-slate-300 shadow-xs">
        <div className="flex items-start sm:items-center gap-2 min-w-0">
          <Info className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0 mt-0.5 sm:mt-0" />
          <span>
            <strong>Audit View:</strong> Immutable reporting metrics calculated directly from recorded database logs. Sending, editing templates, and deletions are disabled.
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-700 dark:text-slate-300 px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/70 shrink-0">
          Role: {userRole}
        </span>
      </div>

      {/* Date Filter Bar */}
      <Card className="border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-xs">
        <CardContent className="p-3 sm:p-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-200 mr-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                <span>Period:</span>
              </span>

              {[
                { label: 'Today', value: 'TODAY' },
                { label: 'Yesterday', value: 'YESTERDAY' },
                { label: 'This Week', value: 'THIS_WEEK' },
                { label: 'Last 7 Days', value: 'LAST_7_DAYS' },
                { label: 'Last 30 Days', value: 'LAST_30_DAYS' },
                { label: 'This Month', value: 'THIS_MONTH' },
                { label: 'All Time', value: 'ALL' },
                { label: 'Custom', value: 'CUSTOM' },
              ].map((preset) => (
                <Button
                  key={preset.value}
                  type="button"
                  size="sm"
                  variant={filterPreset === preset.value ? 'default' : 'outline'}
                  aria-pressed={filterPreset === preset.value}
                  className={cn(
                    'h-8 sm:h-7 text-xs font-semibold px-2.5 focus-visible:ring-2 focus-visible:ring-cyan-500',
                    filterPreset === preset.value
                      ? 'border-cyan-700 dark:border-cyan-400 bg-cyan-600 text-white hover:bg-cyan-700 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400 shadow-xs'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                  onClick={() => handlePresetClick(preset.value)}
                >
                  {preset.label}
                </Button>
              ))}
            </div>

            {filterPreset === 'CUSTOM' && (
              <div className="flex items-center gap-2 flex-wrap pt-1 lg:pt-0">
                <Input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="h-8 text-xs w-full sm:w-36 bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 text-slate-900 dark:text-slate-100 focus-visible:border-cyan-500 focus-visible:ring-cyan-500/30"
                  aria-label="Custom report start date"
                />
                <span className="text-xs text-slate-500 dark:text-slate-400">to</span>
                <Input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="h-8 text-xs w-full sm:w-36 bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 text-slate-900 dark:text-slate-100 focus-visible:border-cyan-500 focus-visible:ring-cyan-500/30"
                  aria-label="Custom report end date"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={handleApplyCustomDates}
                  className="h-8 text-xs border-cyan-700 dark:border-cyan-400 bg-cyan-600 hover:bg-cyan-700 dark:bg-cyan-500 dark:text-slate-950 dark:hover:bg-cyan-400 text-white font-semibold focus-visible:ring-2 focus-visible:ring-cyan-500"
                >
                  Apply
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Global Stats Error Banner (with Retry) */}
      {statsError && !statsLoading && (
        <div
          role="alert"
          className="p-4 rounded-xl border border-rose-300 dark:border-rose-700/80 bg-rose-50 dark:bg-rose-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start sm:items-center gap-2.5 text-rose-700 dark:text-rose-300 text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" />
            <span>{statsError}</span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => fetchStatsOverview({ forceFresh: true })}
            className="h-8 text-xs border-rose-300 dark:border-rose-600 bg-white dark:bg-rose-950/60 text-rose-700 dark:text-rose-200 hover:border-rose-400 dark:hover:border-rose-500 hover:bg-rose-100 dark:hover:bg-rose-900/60 self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            Retry
          </Button>
        </div>
      )}

      {/* Section 1: SMS Channel Performance */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Smartphone className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
            <span>SMS Channel Metrics</span>
          </h2>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            Single-segment GSM-7 compliance · click card to filter audit log
          </span>
        </div>
        {statsLoading ? (
          <SmsKpiCardsSkeleton count={6} />
        ) : (
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-6 gap-3 sm:gap-4 min-w-0">
            <Card
              role="button"
              tabIndex={0}
              aria-pressed={activeKpiKey === 'sms_total'}
              onClick={() => handleKpiFilterClick('sms_total', 'SMS_ONLY', 'STAFF_CONFIRMED_SENT')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), handleKpiFilterClick('sms_total', 'SMS_ONLY', 'STAFF_CONFIRMED_SENT'))}
              className={cn(
                'bg-slate-900 dark:bg-slate-900 text-white shadow-md cursor-pointer transition-[border-color,box-shadow,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 select-none group',
                activeKpiKey === 'sms_total'
                  ? 'border-cyan-400 ring-2 ring-cyan-400/35'
                  : 'border-slate-700 dark:border-slate-700 hover:border-cyan-400 dark:hover:border-cyan-400 hover:shadow-lg'
              )}
            >
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-300 block truncate">
                  Total SMS Sent
                </span>
                <div className="text-2xl sm:text-3xl font-black text-white mt-1 tabular-nums">
                  {stats.totalSmsSent}
                </div>
                <div className="text-[10px] text-cyan-400 font-medium flex items-center justify-between mt-1 pt-1 border-t border-slate-800">
                  <span className="flex items-center gap-1">
                    <Smartphone className="w-3 h-3" />
                    <span>SMS channel total</span>
                  </span>
                  <span className={cn('transition-opacity', activeKpiKey === 'sms_total' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
                    {activeKpiKey === 'sms_total' ? 'Active' : 'Filter ↓'}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card
              role="button"
              tabIndex={0}
              aria-pressed={activeKpiKey === 'sms_staff_confirmed'}
              onClick={() => handleKpiFilterClick('sms_staff_confirmed', 'SMS_ONLY', 'STAFF_CONFIRMED_SENT')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), handleKpiFilterClick('sms_staff_confirmed', 'SMS_ONLY', 'STAFF_CONFIRMED_SENT'))}
              className={cn(
                'bg-white dark:bg-slate-900 shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 select-none group',
                activeKpiKey === 'sms_staff_confirmed'
                  ? 'border-emerald-500 dark:border-emerald-400 bg-emerald-50/40 dark:bg-emerald-950/20 ring-2 ring-emerald-500/25'
                  : 'border-slate-200 dark:border-slate-700/80 hover:border-emerald-500 dark:hover:border-emerald-400 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 block truncate">
                  Staff-Confirmed
                </span>
                <div className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                  {stats.staffConfirmedSms}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between mt-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                    <span>Verified by staff</span>
                  </span>
                  <span className={cn('text-emerald-600 dark:text-emerald-400 transition-opacity', activeKpiKey === 'sms_staff_confirmed' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
                    {activeKpiKey === 'sms_staff_confirmed' ? 'Active' : 'Filter ↓'}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card
              role="button"
              tabIndex={0}
              aria-pressed={activeKpiKey === 'sms_carrier_delivered'}
              onClick={() => handleKpiFilterClick('sms_carrier_delivered', 'SMS_ONLY', 'STAFF_CONFIRMED_SENT')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), handleKpiFilterClick('sms_carrier_delivered', 'SMS_ONLY', 'STAFF_CONFIRMED_SENT'))}
              className={cn(
                'bg-white dark:bg-slate-900 shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 select-none group',
                activeKpiKey === 'sms_carrier_delivered'
                  ? 'border-cyan-500 dark:border-cyan-400 bg-cyan-50/40 dark:bg-cyan-950/20 ring-2 ring-cyan-500/25'
                  : 'border-slate-200 dark:border-slate-700/80 hover:border-cyan-500 dark:hover:border-cyan-400 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 block truncate">
                  Carrier Delivered
                </span>
                <div className="text-2xl sm:text-3xl font-black text-cyan-600 dark:text-cyan-400 mt-1 tabular-nums">
                  {stats.carrierConfirmedDelivered}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between mt-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-cyan-500" />
                    <span>Network receipt</span>
                  </span>
                  <span className={cn('text-cyan-600 dark:text-cyan-400 transition-opacity', activeKpiKey === 'sms_carrier_delivered' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
                    {activeKpiKey === 'sms_carrier_delivered' ? 'Active' : 'Filter ↓'}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card
              role="button"
              tabIndex={0}
              aria-pressed={activeKpiKey === 'sms_failed'}
              onClick={() => handleKpiFilterClick('sms_failed', 'SMS_ONLY', 'FAILED')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), handleKpiFilterClick('sms_failed', 'SMS_ONLY', 'FAILED'))}
              className={cn(
                'bg-white dark:bg-slate-900 shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 select-none group',
                activeKpiKey === 'sms_failed'
                  ? 'border-rose-500 dark:border-rose-400 bg-rose-50/40 dark:bg-rose-950/20 ring-2 ring-rose-500/25'
                  : 'border-slate-200 dark:border-slate-700/80 hover:border-rose-500 dark:hover:border-rose-400 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 block truncate">
                  Failed SMS
                </span>
                <div className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
                  {stats.failedSms}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between mt-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="flex items-center gap-1">
                    <XCircle className="w-3 h-3 text-rose-500" />
                    <span>Reported failed</span>
                  </span>
                  <span className={cn('text-rose-600 dark:text-rose-400 transition-opacity', activeKpiKey === 'sms_failed' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
                    {activeKpiKey === 'sms_failed' ? 'Active' : 'Filter ↓'}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card
              role="button"
              tabIndex={0}
              aria-pressed={activeKpiKey === 'sms_pending'}
              onClick={() => handleKpiFilterClick('sms_pending', 'SMS_ONLY', 'PENDING')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), handleKpiFilterClick('sms_pending', 'SMS_ONLY', 'PENDING'))}
              className={cn(
                'bg-white dark:bg-slate-900 shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 select-none group',
                activeKpiKey === 'sms_pending'
                  ? 'border-amber-500 dark:border-amber-400 bg-amber-50/40 dark:bg-amber-950/20 ring-2 ring-amber-500/25'
                  : 'border-slate-200 dark:border-slate-700/80 hover:border-amber-500 dark:hover:border-amber-400 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 block truncate">
                  Pending SMS
                </span>
                <div className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                  {stats.pendingSms}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between mt-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3 text-amber-500" />
                    <span>Awaiting dispatch</span>
                  </span>
                  <span className={cn('text-amber-600 dark:text-amber-400 transition-opacity', activeKpiKey === 'sms_pending' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
                    {activeKpiKey === 'sms_pending' ? 'Active' : 'Filter ↓'}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card
              role="button"
              tabIndex={0}
              aria-pressed={activeKpiKey === 'sms_not_sent'}
              onClick={() => handleKpiFilterClick('sms_not_sent', 'SMS_ONLY', 'NOT_SENT')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), handleKpiFilterClick('sms_not_sent', 'SMS_ONLY', 'NOT_SENT'))}
              className={cn(
                'bg-white dark:bg-slate-900 shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 select-none group',
                activeKpiKey === 'sms_not_sent'
                  ? 'border-slate-500 dark:border-slate-400 bg-slate-100/70 dark:bg-slate-800/70 ring-2 ring-slate-500/25'
                  : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-400 dark:hover:border-slate-500 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 block truncate">
                  Not Sent / Skipped
                </span>
                <div className="text-2xl sm:text-3xl font-black text-slate-700 dark:text-slate-300 mt-1 tabular-nums">
                  {stats.notSentSms}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between mt-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <span>Staff skipped</span>
                  </span>
                  <span className={cn('transition-opacity', activeKpiKey === 'sms_not_sent' ? 'opacity-100 font-bold text-slate-700 dark:text-slate-200' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
                    {activeKpiKey === 'sms_not_sent' ? 'Active' : 'Filter ↓'}
                  </span>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Section 2: WhatsApp Channel Performance */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-sm font-bold text-emerald-800 dark:text-emerald-400 flex items-center gap-1.5">
            <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            <span>WhatsApp Channel Metrics</span>
          </h2>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            Click-to-Chat direct notifications
          </span>
        </div>
        {statsLoading ? (
          <SmsKpiCardsSkeleton count={5} />
        ) : (
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4 min-w-0">
            <Card
              role="button"
              tabIndex={0}
              aria-pressed={activeKpiKey === 'wa_sent'}
              onClick={() => handleKpiFilterClick('wa_sent', 'WHATSAPP', 'STAFF_CONFIRMED_SENT')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), handleKpiFilterClick('wa_sent', 'WHATSAPP', 'STAFF_CONFIRMED_SENT'))}
              className={cn(
                'bg-emerald-50/75 dark:bg-emerald-950/30 shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 select-none group',
                activeKpiKey === 'wa_sent'
                  ? 'border-emerald-600 dark:border-emerald-400 ring-2 ring-emerald-500/30'
                  : 'border-emerald-300 dark:border-emerald-700/80 hover:border-emerald-500 dark:hover:border-emerald-400 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 block truncate">
                  WhatsApp Sent
                </span>
                <div className="text-2xl sm:text-3xl font-black text-emerald-700 dark:text-emerald-400 mt-1 tabular-nums">
                  {stats.whatsappSent}
                </div>
                <div className="text-[10px] text-emerald-700 dark:text-emerald-400 font-medium flex items-center justify-between mt-1 pt-1 border-t border-emerald-200/80 dark:border-emerald-800/70">
                  <span className="flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Verified dispatch</span>
                  </span>
                  <span className={cn('transition-opacity', activeKpiKey === 'wa_sent' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
                    {activeKpiKey === 'wa_sent' ? 'Active' : 'Filter ↓'}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card
              role="button"
              tabIndex={0}
              aria-pressed={activeKpiKey === 'wa_pending'}
              onClick={() => handleKpiFilterClick('wa_pending', 'WHATSAPP', 'PENDING')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), handleKpiFilterClick('wa_pending', 'WHATSAPP', 'PENDING'))}
              className={cn(
                'bg-white dark:bg-slate-900 shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 select-none group',
                activeKpiKey === 'wa_pending'
                  ? 'border-amber-500 dark:border-amber-400 bg-amber-50/40 dark:bg-amber-950/20 ring-2 ring-amber-500/25'
                  : 'border-slate-200 dark:border-slate-700/80 hover:border-amber-500 dark:hover:border-amber-400 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 block truncate">
                  WhatsApp Pending
                </span>
                <div className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                  {stats.whatsappPending}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between mt-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3 h-3 text-amber-500" />
                    <span>Awaiting confirm</span>
                  </span>
                  <span className={cn('text-amber-600 dark:text-amber-400 transition-opacity', activeKpiKey === 'wa_pending' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
                    {activeKpiKey === 'wa_pending' ? 'Active' : 'Filter ↓'}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card
              role="button"
              tabIndex={0}
              aria-pressed={activeKpiKey === 'wa_failed'}
              onClick={() => handleKpiFilterClick('wa_failed', 'WHATSAPP', 'FAILED')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), handleKpiFilterClick('wa_failed', 'WHATSAPP', 'FAILED'))}
              className={cn(
                'bg-white dark:bg-slate-900 shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 select-none group',
                activeKpiKey === 'wa_failed'
                  ? 'border-rose-500 dark:border-rose-400 bg-rose-50/40 dark:bg-rose-950/20 ring-2 ring-rose-500/25'
                  : 'border-slate-200 dark:border-slate-700/80 hover:border-rose-500 dark:hover:border-rose-400 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 block truncate">
                  WhatsApp Failed
                </span>
                <div className="text-2xl sm:text-3xl font-black text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
                  {stats.whatsappFailed}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between mt-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="flex items-center gap-1">
                    <XCircle className="w-3 h-3 text-rose-500" />
                    <span>Dispatch failed</span>
                  </span>
                  <span className={cn('text-rose-600 dark:text-rose-400 transition-opacity', activeKpiKey === 'wa_failed' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
                    {activeKpiKey === 'wa_failed' ? 'Active' : 'Filter ↓'}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card
              role="button"
              tabIndex={0}
              aria-pressed={activeKpiKey === 'wa_delivered'}
              onClick={() => handleKpiFilterClick('wa_delivered', 'WHATSAPP', 'STAFF_CONFIRMED_SENT')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), handleKpiFilterClick('wa_delivered', 'WHATSAPP', 'STAFF_CONFIRMED_SENT'))}
              className={cn(
                'bg-white dark:bg-slate-900 shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 select-none group',
                activeKpiKey === 'wa_delivered'
                  ? 'border-cyan-500 dark:border-cyan-400 bg-cyan-50/40 dark:bg-cyan-950/20 ring-2 ring-cyan-500/25'
                  : 'border-slate-200 dark:border-slate-700/80 hover:border-cyan-500 dark:hover:border-cyan-400 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 block truncate">
                  WhatsApp Delivered
                </span>
                <div className="text-2xl sm:text-3xl font-black text-cyan-600 dark:text-cyan-400 mt-1 tabular-nums">
                  {stats.whatsappDelivered}
                </div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center justify-between mt-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-cyan-500" />
                    <span>Double tick receipt</span>
                  </span>
                  <span className={cn('text-cyan-600 dark:text-cyan-400 transition-opacity', activeKpiKey === 'wa_delivered' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
                    {activeKpiKey === 'wa_delivered' ? 'Active' : 'Filter ↓'}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80 shadow-xs">
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 block truncate">
                  WhatsApp Read
                </span>
                <div className="text-2xl sm:text-3xl font-black text-indigo-600 dark:text-indigo-400 mt-1 tabular-nums">
                  {stats.whatsappRead}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1 mt-1 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  <CheckCircle2 className="w-3 h-3 text-indigo-500" />
                  <span>Blue tick receipt</span>
                </span>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Section 3: Combined Metrics & Customer Reach */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span>Audience Reach & Combined Totals</span>
          </h2>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">
            Distinct customer deduplication
          </span>
        </div>
        {statsLoading ? (
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 min-w-0">
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 min-w-0">
            <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80 shadow-xs">
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 block">
                  Total Notifications
                </span>
                <div className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white mt-1 tabular-nums">
                  {stats.totalNotifications}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1 mt-1 tabular-nums">
                  <span>{stats.totalSms} SMS · {stats.totalWhatsApp} WhatsApp</span>
                </span>
              </CardContent>
            </Card>

            <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80 shadow-xs">
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 block">
                  Staff-Confirmed Total
                </span>
                <div className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
                  {stats.totalStaffConfirmed}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1 mt-1">
                  <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                  <span>Across all channels</span>
                </span>
              </CardContent>
            </Card>

            <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80 shadow-xs">
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 block">
                  Unique Customers Notified
                </span>
                <div className="text-2xl sm:text-3xl font-black text-indigo-600 dark:text-indigo-400 mt-1 tabular-nums">
                  {stats.uniqueCustomersNotified}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1 mt-1">
                  <Users className="w-3 h-3 text-indigo-500" />
                  <span>Received notification</span>
                </span>
              </CardContent>
            </Card>

            <Card className="bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700/80 shadow-xs">
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-400 block">
                  Customers Awaiting Alert
                </span>
                <div className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400 mt-1 tabular-nums">
                  {stats.uniqueCustomersNotNotified}
                </div>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1 mt-1">
                  <Clock className="w-3 h-3 text-amber-500" />
                  <span>Pending contact</span>
                </span>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Container 1: Staff-Wise Notification Activity (Paginated Max 20/page) */}
      <Card
        id="staff-activity-section"
        className="border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-xs"
      >
        <CardHeader className="pb-3 border-b border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <span>Staff-Wise Notification Activity ({stats.staffPagination.totalRecords})</span>
            </CardTitle>
            <CardDescription className="text-xs text-slate-600 dark:text-slate-400">
              Performance and volume metrics for each staff member dispatching customer notifications.
            </CardDescription>
          </div>
          {!statsLoading && stats.staffPagination.totalRecords > 0 && (
            <div className="text-xs text-slate-600 dark:text-slate-400 font-medium tabular-nums">
              Period total: <span className="font-bold text-slate-900 dark:text-slate-100">{stats.staffSummary.totalActions}</span> dispatches
              <span className="mx-1.5 text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              <span>{stats.staffSummary.totalSmsSent} SMS / {stats.staffSummary.totalWhatsappSent} WA</span>
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {statsLoading || staffPageLoading ? (
            <SmsReportContainerSkeleton rows={5} columns={7} />
          ) : staffError ? (
            <div
              role="alert"
              className="py-8 px-4 text-center rounded-xl border border-rose-300 dark:border-rose-700/80 bg-rose-50/80 dark:bg-rose-950/30 space-y-3"
            >
              <AlertTriangle className="w-6 h-6 text-rose-600 dark:text-rose-400 mx-auto" />
              <p className="text-xs text-rose-700 dark:text-rose-300 font-medium">{staffError}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => fetchStaffActivityPage(staffPage, true)}
                className="h-8 text-xs border-rose-300 dark:border-rose-600 bg-white dark:bg-rose-950/60 text-rose-700 dark:text-rose-200 hover:border-rose-400 dark:hover:border-rose-500"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                Retry
              </Button>
            </div>
          ) : stats.staffActivity.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50/80 dark:bg-slate-950/50 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
              No staff activity recorded for the selected period.
            </div>
          ) : (
            <>
              {/* Mobile stacked card layout */}
              <div className="md:hidden space-y-2.5">
                {stats.staffActivity.map((staff) => (
                  <div
                    key={staff.staffId}
                    className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-950/60 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                          {staff.staffName}
                        </div>
                        <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {staff.staffRole.replace(/_/g, ' ')}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                          Total
                        </span>
                        <span className="text-sm font-black font-mono tabular-nums text-slate-900 dark:text-white">
                          {staff.totalActions}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 min-[420px]:grid-cols-4 gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800 text-xs tabular-nums">
                      <div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">SMS Sent</span>
                        <span className="font-bold text-emerald-700 dark:text-emerald-400">{staff.smsSent}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">WhatsApp</span>
                        <span className="font-bold text-teal-700 dark:text-teal-400">{staff.whatsappSent}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Failed</span>
                        <span className="font-semibold text-rose-700 dark:text-rose-400">{staff.failed}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Pending</span>
                        <span className="font-semibold text-amber-700 dark:text-amber-400">{staff.pending}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Tablet / Desktop table layout */}
              <div className="hidden md:block mts-table-scroll rounded-xl border border-slate-200 dark:border-slate-700/80">
                <table className="w-full min-w-[680px] lg:min-w-0 text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-950/70 text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      <th className="py-2.5 px-3">Staff Member</th>
                      <th className="py-2.5 px-3">Role</th>
                      <th className="py-2.5 px-3 text-center">SMS Sent</th>
                      <th className="py-2.5 px-3 text-center">WhatsApp Sent</th>
                      <th className="py-2.5 px-3 text-center">Failed</th>
                      <th className="py-2.5 px-3 text-center">Pending Drafts</th>
                      <th className="py-2.5 px-3 text-right">Total Dispatches</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 tabular-nums">
                    {stats.staffActivity.map((staff) => (
                      <tr
                        key={staff.staffId}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-2.5 px-3 font-bold text-slate-900 dark:text-slate-100">
                          {staff.staffName}
                        </td>
                        <td className="py-2.5 px-3">
                          <Badge
                            variant="outline"
                            className="text-[10px] border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60"
                          >
                            {staff.staffRole}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-emerald-700 dark:text-emerald-400">
                          {staff.smsSent}
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-teal-700 dark:text-teal-400">
                          {staff.whatsappSent}
                        </td>
                        <td className="py-2.5 px-3 text-center font-semibold text-rose-700 dark:text-rose-400">
                          {staff.failed}
                        </td>
                        <td className="py-2.5 px-3 text-center font-semibold text-amber-700 dark:text-amber-400">
                          {staff.pending}
                        </td>
                        <td className="py-2.5 px-3 text-right font-black text-slate-900 dark:text-slate-100 font-mono">
                          {staff.totalActions}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Pagination
                currentPage={stats.staffPagination.page}
                totalItems={stats.staffPagination.totalRecords}
                pageSize={SMS_REPORT_PAGE_SIZE}
                onPageChange={handleStaffPageChange}
                itemLabel="staff member"
                itemsLabel="staff members"
                disabled={staffPageLoading}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Container 2: Daily Notification Volume (Paginated Max 20/page + Skeleton + Empty + Error States) */}
      <Card
        id="daily-volume-section"
        className="border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-xs"
      >
        <CardHeader className="pb-3 border-b border-slate-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <span>Daily Notification Volume ({stats.dailyPagination.totalRecords})</span>
            </CardTitle>
            <CardDescription className="text-xs text-slate-600 dark:text-slate-400">
              Nepal Time (NPT) daily notification totals across the selected time period.
            </CardDescription>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {!statsLoading && stats.dailyPagination.totalRecords > 0 && (
              <div className="text-xs text-slate-600 dark:text-slate-400 font-medium tabular-nums">
                Period sent: <span className="font-bold text-slate-900 dark:text-slate-100">{stats.dailySummary.totalSent}</span>
                <span className="mx-1.5 text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
                <span>{stats.dailySummary.totalSmsSent} SMS / {stats.dailySummary.totalWhatsappSent} WA</span>
              </div>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleToggleDailyOrder}
              disabled={statsLoading || dailyPageLoading || stats.dailyPagination.totalRecords === 0}
              className="h-8 text-xs border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:ring-2 focus-visible:ring-cyan-500 disabled:border-slate-200 dark:disabled:border-slate-800"
            >
              <ArrowUpDown className="w-3.5 h-3.5 mr-1.5" />
              {dailyOrder === 'desc' ? 'Newest First' : 'Oldest First'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {statsLoading || dailyPageLoading ? (
            <SmsReportContainerSkeleton rows={5} columns={5} />
          ) : dailyError ? (
            <div
              role="alert"
              className="py-8 px-4 text-center rounded-xl border border-rose-300 dark:border-rose-700/80 bg-rose-50/80 dark:bg-rose-950/30 space-y-3"
            >
              <AlertTriangle className="w-6 h-6 text-rose-600 dark:text-rose-400 mx-auto" />
              <p className="text-xs text-rose-700 dark:text-rose-300 font-medium">{dailyError}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => fetchDailyVolumePage(dailyPage, dailyOrder, true)}
                className="h-8 text-xs border-rose-300 dark:border-rose-600 bg-white dark:bg-rose-950/60 text-rose-700 dark:text-rose-200 hover:border-rose-400 dark:hover:border-rose-500"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                Retry
              </Button>
            </div>
          ) : stats.dailyStats.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50/80 dark:bg-slate-950/50 rounded-xl border border-dashed border-slate-300 dark:border-slate-700">
              No daily notification volume recorded for the selected period.
            </div>
          ) : (
            <>
              {/* Mobile stacked card layout */}
              <div className="md:hidden space-y-2.5">
                {stats.dailyStats.map((day) => {
                  const totalDaily = day.totalSent ?? day.smsSent + day.whatsappSent;
                  return (
                    <div
                      key={day.date}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                          {day.date}
                        </span>
                        <span className="text-xs font-black font-mono tabular-nums text-slate-900 dark:text-white">
                          Total: {totalDaily}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800 text-xs tabular-nums">
                        <div>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block">SMS Sent</span>
                          <span className="font-bold text-cyan-700 dark:text-cyan-400">{day.smsSent}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block">WhatsApp</span>
                          <span className="font-bold text-emerald-700 dark:text-emerald-400">{day.whatsappSent}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block">Failed</span>
                          <span className="font-semibold text-rose-700 dark:text-rose-400">{day.failed}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tablet / Desktop table layout */}
              <div className="hidden md:block mts-table-scroll rounded-xl border border-slate-200 dark:border-slate-700/80">
                <table className="w-full min-w-[580px] lg:min-w-0 text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-950/70 text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      <th className="py-2.5 px-3">Date (NPT)</th>
                      <th className="py-2.5 px-3 text-center">SMS Sent</th>
                      <th className="py-2.5 px-3 text-center">WhatsApp Sent</th>
                      <th className="py-2.5 px-3 text-center">Failed</th>
                      <th className="py-2.5 px-3 text-right">Total Daily Sent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 tabular-nums">
                    {stats.dailyStats.map((day) => {
                      const totalDaily = day.totalSent ?? day.smsSent + day.whatsappSent;
                      return (
                        <tr
                          key={day.date}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-2.5 px-3 font-mono font-medium text-slate-800 dark:text-slate-200">
                            {day.date}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-cyan-700 dark:text-cyan-400">
                            {day.smsSent}
                          </td>
                          <td className="py-2.5 px-3 text-center font-bold text-emerald-700 dark:text-emerald-400">
                            {day.whatsappSent}
                          </td>
                          <td className="py-2.5 px-3 text-center font-semibold text-rose-700 dark:text-rose-400">
                            {day.failed}
                          </td>
                          <td className="py-2.5 px-3 text-right font-black font-mono text-slate-900 dark:text-slate-100">
                            {totalDaily}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <Pagination
                currentPage={stats.dailyPagination.page}
                totalItems={stats.dailyPagination.totalRecords}
                pageSize={SMS_REPORT_PAGE_SIZE}
                onPageChange={handleDailyPageChange}
                itemLabel="day"
                itemsLabel="days"
                disabled={dailyPageLoading}
              />
            </>
          )}
        </CardContent>
      </Card>

      {/* Container 3: Full Notification Audit Log (Paginated Max 20/page) */}
      <Card
        id="audit-log-section"
        className="border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 shadow-xs"
      >
        <CardHeader className="pb-3 border-b border-slate-200/70 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <FileText className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <span>Full Notification Audit Log ({historyPagination.totalRecords})</span>
            </CardTitle>
            <CardDescription className="text-xs text-slate-600 dark:text-slate-400">
              Complete historical record of customer alerts within the selected period.
            </CardDescription>
          </div>

          <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto">
            <div className="relative flex-1 sm:flex-initial min-w-[160px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                placeholder="Search ticket, customer, staff..."
                value={historySearchInput}
                onChange={(e) => setHistorySearchInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    setHistoryPage(1);
                    setHistorySearch(historySearchInput);
                  }
                }}
                aria-label="Search notification audit log"
                className="h-9 sm:h-8 text-xs pl-8 w-full sm:w-52 bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 text-slate-900 dark:text-slate-100 focus-visible:border-cyan-500 focus-visible:ring-cyan-500/30"
              />
            </div>

            <select
              value={historyStatusFilter}
              onChange={(e) => {
                setActiveKpiKey(null);
                setHistoryStatusFilter(e.target.value);
                setHistoryPage(1);
              }}
              aria-label="Filter notification logs by status"
              className="h-9 sm:h-8 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-slate-400 dark:hover:border-slate-600 px-2.5 text-slate-700 dark:text-slate-200 focus-visible:outline-none focus-visible:border-cyan-500 focus-visible:ring-2 focus-visible:ring-cyan-500/30"
            >
              <option value="ALL">All Statuses</option>
              <option value="STAFF_CONFIRMED_SENT">Confirmed Sent</option>
              <option value="PENDING">Pending</option>
              <option value="FAILED">Failed</option>
              <option value="NOT_SENT">Not Sent / Skipped</option>
            </select>

            <select
              value={historyChannelFilter}
              onChange={(e) => {
                setActiveKpiKey(null);
                setHistoryChannelFilter(e.target.value);
                setHistoryPage(1);
              }}
              aria-label="Filter notification logs by channel"
              className="h-9 sm:h-8 text-xs rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:border-slate-400 dark:hover:border-slate-600 px-2.5 text-slate-700 dark:text-slate-200 focus-visible:outline-none focus-visible:border-cyan-500 focus-visible:ring-2 focus-visible:ring-cyan-500/30"
            >
              <option value="ALL">All Channels</option>
              <option value="SMS_ONLY">All SMS Channels</option>
              <option value="WINDOWS_PHONE_LINK">Phone Link</option>
              <option value="SMS_PROTOCOL">SMS Protocol</option>
              <option value="WHATSAPP">WhatsApp</option>
            </select>

            {hasActiveAuditFilters && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetAuditFilters}
                className="h-9 sm:h-8 text-xs border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-3 h-3 mr-1" />
                Clear
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {historyLoading ? (
            <SmsReportContainerSkeleton rows={6} columns={8} />
          ) : historyError ? (
            <div
              role="alert"
              className="py-10 px-4 text-center rounded-xl border border-rose-300 dark:border-rose-700/80 bg-rose-50/80 dark:bg-rose-950/30 space-y-3"
            >
              <AlertTriangle className="w-6 h-6 text-rose-600 dark:text-rose-400 mx-auto" />
              <p className="text-xs text-rose-700 dark:text-rose-300 font-medium">{historyError}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => fetchHistoryPage({ forceFresh: true })}
                className="h-8 text-xs border-rose-300 dark:border-rose-600 bg-white dark:bg-rose-950/60 text-rose-700 dark:text-rose-200 hover:border-rose-400 dark:hover:border-rose-500"
              >
                <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                Retry
              </Button>
            </div>
          ) : historyList.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-slate-500 dark:text-slate-400 bg-slate-50/80 dark:bg-slate-950/50 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 space-y-3">
              <p>No notification logs found for the selected period and filters.</p>
              {hasActiveAuditFilters && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleResetAuditFilters}
                  className="h-8 text-xs border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-slate-400 dark:hover:border-slate-500"
                >
                  <RotateCcw className="w-3 h-3 mr-1.5" />
                  Clear Filters
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Mobile stacked audit cards */}
              <div className="md:hidden space-y-2.5">
                {historyList.map((log) => {
                  const isConfirmed =
                    log.status === 'STAFF_CONFIRMED_SENT' ||
                    log.status === 'SENT' ||
                    log.status === 'DELIVERED' ||
                    log.status === 'READ' ||
                    log.status === 'CARRIER_CONFIRMED_DELIVERED';
                  const isFailed = log.status === 'FAILED';
                  const isWa = log.channel === 'WHATSAPP';

                  return (
                    <div
                      key={log.id}
                      className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-950/60 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-bold text-slate-900 dark:text-white tabular-nums">
                              #{log.repairNumber || '—'}
                            </span>
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px]',
                                isWa
                                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70'
                                  : 'text-slate-700 bg-white border-slate-300 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                              )}
                            >
                              {isWa ? 'WhatsApp' : log.channel?.replace(/_/g, ' ') || 'SMS'}
                            </Badge>
                          </div>
                          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-1 truncate">
                            {log.customerName || 'Customer'}
                          </div>
                          <div className="text-[11px] font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                            {log.customerPhoneNormalized || log.customerPhoneRaw || '—'}
                          </div>
                        </div>
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[10px] font-bold shrink-0',
                            isConfirmed
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70'
                              : isFailed
                              ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70'
                              : 'bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                          )}
                        >
                          {String(log.status || 'UNKNOWN').replace(/_/g, ' ')}
                        </Badge>
                      </div>

                      {log.messageContent && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 italic line-clamp-2 bg-white dark:bg-slate-900/90 p-2 rounded-lg border border-slate-200 dark:border-slate-800">
                          &ldquo;{log.messageContent}&rdquo;
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-800/80">
                        <span className="truncate">Staff: {log.senderStaffName || 'System'}</span>
                        <span className="font-mono tabular-nums shrink-0">
                          {log.createdAt
                            ? new Date(log.createdAt).toLocaleString([], {
                                dateStyle: 'short',
                                timeStyle: 'short',
                              })
                            : '—'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tablet / Desktop table layout */}
              <div className="hidden md:block mts-table-scroll rounded-xl border border-slate-200 dark:border-slate-700/80">
                <table className={cn('w-full text-left text-xs', isCollapsed ? 'min-w-[780px] lg:min-w-0' : 'min-w-[840px] xl:min-w-0')}>
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-700/80 bg-slate-50/90 dark:bg-slate-950/70 text-[11px] font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      <th className="py-2.5 px-3">Ticket #</th>
                      <th className="py-2.5 px-3">Customer</th>
                      <th className="py-2.5 px-3">Phone</th>
                      <th className="py-2.5 px-3">Channel</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Staff</th>
                      <th className="py-2.5 px-3">Message Preview</th>
                      <th className="py-2.5 px-3 text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800 tabular-nums">
                    {historyList.map((log) => {
                      const isConfirmed =
                        log.status === 'STAFF_CONFIRMED_SENT' ||
                        log.status === 'SENT' ||
                        log.status === 'DELIVERED' ||
                        log.status === 'READ' ||
                        log.status === 'CARRIER_CONFIRMED_DELIVERED';
                      const isFailed = log.status === 'FAILED';
                      const isWa = log.channel === 'WHATSAPP';

                      return (
                        <tr
                          key={log.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                            #{log.repairNumber || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[140px]" title={log.customerName || 'Customer'}>
                            {log.customerName || 'Customer'}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {log.customerPhoneNormalized || log.customerPhoneRaw || '—'}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px]',
                                isWa
                                  ? 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70'
                                  : 'text-slate-700 bg-slate-50 border-slate-200 dark:bg-slate-800/60 dark:text-slate-300 dark:border-slate-700'
                              )}
                            >
                              {isWa ? 'WhatsApp' : log.channel?.replace(/_/g, ' ') || 'SMS'}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px] font-bold',
                                isConfirmed
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/70'
                                  : isFailed
                                  ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/70'
                                  : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                              )}
                            >
                              {String(log.status || 'UNKNOWN').replace(/_/g, ' ')}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300 truncate max-w-[130px]" title={log.senderStaffName || 'System'}>
                            {log.senderStaffName || 'System'}
                          </td>
                          <td
                            title={log.messageContent || ''}
                            className="py-2.5 px-3 max-w-[240px] truncate text-slate-600 dark:text-slate-400 italic"
                          >
                            &ldquo;{log.messageContent || ''}&rdquo;
                          </td>
                          <td className="py-2.5 px-3 text-right text-slate-500 dark:text-slate-400 text-[11px] font-mono whitespace-nowrap">
                            {log.createdAt
                              ? new Date(log.createdAt).toLocaleString([], {
                                  dateStyle: 'short',
                                  timeStyle: 'short',
                                })
                              : '—'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <Pagination
                currentPage={historyPagination.page}
                totalItems={historyPagination.totalRecords}
                pageSize={SMS_REPORT_PAGE_SIZE}
                onPageChange={handleHistoryPageChange}
                itemLabel="record"
                itemsLabel="records"
                disabled={historyLoading}
              />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
