import React, { useState, useEffect, useRef } from 'react';
import { 
  ShieldCheck, 
  Users, 
  Laptop, 
  Activity, 
  KeyRound, 
  RefreshCw, 
  Radio, 
  AlertTriangle,
  FileDown,
  Lock,
  ChevronRight
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { toast } from 'sonner';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';

// Subcomponents
import SecurityMetricsSummary from '@/components/security/SecurityMetricsSummary';
import ActiveStaffSurveillance from '@/components/security/ActiveStaffSurveillance';
import DeviceControlRegistry from '@/components/security/DeviceControlRegistry';
import ActivityTimelineSurveillance from '@/components/security/ActivityTimelineSurveillance';
import AccessRequestsManager from '@/components/security/AccessRequestsManager';

export default function SecuritySurveillance() {
  const { user: currentUser } = useAuthStore();
  const [activeTab, setActiveTab] = useState<'staff' | 'devices' | 'timeline' | 'requests'>('staff');

  // Stats state
  const [stats, setStats] = useState({
    totalStaff: 0,
    activeStaffNow: 0,
    totalDevices: 0,
    blockedDevices: 0,
    securityAlertsCount: 0,
    pendingAccessRequests: 0,
  });
  const [statsLoading, setStatsLoading] = useState(true);

  // Staff state
  const [staff, setStaff] = useState<any[]>([]);
  const [staffLoading, setStaffLoading] = useState(true);

  // Devices state
  const [devices, setDevices] = useState<any[]>([]);
  const [devicesLoading, setDevicesLoading] = useState(true);
  const [selectedDeviceUserFilter, setSelectedDeviceUserFilter] = useState<string | null>(null);

  // Access Requests state
  const [requests, setRequests] = useState<any[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const prevPendingRequests = useRef<number>(0);

  // Timeline selected user
  const [timelineUserId, setTimelineUserId] = useState<string | null>(null);

  const [refreshing, setRefreshing] = useState(false);

  // Sequence guards to prevent out-of-order async responses overwriting newer state
  const statsSeqRef = useRef(0);
  const staffSeqRef = useRef(0);
  const devicesSeqRef = useRef(0);
  const requestsSeqRef = useRef(0);

  const fetchStats = async () => {
    const seq = ++statsSeqRef.current;
    try {
      const res = await api.get('/security/stats');
      if (seq !== statsSeqRef.current) return;
      if (res && res.success && res.stats) {
        setStats(res.stats);
      }
    } catch (err) {
      if (seq === statsSeqRef.current) {
        console.warn('[SECURITY STATS ERROR]', err);
      }
    } finally {
      if (seq === statsSeqRef.current) {
        setStatsLoading(false);
      }
    }
  };

  const fetchStaff = async (silent = false) => {
    const seq = ++staffSeqRef.current;
    if (!silent) setStaffLoading(true);
    try {
      const res = await api.get('/security/active-staff');
      if (seq !== staffSeqRef.current) return;
      if (res && res.success) {
        setStaff(res.staff || []);
      }
    } catch (err: any) {
      if (seq === staffSeqRef.current && !silent) {
        toast.error('Failed to load active staff surveillance data.');
      }
    } finally {
      if (seq === staffSeqRef.current && !silent) {
        setStaffLoading(false);
      }
    }
  };

  const fetchDevices = async (silent = false) => {
    const seq = ++devicesSeqRef.current;
    if (!silent) setDevicesLoading(true);
    try {
      const res = await api.get('/security/devices');
      if (seq !== devicesSeqRef.current) return;
      if (res && res.success) {
        setDevices(res.devices || []);
      }
    } catch (err: any) {
      if (seq === devicesSeqRef.current && !silent) {
        toast.error('Failed to load device control registry.');
      }
    } finally {
      if (seq === devicesSeqRef.current && !silent) {
        setDevicesLoading(false);
      }
    }
  };

  const fetchRequests = async (silent = false) => {
    const seq = ++requestsSeqRef.current;
    if (!silent) setRequestsLoading(true);
    try {
      const res = await api.get('/security/access-requests');
      if (seq !== requestsSeqRef.current) return;
      if (res && res.success) {
        const reqs = res.requests || [];
        const pendingCount = reqs.filter((r: any) => r.status === 'PENDING').length;
        if (silent && prevPendingRequests.current < pendingCount) {
          toast.info('🔔 New Access Request submitted!');
        }
        prevPendingRequests.current = pendingCount;
        setRequests(reqs);
      }
    } catch (err: any) {
      if (seq === requestsSeqRef.current && !silent) {
        toast.error('Failed to load access requests.');
      }
    } finally {
      if (seq === requestsSeqRef.current && !silent) {
        setRequestsLoading(false);
      }
    }
  };

  const loadAll = async (silent = false) => {
    await Promise.all([
      fetchStats(),
      fetchStaff(silent),
      fetchDevices(silent),
      fetchRequests(silent),
    ]);
  };

  useEffect(() => {
    loadAll(false);
  }, []);

  // Real-time synchronization
  useRealtimeSync(['user', 'approveddevice', 'auditlog', 'accessrequest', 'session'], () => {
    loadAll(true);
  });

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await loadAll(true);
    setRefreshing(false);
    toast.success('Security & Surveillance data synchronized.');
  };

  const handleInspectUserDevices = (userId: string) => {
    setSelectedDeviceUserFilter(userId);
    setActiveTab('devices');
  };

  const handleSelectUserTimeline = (userId: string) => {
    setTimelineUserId(userId);
    setActiveTab('timeline');
  };

  return (
    <div id="security-surveillance-page" className="space-y-5 sm:space-y-6 w-full min-w-0 max-w-full overflow-x-clip">
      {/* Header Banner */}
      <div className="mts-surface-card flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-xl border border-slate-200/80 dark:border-slate-800 shadow-xs min-w-0">
        <div className="min-w-0 flex-1">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <div className="p-2 bg-blue-600 text-white rounded-lg shadow-xs shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="text-base sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight break-words leading-snug">
                Security &amp; Activity Surveillance Center
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed break-words">
                Authoritative staff presence, device restrictions, hardware telemetry, and real-time audit logging.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
          <Button
            id="global-surveillance-refresh-btn"
            variant="outline"
            size="sm"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="mts-btn-secondary h-9 text-xs bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 w-full sm:w-auto justify-center"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 shrink-0 ${refreshing ? 'animate-spin motion-reduce:animate-none' : ''}`} />
            {refreshing ? 'Syncing...' : 'Sync Live Telemetry'}
          </Button>
        </div>
      </div>

      {/* 5-Metric Command Center Summary Bar */}
      <SecurityMetricsSummary stats={stats} loading={statsLoading} />

      {/* Tabbed Interactive Control Panels */}
      <Tabs value={activeTab} onValueChange={(val: any) => setActiveTab(val)} className="space-y-4 min-w-0 w-full">
        <TabsList className="mts-surface-secondary bg-slate-100/80 dark:bg-slate-800/80 p-1 rounded-xl h-auto w-full border border-slate-200/70 dark:border-slate-700 grid grid-cols-1 min-[420px]:grid-cols-2 md:grid-cols-4 gap-1 min-w-0">
          <TabsTrigger
            id="tab-trigger-staff"
            value="staff"
            className="py-2 px-3 text-xs font-semibold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-blue-700 dark:data-[state=active]:text-blue-400 data-[state=active]:shadow-xs rounded-lg flex items-center justify-center gap-2 min-w-0"
          >
            <Users className="w-4 h-4 shrink-0" />
            <span className="truncate tabular-nums">Active Staff ({staff.filter(s => s.presenceStatus === 'ONLINE').length} Online)</span>
          </TabsTrigger>

          <TabsTrigger
            id="tab-trigger-devices"
            value="devices"
            className="py-2 px-3 text-xs font-semibold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-indigo-700 dark:data-[state=active]:text-indigo-400 data-[state=active]:shadow-xs rounded-lg flex items-center justify-center gap-2 min-w-0"
          >
            <Laptop className="w-4 h-4 shrink-0" />
            <span className="truncate tabular-nums">Device Control ({devices.length})</span>
          </TabsTrigger>

          <TabsTrigger
            id="tab-trigger-timeline"
            value="timeline"
            className="py-2 px-3 text-xs font-semibold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-blue-700 dark:data-[state=active]:text-blue-400 data-[state=active]:shadow-xs rounded-lg flex items-center justify-center gap-2 min-w-0"
          >
            <Activity className="w-4 h-4 shrink-0" />
            <span className="truncate">Activity Timeline</span>
          </TabsTrigger>

          <TabsTrigger
            id="tab-trigger-requests"
            value="requests"
            className="py-2 px-3 text-xs font-semibold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-900 data-[state=active]:text-emerald-700 dark:data-[state=active]:text-emerald-400 data-[state=active]:shadow-xs rounded-lg flex items-center justify-center gap-2 relative min-w-0"
          >
            <KeyRound className="w-4 h-4 shrink-0" />
            <span className="truncate">Access Requests</span>
            {stats.pendingAccessRequests > 0 && (
              <span className="ml-0.5 bg-amber-500 text-white font-bold text-[10px] px-1.5 py-0.5 leading-none rounded-full shrink-0 tabular-nums">
                {stats.pendingAccessRequests}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Active Staff */}
        <TabsContent value="staff" className="space-y-4 m-0 focus-visible:outline-none">
          <ActiveStaffSurveillance
            staff={staff}
            loading={staffLoading}
            onSelectUserForTimeline={handleSelectUserTimeline}
            onInspectDevices={handleInspectUserDevices}
          />
        </TabsContent>

        {/* Tab 2: Devices */}
        <TabsContent value="devices" className="space-y-4 m-0 focus-visible:outline-none">
          <DeviceControlRegistry
            devices={devices}
            loading={devicesLoading}
            onRefresh={() => fetchDevices(false)}
            selectedUserIdFilter={selectedDeviceUserFilter}
            onClearUserFilter={() => setSelectedDeviceUserFilter(null)}
          />
        </TabsContent>

        {/* Tab 3: Timeline */}
        <TabsContent value="timeline" className="space-y-4 m-0 focus-visible:outline-none">
          <ActivityTimelineSurveillance
            initialUserId={timelineUserId}
            staffList={staff}
          />
        </TabsContent>

        {/* Tab 4: Access Requests */}
        <TabsContent value="requests" className="space-y-4 m-0 focus-visible:outline-none">
          <AccessRequestsManager
            requests={requests}
            loading={requestsLoading}
            onRefresh={() => {
              fetchRequests(false);
              fetchStats();
            }}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
