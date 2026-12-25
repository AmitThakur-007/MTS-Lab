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
  ArrowUpDown,
  RotateCcw,
  Eye,
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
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
import { Tooltip } from '@/components/ui/tooltip';
import { ErrorState } from '@/components/common/ErrorState';
import { LoadErrorState, isSessionExpiredError, toLoadErrorState } from '@/lib/loadError';

const SMS_REPORT_PAGE_SIZE = 20;
const AUTHORIZED_SMS_REPORT_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'] as const;

function formatAuditChannel(channel?: string): { label: string; isWhatsapp: boolean } {
  const upper = String(channel || 'SMS').toUpperCase();
  if (upper === 'WHATSAPP') return { label: 'WhatsApp', isWhatsapp: true };
  if (upper === 'WINDOWS_PHONE_LINK') return { label: 'Phone Link', isWhatsapp: false };
  if (upper === 'SMS_PROTOCOL') return { label: 'SMS', isWhatsapp: false };
  return {
    label: upper
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase()),
    isWhatsapp: false,
  };
}

function formatAuditStatus(status?: string): {
  label: string;
  tone: 'confirmed' | 'failed' | 'pending' | 'neutral';
  raw: string;
} {
  const raw = String(status || 'UNKNOWN').toUpperCase();
  if (raw === 'STAFF_CONFIRMED_SENT') return { label: 'Confirmed Sent', tone: 'confirmed', raw };
  if (raw === 'CARRIER_CONFIRMED_DELIVERED' || raw === 'DELIVERED') {
    return { label: 'Delivered', tone: 'confirmed', raw };
  }
  if (raw === 'SENT') return { label: 'Sent', tone: 'confirmed', raw };
  if (raw === 'READ') return { label: 'Read', tone: 'confirmed', raw };
  if (raw === 'FAILED') return { label: 'Failed', tone: 'failed', raw };
  if (raw === 'PENDING') return { label: 'Pending', tone: 'pending', raw };
  if (raw === 'OPENED') return { label: 'Awaiting Conf.', tone: 'pending', raw };
  if (raw === 'NOT_SENT') return { label: 'Not Sent', tone: 'neutral', raw };
  return {
    label: raw
      .replace(/_/g, ' ')
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase()),
    tone: 'neutral',
    raw,
  };
}

