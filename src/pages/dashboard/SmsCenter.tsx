import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Smartphone,
  MessageSquare,
  Search,
  CheckCircle2,
  AlertCircle,
  Clock,
  Send,
  Copy,
  Check,
  X,
  RefreshCw,
  ExternalLink,
  XCircle,
  Filter,
  User,
  Phone,
  ShieldCheck,
  ArrowRight,
  TrendingUp,
  AlertTriangle,
  Layers,
  ChevronRight,
  ChevronLeft,
  Calendar,
  Eye,
  CheckSquare,
  Tag,
  Loader2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card';
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from '@/components/ui/tabs';
import { toast } from 'sonner';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { validateAndFormatNepalPhone } from '@/lib/nepalPhone';
import { formatDeviceName } from '@/lib/device';
import {
  analyzeSmsEncoding,
  generateRepairedDeviceSmsMessage,
  generateReceivedDeviceSmsMessage,
} from '@/lib/smsEncoding';
import { toNepalDateString, formatNepalDateTime, formatNepalTime } from '@/lib/nepalDate';
import { cn } from '@/lib/utils';
import SendSmsModal from '@/components/repair/SendSmsModal';
import { useRealtimeSync } from '@/services/realtime';
import { useDashboardCache } from '@/store/dashboardCache';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  SmsKpiCardsSkeleton,
  SmsCenterTableSkeleton,
  SmsMetricModalSkeleton,
} from '@/components/common/SkeletonLoaders';
import Pagination from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, clampPage } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { Tooltip } from '@/components/ui/tooltip';
import { ErrorState } from '@/components/common/ErrorState';
import { isSessionExpiredError, toLoadErrorState, type LoadErrorState } from '@/lib/loadError';

export interface SmsStatsState {
  totalSmsSent: number;
  smsChannelTotal: number;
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
  uniqueCustomersNotified: number;
  uniqueCustomersNotNotified: number;
}

export type SmsMetricType =
  | 'TOTAL_SMS_SENT'
  | 'SMS_CHANNEL_TOTAL'
  | 'STAFF_CONFIRMED'
  | 'CARRIER_DELIVERED'
  | 'FAILED_SMS'
  | 'PENDING_DRAFT'
  | 'WHATSAPP_SENT';

