import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import {
  UserCog,
  Users,
  ArrowLeftRight,
  Gauge,
  Wrench,
  Flame,
  RefreshCw,
  ShieldAlert,
  AlertTriangle
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { isManagementRole } from '@/lib/roles';
import { toast } from 'sonner';

import {
  TechnicianSummary,
  TechnicianPerformance,
  EnrichedTransferRequest,
  RepairItem,
  PriorityLevel
} from '@/components/technician-manager/types';
import { TechnicianOverviewTab } from '@/components/technician-manager/TechnicianOverviewTab';
import { TransferRequestsTab } from '@/components/technician-manager/TransferRequestsTab';
import { TechnicianWorkloadTab } from '@/components/technician-manager/TechnicianWorkloadTab';
import { RepairAssignmentsTab } from '@/components/technician-manager/RepairAssignmentsTab';
import { PriorityManagementTab } from '@/components/technician-manager/PriorityManagementTab';
import { ErrorState } from '@/components/common/ErrorState';
import { isSessionExpiredError, toLoadErrorState, type LoadErrorState } from '@/lib/loadError';

type ManagerTabKey = 'overview' | 'transfers' | 'workload' | 'assignments' | 'priority';

const REALTIME_ENTITIES = ['repair', 'repair_transfer', 'repairLog', 'user', 'notification'];
const TERMINAL_ASSIGNMENT_STATUSES = new Set([
  'DELIVERED',
  'CANCELLED',
  'COMPLETED',
  'ARCHIVED',
  'CLOSED',
  'CANNOT_REPAIR',
]);
const TERMINAL_URGENT_STATUSES = new Set([
  'DELIVERED',
  'CANCELLED',
  'COMPLETED',
  'ARCHIVED',
  'CLOSED',
  'CANNOT_REPAIR',
  'REPAIRED',
  'READY_FOR_PICKUP',
]);

export default function TechnicianManager() {
  const { user } = useAuthStore();
  const { isCollapsed } = useDashboardSidebar();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();

  // Container width sensing for responsive layout when desktop sidebar expands/collapses
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(1200);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const measure = () => {
      if (el) {
        setContainerWidth(el.getBoundingClientRect().width);
      }
    };

    measure();

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setContainerWidth(entry.contentRect.width);
        }
      }
    });

    const timer = window.setTimeout(measure, 320);

    observer.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [isCollapsed]);

  // Active tab state from URL search params or default to 'overview'
  const currentTab = (searchParams.get('tab') as ManagerTabKey) || 'overview';
  const setActiveTab = (tab: ManagerTabKey) => {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('tab', tab);
      return next;
    });
  };

  // RBAC Access Guard: SUPER_ADMIN, ADMIN, MANAGER
  const isAuthorized = useMemo(() => {
    return isManagementRole(user?.role);
  }, [user?.role]);

  // Data States
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [overviewLoaded, setOverviewLoaded] = useState(false);
  const [transfersLoaded, setTransfersLoaded] = useState(false);
  const [repairsLoaded, setRepairsLoaded] = useState(false);
  const [overviewError, setOverviewError] = useState<LoadErrorState | null>(null);
  const [transfersError, setTransfersError] = useState<LoadErrorState | null>(null);
  const [repairsError, setRepairsError] = useState<LoadErrorState | null>(null);

  const [summary, setSummary] = useState<TechnicianSummary | null>(null);
  const [technicians, setTechnicians] = useState<TechnicianPerformance[]>([]);
  const [transfers, setTransfers] = useState<EnrichedTransferRequest[]>([]);
  const [repairs, setRepairs] = useState<RepairItem[]>([]);

  // Cross-tab interaction state (e.g. Reassign or Priority trigger)
  const [selectedRepairForAssign, setSelectedRepairForAssign] = useState<RepairItem | null>(null);
  const [selectedRepairForPriority, setSelectedRepairForPriority] = useState<RepairItem | null>(null);

  const fetchSeqRef = useRef(0);
  const hasLoadedRef = useRef(false);

  // Fetch Data Function
  const fetchData = useCallback(async (silent = false) => {
    if (!isAuthorized) return;
    const reqSeq = ++fetchSeqRef.current;
    const isInitialLoad = !hasLoadedRef.current && !silent;
    try {
      if (isInitialLoad) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }
      setError(null);

      const [overviewResult, transfersResult, repairsResult] = await Promise.allSettled([
        api.get('/technician-manager/overview'),
        api.get('/technician-manager/transfers'),
        api.get('/technician-manager/repairs?limit=1000'),
      ]);

      if (reqSeq !== fetchSeqRef.current) return;

      const rejectedReasons = [overviewResult, transfersResult, repairsResult]
        .filter((r): r is PromiseRejectedResult => r.status === 'rejected')
        .map((r) => r.reason);

      if (!useAuthStore.getState().token || rejectedReasons.some(isSessionExpiredError)) {
        return;
      }

      let anySucceeded = false;

      if (overviewResult.status === 'fulfilled' && overviewResult.value) {
        setSummary(overviewResult.value.summary || null);
        setTechnicians(overviewResult.value.technicians || []);
        setOverviewLoaded(true);
        setOverviewError(null);
        anySucceeded = true;
      } else if (overviewResult.status === 'rejected') {
        console.error('Failed to load overview:', overviewResult.reason);
        setOverviewError(toLoadErrorState(overviewResult.reason));
      }

      if (transfersResult.status === 'fulfilled') {
        setTransfers(transfersResult.value?.transfers || []);
        setTransfersLoaded(true);
        setTransfersError(null);
        anySucceeded = true;
      } else {
        console.error('Failed to load transfers:', transfersResult.reason);
        setTransfersError(toLoadErrorState(transfersResult.reason));
      }

      if (repairsResult.status === 'fulfilled') {
        setRepairs(repairsResult.value?.repairs || []);
        setRepairsLoaded(true);
        setRepairsError(null);
        anySucceeded = true;
      } else {
        console.error('Failed to load repairs:', repairsResult.reason);
        setRepairsError(toLoadErrorState(repairsResult.reason));
      }

      if (anySucceeded) {
        hasLoadedRef.current = true;
      }
    } catch (err: any) {
      if (reqSeq !== fetchSeqRef.current) return;
      if (!useAuthStore.getState().token || isSessionExpiredError(err)) return;
      console.error('TechnicianManager fetchData error:', err);
      setError(toLoadErrorState(err).message);
    } finally {
      if (reqSeq === fetchSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [isAuthorized]);

  // Initial Load
  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Realtime synchronization callback
  useRealtimeSync(REALTIME_ENTITIES, () => {
    fetchData(true);
  });

  // Action: Respond to Transfer Request (Approve / Reject)
  const handleRespondTransfer = async (
    transferId: string,
    status: 'ACCEPTED' | 'REJECTED',
    responseNote?: string
  ): Promise<boolean> => {
    try {
      const action = status === 'ACCEPTED' ? 'ACCEPT' : 'REJECT';
      const res = await api.post(`/technician-manager/transfers/${transferId}/respond`, {
        action,
        responseNote
      });

      if (res?.success) {
        toast.success(
          status === 'ACCEPTED'
            ? 'Transfer request approved and repair reassigned.'
            : 'Transfer request rejected.'
        );
        await fetchData(true);
        return true;
      }
      toast.error(res?.message || 'Failed to respond to transfer.');
      return false;
    } catch (err: any) {
      toast.error(err?.message || 'Failed to respond to transfer request.');
      return false;
    }
  };

  // Action: Direct Management Transfer
  const handleDirectTransfer = async (data: {
    repairId: string;
    targetTechnicianId: string;
    reason: string;
    priority?: string;
  }): Promise<boolean> => {
    try {
      const res = await api.post('/technician-manager/direct-transfer', data);
      if (res?.success) {
        toast.success('Repair successfully transferred to selected technician.');
        await fetchData(true);
        return true;
      }
      toast.error(res?.message || 'Failed to execute direct transfer.');
      return false;
    } catch (err: any) {
      toast.error(err?.message || 'Failed to execute direct transfer.');
      return false;
    }
  };

  // Action: Assign / Reassign Repair
  const handleAssignSubmit = async (data: {
    repairId: string;
    technicianId: string;
    priority?: string;
    assignmentNotes?: string;
  }): Promise<boolean> => {
    try {
      const res = await api.post('/technician-manager/assign', data);
      if (res?.success) {
        toast.success('Technician assignment updated successfully.');
        await fetchData(true);
        return true;
      }
      toast.error(res?.message || 'Failed to assign repair.');
      return false;
    } catch (err: any) {
      toast.error(err?.message || 'Failed to assign repair.');
      return false;
    }
  };

  // Action: Priority Update
  const handlePrioritySubmit = async (data: {
    repairId: string;
    priority: PriorityLevel;
    reason?: string;
  }): Promise<boolean> => {
    try {
      const res = await api.post('/technician-manager/priority', data);
      if (res?.success) {
        toast.success(`Repair priority updated to ${data.priority}.`);
        await fetchData(true);
        return true;
      }
      toast.error(res?.message || 'Failed to adjust priority.');
      return false;
    } catch (err: any) {
      toast.error(err?.message || 'Failed to adjust priority.');
      return false;
    }
  };

  // Quick Action Navigators
  const handleOpenAssignModal = (repair: RepairItem) => {
    setSelectedRepairForAssign(repair);
    setActiveTab('assignments');
  };

  const handleOpenPriorityModal = (repair: RepairItem) => {
    setSelectedRepairForPriority(repair);
    setActiveTab('priority');
  };

  // Calculate Badges for Tabs
  const pendingTransfersCount = useMemo(() => {
    if (!transfersLoaded) return undefined;
    return transfers.filter((t) => t.status === 'PENDING').length;
  }, [transfers, transfersLoaded]);

  const unassignedRepairsCount = useMemo(() => {
    if (!repairsLoaded) return undefined;
    return repairs.filter(
      (r) => !r.technicianId && !TERMINAL_ASSIGNMENT_STATUSES.has(String(r.status || '').toUpperCase())
    ).length;
  }, [repairs, repairsLoaded]);

  const urgentRepairsCount = useMemo(() => {
    if (!repairsLoaded) return undefined;
    return repairs.filter(
      (r) =>
        (r.priority === 'URGENT' || r.priority === 'HIGH') &&
        !TERMINAL_URGENT_STATUSES.has(String(r.status || '').toUpperCase())
    ).length;
  }, [repairs, repairsLoaded]);

  // Authorization Check Guard
  if (!isAuthorized) {
    return (
      <div className="container mx-auto p-6 max-w-4xl">
        <Card className="border-destructive/30 bg-destructive/5 text-center p-8">
          <div className="flex flex-col items-center justify-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-destructive/10 flex items-center justify-center text-destructive">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold text-foreground">Access Restricted</h2>
            <p className="text-sm text-muted-foreground max-w-md">
              The Technician Manager module is restricted to Super Admins, Admins, and Managers. Your current role ({user?.role || 'Guest'}) does not have permission to access this area.
            </p>
            <Button variant="outline" onClick={() => navigate('/dashboard')} className="mt-2">
              Return to Dashboard
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  const managerTabs: Array<{
    key: ManagerTabKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    iconClass: string;
    count?: number;
    badgeTone?: 'destructive' | 'amber';
  }> = [
    {
      key: 'overview',
      label: 'Technician Overview',
      icon: Users,
      iconClass: 'text-[var(--brand)]',
    },
    {
      key: 'transfers',
      label: 'Transfer Requests',
      icon: ArrowLeftRight,
      iconClass: 'text-[var(--info)]',
      count: pendingTransfersCount,
      badgeTone: 'destructive',
    },
    {
      key: 'workload',
      label: 'Technician Workload',
      icon: Gauge,
      iconClass: 'text-[var(--ok)]',
    },
    {
      key: 'assignments',
      label: 'Repair Assignments',
      icon: Wrench,
      iconClass: 'text-[var(--brand)]',
      count: unassignedRepairsCount,
      badgeTone: 'amber',
    },
    {
      key: 'priority',
      label: 'Priority Management',
      icon: Flame,
      iconClass: 'text-[var(--bad)]',
      count: urgentRepairsCount,
      badgeTone: 'destructive',
    },
  ];

  const activeTabMeta = managerTabs.find((tab) => tab.key === currentTab) || managerTabs[0];

  return (
    <div ref={containerRef} className="@container w-full max-w-full min-[1800px]:max-w-[1800px] mx-auto min-w-0 space-y-6 pb-12 overflow-x-clip">
      {/* Top Main Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4 min-w-0">
        <div className="min-w-0 w-full sm:flex-1">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-subtle)] flex items-center justify-center text-[var(--accent-primary)] border border-[var(--accent-border)] shrink-0 mt-0.5 sm:mt-0">
              <UserCog className="w-5 h-5 sm:w-6 sm:h-6 shrink-0" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground whitespace-normal break-words leading-tight">
                  Technician Manager
                </h1>
                <Badge variant="secondary" className="text-xs font-semibold shrink-0 bg-[var(--accent-subtle)] text-[var(--accent-primary)] border border-[var(--accent-border)]">
                  Control Center
                </Badge>
              </div>
              <p className="text-xs sm:text-sm text-muted-foreground mt-0.5 leading-relaxed break-words">
                Centralized technician workloads, repair transfers, active queues, and workorder priority management.
              </p>
            </div>
          </div>
        </div>

        {/* Global Action / Refresh Controls */}
        <div className="flex items-center gap-2 self-stretch sm:self-auto shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => fetchData(false)}
            disabled={loading || refreshing}
            className="mts-btn-secondary gap-2 shrink-0 w-full sm:w-auto h-10 sm:h-9 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 shrink-0 ${refreshing || loading ? 'animate-spin' : ''}`} />
            <span>Refresh Data</span>
          </Button>
        </div>
      </div>

      {/* Error Alert if any */}
      {error && (
        <ErrorState
          inline
          message={error}
          onRetry={() => fetchData(false)}
          isRetrying={refreshing || loading}
        />
      )}

      {/* Mobile Navigation Selector (< 640px) — Zero Clipping & Full-Width Touch Target */}
      <div className="sm:hidden w-full min-w-0">
        <Select value={currentTab} onValueChange={(val) => setActiveTab(val as ManagerTabKey)}>
          <SelectTrigger
            aria-label="Select Technician Manager section"
            className="mts-input-surface w-full h-11 rounded-xl bg-[var(--surface)] border-[var(--line)] px-3.5 text-sm font-semibold text-[var(--ink)] shadow-xs"
          >
            <span className="flex items-center gap-2 min-w-0 flex-1 text-left">
              <activeTabMeta.icon className={`w-4 h-4 shrink-0 ${activeTabMeta.iconClass}`} />
              <span className="truncate">{activeTabMeta.label}</span>
              {typeof activeTabMeta.count === 'number' && activeTabMeta.count > 0 && (
                <Badge
                  variant={activeTabMeta.badgeTone === 'amber' ? 'outline' : 'destructive'}
                  className={`ml-1 text-[11px] px-1.5 py-0 shrink-0 tabular-nums ${
                    activeTabMeta.badgeTone === 'amber'
                      ? 'border-[var(--warn)]/50 text-[var(--warn)] bg-amber-500/10'
                      : ''
                  }`}
                >
                  {activeTabMeta.count}
                </Badge>
              )}
            </span>
          </SelectTrigger>
          <SelectContent className="mts-modal-surface rounded-xl bg-[var(--surface)] border-[var(--line)]">
            {managerTabs.map((tab) => {
              const TabIcon = tab.icon;
              return (
                <SelectItem key={tab.key} value={tab.key} className="py-2.5 text-sm font-medium">
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="flex items-center gap-2">
                      <TabIcon className={`w-4 h-4 shrink-0 ${tab.iconClass}`} />
                      <span>{tab.label}</span>
                    </span>
                    {typeof tab.count === 'number' && tab.count > 0 && (
                      <Badge
                        variant={tab.badgeTone === 'amber' ? 'outline' : 'destructive'}
                        className={`text-[11px] px-1.5 py-0 shrink-0 ${
                          tab.badgeTone === 'amber'
                            ? 'border-[var(--warn)]/50 text-[var(--warn)] bg-amber-500/10'
                            : ''
                        }`}
                      >
                        {tab.count}
                      </Badge>
                    )}
                  </div>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
      </div>

      {/* Tablet & Desktop Navigation Tabs (>= 640px) — Natural Multi-Line Wrap, Zero Clipping */}
      <nav aria-label="Technician Manager sections" className="mts-surface-secondary hidden sm:flex flex-wrap items-center gap-2 p-1.5 bg-[var(--raised)] rounded-2xl border border-[var(--line)] w-full min-w-0">
        {managerTabs.map((tab) => {
          const TabIcon = tab.icon;
          const isActive = currentTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm rounded-xl transition-all cursor-pointer min-h-[40px] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${
                isActive
                  ? 'mts-surface-card bg-[var(--surface)] text-[var(--ink)] shadow-sm font-semibold border border-[var(--accent-border)]'
                  : 'text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--surface)] font-medium border border-transparent'
              }`}
            >
              <TabIcon className={`w-4 h-4 shrink-0 ${tab.iconClass}`} />
              <span className="whitespace-nowrap">{tab.label}</span>
              {typeof tab.count === 'number' && tab.count > 0 && (
                <Badge
                  variant={tab.badgeTone === 'amber' ? 'outline' : 'destructive'}
                  className={`ml-0.5 text-[11px] px-1.5 py-0.5 leading-none shrink-0 tabular-nums ${
                    tab.badgeTone === 'amber'
                      ? 'border-[var(--warn)]/50 text-[var(--warn)] bg-amber-500/10 font-bold'
                      : 'font-bold'
                  }`}
                >
                  {tab.count}
                </Badge>
              )}
            </button>
          );
        })}
      </nav>

      {/* Tab Panels */}
      <div className="w-full min-w-0">
        {currentTab === 'overview' && (
          <TechnicianOverviewTab
            summary={summary}
            technicians={technicians}
            loading={loading}
            refreshing={refreshing}
            loaded={overviewLoaded}
            error={overviewError}
            onSelectTechnicianQueue={() => setActiveTab('workload')}
            onOpenAssignModal={handleOpenAssignModal}
            onOpenPriorityModal={handleOpenPriorityModal}
            onNavigateToTransfers={() => setActiveTab('transfers')}
            onRefresh={() => fetchData(false)}
            containerWidth={containerWidth}
          />
        )}

        {currentTab === 'transfers' && (
          <TransferRequestsTab
            transfers={transfers}
            technicians={technicians}
            loading={loading}
            loaded={transfersLoaded}
            error={transfersError}
            onRefresh={() => fetchData(false)}
            containerWidth={containerWidth}
          />
        )}

        {currentTab === 'workload' && (
          <TechnicianWorkloadTab
            technicians={technicians}
            loading={loading}
            loaded={overviewLoaded}
            error={overviewError}
            onRefresh={() => fetchData(false)}
            onOpenAssignModal={handleOpenAssignModal}
            onOpenPriorityModal={handleOpenPriorityModal}
            containerWidth={containerWidth}
          />
        )}

        {currentTab === 'assignments' && (
          <RepairAssignmentsTab
            repairs={repairs}
            technicians={technicians}
            loading={loading}
            loaded={repairsLoaded}
            error={repairsError}
            onRefresh={() => fetchData(false)}
            onAssignSubmit={handleAssignSubmit}
            initialSelectedRepair={selectedRepairForAssign}
            containerWidth={containerWidth}
          />
        )}

        {currentTab === 'priority' && (
          <PriorityManagementTab
            repairs={repairs}
            technicians={technicians}
            loading={loading}
            loaded={repairsLoaded}
            techniciansLoaded={overviewLoaded}
            error={repairsError}
            onRefresh={() => fetchData(false)}
            onPrioritySubmit={handlePrioritySubmit}
            initialSelectedRepair={selectedRepairForPriority}
            containerWidth={containerWidth}
          />
        )}
      </div>
    </div>
  );
}
