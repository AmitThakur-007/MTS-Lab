import React, { useState, useMemo, useEffect } from 'react';
import {
  Flame,
  AlertTriangle,
  Search,
  Filter,
  CheckCircle2,
  Clock,
  Smartphone,
  Tablet,
  Laptop,
  Tv,
  HelpCircle,
  RefreshCw,
  SlidersHorizontal,
  ChevronRight,
  ShieldAlert,
  Info,
  ArrowUpRight,
  UserCheck,
  Gauge
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
import { RepairItem, TechnicianPerformance, DeviceCategory, PriorityLevel } from './types';
import { STATUS_STYLES, getPriorityMeta } from '@/pages/technician/types';
import { formatTimeAgo } from '@/lib/timeUtils';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { formatDeviceName, matchesDeviceSearchQuery } from '@/lib/device';
import { Tooltip } from '@/components/ui/tooltip';
import { Skeleton } from '@/components/ui/skeleton';
import { SkeletonRegion } from '@/components/common/SkeletonShapes';
import { TechnicianManagerPrioritiesSkeleton } from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';
import type { LoadErrorState } from '@/lib/loadError';

interface PriorityManagementTabProps {
  repairs: RepairItem[];
  technicians: TechnicianPerformance[];
  loading: boolean;
  loaded?: boolean;
  techniciansLoaded?: boolean;
  error?: LoadErrorState | null;
  onRefresh: () => void;
  onPrioritySubmit: (data: {
    repairId: string;
    priority: PriorityLevel;
    reason?: string;
  }) => Promise<boolean>;
  initialSelectedRepair?: RepairItem | null;
  containerWidth?: number;
}

const TERMINAL_PRIORITY_STATUSES = new Set([
  'DELIVERED',
  'CANCELLED',
  'COMPLETED',
  'ARCHIVED',
  'CLOSED',
  'CANNOT_REPAIR',
  'REPAIRED',
  'READY_FOR_PICKUP',
]);

export const PriorityManagementTab: React.FC<PriorityManagementTabProps> = ({
  repairs,
  technicians,
  loading,
  loaded = true,
  techniciansLoaded = true,
  error = null,
  onRefresh,
  onPrioritySubmit,
  initialSelectedRepair = null,
  containerWidth = 1200
}) => {
  const { isCollapsed } = useDashboardSidebar();
  // Sub-view: 'urgent_high' (default focus) vs 'all'
  const [activeView, setActiveView] = useState<'urgent_high' | 'all'>('urgent_high');

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<DeviceCategory>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<string>('ALL');
  const [technicianFilter, setTechnicianFilter] = useState<string>('ALL');
  const [repairsPage, setRepairsPage] = useState(1);

  // Priority Change Modal State
  const [priorityModalOpen, setPriorityModalOpen] = useState(false);
  const [selectedRepair, setSelectedRepair] = useState<RepairItem | null>(initialSelectedRepair);
  const [targetPriority, setTargetPriority] = useState<PriorityLevel>('HIGH');
  const [priorityReason, setPriorityReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Sync initialSelectedRepair
  React.useEffect(() => {
    if (initialSelectedRepair) {
      handleOpenPriorityModal(initialSelectedRepair);
    }
  }, [initialSelectedRepair]);

  const handleOpenPriorityModal = (repair: RepairItem) => {
    setSelectedRepair(repair);
    setTargetPriority((repair.priority as PriorityLevel) || 'HIGH');
    setPriorityReason('');
    setErrorMessage(null);
    setPriorityModalOpen(true);
  };

  const handleClosePriorityModal = () => {
    setPriorityModalOpen(false);
    setSelectedRepair(null);
    setErrorMessage(null);
  };

  const handleSubmitPriorityChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRepair) return;

    try {
      setIsSubmitting(true);
      setErrorMessage(null);
      const success = await onPrioritySubmit({
        repairId: selectedRepair.id,
        priority: targetPriority,
        reason: priorityReason.trim() || undefined
      });

      if (success) {
        handleClosePriorityModal();
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Failed to update repair priority.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Metric counts (active workorders only)
  const urgentCount = useMemo(() => {
    return repairs.filter(
      r => r.priority === 'URGENT' && !TERMINAL_PRIORITY_STATUSES.has(String(r.status || '').toUpperCase())
    ).length;
  }, [repairs]);

  const highCount = useMemo(() => {
    return repairs.filter(
      r => r.priority === 'HIGH' && !TERMINAL_PRIORITY_STATUSES.has(String(r.status || '').toUpperCase())
    ).length;
  }, [repairs]);

  // Filtered repairs
  const filteredRepairs = useMemo(() => {
    return repairs.filter(repair => {
      // Sub-view constraint
      if (activeView === 'urgent_high') {
        const isUrgentOrHigh = repair.priority === 'URGENT' || repair.priority === 'HIGH';
        if (!isUrgentOrHigh) return false;
      }

      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesNum = repair.repairNumber?.toLowerCase().includes(q);
        const matchesCust = repair.customerName?.toLowerCase().includes(q) || repair.customerPhone?.includes(q);
        const matchesDevice = matchesDeviceSearchQuery(repair.deviceBrand, repair.deviceModel, q);
        const matchesTech = repair.technician?.name.toLowerCase().includes(q);

        if (!matchesNum && !matchesCust && !matchesDevice && !matchesTech) {
          return false;
        }
      }

      // Category
      if (categoryFilter !== 'ALL' && repair.deviceCategory !== categoryFilter) {
        return false;
      }

      // Priority
      if (priorityFilter !== 'ALL' && repair.priority !== priorityFilter) {
        return false;
      }

      // Technician
      if (technicianFilter !== 'ALL') {
        if (technicianFilter === 'UNASSIGNED') {
          if (repair.technicianId) return false;
        } else if (repair.technicianId !== technicianFilter) {
          return false;
        }
      }

      return true;
    });
  }, [repairs, activeView, searchQuery, categoryFilter, priorityFilter, technicianFilter]);

  useEffect(() => {
    setRepairsPage(1);
  }, [activeView, searchQuery, categoryFilter, priorityFilter, technicianFilter]);

  useEffect(() => {
    setRepairsPage((prev) => clampPage(prev, filteredRepairs.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [filteredRepairs.length]);

  const { data: paginatedRepairs } = useMemo(
    () => paginateArray(filteredRepairs, repairsPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [filteredRepairs, repairsPage]
  );

  const getDeviceIcon = (cat: string) => {
    switch (cat) {
      case 'IPHONE':
      case 'SMARTPHONE':
        return <Smartphone className="w-4 h-4 text-[var(--info)] shrink-0" />;
      case 'IPAD':
      case 'TABLET':
        return <Tablet className="w-4 h-4 text-[var(--brand)] shrink-0" />;
      case 'LAPTOP':
        return <Laptop className="w-4 h-4 text-[var(--ok)] shrink-0" />;
      case 'TV':
        return <Tv className="w-4 h-4 text-[var(--warn)] shrink-0" />;
      default:
        return <HelpCircle className="w-4 h-4 text-muted-foreground shrink-0" />;
    }
  };

  const priorityOptions: Array<{ level: PriorityLevel; label: string; desc: string; badge: string; dot: string }> = [
    {
      level: 'URGENT',
      label: 'Urgent',
      desc: 'Immediate emergency escalation. Technician receives urgent alert.',
      badge: 'border-[var(--bad)]/50 bg-red-500/10 text-[var(--bad)]',
      dot: 'bg-[var(--bad)]'
    },
    {
      level: 'HIGH',
      label: 'High',
      desc: 'Expedited turnaround. Prioritized at top of technician queue.',
      badge: 'border-[var(--warn)]/50 bg-amber-500/10 text-[var(--warn)]',
      dot: 'bg-[var(--warn)]'
    },
    {
      level: 'NORMAL',
      label: 'Normal',
      desc: 'Standard turnaround queue based on arrival order.',
      badge: 'border-[var(--info)]/50 bg-blue-500/10 text-[var(--info)]',
      dot: 'bg-[var(--info)]'
    },
    {
      level: 'LOW',
      label: 'Low',
      desc: 'Flexible SLA or non-urgent diagnostic/inspection.',
      badge: 'border-[var(--line-strong)] bg-[var(--ink-3)] text-[var(--ink-2)]',
      dot: 'bg-[var(--ink-3)]'
    }
  ];

  return (
    <div className="space-y-6 w-full min-w-0">
      {/* Header banner */}
      <div className="mts-surface-card flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-2xl bg-card border border-[var(--border-default)] shadow-xs min-w-0">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg sm:text-xl font-bold tracking-tight flex items-center gap-2">
            <Flame className="w-5 h-5 text-[var(--bad)] shrink-0" />
            <span className="truncate">Priority Management & Expedited Queue</span>
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
            Monitor expedited workorders and escalate jobs. Technicians receive immediate alerts upon priority escalation.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 self-stretch sm:self-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={onRefresh}
            disabled={loading}
            className="mts-btn-secondary gap-2 shrink-0 w-full sm:w-auto h-9"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
            <span>Refresh</span>
          </Button>
        </div>
      </div>

      {/* Metric Highlight Banners */}
      {loading && repairs.length === 0 ? (
        <SkeletonRegion
          label="Loading priority summary cards..."
          ariaLabel="Loading priority summary cards"
          className="motion-reduce:animate-none"
        >
          <div
            aria-hidden="true"
            className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 min-w-0"
          >
            {Array.from({ length: 4 }).map((_, i) => (
              <Card key={i} className="bg-[var(--surface)] border border-[var(--line)] shadow-[var(--shadow)] min-w-0">
                <CardContent className="p-3.5 sm:p-4 flex items-center justify-between gap-2 min-w-0">
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-3 w-24" />
                    <Skeleton className="h-7 w-12" />
                    <Skeleton className="h-2.5 w-28" />
                  </div>
                  <Skeleton className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl shrink-0" />
                </CardContent>
              </Card>
            ))}
          </div>
        </SkeletonRegion>
      ) : (
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 min-w-0">
        <Card className="border-[var(--bad)]/50 bg-red-500/5 min-w-0">
          <CardContent className="p-3.5 sm:p-4 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-[var(--bad)] break-words leading-snug">Urgent Repairs</p>
              <h3 className="text-xl sm:text-2xl font-bold text-foreground mt-0.5">
                {error && !loaded && repairs.length === 0 ? '—' : urgentCount}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5 break-words leading-snug">Immediate escalation</p>
            </div>
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-red-500/10 flex items-center justify-center text-[var(--bad)] shrink-0">
              <Flame className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-[var(--warn)]/50 bg-amber-500/5 min-w-0">
          <CardContent className="p-3.5 sm:p-4 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-[var(--warn)] break-words leading-snug">High Priority</p>
              <h3 className="text-xl sm:text-2xl font-bold text-foreground mt-0.5">
                {error && !loaded && repairs.length === 0 ? '—' : highCount}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5 break-words leading-snug">Expedited queue</p>
            </div>
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-500/10 flex items-center justify-center text-[var(--warn)] shrink-0">
              <AlertTriangle className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border min-w-0">
          <CardContent className="p-3.5 sm:p-4 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-muted-foreground break-words leading-snug">Active Workorders</p>
              <h3 className="text-xl sm:text-2xl font-bold text-foreground mt-0.5">
                {error && !loaded && repairs.length === 0
                  ? '—'
                  : repairs.filter(r => !TERMINAL_PRIORITY_STATUSES.has(String(r.status || '').toUpperCase())).length}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5 break-words leading-snug">In workshop queue</p>
            </div>
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-muted flex items-center justify-center text-muted-foreground shrink-0">
              <Clock className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border min-w-0">
          <CardContent className="p-3.5 sm:p-4 flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-muted-foreground break-words leading-snug">Active Specialists</p>
              <h3 className="text-xl sm:text-2xl font-bold text-foreground mt-0.5">
                {!techniciansLoaded && technicians.length === 0 ? '—' : technicians.length}
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5 break-words leading-snug">Assigned benches</p>
            </div>
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-muted flex items-center justify-center text-muted-foreground shrink-0">
              <UserCheck className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
          </CardContent>
        </Card>
      </div>
      )}

      {/* Sub Tabs: Urgent & High Queue vs All Priority Levels - Guaranteed zero clipping */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] pb-2.5 min-w-0">
        <Button
          variant={activeView === 'urgent_high' ? 'accent' : 'ghost'}
          onClick={() => setActiveView('urgent_high')}
          className="gap-2 shrink-0 cursor-pointer min-h-[38px] text-xs sm:text-sm font-semibold"
        >
          <Flame className="w-4 h-4 text-[var(--bad)] shrink-0" />
          <span>Urgent & High Priority Queue</span>
          {(urgentCount + highCount) > 0 && (
            <Badge variant="secondary" className="ml-1 text-[11px] px-1.5 py-0.2 shrink-0 font-bold">
              {urgentCount + highCount}
            </Badge>
          )}
        </Button>
        <Button
          variant={activeView === 'all' ? 'accent' : 'ghost'}
          onClick={() => setActiveView('all')}
          className="gap-2 shrink-0 cursor-pointer min-h-[38px] text-xs sm:text-sm font-semibold"
        >
          <SlidersHorizontal className="w-4 h-4 shrink-0 text-[var(--accent-primary)]" />
          <span>All Priority Levels</span>
          <Badge variant="outline" className="ml-1 text-[11px] px-1.5 py-0.2 shrink-0 font-bold">
            {loaded || repairs.length > 0 ? repairs.length : '—'}
          </Badge>
        </Button>
      </div>

      {/* Filter Bar with adaptive multi-row grid */}
      <Card className="border-border/70 min-w-0">
        <CardContent className="p-3.5 sm:p-4 space-y-3 min-w-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
            {/* Search */}
            <div className="relative sm:col-span-2 lg:col-span-1 min-w-0">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground shrink-0" />
              <Input
                placeholder="Search ticket #, customer, device, tech..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 h-9 text-xs sm:text-sm w-full"
              />
            </div>

            {/* Category Filter */}
            <Select value={categoryFilter} onValueChange={(v) => setCategoryFilter(v as DeviceCategory)}>
              <SelectTrigger className="h-9 text-xs sm:text-sm w-full min-w-0">
                <SelectValue placeholder="Device Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Categories</SelectItem>
                <SelectItem value="IPHONE">iPhones</SelectItem>
                <SelectItem value="SMARTPHONE">Smartphones</SelectItem>
                <SelectItem value="IPAD">iPads</SelectItem>
                <SelectItem value="TABLET">Tablets</SelectItem>
                <SelectItem value="LAPTOP">Laptops</SelectItem>
                <SelectItem value="TV">TVs & Displays</SelectItem>
              </SelectContent>
            </Select>

            {/* Priority Filter */}
            <Select value={priorityFilter} onValueChange={setPriorityFilter}>
              <SelectTrigger className="h-9 text-xs sm:text-sm w-full min-w-0">
                <SelectValue placeholder="All Priority Levels" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Priority Levels</SelectItem>
                <SelectItem value="URGENT">
                  <span className="inline-flex items-center gap-1.5"><Flame className="w-3.5 h-3.5 text-[var(--bad)] shrink-0" />Urgent</span>
                </SelectItem>
                <SelectItem value="HIGH">
                  <span className="inline-flex items-center gap-1.5"><AlertTriangle className="w-3.5 h-3.5 text-[var(--warn)] shrink-0" />High</span>
                </SelectItem>
                <SelectItem value="NORMAL">
                  <span className="inline-flex items-center gap-1.5"><Gauge className="w-3.5 h-3.5 text-[var(--info)] shrink-0" />Normal</span>
                </SelectItem>
                <SelectItem value="LOW">
                  <span className="inline-flex items-center gap-1.5"><Clock className="w-3.5 h-3.5 text-[var(--ink-3)] shrink-0" />Low</span>
                </SelectItem>
              </SelectContent>
            </Select>

            {/* Technician Filter */}
            <Select value={technicianFilter} onValueChange={setTechnicianFilter}>
              <SelectTrigger className="h-9 text-xs sm:text-sm w-full min-w-0">
                <SelectValue placeholder="All Technicians" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">All Technicians</SelectItem>
                <SelectItem value="UNASSIGNED">Unassigned Only</SelectItem>
                {technicians.map(t => (
                  <SelectItem key={t.id} value={t.id}>
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="truncate">{t.name}</span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {error && repairs.length > 0 && (
        <ErrorState
          inline
          message={error.message}
          onRetry={error.forbidden ? undefined : onRefresh}
        />
      )}

      {/* Repairs Display: Mobile/Tablet Card View + Desktop Table */}
      {loading && repairs.length === 0 ? (
        <TechnicianManagerPrioritiesSkeleton isCollapsed={isCollapsed} />
      ) : error && !loaded && repairs.length === 0 ? (
        <ErrorState
          compact
          title="Couldn't load priority queue"
          message={error.message}
          onRetry={error.forbidden ? undefined : onRefresh}
        />
      ) : filteredRepairs.length === 0 ? (
        <Card className="border-dashed p-8 sm:p-10 text-center">
          <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
            <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-3 shrink-0">
              <CheckCircle2 className="w-6 h-6 text-[var(--ok)]" />
            </div>
            <h3 className="font-semibold text-base sm:text-lg">No matching repairs</h3>
            <p className="text-xs sm:text-sm text-muted-foreground mt-1">
              {activeView === 'urgent_high'
                ? 'No urgent or high priority repairs currently match your filters.'
                : 'Try adjusting your search criteria.'}
            </p>
          </div>
        </Card>
      ) : (
        <div className="w-full min-w-0 space-y-3">
          {/* 1. Mobile & Small Tablet Card Layout */}
          <div className="block lg:hidden space-y-3">
            {paginatedRepairs.map((repair) => {
              const pMeta = getPriorityMeta(repair.priority);
              const sStyle = STATUS_STYLES[repair.status as keyof typeof STATUS_STYLES] || {
                badge: 'bg-muted text-muted-foreground',
                label: repair.status
              };

              return (
                <Card key={repair.id} className="border-border/80 shadow-xs hover:border-primary/40 transition-colors overflow-hidden">
                  <CardContent className="p-4 space-y-3">
                    {/* Header Row: Ticket #, Priority, Status */}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-sm text-primary">
                          {repair.repairNumber}
                        </span>
                        <Badge
                          variant="outline"
                          className={`text-[11px] px-2 py-0.5 font-semibold ${pMeta.badgeClass} flex items-center gap-1 shrink-0`}
                        >
                          {pMeta.indicatorText}
                        </Badge>
                      </div>
                      <Badge className={`${sStyle.badge} text-[11px] font-medium px-2.5 py-0.5 rounded-full border-0 shrink-0`}>
                        {sStyle.label}
                      </Badge>
                    </div>

                    {/* Middle Section: Device & Customer */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1 border-t border-border/50">
                      <div>
                        <span className="text-muted-foreground">Device: </span>
                        <span className="font-semibold text-foreground inline-flex items-center gap-1">
                          {getDeviceIcon(repair.deviceCategory)}
                          {formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName || 'Unknown Device'}
                        </span>
                        {repair.problemDescription && (
                          <Tooltip content={repair.problemDescription} side="top" maxWidth="320px">
                            <p className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">
                              {repair.problemDescription}
                            </p>
                          </Tooltip>
                        )}
                      </div>
                      <div>
                        <span className="text-muted-foreground">Customer: </span>
                        <span className="font-medium text-foreground">{repair.customerName}</span>
                        {repair.customerPhone && (
                          <span className="text-muted-foreground block text-[11px]">{repair.customerPhone}</span>
                        )}
                      </div>
                    </div>

                    {/* Bottom Row: Technician & Action Button */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-border/50">
                      <div className="text-xs">
                        <span className="text-muted-foreground block sm:inline">Technician: </span>
                        {repair.technician ? (
                          <span className="font-semibold text-foreground inline-flex items-center gap-1.5 mt-0.5 sm:mt-0">
                            <UserCheck className="w-3.5 h-3.5 text-[var(--ok)] shrink-0" />
                            {repair.technician.name}
                          </span>
                        ) : (
                          <Badge variant="outline" className="text-[var(--warn)] border-[var(--warn)]/50 bg-amber-500/10 text-[11px] px-1.5 py-0.2 shrink-0">
                            Unassigned
                          </Badge>
                        )}
                      </div>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleOpenPriorityModal(repair)}
                        className="gap-1.5 h-9 text-xs font-semibold w-full sm:w-auto shrink-0 cursor-pointer"
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span>Adjust Priority</span>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          {/* 2. Desktop Table Layout */}
          <div className="mts-surface-card hidden lg:block min-w-0 border border-[var(--border-default)] rounded-2xl bg-card overflow-hidden shadow-xs">
            <div className="mts-table-scroll w-full">
              <table className={`w-full text-sm text-left ${isCollapsed ? 'min-w-[800px] lg:min-w-0' : 'min-w-[880px] xl:min-w-0'}`}>
                <thead className="mts-table-header-row text-xs uppercase bg-muted/60 text-muted-foreground border-b border-[var(--border-subtle)] font-medium">
                  <tr>
                    <th className="px-4 py-3 whitespace-nowrap">Repair # & Current Priority</th>
                    <th className="px-4 py-3 whitespace-nowrap">Customer</th>
                    <th className="px-4 py-3 whitespace-nowrap">Device & Issue</th>
                    <th className="px-4 py-3 whitespace-nowrap">Assigned Technician</th>
                    <th className="px-4 py-3 whitespace-nowrap">Status</th>
                    <th className="px-4 py-3 text-right whitespace-nowrap">Adjust Priority</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)]">
                  {paginatedRepairs.map((repair) => {
                    const pMeta = getPriorityMeta(repair.priority);
                    const sStyle = STATUS_STYLES[repair.status as keyof typeof STATUS_STYLES] || {
                      badge: 'bg-muted text-muted-foreground',
                      label: repair.status
                    };

                    return (
                      <tr key={repair.id} className="mts-table-body-row hover:bg-muted/30 transition-colors">
                        {/* Ticket # & Current Priority */}
                        <td className="px-4 py-3 align-middle">
                          <div className="space-y-1">
                            <span className="font-mono font-semibold text-[var(--accent-primary)] block text-xs sm:text-sm">
                              {repair.repairNumber}
                            </span>
                            <Badge
                              variant="outline"
                              className={`text-[11px] px-2 py-0.5 font-semibold ${pMeta.badgeClass} flex items-center gap-1 w-fit shrink-0`}
                            >
                              {pMeta.indicatorText}
                            </Badge>
                          </div>
                        </td>

                        {/* Customer */}
                        <td className="px-4 py-3 align-middle">
                          <div className="font-medium text-foreground text-xs sm:text-sm truncate max-w-[160px]">{repair.customerName}</div>
                          <div className="text-xs text-muted-foreground">{repair.customerPhone}</div>
                        </td>

                        {/* Device */}
                        <td className="px-4 py-3 align-middle max-w-xs">
                          <div className="flex items-center gap-1.5 font-medium text-foreground truncate text-xs sm:text-sm">
                            {getDeviceIcon(repair.deviceCategory)}
                            <span className="truncate">
                              {formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName || 'Unknown Device'}
                            </span>
                          </div>
                          <Tooltip content={repair.problemDescription || ''} disabled={!repair.problemDescription} side="top" maxWidth="320px">
                            <p className="text-xs text-muted-foreground truncate mt-0.5">
                              {repair.problemDescription || 'No description provided'}
                            </p>
                          </Tooltip>
                        </td>

                        {/* Assigned Tech */}
                        <td className="px-4 py-3 align-middle">
                          {repair.technician ? (
                            <div className="flex items-center gap-1.5 font-medium text-foreground text-xs sm:text-sm truncate max-w-[150px]">
                              <UserCheck className="w-3.5 h-3.5 text-[var(--ok)] shrink-0" />
                              <span className="truncate">{repair.technician.name}</span>
                            </div>
                          ) : (
                            <Badge variant="outline" className="text-[var(--warn)] border-[var(--warn)]/50 bg-amber-500/10 text-[11px] px-2 py-0.5 shrink-0">
                              Unassigned
                            </Badge>
                          )}
                        </td>

                        {/* Status */}
                        <td className="px-4 py-3 whitespace-nowrap align-middle">
                          <Badge className={`${sStyle.badge} text-xs font-medium px-2.5 py-0.5 rounded-full border-0 whitespace-nowrap inline-flex items-center shrink-0`}>
                            {sStyle.label}
                          </Badge>
                        </td>

                        {/* Adjust Priority Action */}
                        <td className="px-4 py-3 text-right whitespace-nowrap align-middle">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenPriorityModal(repair)}
                            className="mts-btn-secondary gap-1.5 h-8 text-xs font-medium shrink-0 cursor-pointer"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--accent-primary)] shrink-0" />
                            <span>Change Priority</span>
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <Pagination
            currentPage={repairsPage}
            totalItems={filteredRepairs.length}
            pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
            onPageChange={setRepairsPage}
            itemLabel="repair"
            itemsLabel="repairs"
            hideNavigationOnSinglePage
          />
        </div>
      )}

      {/* Priority Change Dialog */}
      <Dialog open={priorityModalOpen} onOpenChange={setPriorityModalOpen}>
        <DialogContent className="mts-modal-surface w-[95vw] max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-6 rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base sm:text-lg">
              <SlidersHorizontal className="w-5 h-5 text-[var(--accent-primary)] shrink-0" />
              <span>Adjust Repair Priority</span>
            </DialogTitle>
            <DialogDescription className="text-xs sm:text-sm">
              Escalate or adjust the turnaround urgency. Changes are recorded in audit logs and notify the assigned technician.
            </DialogDescription>
          </DialogHeader>

          {selectedRepair && (
            <form onSubmit={handleSubmitPriorityChange} className="space-y-4 pt-2">
              {/* Repair Reference Card */}
              <div className="mts-surface-secondary p-3 rounded-lg bg-muted/50 border border-[var(--border-subtle)] space-y-1.5 text-sm">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-[var(--accent-primary)]">{selectedRepair.repairNumber}</span>
                  <Badge variant="outline" className="text-xs">
                    Current: {selectedRepair.priority}
                  </Badge>
                </div>
                <div className="text-xs text-muted-foreground">
                  Customer: <span className="text-foreground font-medium">{selectedRepair.customerName}</span> | Device: <span className="text-foreground font-medium">{formatDeviceName(selectedRepair.deviceBrand, selectedRepair.deviceModel).fullName}</span>
                </div>
                {selectedRepair.technician && (
                  <div className="text-xs text-muted-foreground">
                    Assigned Tech: <span className="text-foreground font-medium">{selectedRepair.technician.name}</span>
                  </div>
                )}
              </div>

              {/* Priority Option Selector Cards */}
              <div className="space-y-2">
                <Label className="text-sm font-semibold">Select New Priority Level</Label>
                <div className="grid grid-cols-1 gap-2">
                  {priorityOptions.map((opt) => {
                    const isSelected = targetPriority === opt.level;
                    return (
                      <button
                        key={opt.level}
                        type="button"
                        onClick={() => setTargetPriority(opt.level)}
                        className={`p-3 rounded-lg border text-left transition-all flex items-start gap-3 ${
                          isSelected
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-subtle)] ring-1 ring-[var(--accent-primary)]'
                            : 'border-[var(--border-default)] hover:bg-[var(--surface-hover)]'
                        }`}
                      >
                        <span className={`w-2.5 h-2.5 rounded-full mt-1 shrink-0 ${opt.dot}`} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-sm text-foreground">{opt.label}</span>
                            {isSelected && (
                              <CheckCircle2 className="w-4 h-4 text-[var(--accent-primary)]" />
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">{opt.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reason for Priority Change */}
              <div className="space-y-2">
                <Label htmlFor="priority-reason" className="text-sm font-semibold">
                  Reason for Adjustment (Optional)
                </Label>
                <Textarea
                  id="priority-reason"
                  placeholder="e.g., Customer requested urgent turnaround for flight tomorrow, parts ready..."
                  value={priorityReason}
                  onChange={(e) => setPriorityReason(e.target.value)}
                  rows={2}
                  className="text-sm"
                />
              </div>

              {errorMessage && (
                <div className="p-3 text-xs bg-destructive/10 text-destructive border border-destructive/20 rounded-lg flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              <DialogFooter className="gap-2 sm:gap-0 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleClosePriorityModal}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="accent"
                  disabled={isSubmitting}
                  className="gap-2"
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      Updating...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4" />
                      Update Priority
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