export default function SmsCenter() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { isCollapsed } = useDashboardSidebar();
  const userRole = (user?.role || '').toUpperCase().trim();
  const isAuthorized = ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST', 'MANAGER'].includes(userRole);
  const isReadOnly = userRole === 'MANAGER';

  // Sequence refs to prevent race conditions during rapid preset toggling or pagination
  const repairedSeqRef = useRef<number>(0);
  const receivedSeqRef = useRef<number>(0);
  const confirmSeqRef = useRef<number>(0);
  const historySeqRef = useRef<number>(0);
  const metricSeqRef = useRef<number>(0);

  // Table container refs for gentle scroll-to-top on page change when scrolled past table header
  const repairedTableTopRef = useRef<HTMLDivElement | null>(null);
  const receivedTableTopRef = useRef<HTMLDivElement | null>(null);
  const confirmTableTopRef = useRef<HTMLDivElement | null>(null);
  const historyTableTopRef = useRef<HTMLDivElement | null>(null);

  const scrollToTableTopIfNeeded = useCallback((ref: React.RefObject<HTMLDivElement | null>) => {
    const el = ref.current;
    if (!el || typeof el.getBoundingClientRect !== 'function') return;
    const rect = el.getBoundingClientRect();
    if (rect.top < 12) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  // Active Category Tab: 'REPAIRED' | 'RECEIVED' | 'CONFIRMATION' | 'HISTORY'
  const [activeTab, setActiveTab] = useState<'REPAIRED' | 'RECEIVED' | 'CONFIRMATION' | 'HISTORY'>('REPAIRED');

  // Cached state access
  const cachedSmsCenter = useDashboardCache.getState().smsCenter;

  // Global Date Filter State (NPT) - synchronized across KPI cards and tables
  const [globalPreset, setGlobalPreset] = useState<string>('TODAY');
  const [globalCustomStart, setGlobalCustomStart] = useState<string>('');
  const [globalCustomEnd, setGlobalCustomEnd] = useState<string>('');

  // Pending Confirmations State (server-side 35/page)
  const [pendingConfirmationsList, setPendingConfirmationsList] = useState<any[]>([]);
  const [pendingConfirmationsTotal, setPendingConfirmationsTotal] = useState<number>(0);
  const [pendingConfirmationsLoading, setPendingConfirmationsLoading] = useState<boolean>(true);
  const [confirmLoaded, setConfirmLoaded] = useState<boolean>(false);
  const [confirmError, setConfirmError] = useState<LoadErrorState | null>(null);
  const [confirmPage, setConfirmPage] = useState<number>(1);

  // Stats - prehydrated from cache if present; null indicates initial loading to prevent false 0s
  const [stats, setStats] = useState<SmsStatsState | null>(() => cachedSmsCenter.stats || null);
  const [statsLoading, setStatsLoading] = useState<boolean>(() => !cachedSmsCenter.stats);
  const [statsError, setStatsError] = useState<LoadErrorState | null>(null);

  // Clickable Metric Card Modal State
  const [selectedMetric, setSelectedMetric] = useState<SmsMetricType | null>(null);
  const [isMetricModalOpen, setIsMetricModalOpen] = useState<boolean>(false);
  const [activeMetricTitle, setActiveMetricTitle] = useState<string>('');
  const [activeMetricSubtitle, setActiveMetricSubtitle] = useState<string>('');
  const [metricRecords, setMetricRecords] = useState<any[]>([]);
  const [metricRecordsTotal, setMetricRecordsTotal] = useState<number>(0);
  const [metricRecordsPage, setMetricRecordsPage] = useState<number>(1);
  const [metricRecordsLoading, setMetricRecordsLoading] = useState<boolean>(false);
  const [metricSearch, setMetricSearch] = useState<string>('');

  // Repaired Devices State (server-side 35/page) - prehydrated from cache if present
  const [repairedPreset, setRepairedPreset] = useState<string>('TODAY');
  const [repairedCustomStart, setRepairedCustomStart] = useState<string>('');
  const [repairedCustomEnd, setRepairedCustomEnd] = useState<string>('');
  const [repairedSearch, setRepairedSearch] = useState<string>('');
  const [repairedPage, setRepairedPage] = useState<number>(1);
  const [repairedTotal, setRepairedTotal] = useState<number>(() => cachedSmsCenter.repairedTotal || 0);
  const [repairedTotalPages, setRepairedTotalPages] = useState<number>(() =>
    cachedSmsCenter.repairedTotal ? Math.ceil(cachedSmsCenter.repairedTotal / DEFAULT_DASHBOARD_PAGE_SIZE) : 0
  );
  const [repairedList, setRepairedList] = useState<any[]>(() =>
    (cachedSmsCenter.repairedList || []).slice(0, DEFAULT_DASHBOARD_PAGE_SIZE)
  );
  const [repairedLoading, setRepairedLoading] = useState<boolean>(
    () => !(cachedSmsCenter.repairedList && cachedSmsCenter.repairedList.length > 0)
  );
  const [repairedLoaded, setRepairedLoaded] = useState<boolean>(
    () => Boolean(cachedSmsCenter.repairedList && cachedSmsCenter.repairedList.length > 0)
  );
  const [repairedError, setRepairedError] = useState<LoadErrorState | null>(null);

  // Received Devices State (server-side 35/page) - prehydrated from cache if present
  const [receivedPreset, setReceivedPreset] = useState<string>('TODAY');
  const [receivedCustomStart, setReceivedCustomStart] = useState<string>('');
  const [receivedCustomEnd, setReceivedCustomEnd] = useState<string>('');
  const [receivedSearch, setReceivedSearch] = useState<string>('');
  const [receivedPage, setReceivedPage] = useState<number>(1);
  const [receivedTotal, setReceivedTotal] = useState<number>(() => cachedSmsCenter.receivedTotal || 0);
  const [receivedTotalPages, setReceivedTotalPages] = useState<number>(() =>
    cachedSmsCenter.receivedTotal ? Math.ceil(cachedSmsCenter.receivedTotal / DEFAULT_DASHBOARD_PAGE_SIZE) : 0
  );
  const [receivedList, setReceivedList] = useState<any[]>(() =>
    (cachedSmsCenter.receivedList || []).slice(0, DEFAULT_DASHBOARD_PAGE_SIZE)
  );
  const [receivedLoading, setReceivedLoading] = useState<boolean>(
    () => !(cachedSmsCenter.receivedList && cachedSmsCenter.receivedList.length > 0)
  );
  const [receivedLoaded, setReceivedLoaded] = useState<boolean>(
    () => Boolean(cachedSmsCenter.receivedList && cachedSmsCenter.receivedList.length > 0)
  );
  const [receivedError, setReceivedError] = useState<LoadErrorState | null>(null);

  // Notification History Table State (server-side 35/page)
  const [historyList, setHistoryList] = useState<any[]>([]);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [historyPage, setHistoryPage] = useState<number>(1);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState<LoadErrorState | null>(null);
  const [historySearch, setHistorySearch] = useState('');
  const [historyStatusFilter, setHistoryStatusFilter] = useState('ALL');
  const [historyChannelFilter, setHistoryChannelFilter] = useState('ALL');

  // Modal State for Preview & Send
  const [modalRepair, setModalRepair] = useState<any | null>(null);
  const [modalNotificationType, setModalNotificationType] = useState<'REPAIR_COMPLETED' | 'DEVICE_RECEIVED'>('REPAIR_COMPLETED');
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Load summary stats with date filtering and graceful error handling
  const fetchStats = useCallback(async (
    preset = globalPreset,
    customStart = globalCustomStart,
    customEnd = globalCustomEnd
  ) => {
    try {
      setStatsLoading(true);
      setStatsError(null);
      const params: any = { filterPreset: preset };
      if (preset === 'CUSTOM') {
        if (customStart) params.startDate = customStart;
        if (customEnd) params.endDate = customEnd;
      }
      const queryStr = new URLSearchParams(params).toString();
      const res = await api.get(`/sms/stats?${queryStr}`);
      if (res && res.success) {
        const newStats: SmsStatsState = {
          totalSmsSent: res.totalSmsSent || 0,
          smsChannelTotal: res.smsChannelTotal !== undefined ? res.smsChannelTotal : (res.totalSms || 0),
          staffConfirmedSms: res.staffConfirmedSms || 0,
          carrierConfirmedDelivered: res.carrierConfirmedDelivered || 0,
          failedSms: res.failedSms || 0,
          pendingSms: res.pendingSms || 0,
          whatsappSent: res.whatsappSent || 0,
          notSentSms: res.notSentSms || 0,
          whatsappPending: res.whatsappPending || 0,
          whatsappFailed: res.whatsappFailed || 0,
          whatsappDelivered: res.whatsappDelivered || 0,
          whatsappRead: res.whatsappRead || 0,
          totalNotifications: res.totalNotifications || 0,
          uniqueCustomersNotified: res.uniqueCustomersNotified || 0,
          uniqueCustomersNotNotified: res.uniqueCustomersNotNotified || 0,
        };
        setStats(newStats);
        useDashboardCache.getState().setSmsCenter({ stats: newStats }, user?.id);
      }
    } catch (err: any) {
      if (!useAuthStore.getState().token || isSessionExpiredError(err)) return;
      console.warn('[FETCH SMS STATS WARN]', err);
      setStatsError(toLoadErrorState(err));
    } finally {
      setStatsLoading(false);
    }
  }, [globalPreset, globalCustomStart, globalCustomEnd, user?.id]);

  // Fetch filtered records corresponding to the clicked KPI card
  const fetchMetricRecords = useCallback(async (
    metric: SmsMetricType,
    preset = globalPreset,
    search = metricSearch,
    page = metricRecordsPage
  ) => {
    const seq = ++metricSeqRef.current;
    try {
      setMetricRecordsLoading(true);
      const params: any = {
        metric,
        filterPreset: preset,
        limit: 15,
        offset: (page - 1) * 15,
      };
      if (preset === 'CUSTOM') {
        if (globalCustomStart) params.startDate = globalCustomStart;
        if (globalCustomEnd) params.endDate = globalCustomEnd;
      }
      if (search.trim()) {
        params.search = search.trim();
      }
      const queryStr = new URLSearchParams(params).toString();
      const res = await api.get(`/sms/notifications?${queryStr}`);
      if (seq !== metricSeqRef.current) return;
      if (res && res.success) {
        const totalCount = res.total || 0;
        const maxPage = Math.max(1, Math.ceil(totalCount / 15));
        if (page > maxPage && totalCount > 0) {
          setMetricRecordsPage(maxPage);
          fetchMetricRecords(metric, preset, search, maxPage);
          return;
        }
        setMetricRecords(res.items || []);
        setMetricRecordsTotal(totalCount);
        setMetricRecordsPage(page);
      }
    } catch (err: any) {
      if (seq !== metricSeqRef.current) return;
      if (!useAuthStore.getState().token || isSessionExpiredError(err)) return;
      console.warn('[FETCH METRIC RECORDS WARN]', err);
      toast.error(toLoadErrorState(err).message);
    } finally {
      if (seq === metricSeqRef.current) {
        setMetricRecordsLoading(false);
      }
    }
  }, [globalPreset, globalCustomStart, globalCustomEnd, metricSearch, metricRecordsPage]);

  // Open interactive modal for a clicked KPI card
  const handleCardClick = (metric: SmsMetricType, title: string, subtitle: string) => {
    setSelectedMetric(metric);
    setActiveMetricTitle(title);
    setActiveMetricSubtitle(subtitle);
    setMetricRecordsPage(1);
    setMetricSearch('');
    setIsMetricModalOpen(true);
    fetchMetricRecords(metric, globalPreset, '', 1);
  };

  // Load Repaired Devices (35/page)
  const fetchRepairedDevices = useCallback(async () => {
    const seq = ++repairedSeqRef.current;
    try {
      setRepairedLoading(true);
      setRepairedError(null);
      const params: any = {
        preset: repairedPreset,
        page: repairedPage,
        limit: DEFAULT_DASHBOARD_PAGE_SIZE,
      };
      if (repairedPreset === 'CUSTOM') {
        if (repairedCustomStart) params.startDate = repairedCustomStart;
        if (repairedCustomEnd) params.endDate = repairedCustomEnd;
      }
      if (repairedSearch.trim()) {
        params.search = repairedSearch.trim();
      }

      const queryStr = new URLSearchParams(params).toString();
      const res = await api.get(`/sms/devices/repaired?${queryStr}`);
      if (seq !== repairedSeqRef.current) return;

      if (res && res.success) {
        const items = Array.isArray(res.items) ? res.items.slice(0, DEFAULT_DASHBOARD_PAGE_SIZE) : [];
        const total = Number(res.total || 0);
        const totalPages = total === 0 ? 0 : Math.ceil(total / DEFAULT_DASHBOARD_PAGE_SIZE);
        const resolvedPage = total === 0 ? 1 : clampPage(res.page || repairedPage, total, DEFAULT_DASHBOARD_PAGE_SIZE);

        setRepairedList(items);
        setRepairedTotal(total);
        setRepairedTotalPages(totalPages);
        setRepairedLoaded(true);
        if (resolvedPage !== repairedPage) {
          setRepairedPage(resolvedPage);
        }
        if (resolvedPage === 1) {
          useDashboardCache.getState().setSmsCenter({
            repairedList: items,
            repairedTotal: total,
          }, user?.id);
        }
      }
    } catch (err: any) {
      if (seq !== repairedSeqRef.current) return;
      if (!useAuthStore.getState().token || isSessionExpiredError(err)) return;
      console.warn('[FETCH REPAIRED DEVICES WARN]', err);
      setRepairedError(toLoadErrorState(err));
    } finally {
      if (seq === repairedSeqRef.current) {
        setRepairedLoading(false);
      }
    }
  }, [repairedPreset, repairedCustomStart, repairedCustomEnd, repairedSearch, repairedPage, user?.id]);

  // Load Received Devices (35/page)
  const fetchReceivedDevices = useCallback(async () => {
    const seq = ++receivedSeqRef.current;
    try {
      setReceivedLoading(true);
      setReceivedError(null);
      const params: any = {
        preset: receivedPreset,
        page: receivedPage,
        limit: DEFAULT_DASHBOARD_PAGE_SIZE,
      };
      if (receivedPreset === 'CUSTOM') {
        if (receivedCustomStart) params.startDate = receivedCustomStart;
        if (receivedCustomEnd) params.endDate = receivedCustomEnd;
      }
      if (receivedSearch.trim()) {
        params.search = receivedSearch.trim();
      }

      const queryStr = new URLSearchParams(params).toString();
      const res = await api.get(`/sms/devices/received?${queryStr}`);
      if (seq !== receivedSeqRef.current) return;

      if (res && res.success) {
        const items = Array.isArray(res.items) ? res.items.slice(0, DEFAULT_DASHBOARD_PAGE_SIZE) : [];
        const total = Number(res.total || 0);
        const totalPages = total === 0 ? 0 : Math.ceil(total / DEFAULT_DASHBOARD_PAGE_SIZE);
        const resolvedPage = total === 0 ? 1 : clampPage(res.page || receivedPage, total, DEFAULT_DASHBOARD_PAGE_SIZE);

        setReceivedList(items);
        setReceivedTotal(total);
        setReceivedTotalPages(totalPages);
        setReceivedLoaded(true);
        if (resolvedPage !== receivedPage) {
          setReceivedPage(resolvedPage);
        }
        if (resolvedPage === 1) {
          useDashboardCache.getState().setSmsCenter({
            receivedList: items,
            receivedTotal: total,
          }, user?.id);
        }
      }
    } catch (err: any) {
      if (seq !== receivedSeqRef.current) return;
      if (!useAuthStore.getState().token || isSessionExpiredError(err)) return;
      console.warn('[FETCH RECEIVED DEVICES WARN]', err);
      setReceivedError(toLoadErrorState(err));
    } finally {
      if (seq === receivedSeqRef.current) {
        setReceivedLoading(false);
      }
    }
  }, [receivedPreset, receivedCustomStart, receivedCustomEnd, receivedSearch, receivedPage, user?.id]);

  // Load Notification History with server-side pagination (35/page)
  const fetchHistory = useCallback(async () => {
    const seq = ++historySeqRef.current;
    try {
      setHistoryLoading(true);
      setHistoryError(null);
      const params: any = {
        centerMode: 'true',
        page: historyPage,
        pageSize: DEFAULT_DASHBOARD_PAGE_SIZE,
        limit: DEFAULT_DASHBOARD_PAGE_SIZE,
      };
      if (historySearch.trim()) params.search = historySearch.trim();
      if (historyStatusFilter !== 'ALL') params.status = historyStatusFilter;
      if (historyChannelFilter !== 'ALL') params.channel = historyChannelFilter;

      const queryStr = new URLSearchParams(params).toString();
      const res = await api.get(`/sms/notifications?${queryStr}`);
      if (seq !== historySeqRef.current) return;
      if (res) {
        const items = Array.isArray(res.items) ? res.items.slice(0, DEFAULT_DASHBOARD_PAGE_SIZE) : [];
        const total = Number(res.total || 0);
        const resolvedPage = total === 0 ? 1 : clampPage(res.page || historyPage, total, DEFAULT_DASHBOARD_PAGE_SIZE);
        setHistoryList(items);
        setHistoryTotal(total);
        setHistoryLoaded(true);
        if (resolvedPage !== historyPage) {
          setHistoryPage(resolvedPage);
        }
      }
    } catch (err: any) {
      if (seq !== historySeqRef.current) return;
      if (!useAuthStore.getState().token || isSessionExpiredError(err)) return;
      console.warn('[FETCH SMS NOTIFICATIONS WARN]', err);
      setHistoryError(toLoadErrorState(err));
    } finally {
      if (seq === historySeqRef.current) {
        setHistoryLoading(false);
      }
    }
  }, [historyPage, historySearch, historyStatusFilter, historyChannelFilter]);

  // Fetch pending messages awaiting staff verification (server-side 35/page)
  const fetchPendingConfirmations = useCallback(async () => {
    const seq = ++confirmSeqRef.current;
    try {
      setPendingConfirmationsLoading(true);
      setConfirmError(null);
      const params = new URLSearchParams({
        page: String(confirmPage),
        limit: String(DEFAULT_DASHBOARD_PAGE_SIZE),
      }).toString();
      const res: any = await api.get(`/sms/pending-confirmations?${params}`);
      if (seq !== confirmSeqRef.current) return;
      if (res && Array.isArray(res.items)) {
        const items = res.items.slice(0, DEFAULT_DASHBOARD_PAGE_SIZE);
        const total = Number(res.total ?? items.length);
        const resolvedPage = total === 0 ? 1 : clampPage(res.page || confirmPage, total, DEFAULT_DASHBOARD_PAGE_SIZE);
        setPendingConfirmationsList(items);
        setPendingConfirmationsTotal(total);
        setConfirmLoaded(true);
        if (resolvedPage !== confirmPage) {
          setConfirmPage(resolvedPage);
        }
      }
    } catch (err: any) {
      if (seq !== confirmSeqRef.current) return;
      if (!useAuthStore.getState().token || isSessionExpiredError(err)) return;
      console.warn('[PENDING CONFIRMATIONS WARN]', err);
      setConfirmError(toLoadErrorState(err));
    } finally {
      if (seq === confirmSeqRef.current) {
        setPendingConfirmationsLoading(false);
      }
    }
  }, [confirmPage]);

  // Inline Confirmation Action (YES - Sent / NO - Not Sent / Cancel)
  const handleInlineConfirm = async (
    recordId: string,
    status: 'STAFF_CONFIRMED_SENT' | 'FAILED' | 'CANCELLED'
  ) => {
    try {
      await api.post('/sms/confirm', {
        smsRecordId: recordId,
        status,
      });
      toast.success(
        status === 'STAFF_CONFIRMED_SENT'
          ? 'Customer notification verified as sent!'
          : `Notification marked as ${status.replace(/_/g, ' ')}.`
      );
      fetchPendingConfirmations();
      fetchStats();
      if (activeTab === 'REPAIRED') fetchRepairedDevices();
      if (activeTab === 'RECEIVED') fetchReceivedDevices();
      if (activeTab === 'HISTORY') fetchHistory();
    } catch (err: any) {
      toast.error(err.message || 'Failed to update confirmation status');
    }
  };

  // Trigger initial summary stats & pending count badge on mount
  useEffect(() => {
    if (!isAuthorized) return;
    fetchStats();
    fetchPendingConfirmations();
  }, [isAuthorized]);

  useEffect(() => {
    if (!isAuthorized) return;
    if (activeTab === 'REPAIRED') {
      fetchRepairedDevices();
    } else if (activeTab === 'RECEIVED') {
      fetchReceivedDevices();
    } else if (activeTab === 'CONFIRMATION') {
      fetchPendingConfirmations();
    } else if (activeTab === 'HISTORY') {
      fetchHistory();
    }
  }, [activeTab, fetchRepairedDevices, fetchReceivedDevices, fetchPendingConfirmations, fetchHistory, isAuthorized]);

  // Realtime synchronization across all tabs and dashboards
  useRealtimeSync(['smsNotification', 'repair', 'repairLog'], () => {
    fetchStats();
    fetchPendingConfirmations();
    if (activeTab === 'REPAIRED') fetchRepairedDevices();
    if (activeTab === 'RECEIVED') fetchReceivedDevices();
    if (activeTab === 'HISTORY') fetchHistory();
  });

  const confirmTotalPages = pendingConfirmationsTotal === 0 ? 0 : Math.ceil(pendingConfirmationsTotal / DEFAULT_DASHBOARD_PAGE_SIZE);
  const historyTotalPages = historyTotal === 0 ? 0 : Math.ceil(historyTotal / DEFAULT_DASHBOARD_PAGE_SIZE);

  // Open modal with specific repair and notification type
  const handleOpenNotificationModal = (repair: any, type: 'REPAIR_COMPLETED' | 'DEVICE_RECEIVED') => {
    setModalRepair(repair);
    setModalNotificationType(type);
    setIsModalOpen(true);
  };

  // Quick Direct WhatsApp Launch (with confirmation modal)
  const handleDirectWhatsApp = (repair: any, type: 'REPAIR_COMPLETED' | 'DEVICE_RECEIVED') => {
    handleOpenNotificationModal(repair, type);
  };

  if (!isAuthorized) {
    return (
      <div className="p-8 max-w-lg mx-auto text-center space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[var(--bad-soft)] text-[var(--bad)] flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold text-[var(--ink)]">Access Restricted</h2>
        <p className="text-sm text-[var(--ink-2)]">
          The SMS Notification Center is accessible by Super Admin, Admin, Manager, and Receptionist roles.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-16 min-w-0 w-full overflow-x-clip">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div className="min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--raised)] border border-[var(--line)] text-[var(--ink-2)] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5 shrink-0" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-xl sm:text-2xl font-bold text-[var(--ink)] tracking-tight">
                  SMS &amp; Customer Notification Center
                </h1>
                <Badge variant="outline" className="text-[11px] font-mono text-[var(--info)] border-[var(--line)] bg-[var(--info-soft)]">
                  NPT (UTC+05:45)
                </Badge>
                {isReadOnly && (
                  <Badge variant="secondary" className="text-[11px] font-semibold text-[var(--warn)] bg-[var(--warn-soft)] border border-[var(--line)]">
                    Manager View (Read-Only)
                  </Badge>
                )}
              </div>
              <p className="text-xs text-[var(--ink-2)] mt-0.5">
                Retrieve repaired and received devices by date and notify customers via single-segment SMS and WhatsApp.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              fetchStats();
              if (activeTab === 'REPAIRED') fetchRepairedDevices();
              if (activeTab === 'RECEIVED') fetchReceivedDevices();
              if (activeTab === 'CONFIRMATION') fetchPendingConfirmations();
              if (activeTab === 'HISTORY') fetchHistory();
              toast.success('Data refreshed.');
            }}
            className="text-xs border-[var(--line)]"
          >
            <RefreshCw className={cn("w-3.5 h-3.5 mr-1.5", statsLoading && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Global Date Filter Bar for SMS Center (Asia/Kathmandu NPT) */}
      <Card className="border-[var(--line)] bg-[var(--surface)] shadow-xs">
        <CardContent className="p-3 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-[var(--ink-2)] mr-1 flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-[var(--info)]" />
                <span>Date Period (NPT):</span>
              </span>

              {[
                { label: 'Today', value: 'TODAY' },
                { label: 'Yesterday', value: 'YESTERDAY' },
                { label: 'This Week', value: 'THIS_WEEK' },
                { label: 'This Month', value: 'THIS_MONTH' },
                { label: 'All Time', value: 'ALL' },
                { label: 'Custom', value: 'CUSTOM' },
              ].map((p) => (
                <Button
                  key={p.value}
                  type="button"
                  size="sm"
                  variant={globalPreset === p.value ? "default" : "outline"}
                  className={cn(
                    "h-7 text-xs font-semibold px-2.5 transition-all cursor-pointer",
                    globalPreset === p.value
                      ? "bg-cyan-600 text-white hover:bg-cyan-700 shadow-xs"
                      : "border-[var(--line)] text-[var(--ink-2)] hover:bg-[var(--raised)]"
                  )}
                  onClick={() => {
                    setGlobalPreset(p.value);
                    setRepairedPreset(p.value);
                    setReceivedPreset(p.value);
                    setRepairedPage(1);
                    setReceivedPage(1);
                    fetchStats(p.value);
                  }}
                >
                  {p.label}
                </Button>
              ))}
            </div>

            {globalPreset === 'CUSTOM' && (
              <div className="flex flex-wrap items-center gap-2 pt-2 sm:pt-0 w-full sm:w-auto min-w-0">
                <Input
                  type="date"
                  value={globalCustomStart}
                  onChange={(e) => {
                    const val = e.target.value;
                    setGlobalCustomStart(val);
                    setRepairedCustomStart(val);
                    setReceivedCustomStart(val);
                    setRepairedPage(1);
                    setReceivedPage(1);
                  }}
                  className="h-8 sm:h-7 text-xs w-full min-[360px]:w-32 bg-[var(--raised)]"
                  aria-label="Custom start date"
                />
                <span className="text-xs text-[var(--ink-3)]">to</span>
                <Input
                  type="date"
                  value={globalCustomEnd}
                  onChange={(e) => {
                    const val = e.target.value;
                    setGlobalCustomEnd(val);
                    setRepairedCustomEnd(val);
                    setReceivedCustomEnd(val);
                    setRepairedPage(1);
                    setReceivedPage(1);
                  }}
                  className="h-8 sm:h-7 text-xs w-full min-[360px]:w-32 bg-[var(--raised)]"
                  aria-label="Custom end date"
                />
                <Button
                  size="sm"
                  onClick={() => {
                    setRepairedCustomStart(globalCustomStart);
                    setRepairedCustomEnd(globalCustomEnd);
                    setReceivedCustomStart(globalCustomStart);
                    setReceivedCustomEnd(globalCustomEnd);
                    setRepairedPage(1);
                    setReceivedPage(1);
                    fetchStats('CUSTOM', globalCustomStart, globalCustomEnd);
                  }}
                  className="h-8 sm:h-7 text-xs bg-cyan-600 hover:bg-cyan-700 text-white cursor-pointer shrink-0"
                >
                  Apply
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Summary KPI Cards (7 Clickable Interactive Cards with Skeleton Loading) */}
      {statsLoading && !stats ? (
        <SmsKpiCardsSkeleton count={7} />
      ) : statsError && !stats ? (
        <ErrorState
          inline
          title="Couldn't load SMS summary"
          message={statsError.message}
          onRetry={statsError.forbidden ? undefined : () => fetchStats()}
          isRetrying={statsLoading}
        />
      ) : (
        <div className="space-y-3">
          {statsError && (
            <ErrorState
              inline
              message={statsError.message}
              onRetry={statsError.forbidden ? undefined : () => fetchStats()}
              isRetrying={statsLoading}
            />
          )}
          <div className="grid grid-cols-1 min-[380px]:grid-cols-2 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-7 gap-2.5 sm:gap-3.5 min-w-0">
          {/* 1. Total SMS Sent */}
          <Card
            onClick={() => handleCardClick('TOTAL_SMS_SENT', 'Total SMS Sent', 'All SMS messages confirmed sent')}
            className={cn(
              "bg-[var(--brand-fill)] border-[var(--line-strong)] text-[var(--on-brand)] shadow-md cursor-pointer hover:border-[var(--info)]/50 transition-all select-none group",
              selectedMetric === 'TOTAL_SMS_SENT' && "ring-2 ring-[var(--brand)]/30 scale-[1.02]"
            )}
          >
            <CardContent className="p-3 sm:p-3.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-3)] block truncate">Total SMS Sent</span>
              <div className="text-xl sm:text-2xl font-black text-white mt-0.5">
                {stats?.totalSmsSent ?? 0}
              </div>
              <div className="text-[10px] text-cyan-400 font-medium flex items-center justify-between mt-1 pt-0.5 border-t border-[var(--line-strong)]">
                <span className="flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  <span>SMS Sent</span>
                </span>
                <span className="opacity-0 group-hover:opacity-100 transition-opacity">View →</span>
              </div>
            </CardContent>
          </Card>

          {/* 2. SMS Channel Total */}
          <Card
            onClick={() => handleCardClick('SMS_CHANNEL_TOTAL', 'SMS Channel Total', 'All messages processed on SMS channels')}
            className={cn(
              "bg-[var(--surface)] border-[var(--line)] shadow-xs cursor-pointer hover:border-[var(--brand)]/50 transition-all select-none group",
              selectedMetric === 'SMS_CHANNEL_TOTAL' && "ring-2 ring-[var(--brand)]/30 scale-[1.02]"
            )}
          >
            <CardContent className="p-3 sm:p-3.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">SMS Channel Total</span>
              <div className="text-xl sm:text-2xl font-black text-[var(--brand)] mt-0.5">
                {stats?.smsChannelTotal ?? 0}
              </div>
              <div className="text-[10px] text-[var(--ink-3)] font-medium flex items-center justify-between mt-1 pt-0.5 border-t border-[var(--line)]">
                <span className="flex items-center gap-1">
                  <Smartphone className="w-3 h-3 text-[var(--brand)]" />
                  <span>All SMS</span>
                </span>
                <span className="opacity-0 group-hover:opacity-100 text-[var(--brand)] transition-opacity">View →</span>
              </div>
            </CardContent>
          </Card>

          {/* 3. Staff-Confirmed */}
          <Card
            onClick={() => handleCardClick('STAFF_CONFIRMED', 'Staff-Confirmed SMS', 'SMS messages verified as sent by authorized staff')}
            className={cn(
              "bg-[var(--surface)] border-[var(--line)] shadow-xs cursor-pointer hover:border-[var(--ok)]/50 transition-all select-none group",
              selectedMetric === 'STAFF_CONFIRMED' && "ring-2 ring-[var(--ok)]/30 scale-[1.02]"
            )}
          >
            <CardContent className="p-3 sm:p-3.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">Staff-Confirmed</span>
              <div className="text-xl sm:text-2xl font-black text-[var(--ok)] mt-0.5">
                {stats?.staffConfirmedSms ?? 0}
              </div>
              <div className="text-[10px] text-[var(--ink-3)] font-medium flex items-center justify-between mt-1 pt-0.5 border-t border-[var(--line)]">
                <span className="flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3 text-[var(--ok)]" />
                  <span>Verified</span>
                </span>
                <span className="opacity-0 group-hover:opacity-100 text-[var(--ok)] transition-opacity">View →</span>
              </div>
            </CardContent>
          </Card>

          {/* 4. Carrier Delivered */}
          <Card
            onClick={() => handleCardClick('CARRIER_DELIVERED', 'Carrier-Delivered SMS', 'Messages with network delivery receipts')}
            className={cn(
              "bg-[var(--surface)] border-[var(--line)] shadow-xs cursor-pointer hover:border-[var(--info)]/50 transition-all select-none group",
              selectedMetric === 'CARRIER_DELIVERED' && "ring-2 ring-[var(--brand)]/30 scale-[1.02]"
            )}
          >
            <CardContent className="p-3 sm:p-3.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">Carrier Delivered</span>
              <div className="text-xl sm:text-2xl font-black text-[var(--info)] mt-0.5">
                {stats?.carrierConfirmedDelivered ?? 0}
              </div>
              <div className="text-[10px] text-[var(--ink-3)] font-medium flex items-center justify-between mt-1 pt-0.5 border-t border-[var(--line)]">
                <span className="flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-[var(--info)]" />
                  <span>Receipts</span>
                </span>
                <span className="opacity-0 group-hover:opacity-100 text-[var(--info)] transition-opacity">View →</span>
              </div>
            </CardContent>
          </Card>

          {/* 5. Failed SMS */}
          <Card
            onClick={() => handleCardClick('FAILED_SMS', 'Failed SMS Records', 'Messages that failed or could not be delivered')}
            className={cn(
              "bg-[var(--surface)] border-[var(--line)] shadow-xs cursor-pointer hover:border-[var(--bad)]/50 transition-all select-none group",
              selectedMetric === 'FAILED_SMS' && "ring-2 ring-[var(--bad)]/30 scale-[1.02]"
            )}
          >
            <CardContent className="p-3 sm:p-3.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">Failed SMS</span>
              <div className="text-xl sm:text-2xl font-black text-[var(--bad)] mt-0.5">
                {stats?.failedSms ?? 0}
              </div>
              <div className="text-[10px] text-[var(--ink-3)] font-medium flex items-center justify-between mt-1 pt-0.5 border-t border-[var(--line)]">
                <span className="flex items-center gap-1">
                  <XCircle className="w-3 h-3 text-[var(--bad)]" />
                  <span>Failed</span>
                </span>
                <span className="opacity-0 group-hover:opacity-100 text-[var(--bad)] transition-opacity">View →</span>
              </div>
            </CardContent>
          </Card>

          {/* 6. Pending / Draft */}
          <Card
            onClick={() => handleCardClick('PENDING_DRAFT', 'Pending & Draft SMS', 'Messages prepared, opened, or awaiting sending')}
            className={cn(
              "bg-[var(--surface)] border-[var(--line)] shadow-xs cursor-pointer hover:border-[var(--warn)]/50 transition-all select-none group",
              selectedMetric === 'PENDING_DRAFT' && "ring-2 ring-[var(--warn)]/30 scale-[1.02]"
            )}
          >
            <CardContent className="p-3 sm:p-3.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] block truncate">Pending / Draft</span>
              <div className="text-xl sm:text-2xl font-black text-[var(--warn)] mt-0.5">
                {stats?.pendingSms ?? 0}
              </div>
              <div className="text-[10px] text-[var(--ink-3)] font-medium flex items-center justify-between mt-1 pt-0.5 border-t border-[var(--line)]">
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3 text-[var(--warn)]" />
                  <span>Pending</span>
                </span>
                <span className="opacity-0 group-hover:opacity-100 text-[var(--warn)] transition-opacity">View →</span>
              </div>
            </CardContent>
          </Card>

          {/* 7. WhatsApp Sent */}
          <Card
            onClick={() => handleCardClick('WHATSAPP_SENT', 'WhatsApp Sent Records', 'WhatsApp messages confirmed sent')}
            className={cn(
              "bg-[var(--ok-soft)] border-[var(--ok)]/30 shadow-xs cursor-pointer hover:border-[var(--ok)]/50 transition-all select-none group",
              selectedMetric === 'WHATSAPP_SENT' && "ring-2 ring-[var(--ok)]/30 scale-[1.02]"
            )}
          >
            <CardContent className="p-3 sm:p-3.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--ok)] block truncate">WhatsApp Sent</span>
              <div className="text-xl sm:text-2xl font-black text-[var(--ok)] mt-0.5">
                {stats?.whatsappSent ?? 0}
              </div>
              <div className="text-[10px] text-[var(--ok)] font-medium flex items-center justify-between mt-1 pt-0.5 border-t border-[var(--ok)]/30">
                <span className="flex items-center gap-1">
                  <MessageSquare className="w-3 h-3" />
                  <span>WhatsApp</span>
                </span>
                <span className="opacity-0 group-hover:opacity-100 transition-opacity">View →</span>
              </div>
            </CardContent>
          </Card>
        </div>
        </div>
      )}


      {/* Extended Metrics & Customer Reach Strip */}
      <div className="flex items-center justify-between flex-wrap gap-2 px-3.5 py-2.5 bg-[var(--raised)] rounded-xl border border-[var(--line)] text-xs min-w-0">
        <div className="flex items-center gap-x-4 gap-y-1.5 flex-wrap text-[var(--ink-2)] min-w-0">
          <span className="flex items-center gap-1.5 font-medium">
            <span className="text-[var(--ink-3)] font-normal">Total Notifications:</span>
            <strong className="text-[var(--ink)] font-bold">{statsLoading && !stats ? '...' : statsError && !stats ? '—' : (stats?.totalNotifications ?? 0)}</strong>
          </span>
          <span className="hidden sm:inline text-[var(--ink-3)]">|</span>
          <span className="flex items-center gap-1.5 font-medium">
            <span className="text-[var(--ink-3)] font-normal">Unique Customers Notified:</span>
            <strong className="text-[var(--brand)] font-bold">{statsLoading && !stats ? '...' : statsError && !stats ? '—' : (stats?.uniqueCustomersNotified ?? 0)}</strong>
          </span>
          <span className="hidden sm:inline text-[var(--ink-3)]">|</span>
          <span className="flex items-center gap-1.5 font-medium">
            <span className="text-[var(--ink-3)] font-normal">WhatsApp Pending:</span>
            <strong className="text-[var(--warn)] font-bold">{statsLoading && !stats ? '...' : statsError && !stats ? '—' : (stats?.whatsappPending ?? 0)}</strong>
          </span>
          {(stats?.whatsappFailed ?? 0) > 0 && (
            <>
              <span className="hidden sm:inline text-[var(--ink-3)]">|</span>
              <span className="flex items-center gap-1.5 font-medium text-[var(--bad)]">
                <span>WhatsApp Failed:</span>
                <strong>{stats?.whatsappFailed}</strong>
              </span>
            </>
          )}
          {(stats?.notSentSms ?? 0) > 0 && (
            <>
              <span className="hidden sm:inline text-[var(--ink-3)]">|</span>
              <span className="flex items-center gap-1.5 font-medium text-[var(--ink-2)]">
                <span>SMS Skipped:</span>
                <strong>{stats?.notSentSms}</strong>
              </span>
            </>
          )}
        </div>
        <span className="text-[11px] text-[var(--ink-3)] font-medium shrink-0">Permanent Supabase Store</span>
      </div>

      {/* Primary Category Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(val: any) => {
          setActiveTab(val);
          if (val === 'REPAIRED') setRepairedPage(1);
          else if (val === 'RECEIVED') setReceivedPage(1);
          else if (val === 'CONFIRMATION') setConfirmPage(1);
          else if (val === 'HISTORY') setHistoryPage(1);
        }}
        className="w-full min-w-0 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[var(--line)] pb-2 flex-wrap gap-2 min-w-0">
          <TabsList className="bg-[var(--raised)] p-1 rounded-xl h-auto flex flex-wrap gap-1 w-full sm:w-auto min-w-0">
            <TabsTrigger
              value="REPAIRED"
              className="text-xs font-bold py-2 px-3 data-[state=active]:bg-[var(--surface)] data-[state=active]:shadow-xs rounded-lg flex items-center gap-2 min-h-[38px]"
            >
              <CheckSquare className="w-4 h-4 text-[var(--ok)] shrink-0" />
              <span>Repaired Devices</span>
              {repairedTotal > 0 && (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-[var(--ok-soft)] text-[var(--ok)]">
                  {repairedTotal}
                </Badge>
              )}
            </TabsTrigger>

            <TabsTrigger
              value="RECEIVED"
              className="text-xs font-bold py-2 px-3 data-[state=active]:bg-[var(--surface)] data-[state=active]:shadow-xs rounded-lg flex items-center gap-2 min-h-[38px]"
            >
              <Tag className="w-4 h-4 text-[var(--info)] shrink-0" />
              <span>Received Devices</span>
              {receivedTotal > 0 && (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-[var(--info-soft)] text-[var(--info)]">
                  {receivedTotal}
                </Badge>
              )}
            </TabsTrigger>

            <TabsTrigger
              value="CONFIRMATION"
              className="text-xs font-bold py-2 px-3 data-[state=active]:bg-[var(--surface)] data-[state=active]:shadow-xs rounded-lg flex items-center gap-2 min-h-[38px]"
            >
              <AlertCircle className="w-4 h-4 text-[var(--warn)] shrink-0" />
              <span>Awaiting Confirmation</span>
              {pendingConfirmationsTotal > 0 && (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4 bg-[var(--warn-soft)] text-[var(--warn)] font-bold motion-safe:animate-pulse">
                  {pendingConfirmationsTotal}
                </Badge>
              )}
            </TabsTrigger>

            <TabsTrigger
              value="HISTORY"
              className="text-xs font-bold py-2 px-3 data-[state=active]:bg-[var(--surface)] data-[state=active]:shadow-xs rounded-lg flex items-center gap-2 min-h-[38px]"
            >
              <Clock className="w-4 h-4 text-[var(--ink-2)] shrink-0" />
              <span>Notification Audit History</span>
              {historyTotal > 0 && (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0 h-4">
                  {historyTotal}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ---------------------------------------------------- */}
        {/* TAB 1: REPAIRED DEVICES                              */}
        {/* ---------------------------------------------------- */}
        <TabsContent value="REPAIRED" className="space-y-4 pt-1">
          {/* Controls: Date Preset Filters & Search */}
          <Card className="border-[var(--line)] bg-[var(--surface)] shadow-xs">
            <CardContent className="p-3.5 sm:p-4 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {/* Date Presets */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold text-[var(--ink-2)] mr-1 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[var(--ink-3)]" />
                    <span>Completion Date (NPT):</span>
                  </span>

                  {[
                    { label: 'Today', value: 'TODAY' },
                    { label: 'Yesterday', value: 'YESTERDAY' },
                    { label: 'This Week', value: 'THIS_WEEK' },
                    { label: 'This Month', value: 'THIS_MONTH' },
                    { label: 'Custom Range', value: 'CUSTOM' },
                    { label: 'All Repaired', value: 'ALL' },
                  ].map((p) => (
                    <Button
                      key={p.value}
                      type="button"
                      size="sm"
                      variant={repairedPreset === p.value ? "default" : "outline"}
                      className={cn(
                        "h-8 text-xs font-semibold px-2.5",
                        repairedPreset === p.value
                          ? "bg-cyan-600 text-white hover:bg-cyan-700 shadow-xs"
                          : "border-[var(--line)] text-[var(--ink-2)]"
                      )}
                      onClick={() => {
                        setRepairedPreset(p.value);
                        setRepairedPage(1);
                      }}
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>

                {/* Search Box */}
                <div className="relative w-full lg:w-72">
                  <Search className="w-3.5 h-3.5 text-[var(--ink-3)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    placeholder="Search repair #, phone, model..."
                    value={repairedSearch}
                    onChange={(e) => {
                      setRepairedSearch(e.target.value);
                      setRepairedPage(1);
                    }}
                    className="h-8 text-xs pl-8.5 bg-[var(--raised)] border-[var(--line)]"
                  />
                </div>
              </div>

              {/* Custom Date Inputs if CUSTOM selected */}
              {repairedPreset === 'CUSTOM' && (
                <div className="p-3 bg-[var(--raised)] rounded-xl border border-[var(--line)] flex items-center gap-3 flex-wrap text-xs">
                  <span className="font-bold text-[var(--ink-2)]">Select Date Bounds:</span>
                  <div className="flex items-center gap-2">
                    <Label htmlFor="repaired-start" className="text-[11px] text-[var(--ink-2)]">From:</Label>
                    <Input
                      id="repaired-start"
                      type="date"
                      value={repairedCustomStart}
                      onChange={(e) => {
                        setRepairedCustomStart(e.target.value);
                        setRepairedPage(1);
                      }}
                      className="h-8 text-xs w-36 bg-[var(--surface)]"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Label htmlFor="repaired-end" className="text-[11px] text-[var(--ink-2)]">To:</Label>
                    <Input
                      id="repaired-end"
                      type="date"
                      value={repairedCustomEnd}
                      onChange={(e) => {
                        setRepairedCustomEnd(e.target.value);
                        setRepairedPage(1);
                      }}
                      className="h-8 text-xs w-36 bg-[var(--surface)]"
                    />
                  </div>
                  <Button
                    size="sm"
                    className="h-8 text-xs bg-cyan-600 hover:bg-cyan-700 text-white font-bold"
                    onClick={() => {
                      if (repairedPage !== 1) {
                        setRepairedPage(1);
                      } else {
                        fetchRepairedDevices();
                      }
                    }}
                  >
                    Apply Filter
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Repaired Devices Results Table */}
          <Card ref={repairedTableTopRef} className="border-[var(--line)] bg-[var(--surface)] shadow-xs min-w-0 overflow-hidden scroll-mt-4">
            <CardHeader className="pb-3 border-b border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <CardTitle className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
                  <CheckSquare className="w-4 h-4 text-[var(--ok)] shrink-0" />
                  <span className="break-words">Repaired Devices Ready for Customer Collection ({!repairedLoaded && repairedError ? '—' : repairedTotal})</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Filter based on actual repair completion date. Standard notification includes collection alert and tracking URL.
                </CardDescription>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {repairedLoading && repairedList.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--info)]">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Updating...
                  </span>
                )}
                {!(repairedLoading && repairedList.length === 0) && repairedTotal > 0 && (
                  <div className="text-xs text-[var(--ink-3)] whitespace-nowrap tabular-nums">
                    Page {repairedPage} of {repairedTotalPages}
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-0 min-w-0">
              {repairedError && repairedList.length > 0 && (
                <div className="p-4 pb-0">
                  <ErrorState
                    inline
                    message={repairedError.message}
                    onRetry={repairedError.forbidden ? undefined : () => fetchRepairedDevices()}
                    isRetrying={repairedLoading}
                  />
                </div>
              )}
              {repairedError && repairedList.length === 0 ? (
                <div className="p-4">
                  <ErrorState
                    compact
                    title="Couldn't load repaired devices"
                    message={repairedError.message}
                    onRetry={repairedError.forbidden ? undefined : () => fetchRepairedDevices()}
                  />
                </div>
              ) : repairedLoading && repairedList.length === 0 ? (
                <SmsCenterTableSkeleton
                  variant="REPAIRED"
                  rows={6}
                  isCollapsed={isCollapsed}
                  isReadOnly={isReadOnly}
                />
              ) : repairedList.length === 0 ? (
                <div className="py-16 text-center text-xs text-[var(--ink-3)] bg-[var(--raised)] m-4 rounded-xl border border-dashed border-[var(--line)] space-y-2 p-4">
                  <p className="font-semibold text-[var(--ink-2)]">
                    No completed repairs found for {repairedPreset === 'TODAY' ? 'Today' : repairedPreset === 'YESTERDAY' ? 'Yesterday' : repairedPreset === 'THIS_WEEK' ? 'This Week' : repairedPreset === 'THIS_MONTH' ? 'This Month' : 'the selected period'}.
                  </p>
                  <p className="text-[11px] text-[var(--ink-3)] max-w-sm mx-auto">
                    Try selecting another date filter like This Month or All Repaired, or adjust your search term.
                  </p>
                  <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs font-semibold"
                      onClick={() => {
                        setRepairedPreset('THIS_MONTH');
                        setRepairedPage(1);
                      }}
                    >
                      View This Month
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs font-semibold"
                      onClick={() => {
                        setRepairedPreset('ALL');
                        setRepairedPage(1);
                      }}
                    >
                      View All Repaired
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Mobile & Compact Tablet Responsive Cards */}
                  <div
                    className={cn(
                      isCollapsed ? 'lg:hidden' : 'xl:hidden',
                      'p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0 transition-opacity',
                      repairedLoading && 'opacity-70'
                    )}
                  >
                    {repairedList.map((item) => {
                      const hasSent = item.smsSummary?.status === 'SENT';
                      const isPhoneValid = item.phoneValidation?.isValid;
                      const device = formatDeviceName(item.deviceBrand, item.deviceModel);
                      const completedNptDate = item.completedDate ? toNepalDateString(item.completedDate) : '—';
                      const completedNptFull = item.completedDate ? formatNepalDateTime(item.completedDate) : '—';

                      return (
                        <div
                          key={item.id}
                          className="rounded-2xl border border-[var(--line)] bg-[var(--raised)] p-3.5 space-y-3 min-w-0"
                        >
                          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
                            <div className="min-w-0">
                              <button
                                type="button"
                                className="font-mono text-xs font-bold text-[var(--info)] hover:underline cursor-pointer text-left"
                                onClick={() => navigate(`/dashboard/repairs/${item.id}`)}
                              >
                                #{item.repairNumber}
                              </button>
                              <div className="text-[11px] font-mono text-[var(--ink-2)] mt-0.5" title={completedNptFull}>
                                Completed: {completedNptDate} (NPT)
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                              <Badge variant="outline" className="text-[10px] bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30">
                                {item.status}
                              </Badge>
                              {hasSent ? (
                                <Badge variant="outline" className="text-[10px] bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30">
                                  Notified ({item.smsSummary?.count}x)
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[10px] bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30">
                                  Unnotified
                                </Badge>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5 text-xs">
                            <div className="min-w-0">
                              <span className="text-[10px] uppercase tracking-wider font-bold text-[var(--ink-3)] block">Customer</span>
                              <Tooltip content={item.customerName} side="top">
                                <p className="font-semibold text-[var(--ink)] truncate">
                                  {item.customerName}
                                </p>
                              </Tooltip>
                              <p className={cn('font-mono text-[11px] font-semibold tabular-nums', isPhoneValid ? 'text-[var(--ink-2)]' : 'text-[var(--bad)]')}>
                                {item.phoneValidation?.displayFormatted || item.customerPhoneRaw}
                              </p>
                            </div>
                            <div className="min-w-0">
                              <span className="text-[10px] uppercase tracking-wider font-bold text-[var(--ink-3)] block">Device Model</span>
                              <Tooltip content={device.fullName} side="top">
                                <p className="text-[var(--ink-2)] break-words">
                                  <span className="font-semibold">{device.brand}</span> {device.model}
                                </p>
                              </Tooltip>
                            </div>
                          </div>

                          <div className="min-w-0">
                            <span className="text-[10px] uppercase tracking-wider font-bold text-[var(--ink-3)] block">Repair Problem</span>
                            <p className="text-xs text-[var(--ink-2)] italic break-words">
                              {item.problemDescription || 'Inspection'}
                            </p>
                          </div>

                          <div className="pt-2.5 border-t border-[var(--line)] flex flex-wrap items-center justify-end gap-2">
                            {isReadOnly ? (
                              <Badge variant="outline" className="text-[10px] text-[var(--ink-2)] bg-[var(--raised)] border-[var(--line)] mr-auto">
                                Audit Only
                              </Badge>
                            ) : (
                              <>
                                <Tooltip content="Send Repaired SMS Notification" side="top">
                                  <Button
                                    size="sm"
                                    className="h-9 min-h-[38px] flex-1 min-w-[104px] gap-1.5 text-xs font-bold px-3 bg-cyan-600 hover:bg-cyan-700 text-white shadow-xs"
                                    onClick={() => handleOpenNotificationModal(item, 'REPAIR_COMPLETED')}
                                  >
                                    <Smartphone className="size-3.5 shrink-0" />
                                    <span>Send SMS</span>
                                  </Button>
                                </Tooltip>

                                <Tooltip content="Send WhatsApp Notification" side="top">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-9 min-h-[38px] flex-1 min-w-[104px] gap-1.5 text-xs font-bold px-3 border-[var(--ok)]/30 text-[var(--ok)] hover:bg-[var(--ok-soft)]"
                                    onClick={() => handleDirectWhatsApp(item, 'REPAIR_COMPLETED')}
                                  >
                                    <MessageSquare className="size-3.5 text-[var(--ok)] shrink-0" />
                                    <span>WhatsApp</span>
                                  </Button>
                                </Tooltip>
                              </>
                            )}

                            <Tooltip content="View Repair Ticket Details" side="top">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-9 min-h-[38px] w-9 p-0 text-[var(--ink-2)] border-[var(--line)] shrink-0"
                                onClick={() => navigate(`/dashboard/repairs/${item.id}`)}
                                aria-label={`View repair #${item.repairNumber}`}
                              >
                                <Eye className="size-4 shrink-0" />
                              </Button>
                            </Tooltip>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Fixed 9-Column Table — Fits Viewport Without Horizontal Scrolling */}
                  <div className={cn(isCollapsed ? 'hidden lg:block' : 'hidden xl:block', 'mts-table-scroll w-full min-w-0')}>
                    <table
                      className={cn(
                        'w-full table-fixed text-left text-xs border-collapse transition-opacity',
                        isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0',
                        repairedLoading && 'opacity-70'
                      )}
                    >
                      <colgroup>
                        <col className="w-[106px] xl:w-[114px] 2xl:w-[130px]" />
                        <col />
                        <col className="w-[120px] xl:w-[126px] 2xl:w-[136px]" />
                        <col />
                        <col />
                        <col className="w-[92px] xl:w-[102px] 2xl:w-[124px]" />
                        <col className="w-[88px] xl:w-[96px] 2xl:w-[116px]" />
                        <col className="w-[88px] xl:w-[94px] 2xl:w-[104px]" />
                        <col className={isReadOnly ? 'w-[122px]' : 'w-[224px] xl:w-[228px] 2xl:w-[240px]'} />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-[var(--line)] text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--ink-3)] bg-[var(--raised)]">
                          <th className="py-3 px-1.5 2xl:px-2 whitespace-nowrap overflow-hidden">Repair #</th>
                          <th className="py-3 px-2 whitespace-nowrap overflow-hidden">Customer</th>
                          <th className="py-3 px-2 whitespace-nowrap overflow-hidden">Phone</th>
                          <th className="py-3 px-2 whitespace-nowrap overflow-hidden">Device Model</th>
                          <th className="py-3 px-2 whitespace-nowrap overflow-hidden">Repair Problem</th>
                          <th className="py-3 px-1.5 2xl:px-2 whitespace-nowrap overflow-hidden">Status</th>
                          <th className="py-3 px-1.5 2xl:px-2 leading-tight whitespace-normal break-words overflow-hidden">Completed (NPT)</th>
                          <th className="py-3 px-1.5 2xl:px-2 whitespace-nowrap overflow-hidden">SMS Status</th>
                          <th className="py-3 px-1.5 2xl:px-2 text-right whitespace-nowrap overflow-hidden">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)]">
                        {repairedList.map((item) => {
                          const hasSent = item.smsSummary?.status === 'SENT';
                          const isPhoneValid = item.phoneValidation?.isValid;
                          const device = formatDeviceName(item.deviceBrand, item.deviceModel);
                          const completedNptDate = item.completedDate ? toNepalDateString(item.completedDate) : '—';
                          const completedNptFull = item.completedDate ? formatNepalDateTime(item.completedDate) : '—';
                          const phoneDisplay = item.phoneValidation?.displayFormatted || item.customerPhoneRaw;
                          const smsStatusLabel = hasSent ? `Notified (${item.smsSummary?.count}x)` : 'Unnotified';

                          return (
                            <tr key={item.id} className="hover:bg-[var(--raised)] transition-colors">
                              {/* Repair Number */}
                              <td className="py-3 px-1.5 2xl:px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={`Open repair #${item.repairNumber}`} side="top">
                                  <button
                                    type="button"
                                    className="block w-full min-w-0 truncate text-left font-mono text-[11px] font-bold text-[var(--info)] hover:underline cursor-pointer whitespace-nowrap"
                                    onClick={() => navigate(`/dashboard/repairs/${item.id}`)}
                                  >
                                    #{item.repairNumber}
                                  </button>
                                </Tooltip>
                              </td>

                              {/* Customer Name */}
                              <td className="py-3 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={item.customerName} side="top">
                                  <div className="min-w-0 truncate font-semibold text-[var(--ink)]">
                                    {item.customerName}
                                  </div>
                                </Tooltip>
                              </td>

                              {/* Customer Phone */}
                              <td className="py-3 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={phoneDisplay} side="top">
                                  <span
                                    className={cn(
                                      'block w-full min-w-0 truncate font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap',
                                      isPhoneValid ? 'text-[var(--ink-2)]' : 'text-[var(--bad)]'
                                    )}
                                  >
                                    {phoneDisplay}
                                  </span>
                                </Tooltip>
                              </td>

                              {/* Device Model */}
                              <td className="py-3 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={device.fullName} side="top">
                                  <div className="min-w-0 truncate text-[var(--ink-2)]">
                                    <span className="font-semibold">{device.brand}</span> {device.model}
                                  </div>
                                </Tooltip>
                              </td>

                              {/* Problem */}
                              <td className="py-3 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={item.problemDescription || 'Inspection'} side="top" maxWidth="320px">
                                  <div className="min-w-0 truncate italic text-[var(--ink-2)]">
                                    {item.problemDescription || 'Inspection'}
                                  </div>
                                </Tooltip>
                              </td>

                              {/* Status */}
                              <td className="py-3 px-1.5 2xl:px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={item.status} side="top">
                                  <Badge
                                    variant="outline"
                                    className="inline-flex max-w-full overflow-hidden text-[10px] px-1.5 py-0 bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30"
                                  >
                                    <span className="truncate">{item.status}</span>
                                  </Badge>
                                </Tooltip>
                              </td>

                              {/* Completion Date */}
                              <td className="py-3 px-1.5 2xl:px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={completedNptFull} side="top">
                                  <span className="block w-full min-w-0 truncate font-mono text-[11px] text-[var(--ink-2)] whitespace-nowrap">
                                    {completedNptDate}
                                  </span>
                                </Tooltip>
                              </td>

                              {/* SMS Status */}
                              <td className="py-3 px-1.5 2xl:px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={smsStatusLabel} side="top">
                                  {hasSent ? (
                                    <Badge
                                      variant="outline"
                                      className="inline-flex max-w-full overflow-hidden text-[10px] px-1.5 py-0 bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30"
                                    >
                                      <span className="truncate">{smsStatusLabel}</span>
                                    </Badge>
                                  ) : (
                                    <Badge
                                      variant="outline"
                                      className="inline-flex max-w-full overflow-hidden text-[10px] px-1.5 py-0 bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30"
                                    >
                                      <span className="truncate">{smsStatusLabel}</span>
                                    </Badge>
                                  )}
                                </Tooltip>
                              </td>

                              {/* Action Buttons */}
                              <td className="py-3 px-1.5 2xl:px-2 text-right overflow-hidden align-middle">
                                <div className="inline-flex items-center justify-end gap-1 2xl:gap-1.5 max-w-full">
                                  {isReadOnly ? (
                                    <Badge variant="outline" className="text-[10px] text-[var(--ink-2)] bg-[var(--raised)] border-[var(--line)] shrink-0">
                                      Audit Only
                                    </Badge>
                                  ) : (
                                    <>
                                      <Tooltip content="Send Repaired SMS Notification" side="top">
                                        <Button
                                          size="sm"
                                          className="h-7 gap-1 text-[11px] font-bold px-2 bg-cyan-600 hover:bg-cyan-700 text-white shadow-xs shrink-0"
                                          onClick={() => handleOpenNotificationModal(item, 'REPAIR_COMPLETED')}
                                        >
                                          <Smartphone className="size-3.5 shrink-0" />
                                          <span>Send SMS</span>
                                        </Button>
                                      </Tooltip>

                                      <Tooltip content="Send WhatsApp Notification" side="top">
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className="h-7 gap-1 text-[11px] font-bold px-2 border-[var(--ok)]/30 text-[var(--ok)] hover:bg-[var(--ok-soft)] shrink-0"
                                          onClick={() => handleDirectWhatsApp(item, 'REPAIR_COMPLETED')}
                                        >
                                          <MessageSquare className="size-3.5 text-[var(--ok)] shrink-0" />
                                          <span>WhatsApp</span>
                                        </Button>
                                      </Tooltip>
                                    </>
                                  )}

                                  <Tooltip content="View Repair Ticket Details" side="top">
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 w-7 text-xs text-[var(--ink-2)] hover:text-[var(--ink)] p-0 shrink-0"
                                      onClick={() => navigate(`/dashboard/repairs/${item.id}`)}
                                      aria-label={`View repair #${item.repairNumber}`}
                                    >
                                      <Eye className="size-3.5 shrink-0" />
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
                </>
              )}

              {/* Pagination Controls (35 records/page) */}
              {!(repairedLoading && repairedList.length === 0) && repairedTotal > 0 && (
                <div className="p-3 sm:p-4 border-t border-[var(--line)]">
                  <Pagination
                    currentPage={repairedPage}
                    totalItems={repairedTotal}
                    pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                    onPageChange={(nextPage) => {
                      const bounded = clampPage(nextPage, repairedTotal, DEFAULT_DASHBOARD_PAGE_SIZE);
                      if (bounded !== repairedPage) {
                        setRepairedPage(bounded);
                        scrollToTableTopIfNeeded(repairedTableTopRef);
                      }
                    }}
                    disabled={repairedLoading}
                    itemLabel="device"
                    itemsLabel="devices"
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------------------------------------------- */}
        {/* TAB 2: RECEIVED DEVICES                              */}
        {/* ---------------------------------------------------- */}
        <TabsContent value="RECEIVED" className="space-y-4 pt-1">
          {/* Controls: Date Preset Filters & Search */}
          <Card className="border-[var(--line)] bg-[var(--surface)] shadow-xs">
            <CardContent className="p-3.5 sm:p-4 space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                {/* Date Presets */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold text-[var(--ink-2)] mr-1 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[var(--ink-3)]" />
                    <span>Received Date (NPT):</span>
                  </span>

                  {[
                    { label: 'Today', value: 'TODAY' },
                    { label: 'Yesterday', value: 'YESTERDAY' },
                    { label: 'This Week', value: 'THIS_WEEK' },
                    { label: 'This Month', value: 'THIS_MONTH' },
                    { label: 'Custom Range', value: 'CUSTOM' },
                    { label: 'All Received', value: 'ALL' },
                  ].map((p) => (
                    <Button
                      key={p.value}
                      type="button"
                      size="sm"
                      variant={receivedPreset === p.value ? "default" : "outline"}
                      className={cn(
                        "h-8 text-xs font-semibold px-2.5",
                        receivedPreset === p.value
                          ? "bg-cyan-600 text-white hover:bg-cyan-700 shadow-xs"
                          : "border-[var(--line)] text-[var(--ink-2)]"
                      )}
                      onClick={() => {
                        setReceivedPreset(p.value);
                        setReceivedPage(1);
                      }}
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>

                {/* Search Box */}
                <div className="relative w-full lg:w-72">
                  <Search className="w-3.5 h-3.5 text-[var(--ink-3)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <Input
                    placeholder="Search repair #, phone, customer..."
                    value={receivedSearch}
                    onChange={(e) => {
                      setReceivedSearch(e.target.value);
                      setReceivedPage(1);
                    }}
                    className="h-8 text-xs pl-8.5 bg-[var(--raised)] border-[var(--line)]"
                  />
                </div>
              </div>

              {/* Custom Date Inputs if CUSTOM selected */}
              {receivedPreset === 'CUSTOM' && (
                <div className="p-3 bg-[var(--raised)] rounded-xl border border-[var(--line)] flex items-center gap-3 flex-wrap text-xs">
                  <span className="font-bold text-[var(--ink-2)]">Select Date Bounds:</span>
                  <div className="flex items-center gap-2">
                    <Label htmlFor="received-start" className="text-[11px] text-[var(--ink-2)]">From:</Label>
                    <Input
                      id="received-start"
                      type="date"
                      value={receivedCustomStart}
                      onChange={(e) => {
                        setReceivedCustomStart(e.target.value);
                        setReceivedPage(1);
                      }}
                      className="h-8 text-xs w-36 bg-[var(--surface)]"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Label htmlFor="received-end" className="text-[11px] text-[var(--ink-2)]">To:</Label>
                    <Input
                      id="received-end"
                      type="date"
                      value={receivedCustomEnd}
                      onChange={(e) => {
                        setReceivedCustomEnd(e.target.value);
                        setReceivedPage(1);
                      }}
                      className="h-8 text-xs w-36 bg-[var(--surface)]"
                    />
                  </div>
                  <Button
                    size="sm"
                    className="h-8 text-xs bg-cyan-600 hover:bg-cyan-700 text-white font-bold"
                    onClick={() => {
                      if (receivedPage !== 1) {
                        setReceivedPage(1);
                      } else {
                        fetchReceivedDevices();
                      }
                    }}
                  >
                    Apply Filter
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Received Devices Results Table */}
          <Card ref={receivedTableTopRef} className="border-[var(--line)] bg-[var(--surface)] shadow-xs min-w-0 overflow-hidden scroll-mt-4">
            <CardHeader className="pb-3 border-b border-[var(--line)] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <CardTitle className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
                  <Tag className="w-4 h-4 text-[var(--info)] shrink-0" />
                  <span className="break-words">Devices Received at MTS Lab ({!receivedLoaded && receivedError ? '—' : receivedTotal})</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Intake records filtered by device received date. Confirmation SMS provides tracking link to customer.
                </CardDescription>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {receivedLoading && receivedList.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--info)]">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    Updating...
                  </span>
                )}
                {!(receivedLoading && receivedList.length === 0) && receivedTotal > 0 && (
                  <div className="text-xs text-[var(--ink-3)] whitespace-nowrap tabular-nums">
                    Page {receivedPage} of {receivedTotalPages}
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className="p-0 min-w-0">
              {receivedError && receivedList.length > 0 && (
                <div className="p-4 pb-0">
                  <ErrorState
                    inline
                    message={receivedError.message}
                    onRetry={receivedError.forbidden ? undefined : () => fetchReceivedDevices()}
                    isRetrying={receivedLoading}
                  />
                </div>
              )}
              {receivedError && receivedList.length === 0 ? (
                <div className="p-4">
                  <ErrorState
                    compact
                    title="Couldn't load received devices"
                    message={receivedError.message}
                    onRetry={receivedError.forbidden ? undefined : () => fetchReceivedDevices()}
                  />
                </div>
              ) : receivedLoading && receivedList.length === 0 ? (
                <SmsCenterTableSkeleton
                  variant="RECEIVED"
                  rows={6}
                  isCollapsed={isCollapsed}
                  isReadOnly={isReadOnly}
                />
              ) : receivedList.length === 0 ? (
                <div className="py-16 text-center text-xs text-[var(--ink-3)] bg-[var(--raised)] m-4 rounded-xl border border-dashed border-[var(--line)] space-y-2 p-4">
                  <p className="font-semibold text-[var(--ink-2)]">
                    No received devices found for {receivedPreset === 'TODAY' ? 'Today' : receivedPreset === 'YESTERDAY' ? 'Yesterday' : receivedPreset === 'THIS_WEEK' ? 'This Week' : receivedPreset === 'THIS_MONTH' ? 'This Month' : 'the selected period'}.
                  </p>
                  <p className="text-[11px] text-[var(--ink-3)] max-w-sm mx-auto">
                    Try adjusting your date filters like This Month or All Received, or clear your search input.
                  </p>
                  <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs font-semibold"
                      onClick={() => {
                        setReceivedPreset('THIS_MONTH');
                        setReceivedPage(1);
                      }}
                    >
                      View This Month
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs font-semibold"
                      onClick={() => {
                        setReceivedPreset('ALL');
                        setReceivedPage(1);
                      }}
                    >
                      View All Received
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Mobile & Compact Tablet Responsive Cards */}
                  <div
                    className={cn(
                      isCollapsed ? 'lg:hidden' : 'xl:hidden',
                      'p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0 transition-opacity',
                      receivedLoading && 'opacity-70'
                    )}
                  >
                    {receivedList.map((item) => {
                      const hasSent = item.smsSummary?.status === 'SENT';
                      const isPhoneValid = item.phoneValidation?.isValid;
                      const device = formatDeviceName(item.deviceBrand, item.deviceModel);
                      const receivedNptDate = item.receivedDate ? toNepalDateString(item.receivedDate) : '—';
                      const receivedNptFull = item.receivedDate ? formatNepalDateTime(item.receivedDate) : '—';

                      return (
                        <div
                          key={item.id}
                          className="rounded-2xl border border-[var(--line)] bg-[var(--raised)] p-3.5 space-y-3 min-w-0"
                        >
                          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-[var(--line)]">
                            <div className="min-w-0">
                              <button
                                type="button"
                                className="font-mono text-xs font-bold text-[var(--info)] hover:underline cursor-pointer text-left"
                                onClick={() => navigate(`/dashboard/repairs/${item.id}`)}
                              >
                                #{item.repairNumber}
                              </button>
                              <div className="text-[11px] font-mono text-[var(--ink-2)] mt-0.5" title={receivedNptFull}>
                                Received: {receivedNptDate} (NPT)
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                              <Badge variant="outline" className="text-[10px]">
                                {item.status}
                              </Badge>
                              {hasSent ? (
                                <Badge variant="outline" className="text-[10px] bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30">
                                  Notified ({item.smsSummary?.count}x)
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-[10px] bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30">
                                  Unnotified
                                </Badge>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5 text-xs">
                            <div className="min-w-0">
                              <span className="text-[10px] uppercase tracking-wider font-bold text-[var(--ink-3)] block">Customer</span>
                              <Tooltip content={item.customerName} side="top">
                                <p className="font-semibold text-[var(--ink)] truncate">
                                  {item.customerName}
                                </p>
                              </Tooltip>
                              <p className={cn('font-mono text-[11px] font-semibold tabular-nums', isPhoneValid ? 'text-[var(--ink-2)]' : 'text-[var(--bad)]')}>
                                {item.phoneValidation?.displayFormatted || item.customerPhoneRaw}
                              </p>
                            </div>
                            <div className="min-w-0">
                              <span className="text-[10px] uppercase tracking-wider font-bold text-[var(--ink-3)] block">Device Model</span>
                              <Tooltip content={device.fullName} side="top">
                                <p className="text-[var(--ink-2)] break-words">
                                  <span className="font-semibold">{device.brand}</span> {device.model}
                                </p>
                              </Tooltip>
                            </div>
                          </div>

                          <div className="min-w-0">
                            <span className="text-[10px] uppercase tracking-wider font-bold text-[var(--ink-3)] block">Reported Problem</span>
                            <p className="text-xs text-[var(--ink-2)] italic break-words">
                              {item.problemDescription || 'Inspection'}
                            </p>
                          </div>

                          <div className="pt-2.5 border-t border-[var(--line)] flex flex-wrap items-center justify-end gap-2">
                            {isReadOnly ? (
                              <Badge variant="outline" className="text-[10px] text-[var(--ink-2)] bg-[var(--raised)] border-[var(--line)] mr-auto">
                                Audit Only
                              </Badge>
                            ) : (
                              <>
                                <Tooltip content="Send Received Confirmation SMS" side="top">
                                  <Button
                                    size="sm"
                                    className="h-9 min-h-[38px] flex-1 min-w-[104px] gap-1.5 text-xs font-bold px-3 bg-cyan-600 hover:bg-cyan-700 text-white shadow-xs"
                                    onClick={() => handleOpenNotificationModal(item, 'DEVICE_RECEIVED')}
                                  >
                                    <Smartphone className="size-3.5 shrink-0" />
                                    <span>Send SMS</span>
                                  </Button>
                                </Tooltip>

                                <Tooltip content="Send WhatsApp Confirmation" side="top">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-9 min-h-[38px] flex-1 min-w-[104px] gap-1.5 text-xs font-bold px-3 border-[var(--ok)]/30 text-[var(--ok)] hover:bg-[var(--ok-soft)]"
                                    onClick={() => handleDirectWhatsApp(item, 'DEVICE_RECEIVED')}
                                  >
                                    <MessageSquare className="size-3.5 text-[var(--ok)] shrink-0" />
                                    <span>WhatsApp</span>
                                  </Button>
                                </Tooltip>
                              </>
                            )}

                            <Tooltip content="View Repair Ticket Details" side="top">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-9 min-h-[38px] w-9 p-0 text-[var(--ink-2)] border-[var(--line)] shrink-0"
                                onClick={() => navigate(`/dashboard/repairs/${item.id}`)}
                                aria-label={`View repair #${item.repairNumber}`}
                              >
                                <Eye className="size-4 shrink-0" />
                              </Button>
                            </Tooltip>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Fixed 9-Column Table — Fits Viewport Without Horizontal Scrolling */}
                  <div className={cn(isCollapsed ? 'hidden lg:block' : 'hidden xl:block', 'mts-table-scroll w-full min-w-0')}>
                    <table
                      className={cn(
                        'w-full table-fixed text-left text-xs border-collapse transition-opacity',
                        isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0',
                        receivedLoading && 'opacity-70'
                      )}
                    >
                      <colgroup>
                        <col className="w-[106px] xl:w-[114px] 2xl:w-[130px]" />
                        <col />
                        <col className="w-[120px] xl:w-[126px] 2xl:w-[136px]" />
                        <col />
                        <col />
                        <col className="w-[92px] xl:w-[102px] 2xl:w-[124px]" />
                        <col className="w-[88px] xl:w-[96px] 2xl:w-[116px]" />
                        <col className="w-[88px] xl:w-[94px] 2xl:w-[104px]" />
                        <col className={isReadOnly ? 'w-[122px]' : 'w-[224px] xl:w-[228px] 2xl:w-[240px]'} />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-[var(--line)] text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--ink-3)] bg-[var(--raised)]">
                          <th className="py-3 px-1.5 2xl:px-2 whitespace-nowrap overflow-hidden">Repair #</th>
                          <th className="py-3 px-2 whitespace-nowrap overflow-hidden">Customer</th>
                          <th className="py-3 px-2 whitespace-nowrap overflow-hidden">Phone</th>
                          <th className="py-3 px-2 whitespace-nowrap overflow-hidden">Device Model</th>
                          <th className="py-3 px-2 whitespace-nowrap overflow-hidden">Reported Problem</th>
                          <th className="py-3 px-1.5 2xl:px-2 whitespace-nowrap overflow-hidden">Status</th>
                          <th className="py-3 px-1.5 2xl:px-2 leading-tight whitespace-normal break-words overflow-hidden">Received (NPT)</th>
                          <th className="py-3 px-1.5 2xl:px-2 whitespace-nowrap overflow-hidden">SMS Status</th>
                          <th className="py-3 px-1.5 2xl:px-2 text-right whitespace-nowrap overflow-hidden">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)]">
                        {receivedList.map((item) => {
                          const hasSent = item.smsSummary?.status === 'SENT';
                          const isPhoneValid = item.phoneValidation?.isValid;
                          const device = formatDeviceName(item.deviceBrand, item.deviceModel);
                          const receivedNptDate = item.receivedDate ? toNepalDateString(item.receivedDate) : '—';
                          const receivedNptFull = item.receivedDate ? formatNepalDateTime(item.receivedDate) : '—';
                          const phoneDisplay = item.phoneValidation?.displayFormatted || item.customerPhoneRaw;
                          const smsStatusLabel = hasSent ? `Notified (${item.smsSummary?.count}x)` : 'Unnotified';

                          return (
                            <tr key={item.id} className="hover:bg-[var(--raised)] transition-colors">
                              {/* Repair Number */}
                              <td className="py-3 px-1.5 2xl:px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={`Open repair #${item.repairNumber}`} side="top">
                                  <button
                                    type="button"
                                    className="block w-full min-w-0 truncate text-left font-mono text-[11px] font-bold text-[var(--info)] hover:underline cursor-pointer whitespace-nowrap"
                                    onClick={() => navigate(`/dashboard/repairs/${item.id}`)}
                                  >
                                    #{item.repairNumber}
                                  </button>
                                </Tooltip>
                              </td>

                              {/* Customer Name */}
                              <td className="py-3 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={item.customerName} side="top">
                                  <div className="min-w-0 truncate font-semibold text-[var(--ink)]">
                                    {item.customerName}
                                  </div>
                                </Tooltip>
                              </td>

                              {/* Customer Phone */}
                              <td className="py-3 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={phoneDisplay} side="top">
                                  <span
                                    className={cn(
                                      'block w-full min-w-0 truncate font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap',
                                      isPhoneValid ? 'text-[var(--ink-2)]' : 'text-[var(--bad)]'
                                    )}
                                  >
                                    {phoneDisplay}
                                  </span>
                                </Tooltip>
                              </td>

                              {/* Device Model */}
                              <td className="py-3 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={device.fullName} side="top">
                                  <div className="min-w-0 truncate text-[var(--ink-2)]">
                                    <span className="font-semibold">{device.brand}</span> {device.model}
                                  </div>
                                </Tooltip>
                              </td>

                              {/* Problem */}
                              <td className="py-3 px-2 overflow-hidden min-w-0 align-middle">
                                <div className="min-w-0 truncate italic text-[var(--ink-2)]" title={item.problemDescription || 'Inspection'}>
                                  {item.problemDescription || 'Inspection'}
                                </div>
                              </td>

                              {/* Status */}
                              <td className="py-3 px-1.5 2xl:px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={item.status} side="top">
                                  <Badge
                                    variant="outline"
                                    className="inline-flex max-w-full overflow-hidden text-[10px] px-1.5 py-0"
                                  >
                                    <span className="truncate">{item.status}</span>
                                  </Badge>
                                </Tooltip>
                              </td>

                              {/* Received Date */}
                              <td className="py-3 px-1.5 2xl:px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={receivedNptFull} side="top">
                                  <span className="block w-full min-w-0 truncate font-mono text-[11px] text-[var(--ink-2)] whitespace-nowrap">
                                    {receivedNptDate}
                                  </span>
                                </Tooltip>
                              </td>

                              {/* SMS Status */}
                              <td className="py-3 px-1.5 2xl:px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={smsStatusLabel} side="top">
                                  {hasSent ? (
                                    <Badge
                                      variant="outline"
                                      className="inline-flex max-w-full overflow-hidden text-[10px] px-1.5 py-0 bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30"
                                    >
                                      <span className="truncate">{smsStatusLabel}</span>
                                    </Badge>
                                  ) : (
                                    <Badge
                                      variant="outline"
                                      className="inline-flex max-w-full overflow-hidden text-[10px] px-1.5 py-0 bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30"
                                    >
                                      <span className="truncate">{smsStatusLabel}</span>
                                    </Badge>
                                  )}
                                </Tooltip>
                              </td>

                              {/* Action Buttons */}
                              <td className="py-3 px-1.5 2xl:px-2 text-right overflow-hidden align-middle">
                                <div className="inline-flex items-center justify-end gap-1 2xl:gap-1.5 max-w-full">
                                  {isReadOnly ? (
                                    <Badge variant="outline" className="text-[10px] text-[var(--ink-2)] bg-[var(--raised)] border-[var(--line)] shrink-0">
                                      Audit Only
                                    </Badge>
                                  ) : (
                                    <>
                                      <Tooltip content="Send Received Confirmation SMS" side="top">
                                        <Button
                                          size="sm"
                                          className="h-7 gap-1 text-[11px] font-bold px-2 bg-cyan-600 hover:bg-cyan-700 text-white shadow-xs shrink-0"
                                          onClick={() => handleOpenNotificationModal(item, 'DEVICE_RECEIVED')}
                                        >
                                          <Smartphone className="size-3.5 shrink-0" />
                                          <span>Send SMS</span>
                                        </Button>
                                      </Tooltip>

                                      <Tooltip content="Send WhatsApp Confirmation" side="top">
                                        <Button
                                          size="sm"
                                          variant="outline"
                                          className="h-7 gap-1 text-[11px] font-bold px-2 border-[var(--ok)]/30 text-[var(--ok)] hover:bg-[var(--ok-soft)] shrink-0"
                                          onClick={() => handleDirectWhatsApp(item, 'DEVICE_RECEIVED')}
                                        >
                                          <MessageSquare className="size-3.5 text-[var(--ok)] shrink-0" />
                                          <span>WhatsApp</span>
                                        </Button>
                                      </Tooltip>
                                    </>
                                  )}

                                  <Tooltip content="View Repair Ticket Details" side="top">
                                    <Button
                                      size="sm"
                                      variant="ghost"
                                      className="h-7 w-7 text-xs text-[var(--ink-2)] hover:text-[var(--ink)] p-0 shrink-0"
                                      onClick={() => navigate(`/dashboard/repairs/${item.id}`)}
                                      aria-label={`View repair #${item.repairNumber}`}
                                    >
                                      <Eye className="size-3.5 shrink-0" />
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
                </>
              )}

              {/* Pagination Controls (35 records/page) */}
              {!(receivedLoading && receivedList.length === 0) && receivedTotal > 0 && (
                <div className="p-3 sm:p-4 border-t border-[var(--line)]">
                  <Pagination
                    currentPage={receivedPage}
                    totalItems={receivedTotal}
                    pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                    onPageChange={(nextPage) => {
                      const bounded = clampPage(nextPage, receivedTotal, DEFAULT_DASHBOARD_PAGE_SIZE);
                      if (bounded !== receivedPage) {
                        setReceivedPage(bounded);
                        scrollToTableTopIfNeeded(receivedTableTopRef);
                      }
                    }}
                    disabled={receivedLoading}
                    itemLabel="device"
                    itemsLabel="devices"
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------------------------------------------- */}
        {/* TAB 3: AWAITING CONFIRMATION QUEUE                   */}
        {/* ---------------------------------------------------- */}
        <TabsContent value="CONFIRMATION" className="space-y-4 pt-1 min-w-0">
          <Card ref={confirmTableTopRef} className="border-[var(--line)] bg-[var(--surface)] shadow-xs min-w-0 overflow-hidden scroll-mt-4">
            <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <CardTitle className="text-base font-bold text-[var(--ink)] flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-[var(--warn)] shrink-0" />
                  <span className="break-words">Awaiting Staff Delivery Confirmation ({!confirmLoaded && confirmError ? '—' : pendingConfirmationsTotal})</span>
                  {pendingConfirmationsLoading && pendingConfirmationsList.length > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--info)] ml-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Updating...
                    </span>
                  )}
                </CardTitle>
                <CardDescription className="text-xs">
                  When Windows Phone Link or WhatsApp is opened, the app cannot detect when the OS 'Send' button is pressed. Staff must verify delivery here.
                </CardDescription>
              </div>

              <div className="flex items-center gap-2.5 shrink-0 self-start sm:self-auto">
                {!(pendingConfirmationsLoading && pendingConfirmationsList.length === 0) && pendingConfirmationsTotal > 0 && (
                  <div className="text-xs text-[var(--ink-3)] whitespace-nowrap tabular-nums">
                    Page {confirmPage} of {confirmTotalPages}
                  </div>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={fetchPendingConfirmations}
                  disabled={pendingConfirmationsLoading}
                  className="h-8 text-xs border-[var(--line)] shrink-0"
                >
                  <RefreshCw className={cn("w-3 h-3 mr-1.5", pendingConfirmationsLoading && "animate-spin")} />
                  Refresh Queue
                </Button>
              </div>
            </CardHeader>

            <CardContent className="min-w-0">
              {confirmError && pendingConfirmationsList.length > 0 && (
                <div className="mb-3">
                  <ErrorState
                    inline
                    message={confirmError.message}
                    onRetry={confirmError.forbidden ? undefined : () => fetchPendingConfirmations()}
                    isRetrying={pendingConfirmationsLoading}
                  />
                </div>
              )}
              {pendingConfirmationsLoading && pendingConfirmationsList.length === 0 ? (
                <div className="py-1">
                  <SmsCenterTableSkeleton
                    variant="CONFIRMATION"
                    rows={4}
                    isCollapsed={isCollapsed}
                    isReadOnly={isReadOnly}
                  />
                </div>
              ) : confirmError && pendingConfirmationsList.length === 0 ? (
                <ErrorState
                  compact
                  title="Couldn't load confirmation queue"
                  message={confirmError.message}
                  onRetry={confirmError.forbidden ? undefined : () => fetchPendingConfirmations()}
                />
              ) : pendingConfirmationsList.length === 0 ? (
                <div className="py-16 text-center text-xs text-[var(--ink-3)] bg-[var(--ok-soft)] rounded-xl border border-dashed border-[var(--ok)]/30 space-y-2 p-4">
                  <CheckCircle2 className="w-8 h-8 text-[var(--ok)] mx-auto" />
                  <p className="font-semibold text-[var(--ink-2)]">All launched notifications have been verified!</p>
                  <p className="text-[11px] text-[var(--ink-2)]">There are no messages currently waiting for staff confirmation.</p>
                </div>
              ) : (
                <>
                  {/* Mobile & Compact Tablet Cards */}
                  <div
                    className={cn(
                      isCollapsed ? 'lg:hidden' : 'xl:hidden',
                      'grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0 transition-opacity',
                      pendingConfirmationsLoading && 'opacity-70'
                    )}
                  >
                    {pendingConfirmationsList.map((item) => {
                      const isWa = item.channel === 'WHATSAPP';
                      const launchedRaw = item.openedAt || item.createdAt;
                      const launchedShort = launchedRaw ? formatNepalTime(launchedRaw) || '—' : '—';
                      const launchedFull = launchedRaw ? formatNepalDateTime(launchedRaw) : '—';

                      return (
                        <div
                          key={item.id}
                          className="rounded-2xl border border-[var(--warn)]/30 bg-[var(--warn-soft)] p-3.5 space-y-3 min-w-0"
                        >
                          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--line)]">
                            <button
                              type="button"
                              className="font-mono text-xs font-bold text-[var(--info)] hover:underline cursor-pointer"
                              onClick={() => navigate(`/dashboard/repairs/${item.repairId}`)}
                            >
                              #{item.repairNumber}
                            </button>
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px] font-bold shrink-0',
                                isWa
                                  ? 'text-[var(--ok)] bg-[var(--ok-soft)] border-[var(--ok)]/30'
                                  : 'text-[var(--info)] bg-[var(--info-soft)] border-[var(--info)]/30'
                              )}
                            >
                              {isWa ? 'WhatsApp' : 'Phone Link / SMS'}
                            </Badge>
                          </div>

                          <div className="flex items-start justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              <Tooltip content={item.customerName} side="top">
                                <div className="font-semibold text-[var(--ink)] truncate">
                                  {item.customerName}
                                </div>
                              </Tooltip>
                              <div className="font-mono text-[11px] text-[var(--ink-2)] tabular-nums">
                                {item.customerPhoneNormalized || item.customerPhoneRaw}
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-[11px] font-medium text-[var(--ink-2)]">{item.senderStaffName}</div>
                              <Tooltip content={launchedFull} side="top">
                                <div className="text-[11px] font-mono text-[var(--ink-3)]">
                                  {launchedShort}
                                </div>
                              </Tooltip>
                            </div>
                          </div>

                          <div className="rounded-lg bg-[var(--surface)]/80 border border-[var(--line)] p-2.5 text-xs text-[var(--ink-2)] italic break-words">
                            "{item.messageContent}"
                          </div>

                          <div className="pt-2 border-t border-[var(--line)] flex flex-wrap items-center justify-end gap-1.5">
                            {isReadOnly ? (
                              <Badge variant="secondary" className="text-[10px] text-[var(--warn)] bg-[var(--warn-soft)] mr-auto">
                                Awaiting Staff Confirmation
                              </Badge>
                            ) : (
                              <>
                                <Button
                                  size="sm"
                                  className="h-9 min-h-[38px] flex-1 min-w-[104px] gap-1 text-xs font-bold px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
                                  onClick={() => handleInlineConfirm(item.id, 'STAFF_CONFIRMED_SENT')}
                                >
                                  <Check className="size-3.5 shrink-0" />
                                  <span>YES — Sent</span>
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-9 min-h-[38px] flex-1 min-w-[108px] gap-1 text-xs font-semibold px-2.5 text-[var(--bad)] border-[var(--bad)]/30 hover:bg-[var(--bad-soft)]"
                                  onClick={() => handleInlineConfirm(item.id, 'FAILED')}
                                >
                                  <X className="size-3.5 shrink-0" />
                                  <span>NO — Not Sent</span>
                                </Button>
                                <Tooltip content="Cancel notification record" side="top">
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-9 min-h-[38px] text-xs text-[var(--ink-2)] hover:text-[var(--ink-2)] px-2.5"
                                    onClick={() => handleInlineConfirm(item.id, 'CANCELLED')}
                                  >
                                    Cancel
                                  </Button>
                                </Tooltip>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Fixed 7-Column Table */}
                  <div className={cn(isCollapsed ? 'hidden lg:block' : 'hidden xl:block', 'mts-table-scroll w-full min-w-0')}>
                    <table
                      className={cn(
                        'w-full table-fixed text-left text-xs border-collapse transition-opacity',
                        isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0',
                        pendingConfirmationsLoading && 'opacity-70'
                      )}
                    >
                      <colgroup>
                        <col className="w-[108px] xl:w-[118px]" />
                        <col className="w-[15%]" />
                        <col className="w-[116px] xl:w-[126px]" />
                        <col />
                        <col className="w-[12%]" />
                        <col className="w-[84px] xl:w-[92px]" />
                        <col className={isReadOnly ? 'w-[176px]' : 'w-[258px] xl:w-[270px]'} />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-[var(--line)] text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--ink-3)]">
                          <th className="py-2.5 px-2 whitespace-nowrap overflow-hidden">Repair #</th>
                          <th className="py-2.5 px-2 whitespace-nowrap overflow-hidden">Customer & Recipient</th>
                          <th className="py-2.5 px-2 whitespace-nowrap overflow-hidden">Channel</th>
                          <th className="py-2.5 px-2 whitespace-nowrap overflow-hidden">Message Preview</th>
                          <th className="py-2.5 px-2 whitespace-nowrap overflow-hidden">Opened By</th>
                          <th className="py-2.5 px-2 whitespace-nowrap overflow-hidden">Launched At</th>
                          <th className="py-2.5 px-2 text-right whitespace-nowrap overflow-hidden">Confirm Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)]">
                        {pendingConfirmationsList.map((item) => {
                          const isWa = item.channel === 'WHATSAPP';
                          const launchedRaw = item.openedAt || item.createdAt;
                          const launchedShort = launchedRaw ? formatNepalTime(launchedRaw) || '—' : '—';
                          const launchedFull = launchedRaw ? formatNepalDateTime(launchedRaw) : '—';

                          return (
                            <tr key={item.id} className="hover:bg-[var(--warn-soft)]">
                              <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={`Open repair #${item.repairNumber}`} side="top">
                                  <button
                                    type="button"
                                    className="block w-full min-w-0 truncate text-left font-mono text-[11px] font-bold text-[var(--info)] hover:underline cursor-pointer whitespace-nowrap"
                                    onClick={() => navigate(`/dashboard/repairs/${item.repairId}`)}
                                  >
                                    #{item.repairNumber}
                                  </button>
                                </Tooltip>
                              </td>
                              <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={item.customerName} side="top">
                                  <div className="font-semibold text-[var(--ink)] truncate min-w-0">
                                    {item.customerName}
                                  </div>
                                </Tooltip>
                                <div className="font-mono text-[11px] text-[var(--ink-2)] tabular-nums truncate min-w-0">
                                  {item.customerPhoneNormalized || item.customerPhoneRaw}
                                </div>
                              </td>
                              <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    'inline-flex max-w-full overflow-hidden text-[10px] font-bold px-1.5 py-0',
                                    isWa
                                      ? 'text-[var(--ok)] bg-[var(--ok-soft)] border-[var(--ok)]/30'
                                      : 'text-[var(--info)] bg-[var(--info-soft)] border-[var(--info)]/30'
                                  )}
                                >
                                  <span className="truncate">{isWa ? 'WhatsApp' : 'Phone Link / SMS'}</span>
                                </Badge>
                              </td>
                              <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={item.messageContent} side="top" maxWidth="360px">
                                  <span className="truncate block min-w-0 text-[var(--ink-2)] italic">
                                    "{item.messageContent}"
                                  </span>
                                </Tooltip>
                              </td>
                              <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={item.senderStaffName} side="top">
                                  <div className="truncate min-w-0 text-[var(--ink-2)]">
                                    {item.senderStaffName}
                                  </div>
                                </Tooltip>
                              </td>
                              <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={launchedFull} side="top">
                                  <span className="block w-full min-w-0 truncate text-[var(--ink-3)] text-[11px] font-mono whitespace-nowrap">
                                    {launchedShort}
                                  </span>
                                </Tooltip>
                              </td>
                              <td className="py-2.5 px-2 text-right overflow-hidden align-middle">
                                {isReadOnly ? (
                                  <Badge variant="secondary" className="text-[10px] text-[var(--warn)] bg-[var(--warn-soft)]">
                                    Awaiting Staff Confirmation
                                  </Badge>
                                ) : (
                                  <div className="inline-flex items-center justify-end gap-1 max-w-full">
                                    <Button
                                      size="sm"
                                      className="h-7 gap-1 text-[10.5px] font-bold px-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs shrink-0"
                                      onClick={() => handleInlineConfirm(item.id, 'STAFF_CONFIRMED_SENT')}
                                    >
                                      <Check className="size-3.5 shrink-0" />
                                      <span>YES — Sent</span>
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      className="h-7 gap-1 text-[10.5px] font-semibold px-2 text-[var(--bad)] border-[var(--bad)]/30 hover:bg-[var(--bad-soft)] shrink-0"
                                      onClick={() => handleInlineConfirm(item.id, 'FAILED')}
                                    >
                                      <X className="size-3.5 shrink-0" />
                                      <span>NO — Not Sent</span>
                                    </Button>
                                    <Tooltip content="Cancel notification record" side="top">
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-7 text-[10.5px] text-[var(--ink-3)] hover:text-[var(--ink-2)] px-1.5 shrink-0"
                                        onClick={() => handleInlineConfirm(item.id, 'CANCELLED')}
                                      >
                                        Cancel
                                      </Button>
                                    </Tooltip>
                                  </div>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {!(pendingConfirmationsLoading && pendingConfirmationsList.length === 0) && pendingConfirmationsTotal > 0 && (
                <Pagination
                  currentPage={confirmPage}
                  totalItems={pendingConfirmationsTotal}
                  pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                  onPageChange={(nextPage) => {
                    const bounded = clampPage(nextPage, pendingConfirmationsTotal, DEFAULT_DASHBOARD_PAGE_SIZE);
                    if (bounded !== confirmPage) {
                      setConfirmPage(bounded);
                      scrollToTableTopIfNeeded(confirmTableTopRef);
                    }
                  }}
                  disabled={pendingConfirmationsLoading}
                  itemLabel="notification"
                  itemsLabel="notifications"
                  className="mt-4"
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ---------------------------------------------------- */}
        {/* TAB 4: COMPLETE NOTIFICATION AUDIT HISTORY           */}
        {/* ---------------------------------------------------- */}
        <TabsContent value="HISTORY" className="space-y-4 pt-1 min-w-0">
          <Card ref={historyTableTopRef} className="border-[var(--line)] bg-[var(--surface)] shadow-xs min-w-0 overflow-hidden scroll-mt-4">
            <CardHeader className="pb-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="min-w-0">
                <CardTitle className="text-base font-bold text-[var(--ink)] flex items-center gap-2 flex-wrap">
                  <Clock className="w-4 h-4 text-[var(--info)] shrink-0" />
                  <span className="break-words">Notification Audit History ({!historyLoaded && historyError ? '—' : historyTotal})</span>
                  {historyLoading && historyList.length > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--info)] ml-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Updating...
                    </span>
                  )}
                  {!(historyLoading && historyList.length === 0) && historyTotal > 0 && (
                    <span className="text-xs font-normal text-[var(--ink-3)] tabular-nums ml-auto lg:ml-1">
                      Page {historyPage} of {historyTotalPages}
                    </span>
                  )}
                </CardTitle>
                <CardDescription className="text-xs">
                  Comprehensive log of all customer notification attempts, staff confirmations, and status transitions.
                </CardDescription>
              </div>

              <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:flex sm:items-center gap-2 w-full lg:w-auto min-w-0">
                <div className="relative min-[420px]:col-span-2 sm:col-span-1">
                  <Search className="w-3.5 h-3.5 text-[var(--ink-3)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    placeholder="Search logs..."
                    value={historySearch}
                    onChange={(e) => {
                      setHistorySearch(e.target.value);
                      setHistoryPage(1);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        if (historyPage !== 1) setHistoryPage(1);
                        else fetchHistory();
                      }
                    }}
                    className="h-9 sm:h-8 text-xs pl-8 w-full sm:w-48 bg-[var(--raised)]"
                  />
                </div>

                <select
                  value={historyStatusFilter}
                  onChange={(e) => {
                    setHistoryStatusFilter(e.target.value);
                    setHistoryPage(1);
                  }}
                  aria-label="Filter notification logs by status"
                  className="h-9 sm:h-8 text-xs rounded-md border border-[var(--line)] bg-[var(--raised)] px-2 text-[var(--ink-2)] w-full sm:w-auto"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="STAFF_CONFIRMED_SENT">Confirmed Sent</option>
                  <option value="PENDING">Pending / Draft</option>
                  <option value="FAILED">Failed</option>
                </select>

                <select
                  value={historyChannelFilter}
                  onChange={(e) => {
                    setHistoryChannelFilter(e.target.value);
                    setHistoryPage(1);
                  }}
                  aria-label="Filter notification logs by channel"
                  className="h-9 sm:h-8 text-xs rounded-md border border-[var(--line)] bg-[var(--raised)] px-2 text-[var(--ink-2)] w-full sm:w-auto"
                >
                  <option value="ALL">All Channels</option>
                  <option value="WINDOWS_PHONE_LINK">Phone Link</option>
                  <option value="SMS_PROTOCOL">SMS Protocol</option>
                  <option value="WHATSAPP">WhatsApp</option>
                </select>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (historyPage !== 1) {
                      setHistoryPage(1);
                    } else {
                      fetchHistory();
                    }
                  }}
                  className="h-9 sm:h-8 text-xs min-[420px]:col-span-2 sm:col-span-1 shrink-0"
                >
                  <Filter className="w-3 h-3 mr-1" />
                  Filter
                </Button>
              </div>
            </CardHeader>
            <CardContent className="min-w-0">
              {historyError && historyList.length > 0 && (
                <div className="mb-3">
                  <ErrorState
                    inline
                    message={historyError.message}
                    onRetry={historyError.forbidden ? undefined : () => fetchHistory()}
                    isRetrying={historyLoading}
                  />
                </div>
              )}
              {historyLoading && historyList.length === 0 ? (
                <div className="py-1">
                  <SmsCenterTableSkeleton
                    variant="HISTORY"
                    rows={6}
                    isCollapsed={isCollapsed}
                  />
                </div>
              ) : historyError && historyList.length === 0 ? (
                <ErrorState
                  compact
                  title="Couldn't load notification logs"
                  message={historyError.message}
                  onRetry={historyError.forbidden ? undefined : () => fetchHistory()}
                />
              ) : historyList.length === 0 ? (
                <div className="py-16 text-center text-xs text-[var(--ink-3)] bg-[var(--raised)] rounded-xl border border-dashed border-[var(--line)] p-4">
                  No notification logs found matching the filter criteria.
                </div>
              ) : (
                <>
                  {/* Mobile & Compact Tablet Cards */}
                  <div
                    className={cn(
                      isCollapsed ? 'lg:hidden' : 'xl:hidden',
                      'grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0 transition-opacity',
                      historyLoading && 'opacity-70'
                    )}
                  >
                    {historyList.map((item) => {
                      const isConfirmed = item.status === 'STAFF_CONFIRMED_SENT' || item.status === 'SENT';
                      const isFailed = item.status === 'FAILED';
                      const isWa = item.channel === 'WHATSAPP';
                      const timestampFull = item.createdAt ? formatNepalDateTime(item.createdAt) : '—';

                      return (
                        <div
                          key={item.id}
                          className="rounded-2xl border border-[var(--line)] bg-[var(--raised)] p-3.5 space-y-2.5 min-w-0"
                        >
                          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--line)]">
                            <button
                              type="button"
                              className="font-mono text-xs font-bold text-[var(--info)] hover:underline cursor-pointer"
                              onClick={() => navigate(`/dashboard/repairs/${item.repairId}`)}
                            >
                              #{item.repairNumber}
                            </button>
                            <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                              <Badge
                                variant="outline"
                                className={cn(
                                  'text-[10px]',
                                  isWa ? 'text-[var(--ok)] bg-[var(--ok-soft)] border-[var(--ok)]/30' : 'text-[var(--ink-2)]'
                                )}
                              >
                                {isWa ? 'WhatsApp' : item.channel?.replace(/_/g, ' ') || 'SMS'}
                              </Badge>
                              <Badge
                                variant="outline"
                                className={cn(
                                  'text-[10px] font-bold',
                                  isConfirmed
                                    ? 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30'
                                    : isFailed
                                    ? 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30'
                                    : 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]'
                                )}
                              >
                                {item.status.replace(/_/g, ' ')}
                              </Badge>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 text-xs">
                            <Tooltip content={item.customerName} side="top">
                              <span className="font-semibold text-[var(--ink)] truncate">
                                {item.customerName}
                              </span>
                            </Tooltip>
                            <span className="font-mono text-[11px] text-[var(--ink-2)] tabular-nums shrink-0">
                              {item.customerPhoneNormalized || item.customerPhoneRaw}
                            </span>
                          </div>

                          <div className="rounded-lg bg-[var(--surface)]/80 border border-[var(--line)] p-2.5 text-xs text-[var(--ink-2)] italic break-words">
                            "{item.messageContent}"
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--line)] text-[11px] text-[var(--ink-2)]">
                            <Tooltip content={`${item.senderStaffName || ''} (${item.senderStaffRole || ''})`} side="top">
                              <span className="truncate">
                                {item.senderStaffName} ({item.senderStaffRole})
                              </span>
                            </Tooltip>
                            <span className="font-mono text-[var(--ink-3)] shrink-0">{timestampFull}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Fixed 8-Column Table */}
                  <div className={cn(isCollapsed ? 'hidden lg:block' : 'hidden xl:block', 'mts-table-scroll w-full min-w-0')}>
                    <table
                      className={cn(
                        'w-full table-fixed text-left text-xs border-collapse transition-opacity',
                        isCollapsed ? 'lg:min-w-0' : 'xl:min-w-0',
                        historyLoading && 'opacity-70'
                      )}
                    >
                      <colgroup>
                        <col className="w-[106px] xl:w-[116px]" />
                        <col className="w-[12%]" />
                        <col className="w-[118px] xl:w-[126px]" />
                        <col className="w-[92px] xl:w-[102px]" />
                        <col className="w-[132px] xl:w-[146px]" />
                        <col className="w-[13%]" />
                        <col />
                        <col className="w-[116px] xl:w-[128px]" />
                      </colgroup>
                      <thead>
                        <tr className="border-b border-[var(--line)] text-[10.5px] font-extrabold uppercase tracking-wider text-[var(--ink-3)]">
                          <th className="py-2.5 px-2 whitespace-nowrap overflow-hidden">Repair #</th>
                          <th className="py-2.5 px-2 whitespace-nowrap overflow-hidden">Customer</th>
                          <th className="py-2.5 px-2 whitespace-nowrap overflow-hidden">Phone</th>
                          <th className="py-2.5 px-1.5 whitespace-nowrap overflow-hidden">Channel</th>
                          <th className="py-2.5 px-1.5 whitespace-nowrap overflow-hidden">Status</th>
                          <th className="py-2.5 px-2 whitespace-nowrap overflow-hidden">Staff Member</th>
                          <th className="py-2.5 px-2 whitespace-nowrap overflow-hidden">Message Preview</th>
                          <th className="py-2.5 px-2 text-right whitespace-nowrap overflow-hidden">Timestamp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--line)]">
                        {historyList.map((item) => {
                          const isConfirmed = item.status === 'STAFF_CONFIRMED_SENT' || item.status === 'SENT';
                          const isFailed = item.status === 'FAILED';
                          const isWa = item.channel === 'WHATSAPP';
                          const timestampFull = item.createdAt ? formatNepalDateTime(item.createdAt) : '—';
                          const timestampCompact = item.createdAt
                            ? `${toNepalDateString(item.createdAt).slice(5)} ${formatNepalTime(item.createdAt)}`
                            : '—';
                          const phoneDisplay = item.customerPhoneNormalized || item.customerPhoneRaw;
                          const channelLabel = isWa ? 'WhatsApp' : item.channel?.replace(/_/g, ' ') || 'SMS';
                          const statusLabel = item.status.replace(/_/g, ' ');

                          return (
                            <tr key={item.id} className="hover:bg-[var(--raised)]">
                              <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={`Open repair #${item.repairNumber}`} side="top">
                                  <button
                                    type="button"
                                    className="block w-full min-w-0 truncate text-left font-mono text-[11px] font-bold text-[var(--info)] hover:underline cursor-pointer whitespace-nowrap"
                                    onClick={() => navigate(`/dashboard/repairs/${item.repairId}`)}
                                  >
                                    #{item.repairNumber}
                                  </button>
                                </Tooltip>
                              </td>
                              <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={item.customerName} side="top">
                                  <div className="font-medium text-[var(--ink)] truncate min-w-0">
                                    {item.customerName}
                                  </div>
                                </Tooltip>
                              </td>
                              <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={phoneDisplay} side="top">
                                  <span className="block w-full min-w-0 truncate font-mono text-[11px] text-[var(--ink-2)] whitespace-nowrap tabular-nums">
                                    {phoneDisplay}
                                  </span>
                                </Tooltip>
                              </td>
                              <td className="py-2.5 px-1.5 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={channelLabel} side="top">
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      'inline-flex max-w-full overflow-hidden text-[10px] px-1.5 py-0',
                                      isWa ? 'text-[var(--ok)] bg-[var(--ok-soft)] border-[var(--ok)]/30' : 'text-[var(--ink-2)]'
                                    )}
                                  >
                                    <span className="truncate">{channelLabel}</span>
                                  </Badge>
                                </Tooltip>
                              </td>
                              <td className="py-2.5 px-1.5 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={statusLabel} side="top">
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      'inline-flex max-w-full overflow-hidden text-[10px] font-bold px-1.5 py-0',
                                      isConfirmed
                                        ? 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30'
                                        : isFailed
                                        ? 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30'
                                        : 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]'
                                    )}
                                  >
                                    <span className="truncate">{statusLabel}</span>
                                  </Badge>
                                </Tooltip>
                              </td>
                              <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={`${item.senderStaffName || ''} (${item.senderStaffRole || ''})`} side="top">
                                  <div className="truncate min-w-0 text-[var(--ink-2)]">
                                    {item.senderStaffName} ({item.senderStaffRole})
                                  </div>
                                </Tooltip>
                              </td>
                              <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                                <Tooltip content={item.messageContent} side="top" maxWidth="360px">
                                  <div className="truncate min-w-0 text-[var(--ink-2)] italic">
                                    "{item.messageContent}"
                                  </div>
                                </Tooltip>
                              </td>
                              <td className="py-2.5 px-2 text-right overflow-hidden min-w-0 align-middle">
                                <Tooltip content={timestampFull} side="top">
                                  <span className="block w-full min-w-0 truncate text-[var(--ink-3)] text-[11px] font-mono whitespace-nowrap">
                                    {timestampCompact}
                                  </span>
                                </Tooltip>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              {!(historyLoading && historyList.length === 0) && historyTotal > 0 && (
                <Pagination
                  currentPage={historyPage}
                  totalItems={historyTotal}
                  pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                  onPageChange={(nextPage) => {
                    const bounded = clampPage(nextPage, historyTotal, DEFAULT_DASHBOARD_PAGE_SIZE);
                    if (bounded !== historyPage) {
                      setHistoryPage(bounded);
                      scrollToTableTopIfNeeded(historyTableTopRef);
                    }
                  }}
                  disabled={historyLoading}
                  itemLabel="log"
                  itemsLabel="logs"
                  className="mt-4"
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Reusable Send & Preview Modal */}
      {modalRepair && (
        <SendSmsModal
          open={isModalOpen}
          onOpenChange={(val) => {
            setIsModalOpen(val);
            if (!val) {
              fetchStats();
              if (activeTab === 'REPAIRED') fetchRepairedDevices();
              if (activeTab === 'RECEIVED') fetchReceivedDevices();
              if (activeTab === 'HISTORY') fetchHistory();
            }
          }}
          repair={modalRepair}
          defaultNotificationType={modalNotificationType}
          onSuccess={() => {
            fetchStats();
            if (activeTab === 'REPAIRED') fetchRepairedDevices();
            if (activeTab === 'RECEIVED') fetchReceivedDevices();
            if (activeTab === 'HISTORY') fetchHistory();
          }}
        />
      )}

      {/* Interactive Metric Records Dialog for Clickable KPI Cards */}
      <Dialog open={isMetricModalOpen} onOpenChange={setIsMetricModalOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col p-0 overflow-hidden bg-[var(--surface)] border-[var(--line)]">
          <DialogHeader className="p-4 sm:p-5 pb-3 border-b border-[var(--line)]">
            <div className="flex items-center justify-between gap-3 pr-6">
              <div>
                <DialogTitle className="text-base sm:text-lg font-bold text-[var(--ink)] flex items-center gap-2">
                  <span>{activeMetricTitle || 'Metric Records'}</span>
                  <Badge variant="secondary" className="text-xs px-2 py-0.5 font-mono bg-[var(--info-soft)] text-[var(--info)]">
                    {metricRecordsTotal} {metricRecordsTotal === 1 ? 'record' : 'records'}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-[var(--ink-2)] mt-1">
                  {activeMetricSubtitle} • Period: <span className="font-semibold text-[var(--ink-2)]">{globalPreset === 'ALL' ? 'All Time' : globalPreset.replace('_', ' ')} (Asia/Kathmandu)</span>
                </DialogDescription>
              </div>
            </div>

            {/* Filter Bar inside Modal */}
            <div className="flex flex-wrap items-center gap-2 pt-3">
              <div className="relative flex-1 min-w-[180px]">
                <Search className="w-3.5 h-3.5 text-[var(--ink-3)] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Search by customer, phone, repair #, staff..."
                  value={metricSearch}
                  onChange={(e) => setMetricSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && selectedMetric) {
                      setMetricRecordsPage(1);
                      fetchMetricRecords(selectedMetric, globalPreset, metricSearch, 1);
                    }
                  }}
                  className="h-8 text-xs pl-8 bg-[var(--raised)] border-[var(--line)]"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (selectedMetric) {
                      setMetricRecordsPage(1);
                      fetchMetricRecords(selectedMetric, globalPreset, metricSearch, 1);
                    }
                  }}
                  className="h-8 text-xs shrink-0"
                >
                  <Search className="w-3 h-3 mr-1" />
                  Filter
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setMetricSearch('');
                    if (selectedMetric) {
                      setMetricRecordsPage(1);
                      fetchMetricRecords(selectedMetric, globalPreset, '', 1);
                    }
                  }}
                  className="h-8 text-xs shrink-0 text-[var(--ink-2)]"
                >
                  Clear
                </Button>
              </div>
            </div>
          </DialogHeader>

          {/* Modal Body / Table */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-5 min-h-0">
            {metricRecordsLoading && metricRecords.length === 0 ? (
              <div className="py-1">
                <SmsMetricModalSkeleton rows={6} />
              </div>
            ) : metricRecords.length === 0 ? (
              <div className="py-12 text-center text-xs text-[var(--ink-3)] bg-[var(--raised)] rounded-xl border border-dashed border-[var(--line)] space-y-1.5 p-4">
                <AlertCircle className="w-6 h-6 text-[var(--ink-3)] mx-auto" />
                <p className="font-semibold text-[var(--ink-2)]">No records found for this metric</p>
                <p className="text-[11px] text-[var(--ink-2)]">
                  {metricSearch ? 'No matches for your search query. Try clearing the search filter.' : 'There are no notification logs matching this metric in the selected period.'}
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Cards (< md) */}
                <div className={cn('md:hidden space-y-2.5 transition-opacity', metricRecordsLoading && 'opacity-70')}>
                  {metricRecords.map((item) => {
                    const isWa = item.channel === 'WHATSAPP';
                    const isConfirmed = item.status === 'STAFF_CONFIRMED_SENT' || item.status === 'SENT';
                    const isDelivered = item.status === 'DELIVERED';
                    const isFailed = item.status === 'FAILED';
                    const timestamp = item.confirmedAt || item.sentAt || item.initiatedAt || item.createdAt;
                    const timestampFull = timestamp ? formatNepalDateTime(timestamp) : '—';

                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-[var(--line)] bg-[var(--raised)] p-3 space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            className="font-mono font-bold text-[var(--info)] hover:underline cursor-pointer"
                            onClick={() => {
                              setIsMetricModalOpen(false);
                              navigate(`/dashboard/repairs/${item.repairId}`);
                            }}
                          >
                            #{item.repairNumber || 'N/A'}
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px] font-medium',
                                isWa
                                  ? 'text-[var(--ok)] bg-[var(--ok-soft)] border-[var(--ok)]/30'
                                  : 'text-[var(--brand)] bg-[var(--brand-soft)] border-[var(--brand)]/30'
                              )}
                            >
                              {isWa ? 'WhatsApp' : 'SMS'}
                            </Badge>
                            <Badge
                              variant="outline"
                              className={cn(
                                'text-[10px] font-bold',
                                isConfirmed || isDelivered
                                  ? 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30'
                                  : isFailed
                                  ? 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30'
                                  : 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30'
                              )}
                            >
                              {item.status?.replace(/_/g, ' ') || 'UNKNOWN'}
                            </Badge>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[var(--ink)] truncate">{item.customerName || 'Customer'}</span>
                          <span className="font-mono text-[11px] text-[var(--ink-2)] tabular-nums shrink-0">{item.customerPhoneNormalized || item.customerPhoneRaw || '—'}</span>
                        </div>

                        <div className="rounded-lg bg-[var(--surface)]/80 border border-[var(--line)] p-2 text-[11px] text-[var(--ink-2)] italic break-words">
                          "{item.messageContent || '—'}"
                        </div>

                        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--ink-2)]">
                          <span className="truncate">{item.senderStaffName || 'Staff'}</span>
                          <span className="font-mono shrink-0">{timestampFull}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop 7-Column Fixed Table (md+) */}
                <div className="hidden md:block mts-table-scroll rounded-lg border border-[var(--line)]">
                  <table className={cn('w-full table-fixed text-left text-xs border-collapse transition-opacity', metricRecordsLoading && 'opacity-70')}>
                    <colgroup>
                      <col className="w-[106px]" />
                      <col className="w-[17%]" />
                      <col className="w-[82px]" />
                      <col className="w-[120px]" />
                      <col className="w-[14%]" />
                      <col />
                      <col className="w-[116px]" />
                    </colgroup>
                    <thead className="bg-[var(--raised)] text-[10px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] border-b border-[var(--line)]">
                      <tr>
                        <th className="py-2 px-2.5 whitespace-nowrap overflow-hidden">Repair #</th>
                        <th className="py-2 px-2.5 whitespace-nowrap overflow-hidden">Customer</th>
                        <th className="py-2 px-2 whitespace-nowrap overflow-hidden">Channel</th>
                        <th className="py-2 px-2 whitespace-nowrap overflow-hidden">Status</th>
                        <th className="py-2 px-2 whitespace-nowrap overflow-hidden">Staff</th>
                        <th className="py-2 px-2 whitespace-nowrap overflow-hidden">Message</th>
                        <th className="py-2 px-2.5 text-right whitespace-nowrap overflow-hidden">Timestamp</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--line)]">
                      {metricRecords.map((item) => {
                        const isWa = item.channel === 'WHATSAPP';
                        const isConfirmed = item.status === 'STAFF_CONFIRMED_SENT' || item.status === 'SENT';
                        const isDelivered = item.status === 'DELIVERED';
                        const isFailed = item.status === 'FAILED';
                        const timestamp = item.confirmedAt || item.sentAt || item.initiatedAt || item.createdAt;
                        const timestampFull = timestamp ? formatNepalDateTime(timestamp) : '—';
                        const timestampCompact = timestamp
                          ? `${toNepalDateString(timestamp).slice(5)} ${formatNepalTime(timestamp)}`
                          : '—';

                        return (
                          <tr key={item.id} className="hover:bg-[var(--raised)] transition-colors">
                            <td className="py-2.5 px-2.5 overflow-hidden min-w-0 align-middle">
                              <Tooltip content={`Open repair #${item.repairNumber || 'N/A'}`} side="top">
                                <button
                                  type="button"
                                  className="block w-full min-w-0 truncate text-left font-mono text-[11px] font-bold text-[var(--info)] hover:underline cursor-pointer whitespace-nowrap"
                                  onClick={() => {
                                    setIsMetricModalOpen(false);
                                    navigate(`/dashboard/repairs/${item.repairId}`);
                                  }}
                                >
                                  #{item.repairNumber || 'N/A'}
                                </button>
                              </Tooltip>
                            </td>
                            <td className="py-2.5 px-2.5 overflow-hidden min-w-0 align-middle">
                              <Tooltip content={item.customerName || 'Customer'} side="top">
                                <div className="font-semibold text-[var(--ink)] truncate min-w-0">{item.customerName || 'Customer'}</div>
                              </Tooltip>
                              <div className="font-mono text-[11px] text-[var(--ink-2)] tabular-nums truncate min-w-0">{item.customerPhoneNormalized || item.customerPhoneRaw || '—'}</div>
                            </td>
                            <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                              <Badge
                                variant="outline"
                                className={cn(
                                  'inline-flex max-w-full overflow-hidden text-[10px] font-medium px-1.5 py-0',
                                  isWa
                                    ? 'text-[var(--ok)] bg-[var(--ok-soft)] border-[var(--ok)]/30'
                                    : 'text-[var(--brand)] bg-[var(--brand-soft)] border-[var(--brand)]/30'
                                )}
                              >
                                <span className="truncate">{isWa ? 'WhatsApp' : 'SMS'}</span>
                              </Badge>
                            </td>
                            <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                              <Tooltip content={item.status?.replace(/_/g, ' ') || 'UNKNOWN'} side="top">
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    'inline-flex max-w-full overflow-hidden text-[10px] font-bold px-1.5 py-0',
                                    isConfirmed || isDelivered
                                      ? 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30'
                                      : isFailed
                                      ? 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30'
                                      : 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30'
                                  )}
                                >
                                  <span className="truncate">{item.status?.replace(/_/g, ' ') || 'UNKNOWN'}</span>
                                </Badge>
                              </Tooltip>
                            </td>
                            <td className="py-2.5 px-2 text-[var(--ink-2)] overflow-hidden min-w-0 align-middle">
                              <Tooltip content={item.senderStaffName || 'Staff'} side="top">
                                <div className="truncate min-w-0">{item.senderStaffName || 'Staff'}</div>
                              </Tooltip>
                              <div className="text-[10px] text-[var(--ink-3)] truncate min-w-0">{item.senderStaffRole || ''}</div>
                            </td>
                            <td className="py-2.5 px-2 overflow-hidden min-w-0 align-middle">
                              <div className="flex items-center gap-1 min-w-0">
                                <span className="truncate min-w-0 text-[var(--ink-2)] italic text-[11px]" title={item.messageContent}>
                                  "{item.messageContent || '—'}"
                                </span>
                                {item.messageContent && (
                                  <Tooltip content="Copy text" side="top">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard.writeText(item.messageContent);
                                        toast.success('Message copied!');
                                      }}
                                      className="text-[var(--ink-3)] hover:text-[var(--ink-2)] shrink-0 p-1 cursor-pointer"
                                      aria-label="Copy message content"
                                    >
                                      <Copy className="w-3 h-3 shrink-0" />
                                    </button>
                                  </Tooltip>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-2.5 text-right text-[11px] font-mono text-[var(--ink-2)] whitespace-nowrap overflow-hidden min-w-0 align-middle">
                              <Tooltip content={timestampFull} side="top">
                                <span className="block truncate">{timestampCompact}</span>
                              </Tooltip>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {/* Modal Footer with Pagination */}
          <div className="p-3 sm:p-4 border-t border-[var(--line)] bg-[var(--raised)] flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs">
            <span className="text-[var(--ink-2)]">
              Showing {metricRecordsTotal === 0 ? 0 : (metricRecordsPage - 1) * 15 + 1}–{Math.min(metricRecordsPage * 15, metricRecordsTotal)} of {metricRecordsTotal} total entries
            </span>
            <div className="flex items-center gap-1.5 flex-wrap justify-center">
              <Button
                size="sm"
                variant="outline"
                disabled={metricRecordsPage <= 1 || metricRecordsLoading}
                onClick={() => {
                  if (selectedMetric && metricRecordsPage > 1) {
                    const prev = metricRecordsPage - 1;
                    setMetricRecordsPage(prev);
                    fetchMetricRecords(selectedMetric, globalPreset, metricSearch, prev);
                  }
                }}
                className="h-7 text-xs"
              >
                <ChevronLeft className="w-3 h-3 mr-1" />
                Previous
              </Button>
              <span className="font-mono text-[var(--ink-2)]">
                Page {metricRecordsPage} of {Math.max(1, Math.ceil(metricRecordsTotal / 15))}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={metricRecordsPage * 15 >= metricRecordsTotal || metricRecordsLoading}
                onClick={() => {
                  if (selectedMetric) {
                    const next = metricRecordsPage + 1;
                    setMetricRecordsPage(next);
                    fetchMetricRecords(selectedMetric, globalPreset, metricSearch, next);
                  }
                }}
                className="h-7 text-xs"
              >
                Next
                <ChevronRight className="w-3 h-3 ml-1" />
              </Button>
              <Button
                size="sm"
                onClick={() => setIsMetricModalOpen(false)}
                className="h-7 text-xs bg-[var(--brand-fill)] text-[var(--on-brand)] ml-1"
              >
                Close
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