function formatAuditTimestamp(createdAt?: string): { date: string; time: string; full: string } {
  if (!createdAt) return { date: '—', time: '', full: '—' };
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return { date: '—', time: '', full: '—' };
  return {
    date: parsed.toLocaleDateString([], { year: '2-digit', month: 'numeric', day: 'numeric' }),
    time: parsed.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
    full: parsed.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }),
  };
}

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
  const [statsRefreshing, setStatsRefreshing] = useState(false);
  const [statsLoaded, setStatsLoaded] = useState(false);
  const [staffLoaded, setStaffLoaded] = useState(false);
  const [dailyLoaded, setDailyLoaded] = useState(false);
  const [staffPageLoading, setStaffPageLoading] = useState(false);
  const [dailyPageLoading, setDailyPageLoading] = useState(false);
  const [statsError, setStatsError] = useState<LoadErrorState | null>(null);
  const [staffError, setStaffError] = useState<LoadErrorState | null>(null);
  const [dailyError, setDailyError] = useState<LoadErrorState | null>(null);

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
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyRefreshing, setHistoryRefreshing] = useState(false);
  const [historyError, setHistoryError] = useState<LoadErrorState | null>(null);
  const [historyList, setHistoryList] = useState<any[]>([]);
  const [historyPagination, setHistoryPagination] = useState<PaginationState>(DEFAULT_PAGINATION);
  const [historyPage, setHistoryPage] = useState(1);
  const [historySearchInput, setHistorySearchInput] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('ALL');
  const [historyChannelFilter, setHistoryChannelFilter] = useState('ALL');
  const [activeKpiKey, setActiveKpiKey] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [selectedAuditLog, setSelectedAuditLog] = useState<any | null>(null);

  // Sequence guards to prevent out-of-order async updates across rapid clicks
  const statsSeqRef = useRef(0);
  const staffSeqRef = useRef(0);
  const dailySeqRef = useRef(0);
  const historySeqRef = useRef(0);
  const statsLoadedRef = useRef(false);
  const historyHasLoadedRef = useRef(false);
  const lastUserIdRef = useRef<string | undefined>(user?.id);
  const isSearchPending = historySearchInput !== historySearch;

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
      if (!isAuthorized || !useAuthStore.getState().token) {
        setStatsLoading(false);
        return;
      }
      const seq = ++statsSeqRef.current;
      const reqStaffPage = opts?.targetStaffPage ?? staffPage;
      const reqDailyPage = opts?.targetDailyPage ?? dailyPage;
      const reqDailyOrder = opts?.targetDailyOrder ?? dailyOrder;

      const isStatsBackgroundRefresh = Boolean(opts?.forceFresh && statsLoadedRef.current);

      try {
        if (isStatsBackgroundRefresh) {
          setStatsRefreshing(true);
        } else {
          setStatsLoading(true);
        }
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
          statsLoadedRef.current = true;
          setStatsLoaded(true);
          setStaffLoaded(true);
          setDailyLoaded(true);
        }
      } catch (err: any) {
        if (seq !== statsSeqRef.current) return;
        if (isSessionExpiredError(err) || !useAuthStore.getState().token) return;
        console.warn('[FETCH SMS REPORT STATS WARN]', err);
        const loadErr = toLoadErrorState(err);
        setStatsError(loadErr);
        setStaffError(loadErr);
        setDailyError(loadErr);
      } finally {
        if (seq === statsSeqRef.current) {
          setStatsLoading(false);
          setStatsRefreshing(false);
        }
      }
    },
    [isAuthorized, buildDateParams, staffPage, dailyPage, dailyOrder]
  );

  // Independent pagination fetch for Staff-Wise Notification Activity only
  const fetchStaffActivityPage = useCallback(
    async (nextPage: number, forceFresh = false) => {
      if (!isAuthorized || !useAuthStore.getState().token) return;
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
          setStaffLoaded(true);
        }
      } catch (err: any) {
        if (seq !== staffSeqRef.current) return;
        if (isSessionExpiredError(err) || !useAuthStore.getState().token) return;
        setStaffError(toLoadErrorState(err));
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
      if (!isAuthorized || !useAuthStore.getState().token) return;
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
          setDailyLoaded(true);
        }
      } catch (err: any) {
        if (seq !== dailySeqRef.current) return;
        if (isSessionExpiredError(err) || !useAuthStore.getState().token) return;
        setDailyError(toLoadErrorState(err));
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
      if (!isAuthorized || !useAuthStore.getState().token) {
        setHistoryLoading(false);
        return;
      }
      const seq = ++historySeqRef.current;
      const targetPage = opts?.pageOverride ?? historyPage;
      const activeSearch = opts?.searchOverride !== undefined ? opts.searchOverride : historySearch;
      const activeStatus = opts?.statusOverride !== undefined ? opts.statusOverride : historyStatusFilter;
      const activeChannel = opts?.channelOverride !== undefined ? opts.channelOverride : historyChannelFilter;

      const isBackgroundRefresh = Boolean(opts?.forceFresh && historyHasLoadedRef.current);

      try {
        if (isBackgroundRefresh) {
          setHistoryRefreshing(true);
        } else {
          setHistoryLoading(true);
        }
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
          const nextItems = (res.items || []).slice(0, SMS_REPORT_PAGE_SIZE);
          setHistoryList(nextItems);
          historyHasLoadedRef.current = true;
          setHistoryLoaded(true);
          setHistoryPagination(nextPag);
          if (nextPag.page !== targetPage) {
            setHistoryPage(nextPag.page);
          }
        }
      } catch (err: any) {
        if (seq !== historySeqRef.current) return;
        if (isSessionExpiredError(err) || !useAuthStore.getState().token) return;
        console.warn('[FETCH SMS AUDIT LOG WARN]', err);
        setHistoryError(toLoadErrorState(err));
      } finally {
        if (seq === historySeqRef.current) {
          setHistoryLoading(false);
          setHistoryRefreshing(false);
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

  // Reset stale account data if the authenticated account changes
  useEffect(() => {
    if (lastUserIdRef.current !== user?.id) {
      lastUserIdRef.current = user?.id;
      statsSeqRef.current += 1;
      staffSeqRef.current += 1;
      dailySeqRef.current += 1;
      historySeqRef.current += 1;
      statsLoadedRef.current = false;
      historyHasLoadedRef.current = false;
      setStatsLoaded(false);
      setStaffLoaded(false);
      setDailyLoaded(false);
      setHistoryLoaded(false);
      setHistoryList([]);
      setStatsError(null);
      setStaffError(null);
      setDailyError(null);
      setHistoryError(null);
    }
  }, [user?.id]);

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

      const escapeCell = (val: unknown) => {
        let str = val === null || val === undefined ? '' : String(val).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
        const trimmedStart = str.replace(/^[\s\uFEFF\xA0]+/, '');
        if (/^[=+\-@]/.test(trimmedStart) || /^[\t\r]/.test(str)) {
          str = `'${str}`;
        }
        return `"${str.replace(/"/g, '""')}"`;
      };
      const rows = [
        ['Repair Number', 'Customer Name', 'Phone', 'Channel', 'Status', 'Staff Member', 'Role', 'Message', 'Date'].map(escapeCell),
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
        <div className="w-12 h-12 rounded-2xl bg-[var(--bad-soft)] text-[var(--bad)] flex items-center justify-center mx-auto border border-[var(--bad)]/30">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-[var(--ink)]">Access Restricted</h2>
        <p className="text-sm text-[var(--ink-2)]">
          SMS Reports are accessible exclusively to Super Admin, Admin, Manager, and Receptionist roles.
        </p>
      </div>
    );
  }

  const isAnyRefreshing = statsLoading || statsRefreshing || staffPageLoading || dailyPageLoading || historyLoading || historyRefreshing;
  const statsFailedInitial = !statsLoaded && Boolean(statsError);

  return (
    <div className="w-full max-w-full min-w-0 box-border space-y-6 pb-12 overflow-x-clip">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--raised)] border border-[var(--line)] text-[var(--ink-2)] flex items-center justify-center shrink-0">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold text-[var(--ink)] tracking-tight">
                SMS &amp; Messaging Reports
              </h1>
              <Badge
                variant="outline"
                className="text-[11px] font-bold border-[var(--line)] text-[var(--warn)] bg-[var(--warn-soft)]"
              >
                Strictly Read-Only
              </Badge>
            </div>
            <p className="text-xs text-[var(--ink-2)] mt-0.5">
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
            className="h-9 sm:h-8 px-3 text-xs border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-2)] hover:border-[var(--line-strong)] hover:bg-[var(--raised)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30"
          >
            <RefreshCw className={cn('w-3.5 h-3.5 mr-1.5', isAnyRefreshing && 'motion-safe:animate-spin')} />
            Refresh
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleExportCsv}
            disabled={historyPagination.totalRecords === 0 || exportingCsv}
            className="h-9 sm:h-8 px-3 text-xs border-[var(--line-strong)] bg-[var(--ink)] hover:bg-[var(--ink)] text-[var(--surface)] font-bold focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30 disabled:border-[var(--line-strong)]"
          >
            <Download className="w-3.5 h-3.5 mr-1.5" />
            {exportingCsv ? 'Exporting...' : 'Export CSV'}
          </Button>
        </div>
      </div>

      {/* Strict Read-Only Governance Notice */}
      <div className="p-3 sm:p-3.5 bg-[var(--raised)] rounded-xl border border-[var(--line)] text-xs flex items-center justify-between flex-wrap gap-2 text-[var(--ink-2)] shadow-xs">
        <div className="flex items-start sm:items-center gap-2 min-w-0">
          <Info className="w-4 h-4 text-[var(--info)] shrink-0 mt-0.5 sm:mt-0" />
          <span>
            <strong>Audit View:</strong> Immutable reporting metrics calculated directly from recorded database logs. Sending, editing templates, and deletions are disabled.
          </span>
        </div>
        <span className="font-mono text-[11px] text-[var(--ink-2)] px-2 py-0.5 rounded-md border border-[var(--line)] bg-[var(--surface)] shrink-0">
          Role: {userRole}
        </span>
      </div>

      {/* Date Filter Bar */}
      <Card className="border-[var(--line)] bg-[var(--surface)] shadow-xs">
        <CardContent className="p-3 sm:p-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-[var(--ink-2)] mr-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-[var(--ink-2)]" />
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
                    'h-8 sm:h-7 text-xs font-semibold px-2.5 focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30',
                    filterPreset === preset.value
                      ? 'border-cyan-700 bg-cyan-600 text-white hover:bg-cyan-700 dark:hover:bg-cyan-400 shadow-xs'
                      : 'border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-2)] hover:border-[var(--line-strong)] hover:bg-[var(--raised)]'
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
                  className="h-8 text-xs w-full sm:w-36 bg-[var(--surface)] border-[var(--line-strong)] hover:border-[var(--line-strong)] text-[var(--ink)] focus-visible:border-[var(--brand)] focus-visible:ring-[var(--brand)]/30"
                  aria-label="Custom report start date"
                />
                <span className="text-xs text-[var(--ink-2)]">to</span>
                <Input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="h-8 text-xs w-full sm:w-36 bg-[var(--surface)] border-[var(--line-strong)] hover:border-[var(--line-strong)] text-[var(--ink)] focus-visible:border-[var(--brand)] focus-visible:ring-[var(--brand)]/30"
                  aria-label="Custom report end date"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={handleApplyCustomDates}
                  className="h-8 text-xs border-cyan-700 bg-cyan-600 hover:bg-cyan-700 dark:hover:bg-cyan-400 text-white font-semibold focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30"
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
        <ErrorState
          inline
          title={statsLoaded ? "Couldn't refresh messaging analytics" : "Couldn't load messaging analytics"}
          message={statsError.message}
          onRetry={statsError.forbidden ? undefined : () => fetchStatsOverview({ forceFresh: true })}
          isRetrying={statsLoading || statsRefreshing}
        />
      )}

      {/* Section 1: SMS Channel Performance */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="text-sm font-bold text-[var(--ink)] flex items-center gap-1.5">
            <Smartphone className="w-4 h-4 text-[var(--info)]" />
            <span>SMS Channel Metrics</span>
          </h2>
          <span className="text-[11px] text-[var(--ink-2)] font-medium">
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
                'bg-[var(--brand-fill)] text-[var(--on-brand)] shadow-md cursor-pointer transition-[border-color,box-shadow,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30 select-none group',
                activeKpiKey === 'sms_total'
                  ? 'border-[var(--info)]/50 ring-2 ring-[var(--brand)]/30'
                  : 'border-[var(--line-strong)] hover:border-[var(--info)]/50 hover:shadow-lg'
              )}
            >
              <CardContent className="p-3.5 sm:p-4 min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-3)] block truncate">
                  Total SMS Sent
                </span>
                <div className="text-2xl sm:text-3xl font-black text-white mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.totalSmsSent}
                </div>
                <div className="text-[10px] text-cyan-400 font-medium flex items-center justify-between gap-1.5 mt-1 pt-1 border-t border-[var(--line-strong)] min-w-0">
                  <span className="flex items-center gap-1 min-w-0">
                    <Smartphone className="w-3 h-3 shrink-0" />
                    <span className="truncate">SMS channel</span>
                  </span>
                  <span className={cn('shrink-0 transition-opacity', activeKpiKey === 'sms_total' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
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
                'bg-[var(--surface)] shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ok)]/30 select-none group',
                activeKpiKey === 'sms_staff_confirmed'
                  ? 'border-[var(--ok)]/50 bg-[var(--ok-soft)] ring-2 ring-[var(--ok)]/30'
                  : 'border-[var(--line)] hover:border-[var(--ok)]/50 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4 min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">
                  Staff-Confirmed
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--ok)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.staffConfirmedSms}
                </div>
                <div className="text-[10px] text-[var(--ink-2)] font-medium flex items-center justify-between gap-1.5 mt-1 pt-1 border-t border-[var(--line)] min-w-0">
                  <span className="flex items-center gap-1 min-w-0">
                    <CheckCircle2 className="w-3 h-3 text-[var(--ok)] shrink-0" />
                    <span className="truncate">Verified by staff</span>
                  </span>
                  <span className={cn('text-[var(--ok)] shrink-0 transition-opacity', activeKpiKey === 'sms_staff_confirmed' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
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
                'bg-[var(--surface)] shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30 select-none group',
                activeKpiKey === 'sms_carrier_delivered'
                  ? 'border-[var(--info)]/50 bg-[var(--info-soft)] ring-2 ring-[var(--brand)]/30'
                  : 'border-[var(--line)] hover:border-[var(--info)]/50 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4 min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">
                  Carrier Delivered
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--info)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.carrierConfirmedDelivered}
                </div>
                <div className="text-[10px] text-[var(--ink-2)] font-medium flex items-center justify-between gap-1.5 mt-1 pt-1 border-t border-[var(--line)] min-w-0">
                  <span className="flex items-center gap-1 min-w-0">
                    <ShieldCheck className="w-3 h-3 text-[var(--info)] shrink-0" />
                    <span className="truncate">Network receipt</span>
                  </span>
                  <span className={cn('text-[var(--info)] shrink-0 transition-opacity', activeKpiKey === 'sms_carrier_delivered' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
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
                'bg-[var(--surface)] shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bad)]/30 select-none group',
                activeKpiKey === 'sms_failed'
                  ? 'border-[var(--bad)]/50 bg-[var(--bad-soft)] ring-2 ring-[var(--bad)]/30'
                  : 'border-[var(--line)] hover:border-[var(--bad)]/50 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4 min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">
                  Failed SMS
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--bad)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.failedSms}
                </div>
                <div className="text-[10px] text-[var(--ink-2)] font-medium flex items-center justify-between gap-1.5 mt-1 pt-1 border-t border-[var(--line)] min-w-0">
                  <span className="flex items-center gap-1 min-w-0">
                    <XCircle className="w-3 h-3 text-[var(--bad)] shrink-0" />
                    <span className="truncate">Reported failed</span>
                  </span>
                  <span className={cn('text-[var(--bad)] shrink-0 transition-opacity', activeKpiKey === 'sms_failed' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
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
                'bg-[var(--surface)] shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--warn)]/30 select-none group',
                activeKpiKey === 'sms_pending'
                  ? 'border-[var(--warn)]/50 bg-[var(--warn-soft)] ring-2 ring-[var(--warn)]/30'
                  : 'border-[var(--line)] hover:border-[var(--warn)]/50 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4 min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">
                  Pending SMS
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--warn)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.pendingSms}
                </div>
                <div className="text-[10px] text-[var(--ink-2)] font-medium flex items-center justify-between gap-1.5 mt-1 pt-1 border-t border-[var(--line)] min-w-0">
                  <span className="flex items-center gap-1 min-w-0">
                    <Clock className="w-3 h-3 text-[var(--warn)] shrink-0" />
                    <span className="truncate">Awaiting dispatch</span>
                  </span>
                  <span className={cn('text-[var(--warn)] shrink-0 transition-opacity', activeKpiKey === 'sms_pending' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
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
                'bg-[var(--surface)] shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 select-none group',
                activeKpiKey === 'sms_not_sent'
                  ? 'border-[var(--line-strong)] bg-[var(--raised)] ring-2 ring-slate-500/25'
                  : 'border-[var(--line)] hover:border-[var(--line-strong)] hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4 min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">
                  Not Sent / Skipped
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--ink-2)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.notSentSms}
                </div>
                <div className="text-[10px] text-[var(--ink-2)] font-medium flex items-center justify-between gap-1.5 mt-1 pt-1 border-t border-[var(--line)] min-w-0">
                  <span className="flex items-center gap-1 min-w-0">
                    <Clock className="w-3 h-3 text-[var(--ink-3)] shrink-0" />
                    <span className="truncate">Staff skipped</span>
                  </span>
                  <span className={cn('shrink-0 transition-opacity', activeKpiKey === 'sms_not_sent' ? 'opacity-100 font-bold text-[var(--ink-2)]' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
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
          <h2 className="text-sm font-bold text-[var(--ok)] flex items-center gap-1.5">
            <MessageSquare className="w-4 h-4 text-[var(--ok)]" />
            <span>WhatsApp Channel Metrics</span>
          </h2>
          <span className="text-[11px] text-[var(--ink-2)] font-medium">
            Click-to-Chat direct notifications
          </span>
        </div>
        {statsLoading ? (
          <SmsKpiCardsSkeleton count={5} decorativeOnly />
        ) : (
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-5 gap-3 sm:gap-4 min-w-0">
            <Card
              role="button"
              tabIndex={0}
              aria-pressed={activeKpiKey === 'wa_sent'}
              onClick={() => handleKpiFilterClick('wa_sent', 'WHATSAPP', 'STAFF_CONFIRMED_SENT')}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), handleKpiFilterClick('wa_sent', 'WHATSAPP', 'STAFF_CONFIRMED_SENT'))}
              className={cn(
                'bg-[var(--ok-soft)] shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ok)]/30 select-none group',
                activeKpiKey === 'wa_sent'
                  ? 'border-emerald-600 ring-2 ring-[var(--ok)]/30'
                  : 'border-[var(--ok)]/30 hover:border-[var(--ok)]/50 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4 min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ok)] block truncate">
                  WhatsApp Sent
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--ok)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.whatsappSent}
                </div>
                <div className="text-[10px] text-[var(--ok)] font-medium flex items-center justify-between gap-1.5 mt-1 pt-1 border-t border-[var(--ok)]/30 min-w-0">
                  <span className="flex items-center gap-1 min-w-0">
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    <span className="truncate">Verified dispatch</span>
                  </span>
                  <span className={cn('shrink-0 transition-opacity', activeKpiKey === 'wa_sent' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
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
                'bg-[var(--surface)] shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--warn)]/30 select-none group',
                activeKpiKey === 'wa_pending'
                  ? 'border-[var(--warn)]/50 bg-[var(--warn-soft)] ring-2 ring-[var(--warn)]/30'
                  : 'border-[var(--line)] hover:border-[var(--warn)]/50 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4 min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">
                  WhatsApp Pending
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--warn)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.whatsappPending}
                </div>
                <div className="text-[10px] text-[var(--ink-2)] font-medium flex items-center justify-between gap-1.5 mt-1 pt-1 border-t border-[var(--line)] min-w-0">
                  <span className="flex items-center gap-1 min-w-0">
                    <Clock className="w-3 h-3 text-[var(--warn)] shrink-0" />
                    <span className="truncate">Awaiting confirm</span>
                  </span>
                  <span className={cn('text-[var(--warn)] shrink-0 transition-opacity', activeKpiKey === 'wa_pending' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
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
                'bg-[var(--surface)] shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--bad)]/30 select-none group',
                activeKpiKey === 'wa_failed'
                  ? 'border-[var(--bad)]/50 bg-[var(--bad-soft)] ring-2 ring-[var(--bad)]/30'
                  : 'border-[var(--line)] hover:border-[var(--bad)]/50 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4 min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">
                  WhatsApp Failed
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--bad)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.whatsappFailed}
                </div>
                <div className="text-[10px] text-[var(--ink-2)] font-medium flex items-center justify-between gap-1.5 mt-1 pt-1 border-t border-[var(--line)] min-w-0">
                  <span className="flex items-center gap-1 min-w-0">
                    <XCircle className="w-3 h-3 text-[var(--bad)] shrink-0" />
                    <span className="truncate">Dispatch failed</span>
                  </span>
                  <span className={cn('text-[var(--bad)] shrink-0 transition-opacity', activeKpiKey === 'wa_failed' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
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
                'bg-[var(--surface)] shadow-xs cursor-pointer transition-[border-color,box-shadow,background-color,transform] active:scale-[0.99] motion-reduce:active:scale-100 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30 select-none group',
                activeKpiKey === 'wa_delivered'
                  ? 'border-[var(--info)]/50 bg-[var(--info-soft)] ring-2 ring-[var(--brand)]/30'
                  : 'border-[var(--line)] hover:border-[var(--info)]/50 hover:shadow-sm'
              )}
            >
              <CardContent className="p-3.5 sm:p-4 min-w-0">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">
                  WhatsApp Delivered
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--info)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.whatsappDelivered}
                </div>
                <div className="text-[10px] text-[var(--ink-2)] font-medium flex items-center justify-between gap-1.5 mt-1 pt-1 border-t border-[var(--line)] min-w-0">
                  <span className="flex items-center gap-1 min-w-0">
                    <ShieldCheck className="w-3 h-3 text-[var(--info)] shrink-0" />
                    <span className="truncate">Double tick receipt</span>
                  </span>
                  <span className={cn('text-[var(--info)] shrink-0 transition-opacity', activeKpiKey === 'wa_delivered' ? 'opacity-100 font-bold' : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100')}>
                    {activeKpiKey === 'wa_delivered' ? 'Active' : 'Filter ↓'}
                  </span>
                </div>
              </CardContent>
            </Card>

            <Card className="bg-[var(--surface)] border-[var(--line)] shadow-xs">
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">
                  WhatsApp Read
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--brand)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.whatsappRead}
                </div>
                <span className="text-[10px] text-[var(--ink-2)] font-medium flex items-center gap-1 mt-1 pt-1 border-t border-[var(--line)]">
                  <CheckCircle2 className="w-3 h-3 text-[var(--brand)]" />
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
          <h2 className="text-sm font-bold text-[var(--ink)] flex items-center gap-1.5">
            <Users className="w-4 h-4 text-[var(--brand)]" />
            <span>Audience Reach & Combined Totals</span>
          </h2>
          <span className="text-[11px] text-[var(--ink-2)] font-medium">
            Distinct customer deduplication
          </span>
        </div>
        {statsLoading ? (
          <div aria-hidden="true" className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 min-w-0">
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
            <StatCardSkeleton />
          </div>
        ) : (
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 min-w-0">
            <Card className="bg-[var(--surface)] border-[var(--line)] shadow-xs">
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block">
                  Total Notifications
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--ink)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.totalNotifications}
                </div>
                <span className="text-[10px] text-[var(--ink-2)] font-medium flex items-center gap-1 mt-1 tabular-nums">
                  <span>{statsFailedInitial ? '— SMS · — WhatsApp' : `${stats.totalSms} SMS · ${stats.totalWhatsApp} WhatsApp`}</span>
                </span>
              </CardContent>
            </Card>

            <Card className="bg-[var(--surface)] border-[var(--line)] shadow-xs">
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block">
                  Staff-Confirmed Total
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--ok)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.totalStaffConfirmed}
                </div>
                <span className="text-[10px] text-[var(--ink-2)] font-medium flex items-center gap-1 mt-1">
                  <CheckCircle2 className="w-3 h-3 text-[var(--ok)]" />
                  <span>Across all channels</span>
                </span>
              </CardContent>
            </Card>

            <Card className="bg-[var(--surface)] border-[var(--line)] shadow-xs">
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block">
                  Unique Customers Notified
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--brand)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.uniqueCustomersNotified}
                </div>
                <span className="text-[10px] text-[var(--ink-2)] font-medium flex items-center gap-1 mt-1">
                  <Users className="w-3 h-3 text-[var(--brand)]" />
                  <span>Received notification</span>
                </span>
              </CardContent>
            </Card>

            <Card className="bg-[var(--surface)] border-[var(--line)] shadow-xs">
              <CardContent className="p-3.5 sm:p-4">
                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block">
                  Customers Awaiting Alert
                </span>
                <div className="text-2xl sm:text-3xl font-black text-[var(--warn)] mt-1 tabular-nums">
                  {statsFailedInitial ? '—' : stats.uniqueCustomersNotNotified}
                </div>
                <span className="text-[10px] text-[var(--ink-2)] font-medium flex items-center gap-1 mt-1">
                  <Clock className="w-3 h-3 text-[var(--warn)]" />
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
        className="border-[var(--line)] bg-[var(--surface)] shadow-xs"
      >
        <CardHeader className="pb-3 border-b border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
              <Users className="w-4 h-4 text-[var(--info)]" />
              <span>Staff-Wise Notification Activity ({!staffLoaded && Boolean(staffError) ? '—' : stats.staffPagination.totalRecords})</span>
            </CardTitle>
            <CardDescription className="text-xs text-[var(--ink-2)]">
              Performance and volume metrics for each staff member dispatching customer notifications.
            </CardDescription>
          </div>
          {!statsLoading && stats.staffPagination.totalRecords > 0 && (
            <div className="text-xs text-[var(--ink-2)] font-medium tabular-nums">
              Period total: <span className="font-bold text-[var(--ink)]">{stats.staffSummary.totalActions}</span> dispatches
              <span className="mx-1.5 text-[var(--ink-3)]" aria-hidden="true">·</span>
              <span>{stats.staffSummary.totalSmsSent} SMS / {stats.staffSummary.totalWhatsappSent} WA</span>
            </div>
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {staffError && staffLoaded && !(statsLoading || staffPageLoading) && (
            <ErrorState
              inline
              title="Couldn't refresh staff activity"
              message={staffError.message}
              onRetry={staffError.forbidden ? undefined : () => fetchStaffActivityPage(staffPage, true)}
              isRetrying={staffPageLoading}
            />
          )}
          {statsLoading || staffPageLoading ? (
            <SmsReportContainerSkeleton rows={5} columns={7} variant="staff-activity" isCollapsed={isCollapsed} />
          ) : staffError && !staffLoaded ? (
            <ErrorState
              compact
              title="Couldn't load staff activity"
              message={staffError.message}
              onRetry={staffError.forbidden ? undefined : () => fetchStaffActivityPage(staffPage, true)}
              isRetrying={staffPageLoading}
            />
          ) : stats.staffActivity.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-[var(--ink-2)] bg-[var(--raised)] rounded-xl border border-dashed border-[var(--line-strong)]">
              No staff activity recorded for the selected period.
            </div>
          ) : (
            <>
              {/* Mobile stacked card layout */}
              <div className="md:hidden space-y-2.5">
                {stats.staffActivity.map((staff) => (
                  <div
                    key={staff.staffId}
                    className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--raised)] space-y-2.5 min-w-0"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-bold text-[var(--ink)] break-words">
                          {staff.staffName}
                        </div>
                        <div className="text-[11px] font-medium text-[var(--ink-2)]">
                          {staff.staffRole.replace(/_/g, ' ')}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-[10px] uppercase tracking-wider text-[var(--ink-2)] block">
                          Total
                        </span>
                        <span className="text-sm font-black font-mono tabular-nums text-[var(--ink)]">
                          {staff.totalActions}
                        </span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 min-[420px]:grid-cols-4 gap-2 pt-2 border-t border-[var(--line)] text-xs tabular-nums">
                      <div>
                        <span className="text-[10px] text-[var(--ink-2)] block">SMS Sent</span>
                        <span className="font-bold text-[var(--ok)]">{staff.smsSent}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--ink-2)] block">WhatsApp</span>
                        <span className="font-bold text-[var(--ok)]">{staff.whatsappSent}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--ink-2)] block">Failed</span>
                        <span className="font-semibold text-[var(--bad)]">{staff.failed}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--ink-2)] block">Pending</span>
                        <span className="font-semibold text-[var(--warn)]">{staff.pending}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Tablet / Compact Desktop grouped table layout (zero horizontal sliding) */}
              <div className={cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden', 'rounded-xl border border-[var(--line)] overflow-hidden')}>
                <table className="w-full table-fixed min-w-0 text-left text-xs border-collapse">
                  <colgroup>
                    <col className="w-[34%]" />
                    <col className="w-[15%]" />
                    <col className="w-[15%]" />
                    <col className="w-[20%]" />
                    <col className="w-[16%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-[var(--line)] bg-[var(--raised)] text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)]">
                      <th className="py-2.5 px-2.5">Staff &amp; Role</th>
                      <th className="py-2.5 px-2 text-center">SMS</th>
                      <th className="py-2.5 px-2 text-center">WA</th>
                      <th className="py-2.5 px-2 text-center">Fail / Pend</th>
                      <th className="py-2.5 px-2.5 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)] tabular-nums">
                    {stats.staffActivity.map((staff) => (
                      <tr key={staff.staffId} className="hover:bg-[var(--raised)] transition-colors">
                        <td className="py-2.5 px-2.5 min-w-0">
                          <Tooltip content={staff.staffName} maxWidth="280px">
                            <div className="font-bold text-[var(--ink)] truncate">
                              {staff.staffName}
                            </div>
                          </Tooltip>
                          <span className="inline-block mt-0.5 text-[10px] font-semibold text-[var(--ink-2)] truncate max-w-full">
                            {staff.staffRole.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-center font-bold text-[var(--ok)]">
                          {staff.smsSent}
                        </td>
                        <td className="py-2.5 px-2 text-center font-bold text-[var(--ok)]">
                          {staff.whatsappSent}
                        </td>
                        <td className="py-2.5 px-2 text-center font-semibold">
                          <span className="text-[var(--bad)]">{staff.failed}</span>
                          <span className="mx-1 text-[var(--ink-3)]">/</span>
                          <span className="text-[var(--warn)]">{staff.pending}</span>
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-black text-[var(--ink)] font-mono">
                          {staff.totalActions}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Desktop full 7-column table layout */}
              <div className={cn('hidden', isCollapsed ? 'lg:block' : 'xl:block', 'mts-table-scroll rounded-xl border border-[var(--line)] min-w-0 w-full')}>
                <table className={cn('w-full table-fixed text-left text-xs border-collapse', isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0')}>
                  <colgroup>
                    <col className="w-[22%]" />
                    <col className="w-[16%]" />
                    <col className="w-[12%]" />
                    <col className="w-[14%]" />
                    <col className="w-[10%]" />
                    <col className="w-[13%]" />
                    <col className="w-[13%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-[var(--line)] bg-[var(--raised)] text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-2)]">
                      <th className="py-2.5 px-3">Staff Member</th>
                      <th className="py-2.5 px-3">Role</th>
                      <th className="py-2.5 px-3 text-center">SMS Sent</th>
                      <th className="py-2.5 px-3 text-center">WhatsApp Sent</th>
                      <th className="py-2.5 px-3 text-center">Failed</th>
                      <th className="py-2.5 px-3 text-center">Pending Drafts</th>
                      <th className="py-2.5 px-3 text-right">Total Dispatches</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)] tabular-nums">
                    {stats.staffActivity.map((staff) => (
                      <tr
                        key={staff.staffId}
                        className="hover:bg-[var(--raised)] transition-colors"
                      >
                        <td className="py-2.5 px-3 font-bold text-[var(--ink)] min-w-0">
                          <Tooltip content={staff.staffName} side="top">
                            <span className="block truncate">{staff.staffName}</span>
                          </Tooltip>
                        </td>
                        <td className="py-2.5 px-3 min-w-0">
                          <Badge
                            variant="outline"
                            className="text-[10px] max-w-full truncate border-[var(--line-strong)] text-[var(--ink-2)] bg-[var(--raised)]"
                          >
                            {staff.staffRole}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-[var(--ok)]">
                          {staff.smsSent}
                        </td>
                        <td className="py-2.5 px-3 text-center font-bold text-[var(--ok)]">
                          {staff.whatsappSent}
                        </td>
                        <td className="py-2.5 px-3 text-center font-semibold text-[var(--bad)]">
                          {staff.failed}
                        </td>
                        <td className="py-2.5 px-3 text-center font-semibold text-[var(--warn)]">
                          {staff.pending}
                        </td>
                        <td className="py-2.5 px-3 text-right font-black text-[var(--ink)] font-mono">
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
        className="border-[var(--line)] bg-[var(--surface)] shadow-xs"
      >
        <CardHeader className="pb-3 border-b border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[var(--info)]" />
              <span>Daily Notification Volume ({!dailyLoaded && Boolean(dailyError) ? '—' : stats.dailyPagination.totalRecords})</span>
            </CardTitle>
            <CardDescription className="text-xs text-[var(--ink-2)]">
              Nepal Time (NPT) daily notification totals across the selected time period.
            </CardDescription>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {!statsLoading && stats.dailyPagination.totalRecords > 0 && (
              <div className="text-xs text-[var(--ink-2)] font-medium tabular-nums">
                Period sent: <span className="font-bold text-[var(--ink)]">{stats.dailySummary.totalSent}</span>
                <span className="mx-1.5 text-[var(--ink-3)]" aria-hidden="true">·</span>
                <span>{stats.dailySummary.totalSmsSent} SMS / {stats.dailySummary.totalWhatsappSent} WA</span>
              </div>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleToggleDailyOrder}
              disabled={statsLoading || dailyPageLoading || stats.dailyPagination.totalRecords === 0}
              className="h-8 text-xs border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-2)] hover:border-[var(--line-strong)] hover:bg-[var(--raised)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30 disabled:border-[var(--line)]"
            >
              <ArrowUpDown className="w-3.5 h-3.5 mr-1.5" />
              {dailyOrder === 'desc' ? 'Newest First' : 'Oldest First'}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {dailyError && dailyLoaded && !(statsLoading || dailyPageLoading) && (
            <ErrorState
              inline
              title="Couldn't refresh daily volume"
              message={dailyError.message}
              onRetry={dailyError.forbidden ? undefined : () => fetchDailyVolumePage(dailyPage, dailyOrder, true)}
              isRetrying={dailyPageLoading}
            />
          )}
          {statsLoading || dailyPageLoading ? (
            <SmsReportContainerSkeleton rows={5} columns={5} variant="daily-volume" isCollapsed={isCollapsed} />
          ) : dailyError && !dailyLoaded ? (
            <ErrorState
              compact
              title="Couldn't load daily volume"
              message={dailyError.message}
              onRetry={dailyError.forbidden ? undefined : () => fetchDailyVolumePage(dailyPage, dailyOrder, true)}
              isRetrying={dailyPageLoading}
            />
          ) : stats.dailyStats.length === 0 ? (
            <div className="py-8 px-4 text-center text-xs text-[var(--ink-2)] bg-[var(--raised)] rounded-xl border border-dashed border-[var(--line-strong)]">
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
                      className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--raised)] space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[var(--ink)] tabular-nums">
                          {day.date}
                        </span>
                        <span className="text-xs font-black font-mono tabular-nums text-[var(--ink)]">
                          Total: {totalDaily}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-[var(--line)] text-xs tabular-nums">
                        <div>
                          <span className="text-[10px] text-[var(--ink-2)] block">SMS Sent</span>
                          <span className="font-bold text-[var(--info)]">{day.smsSent}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-[var(--ink-2)] block">WhatsApp</span>
                          <span className="font-bold text-[var(--ok)]">{day.whatsappSent}</span>
                        </div>
                        <div>
                          <span className="text-[10px] text-[var(--ink-2)] block">Failed</span>
                          <span className="font-semibold text-[var(--bad)]">{day.failed}</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Tablet / Desktop fluid table layout (zero horizontal sliding) */}
              <div className="hidden md:block mts-table-scroll rounded-xl border border-[var(--line)] min-w-0 w-full">
                <table className="w-full table-fixed min-w-0 text-left text-xs border-collapse">
                  <colgroup>
                    <col className="w-[26%]" />
                    <col className="w-[18%]" />
                    <col className="w-[20%]" />
                    <col className="w-[14%]" />
                    <col className="w-[22%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-[var(--line)] bg-[var(--raised)] text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-2)]">
                      <th className="py-2.5 px-2.5 lg:px-3">Date (NPT)</th>
                      <th className="py-2.5 px-2 lg:px-3 text-center">SMS Sent</th>
                      <th className="py-2.5 px-2 lg:px-3 text-center">WhatsApp</th>
                      <th className="py-2.5 px-2 lg:px-3 text-center">Failed</th>
                      <th className="py-2.5 px-2.5 lg:px-3 text-right">Total Sent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)] tabular-nums">
                    {stats.dailyStats.map((day) => {
                      const totalDaily = day.totalSent ?? day.smsSent + day.whatsappSent;
                      return (
                        <tr
                          key={day.date}
                          className="hover:bg-[var(--raised)] transition-colors"
                        >
                          <td className="py-2.5 px-2.5 lg:px-3 font-mono font-medium text-[var(--ink)] truncate">
                            {day.date}
                          </td>
                          <td className="py-2.5 px-2 lg:px-3 text-center font-bold text-[var(--info)]">
                            {day.smsSent}
                          </td>
                          <td className="py-2.5 px-2 lg:px-3 text-center font-bold text-[var(--ok)]">
                            {day.whatsappSent}
                          </td>
                          <td className="py-2.5 px-2 lg:px-3 text-center font-semibold text-[var(--bad)]">
                            {day.failed}
                          </td>
                          <td className="py-2.5 px-2.5 lg:px-3 text-right font-black font-mono text-[var(--ink)]">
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
        className="border-[var(--line)] bg-[var(--surface)] shadow-xs min-w-0"
      >
        <CardHeader
          className={cn(
            'pb-3 border-b border-[var(--line)] flex flex-col justify-between gap-3 min-w-0',
            isCollapsed ? 'lg:flex-row lg:items-center' : 'xl:flex-row xl:items-center'
          )}
        >
          <div className="min-w-0">
            <CardTitle className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[var(--info)] shrink-0" />
              <span className="break-words">
                Full Notification Audit Log ({!historyLoaded && Boolean(historyError) ? '—' : historyPagination.totalRecords})
              </span>
            </CardTitle>
            <CardDescription className="text-xs text-[var(--ink-2)]">
              Complete historical record of customer alerts within the selected period.
            </CardDescription>
          </div>

          <div
            className={cn(
              'flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 w-full min-w-0',
              isCollapsed ? 'lg:w-auto lg:flex-nowrap' : 'xl:w-auto xl:flex-nowrap'
            )}
          >
            <div className="relative w-full sm:flex-1 sm:min-w-[200px] lg:w-56 xl:w-64 min-w-0">
              <Search className="w-3.5 h-3.5 text-[var(--ink-3)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none shrink-0" />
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
                className="h-9 sm:h-8 text-xs pl-8 pr-3 w-full bg-[var(--surface)] border-[var(--line-strong)] hover:border-[var(--line-strong)] text-[var(--ink)] focus-visible:border-[var(--brand)] focus-visible:ring-[var(--brand)]/30"
              />
            </div>

            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto min-w-0">
              <select
                value={historyStatusFilter}
                onChange={(e) => {
                  setActiveKpiKey(null);
                  setHistoryStatusFilter(e.target.value);
                  setHistoryPage(1);
                }}
                aria-label="Filter notification logs by status"
                className="h-9 sm:h-8 w-full sm:w-auto min-w-0 text-xs rounded-md border border-[var(--line-strong)] bg-[var(--surface)] hover:border-[var(--line-strong)] pl-2.5 pr-7 text-[var(--ink-2)] truncate focus-visible:outline-none focus-visible:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30"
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
                className="h-9 sm:h-8 w-full sm:w-auto min-w-0 text-xs rounded-md border border-[var(--line-strong)] bg-[var(--surface)] hover:border-[var(--line-strong)] pl-2.5 pr-7 text-[var(--ink-2)] truncate focus-visible:outline-none focus-visible:border-[var(--brand)] focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30"
              >
                <option value="ALL">All Channels</option>
                <option value="SMS_ONLY">All SMS Channels</option>
                <option value="WINDOWS_PHONE_LINK">Phone Link</option>
                <option value="SMS_PROTOCOL">SMS Protocol</option>
                <option value="WHATSAPP">WhatsApp</option>
              </select>
            </div>

            {hasActiveAuditFilters && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetAuditFilters}
                className="h-9 sm:h-8 w-full sm:w-auto shrink-0 whitespace-nowrap text-xs border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink-2)] hover:border-[var(--line-strong)] hover:bg-[var(--raised)]"
              >
                <RotateCcw className="w-3 h-3 mr-1 shrink-0" />
                Clear
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="space-y-4 min-w-0">
          {historyError && historyLoaded && !historyLoading && (
            <ErrorState
              inline
              title="Couldn't refresh notification audit log"
              message={historyError.message}
              onRetry={historyError.forbidden ? undefined : () => fetchHistoryPage({ forceFresh: true })}
              isRetrying={historyRefreshing}
            />
          )}
          {historyLoading ? (
            <SmsReportContainerSkeleton rows={6} columns={8} variant="audit-log" isCollapsed={isCollapsed} />
          ) : historyError && !historyLoaded ? (
            <ErrorState
              compact
              title="Couldn't load notification audit log"
              message={historyError.message}
              onRetry={historyError.forbidden ? undefined : () => fetchHistoryPage({ forceFresh: true })}
              isRetrying={historyLoading || historyRefreshing}
            />
          ) : historyList.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-[var(--ink-2)] bg-[var(--raised)] rounded-xl border border-dashed border-[var(--line-strong)] space-y-3">
              <p>No notification logs found for the selected period and filters.</p>
              {hasActiveAuditFilters && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleResetAuditFilters}
                  className="h-8 text-xs border-[var(--line-strong)] bg-[var(--surface)] hover:border-[var(--line-strong)]"
                >
                  <RotateCcw className="w-3 h-3 mr-1.5" />
                  Clear Filters
                </Button>
              )}
            </div>
          ) : (
            <div
              aria-busy={isSearchPending || historyRefreshing}
              className={cn(
                'space-y-4 min-w-0 transition-opacity duration-150',
                historyRefreshing && 'opacity-75',
                isSearchPending && 'opacity-60 pointer-events-none select-none'
              )}
            >
              {/* MOBILE (< md): Stacked Audit Record Cards */}
              <div className="md:hidden space-y-2.5 min-w-0">
                {historyList.map((log) => {
                  const statusMeta = formatAuditStatus(log.status);
                  const channelMeta = formatAuditChannel(log.channel);
                  const ts = formatAuditTimestamp(log.createdAt);
                  const phoneStr = log.customerPhoneNormalized || log.customerPhoneRaw || '—';

                  return (
                    <div
                      key={log.id}
                      className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--raised)] space-y-2.5 min-w-0"
                    >
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-xs font-bold text-[var(--ink)] tabular-nums break-all">
                              #{log.repairNumber || '—'}
                            </span>
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px] font-semibold',
                                channelMeta.isWhatsapp
                                  ? 'text-[var(--ok)] bg-[var(--ok-soft)] border-[var(--ok)]/30'
                                  : 'text-[var(--ink-2)] bg-[var(--surface)] border-[var(--line-strong)]'
                              )}
                            >
                              {channelMeta.label}
                            </Badge>
                          </div>
                          <div className="text-sm font-semibold text-[var(--ink)] break-words leading-snug">
                            {log.customerName || 'Customer'}
                          </div>
                        </div>

                        <Tooltip content={statusMeta.raw} side="top">
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px] font-bold shrink-0 max-w-[130px] truncate',
                              statusMeta.tone === 'confirmed'
                                ? 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30'
                                : statusMeta.tone === 'failed'
                                ? 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30'
                                : statusMeta.tone === 'pending'
                                ? 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30'
                                : 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line-strong)]'
                            )}
                          >
                            {statusMeta.label}
                          </Badge>
                        </Tooltip>
                      </div>

                      {log.messageContent && (
                        <button
                          type="button"
                          onClick={() => setSelectedAuditLog(log)}
                          className="w-full text-left p-2.5 rounded-lg border border-[var(--line)] bg-[var(--surface)] hover:border-[var(--info)]/50 transition-colors cursor-pointer space-y-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30"
                        >
                          <p className="text-xs text-[var(--ink-2)] italic line-clamp-2 break-words">
                            &ldquo;{log.messageContent}&rdquo;
                          </p>
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--info)]">
                            <Eye className="w-3 h-3 shrink-0" />
                            <span>View full message</span>
                          </span>
                        </button>
                      )}

                      <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2 pt-2 border-t border-[var(--line)] text-[11px] min-w-0">
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-2)] block">
                            Phone
                          </span>
                          <span className="font-mono font-medium text-[var(--ink)] tabular-nums break-all">
                            {phoneStr}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-2)] block">
                            Channel
                          </span>
                          <span className="font-medium text-[var(--ink)] break-words">
                            {channelMeta.label}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-2)] block">
                            Staff
                          </span>
                          <span className="font-medium text-[var(--ink)] break-words">
                            {log.senderStaffName || 'System'}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-2)] block">
                            Timestamp
                          </span>
                          <span className="font-mono text-[var(--ink-2)] tabular-nums">
                            {ts.date}{ts.time ? ` · ${ts.time}` : ''}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* TABLET & NARROW DESKTOP (md to <lg collapsed / md to <xl expanded): Compact Grouped Table, Zero Horizontal Scroll */}
              <div
                className={cn(
                  'hidden md:block',
                  isCollapsed ? 'lg:hidden' : 'xl:hidden',
                  'rounded-xl border border-[var(--line)] overflow-hidden bg-[var(--surface)] min-w-0 w-full'
                )}
              >
                <table className="w-full table-fixed min-w-0 text-left text-xs border-collapse">
                  <colgroup>
                    <col className="w-[23%]" />
                    <col className="w-[26%]" />
                    <col className="w-[30%]" />
                    <col className="w-[21%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-[var(--line)] bg-[var(--raised)] text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)]">
                      <th className="py-2.5 px-2.5">Ticket # &amp; Status</th>
                      <th className="py-2.5 px-2.5">Customer &amp; Channel</th>
                      <th className="py-2.5 px-2.5">Message Preview</th>
                      <th className="py-2.5 px-2.5 text-right">Staff &amp; Sent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)] tabular-nums">
                    {historyList.map((log) => {
                      const statusMeta = formatAuditStatus(log.status);
                      const channelMeta = formatAuditChannel(log.channel);
                      const ts = formatAuditTimestamp(log.createdAt);
                      const phoneStr = log.customerPhoneNormalized || log.customerPhoneRaw || '—';

                      return (
                        <tr
                          key={log.id}
                          className="hover:bg-[var(--raised)] transition-colors align-top"
                        >
                          <td className="py-2.5 px-2.5 min-w-0 space-y-1.5">
                            <Tooltip content={`#${log.repairNumber || '—'}`} side="top">
                              <div className="font-mono font-bold text-[var(--ink)] truncate">
                                #{log.repairNumber || '—'}
                              </div>
                            </Tooltip>
                            <Tooltip content={statusMeta.raw} side="top">
                              <Badge
                                variant="outline"
                                className={cn(
                                  'text-[10px] font-bold max-w-full truncate inline-flex',
                                  statusMeta.tone === 'confirmed'
                                    ? 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30'
                                    : statusMeta.tone === 'failed'
                                    ? 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30'
                                    : statusMeta.tone === 'pending'
                                    ? 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30'
                                    : 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]'
                                )}
                              >
                                {statusMeta.label}
                              </Badge>
                            </Tooltip>
                          </td>

                          <td className="py-2.5 px-2.5 min-w-0 space-y-1">
                            <Tooltip content={log.customerName || 'Customer'} side="top" maxWidth={240}>
                              <div className="font-semibold text-[var(--ink)] truncate">
                                {log.customerName || 'Customer'}
                              </div>
                            </Tooltip>
                            <Tooltip content={phoneStr} side="top">
                              <div className="text-[11px] font-mono text-[var(--ink-2)] truncate">
                                <span className="text-[var(--ink-3)] font-sans mr-1">Ph:</span>
                                {phoneStr}
                              </div>
                            </Tooltip>
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px] max-w-full truncate inline-flex',
                                channelMeta.isWhatsapp
                                  ? 'text-[var(--ok)] bg-[var(--ok-soft)] border-[var(--ok)]/30'
                                  : 'text-[var(--ink-2)] bg-[var(--raised)] border-[var(--line)]'
                              )}
                            >
                              {channelMeta.label}
                            </Badge>
                          </td>

                          <td className="py-2.5 px-2.5 min-w-0">
                            <Tooltip content="Click to inspect complete message" side="top">
                              <button
                                type="button"
                                onClick={() => setSelectedAuditLog(log)}
                                className="w-full text-left group/msg cursor-pointer rounded-lg p-1 -m-1 hover:bg-[var(--raised)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30"
                              >
                                <p className="text-[var(--ink-2)] italic line-clamp-2 break-words leading-snug">
                                  &ldquo;{log.messageContent || '—'}&rdquo;
                                </p>
                                <span className="inline-flex items-center gap-1 mt-1 text-[10px] font-bold text-[var(--info)]">
                                  <Eye className="w-3 h-3 shrink-0" />
                                  <span>View full</span>
                                </span>
                              </button>
                            </Tooltip>
                          </td>

                          <td className="py-2.5 px-2.5 min-w-0 text-right space-y-1">
                            <Tooltip content={log.senderStaffName || 'System'} side="top">
                              <div className="text-[var(--ink)] font-medium truncate">
                                <span className="text-[10px] text-[var(--ink-3)] mr-1">By:</span>
                                {log.senderStaffName || 'System'}
                              </div>
                            </Tooltip>
                            <div className="text-[11px] text-[var(--ink-2)] font-mono leading-tight">
                              <div>{ts.date}</div>
                              {ts.time && <div className="text-[10px] text-[var(--ink-2)]">{ts.time}</div>}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* DESKTOP (lg+ when sidebar collapsed, xl+ when sidebar expanded): Full 8-Column Fluid Table */}
              <div
                className={cn(
                  'hidden',
                  isCollapsed ? 'lg:block' : 'xl:block',
                  'mts-table-scroll rounded-xl border border-[var(--line)] min-w-0 w-full'
                )}
              >
                <table className={cn('w-full table-fixed text-left text-xs border-collapse', isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0')}>
                  <colgroup>
                    <col className="w-[11%]" />
                    <col className="w-[14%]" />
                    <col className="w-[12%]" />
                    <col className="w-[10%]" />
                    <col className="w-[13%]" />
                    <col className="w-[12%]" />
                    <col className="w-[17%]" />
                    <col className="w-[11%]" />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-[var(--line)] bg-[var(--raised)] text-[10px] xl:text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-2)]">
                      <th className="py-2.5 px-2.5">Ticket #</th>
                      <th className="py-2.5 px-2.5">Customer</th>
                      <th className="py-2.5 px-2.5">Phone</th>
                      <th className="py-2.5 px-2.5">Channel</th>
                      <th className="py-2.5 px-2.5">Status</th>
                      <th className="py-2.5 px-2.5">Staff</th>
                      <th className="py-2.5 px-2.5">Message Preview</th>
                      <th className="py-2.5 px-2.5 text-right">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--line)] tabular-nums">
                    {historyList.map((log) => {
                      const statusMeta = formatAuditStatus(log.status);
                      const channelMeta = formatAuditChannel(log.channel);
                      const ts = formatAuditTimestamp(log.createdAt);
                      const phoneStr = log.customerPhoneNormalized || log.customerPhoneRaw || '—';

                      return (
                        <tr
                          key={log.id}
                          className="hover:bg-[var(--raised)] transition-colors align-middle"
                        >
                          <td className="py-2.5 px-2.5 font-mono font-bold text-[var(--ink)] min-w-0">
                            <Tooltip content={`#${log.repairNumber || '—'}`} side="top">
                              <span className="block truncate">#{log.repairNumber || '—'}</span>
                            </Tooltip>
                          </td>
                          <td className="py-2.5 px-2.5 font-semibold text-[var(--ink)] min-w-0">
                            <Tooltip content={log.customerName || 'Customer'} side="top" maxWidth={240}>
                              <span className="block truncate">{log.customerName || 'Customer'}</span>
                            </Tooltip>
                          </td>
                          <td className="py-2.5 px-2.5 font-mono text-[11px] text-[var(--ink-2)] min-w-0">
                            <Tooltip content={phoneStr} side="top">
                              <span className="block truncate">{phoneStr}</span>
                            </Tooltip>
                          </td>
                          <td className="py-2.5 px-2.5 min-w-0">
                            <Tooltip content={log.channel || 'SMS'} side="top">
                              <Badge
                                variant="outline"
                                className={cn(
                                  'text-[10px] max-w-full truncate inline-flex',
                                  channelMeta.isWhatsapp
                                    ? 'text-[var(--ok)] bg-[var(--ok-soft)] border-[var(--ok)]/30'
                                    : 'text-[var(--ink-2)] bg-[var(--raised)] border-[var(--line)]'
                                )}
                              >
                                {channelMeta.label}
                              </Badge>
                            </Tooltip>
                          </td>
                          <td className="py-2.5 px-2.5 min-w-0">
                            <Tooltip content={statusMeta.raw} side="top">
                              <Badge
                                variant="outline"
                                className={cn(
                                  'text-[10px] font-bold max-w-full truncate inline-flex',
                                  statusMeta.tone === 'confirmed'
                                    ? 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30'
                                    : statusMeta.tone === 'failed'
                                    ? 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30'
                                    : statusMeta.tone === 'pending'
                                    ? 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30'
                                    : 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]'
                                )}
                              >
                                {statusMeta.label}
                              </Badge>
                            </Tooltip>
                          </td>
                          <td className="py-2.5 px-2.5 text-[var(--ink-2)] min-w-0">
                            <Tooltip content={log.senderStaffName || 'System'} side="top">
                              <span className="block truncate">{log.senderStaffName || 'System'}</span>
                            </Tooltip>
                          </td>
                          <td className="py-2.5 px-2.5 min-w-0">
                            <Tooltip content={log.messageContent || 'View full message'} side="top" maxWidth={320}>
                              <button
                                type="button"
                                onClick={() => setSelectedAuditLog(log)}
                                className="w-full text-left flex items-start gap-1.5 group/preview cursor-pointer rounded-md p-1 -m-1 hover:bg-[var(--raised)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]/30 min-w-0"
                              >
                                <span className="flex-1 min-w-0 line-clamp-2 break-words text-[var(--ink-2)] italic leading-snug">
                                  &ldquo;{log.messageContent || '—'}&rdquo;
                                </span>
                                <Eye className="w-3.5 h-3.5 text-[var(--ink-3)] group-hover/preview:text-[var(--info)] shrink-0 mt-0.5 transition-colors" />
                              </button>
                            </Tooltip>
                          </td>
                          <td className="py-2.5 px-2.5 text-right text-[var(--ink-2)] text-[11px] font-mono leading-tight">
                            <Tooltip content={ts.full} side="top">
                              <div className="min-w-0">
                                <div className="truncate">{ts.date}</div>
                                {ts.time && (
                                  <div className="text-[10px] text-[var(--ink-2)] truncate">
                                    {ts.time}
                                  </div>
                                )}
                              </div>
                            </Tooltip>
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
                disabled={historyLoading || historyRefreshing}
              />
            </div>
          )}
        </CardContent>
      </Card>

      {/* Complete Notification Message Inspection Modal */}
      <Dialog open={Boolean(selectedAuditLog)} onOpenChange={(open) => !open && setSelectedAuditLog(null)}>
        <DialogContent className="sm:max-w-lg rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          {selectedAuditLog && (() => {
            const statusMeta = formatAuditStatus(selectedAuditLog.status);
            const channelMeta = formatAuditChannel(selectedAuditLog.channel);
            const ts = formatAuditTimestamp(selectedAuditLog.createdAt);
            const phoneStr = selectedAuditLog.customerPhoneNormalized || selectedAuditLog.customerPhoneRaw || '—';

            return (
              <>
                <DialogHeader className="pr-8">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-sm font-black text-[var(--ink)]">
                      #{selectedAuditLog.repairNumber || '—'}
                    </span>
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10px]',
                        channelMeta.isWhatsapp
                          ? 'text-[var(--ok)] bg-[var(--ok-soft)] border-[var(--ok)]/30'
                          : 'text-[var(--ink-2)] bg-[var(--raised)] border-[var(--line)]'
                      )}
                    >
                      {channelMeta.label}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10px] font-bold',
                        statusMeta.tone === 'confirmed'
                          ? 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30'
                          : statusMeta.tone === 'failed'
                          ? 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30'
                          : statusMeta.tone === 'pending'
                          ? 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30'
                          : 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]'
                      )}
                    >
                      {statusMeta.label}
                    </Badge>
                  </div>
                  <DialogTitle className="text-base font-extrabold text-[var(--ink)] pt-1">
                    Notification Audit Record
                  </DialogTitle>
                  <DialogDescription className="text-xs text-[var(--ink-2)]">
                    Sent {ts.full}
                  </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 min-w-0">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl border border-[var(--line)] bg-[var(--raised)] text-xs">
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-2)] block">
                        Customer
                      </span>
                      <span className="font-semibold text-[var(--ink)] break-words">
                        {selectedAuditLog.customerName || 'Customer'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-2)] block">
                        Phone
                      </span>
                      <span className="font-mono text-[var(--ink)] tabular-nums break-all">
                        {phoneStr}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-2)] block">
                        Dispatched By
                      </span>
                      <span className="font-medium text-[var(--ink)] break-words">
                        {selectedAuditLog.senderStaffName || 'System'}
                        {selectedAuditLog.senderStaffRole ? ` (${String(selectedAuditLog.senderStaffRole).replace(/_/g, ' ')})` : ''}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-2)] block">
                        Timestamp
                      </span>
                      <span className="font-mono text-[var(--ink-2)] tabular-nums">
                        {ts.full}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--ink-2)] block">
                      Full Message Content
                    </span>
                    <div className="p-3.5 rounded-xl border border-[var(--line)] bg-[var(--raised)] text-xs sm:text-sm text-[var(--ink)] whitespace-pre-wrap break-words leading-relaxed">
                      {selectedAuditLog.messageContent || 'No message body recorded.'}
                    </div>
                  </div>
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>
    </div>
  );
}
