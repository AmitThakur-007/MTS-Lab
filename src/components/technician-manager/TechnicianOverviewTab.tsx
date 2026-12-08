import React, { useState, useMemo, useEffect } from 'react';
import {
  Users,
  UserCheck,
  Wrench,
  Clock,
  Flame,
  CheckCircle2,
  Package,
  ArrowRightLeft,
  Search,
  ChevronRight,
  Eye,
  Activity,
  RefreshCw,
  X
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { TechnicianSummary, TechnicianPerformance } from './types';
import { getWorkloadMeta, WORKLOAD_FILTER_CHIPS } from './workloadUtils';
import { STATUS_STYLES, getPriorityMeta } from '@/pages/technician/types';
import { Pagination } from '@/components/common/Pagination';
import { TechnicianDirectorySkeleton } from '@/components/common/SkeletonLoaders';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { formatDeviceName } from '@/lib/device';

interface TechnicianOverviewTabProps {
  summary: TechnicianSummary | null;
  technicians: TechnicianPerformance[];
  loading: boolean;
  refreshing?: boolean;
  onSelectTechnicianQueue?: (technicianId: string) => void;
  onOpenAssignModal?: (repair: any) => void;
  onOpenPriorityModal?: (repair: any) => void;
  onNavigateToTransfers?: () => void;
  onRefresh?: () => void;
  containerWidth?: number;
}

const DIRECTORY_PAGE_SIZE_OPTIONS: Array<number | 'ALL'> = [10, 20, 50, 'ALL'];

export const TechnicianOverviewTab: React.FC<TechnicianOverviewTabProps> = ({
  summary,
  technicians,
  loading,
  refreshing = false,
  onOpenAssignModal,
  onOpenPriorityModal,
  onNavigateToTransfers,
  onRefresh,
  containerWidth = 1200,
}) => {
  const { isCollapsed } = useDashboardSidebar();
  const hasDesktopTableRoom = containerWidth >= 880;
  const isCompactDesktop = isCollapsed ? containerWidth < 1040 : containerWidth < 1160;
  const mobileCardVisibility = hasDesktopTableRoom
    ? 'block lg:hidden p-3.5 sm:p-4'
    : 'block p-3.5 sm:p-4';
  const desktopTableVisibility = hasDesktopTableRoom
    ? 'hidden lg:block w-full min-w-0 mts-table-scroll overflow-x-visible!'
    : 'hidden w-full min-w-0 mts-table-scroll overflow-x-visible!';
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AVAILABLE' | 'NORMAL' | 'HEAVY' | 'OVERLOADED'>('ALL');
  const [selectedTechForModal, setSelectedTechForModal] = useState<TechnicianPerformance | null>(null);
  const [techPage, setTechPage] = useState(1);
  const [pageSize, setPageSize] = useState<number | 'ALL'>(10);
  const [modalPage, setModalPage] = useState(1);

  // Category counts for filter chips (across search matches when searched, or all technicians)
  const workloadCounts = useMemo(() => {
    const counts = {
      ALL: technicians.length,
      AVAILABLE: 0,
      NORMAL: 0,
      HEAVY: 0,
      OVERLOADED: 0,
    };
    technicians.forEach((tech) => {
      const key = tech.workloadStatus;
      if (key in counts) {
        counts[key as keyof typeof counts] += 1;
      }
    });
    return counts;
  }, [technicians]);

  // Filtered Technicians
  const filteredTechnicians = useMemo(() => {
    return technicians.filter((tech) => {
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchesName = tech.name.toLowerCase().includes(q);
        const matchesEmail = tech.email.toLowerCase().includes(q);
        const matchesPhone = tech.phoneNumber?.toLowerCase().includes(q) || false;
        if (!matchesName && !matchesEmail && !matchesPhone) return false;
      }

      if (statusFilter !== 'ALL' && tech.workloadStatus !== statusFilter) {
        return false;
      }

      return true;
    });
  }, [technicians, searchTerm, statusFilter]);

  const effectivePageSize = useMemo(() => {
    if (pageSize === 'ALL') {
      return Math.max(1, filteredTechnicians.length);
    }
    return pageSize;
  }, [pageSize, filteredTechnicians.length]);

  useEffect(() => {
    setTechPage(1);
  }, [searchTerm, statusFilter, pageSize]);

  useEffect(() => {
    setTechPage((prev) => clampPage(prev, filteredTechnicians.length, effectivePageSize));
  }, [filteredTechnicians.length, effectivePageSize]);

  const { data: paginatedTechnicians } = useMemo(
    () => paginateArray(filteredTechnicians, techPage, effectivePageSize),
    [filteredTechnicians, techPage, effectivePageSize]
  );

  const modalRepairs = selectedTechForModal?.activeRepairs || [];

  useEffect(() => {
    setModalPage(1);
  }, [selectedTechForModal?.id]);

  useEffect(() => {
    setModalPage((prev) => clampPage(prev, modalRepairs.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [modalRepairs.length]);

  const { data: paginatedModalRepairs } = useMemo(
    () => paginateArray(modalRepairs, modalPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [modalRepairs, modalPage]
  );

  const getRoleBadge = (role: string) => {
    switch (role) {
      case 'HEAD_TECHNICIAN':
        return {
          label: 'Head Technician',
          class: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800',
        };
      case 'LEAD_TECHNICIAN':
        return {
          label: 'Lead Technician',
          class: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
        };
      case 'TECHNICAL_ASSISTANT':
        return {
          label: 'Technical Assistant',
          class: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
        };
      default:
        return {
          label: 'Technician',
          class: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
        };
    }
  };

  const handlePageSizeChange = (nextSize: number | 'ALL') => {
    setPageSize(nextSize);
    setTechPage(1);
  };

  if (loading) {
    return (
      <TechnicianDirectorySkeleton
        isCollapsed={isCollapsed}
        hasDesktopTableRoom={hasDesktopTableRoom}
      />
    );
  }

  return (
    <TooltipProvider delay={150}>
      <div className="space-y-6 w-full min-w-0">
        {/* ====================================================================
            1. TEN SUMMARY METRIC CARDS
            Mobile <768px: 2 cols | Tablet 768-1023px: 3 cols | Desktop 1024+: 5 cols
           ==================================================================== */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-3 lg:gap-4 min-w-0">
          {/* Total Technicians */}
          <Card className="mts-surface-card h-full rounded-2xl border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-xs min-w-0">
            <CardContent className="p-3.5 sm:p-4 h-full flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2 mb-2 min-w-0">
                <span className="text-[10.5px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider leading-tight break-words min-w-0">
                  Total Technicians
                </span>
                <div className="w-8 h-8 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <Users className="w-4 h-4 shrink-0" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-2xl sm:text-3xl font-black text-slate-900 dark:text-white tracking-tight tabular-nums">
                  {loading ? '...' : (summary?.totalTechnicians || 0)}
                </span>
                <span className="text-xs text-slate-400 font-medium">staff</span>
              </div>
            </CardContent>
          </Card>

          {/* Available Technicians */}
          <Card className="mts-surface-card h-full rounded-2xl border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-xs min-w-0">
            <CardContent className="p-3.5 sm:p-4 h-full flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2 mb-2 min-w-0">
                <span className="text-[10.5px] sm:text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider leading-tight break-words min-w-0">
                  Available Now
                </span>
                <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <UserCheck className="w-4 h-4 shrink-0" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-2xl sm:text-3xl font-black text-emerald-700 dark:text-emerald-400 tracking-tight tabular-nums">
                  {loading ? '...' : (summary?.availableTechnicians || 0)}
                </span>
                <span className="text-xs text-slate-400 font-medium">ready</span>
              </div>
            </CardContent>
          </Card>

          {/* Technicians Currently Working */}
          <Card className="mts-surface-card h-full rounded-2xl border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-xs min-w-0">
            <CardContent className="p-3.5 sm:p-4 h-full flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2 mb-2 min-w-0">
                <span className="text-[10.5px] sm:text-[11px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider leading-tight break-words min-w-0">
                  Currently Working
                </span>
                <div className="w-8 h-8 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                  <Activity className="w-4 h-4 shrink-0" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-2xl sm:text-3xl font-black text-blue-700 dark:text-blue-400 tracking-tight tabular-nums">
                  {loading ? '...' : (summary?.workingTechnicians || 0)}
                </span>
                <span className="text-xs text-slate-400 font-medium">active</span>
              </div>
            </CardContent>
          </Card>

          {/* Total Assigned Repairs */}
          <Card className="mts-surface-card h-full rounded-2xl border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-xs min-w-0">
            <CardContent className="p-3.5 sm:p-4 h-full flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2 mb-2 min-w-0">
                <span className="text-[10.5px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider leading-tight break-words min-w-0">
                  Assigned Repairs
                </span>
                <div className="w-8 h-8 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0">
                  <Wrench className="w-4 h-4 shrink-0" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-2xl sm:text-3xl font-black text-purple-700 dark:text-purple-400 tracking-tight tabular-nums">
                  {loading ? '...' : (summary?.totalAssignedRepairs || 0)}
                </span>
                <span className="text-xs text-slate-400 font-medium">devices</span>
              </div>
            </CardContent>
          </Card>

          {/* Pending Repairs */}
          <Card className="mts-surface-card h-full rounded-2xl border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-xs min-w-0">
            <CardContent className="p-3.5 sm:p-4 h-full flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2 mb-2 min-w-0">
                <span className="text-[10.5px] sm:text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider leading-tight break-words min-w-0">
                  Pending Intake
                </span>
                <div className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                  <Clock className="w-4 h-4 shrink-0" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-2xl sm:text-3xl font-black text-slate-800 dark:text-slate-200 tracking-tight tabular-nums">
                  {loading ? '...' : (summary?.pendingRepairsCount || 0)}
                </span>
                <span className="text-xs text-slate-400 font-medium">waiting</span>
              </div>
            </CardContent>
          </Card>

          {/* In Progress Repairs */}
          <Card className="mts-surface-card h-full rounded-2xl border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-xs min-w-0">
            <CardContent className="p-3.5 sm:p-4 h-full flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2 mb-2 min-w-0">
                <span className="text-[10.5px] sm:text-[11px] font-bold text-sky-600 dark:text-sky-400 uppercase tracking-wider leading-tight break-words min-w-0">
                  In Progress
                </span>
                <div className="w-8 h-8 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Wrench className="w-4 h-4 shrink-0" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-2xl sm:text-3xl font-black text-sky-700 dark:text-sky-300 tracking-tight tabular-nums">
                  {loading ? '...' : (summary?.inProgressRepairsCount || 0)}
                </span>
                <span className="text-xs text-slate-400 font-medium">on bench</span>
              </div>
            </CardContent>
          </Card>

          {/* Waiting for Parts */}
          <Card className="mts-surface-card h-full rounded-2xl border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-xs min-w-0">
            <CardContent className="p-3.5 sm:p-4 h-full flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2 mb-2 min-w-0">
                <span className="text-[10.5px] sm:text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider leading-tight break-words min-w-0">
                  Waiting for Parts
                </span>
                <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Package className="w-4 h-4 shrink-0" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-2xl sm:text-3xl font-black text-amber-700 dark:text-amber-400 tracking-tight tabular-nums">
                  {loading ? '...' : (summary?.waitingForPartsCount || 0)}
                </span>
                <span className="text-xs text-slate-400 font-medium">on hold</span>
              </div>
            </CardContent>
          </Card>

          {/* Completed Repairs */}
          <Card className="mts-surface-card h-full rounded-2xl border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-xs min-w-0">
            <CardContent className="p-3.5 sm:p-4 h-full flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2 mb-2 min-w-0">
                <span className="text-[10.5px] sm:text-[11px] font-bold text-teal-600 dark:text-teal-400 uppercase tracking-wider leading-tight break-words min-w-0">
                  Completed
                </span>
                <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-2xl sm:text-3xl font-black text-teal-700 dark:text-teal-400 tracking-tight tabular-nums">
                  {loading ? '...' : (summary?.completedRepairsCount || 0)}
                </span>
                <span className="text-xs text-slate-400 font-medium">fixed</span>
              </div>
            </CardContent>
          </Card>

          {/* Pending Transfer Requests */}
          <Card
            onClick={onNavigateToTransfers}
            className="mts-surface-card h-full rounded-2xl border-slate-200/80 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-xs hover:border-amber-400 dark:hover:border-amber-600 transition-all cursor-pointer group min-w-0"
          >
            <CardContent className="p-3.5 sm:p-4 h-full flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2 mb-2 min-w-0">
                <span className="text-[10.5px] sm:text-[11px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1 leading-tight break-words min-w-0">
                  <span>Transfer Requests</span>
                  <ChevronRight className="w-3 h-3 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                </span>
                <div className="w-8 h-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <ArrowRightLeft className="w-4 h-4 shrink-0" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-2xl sm:text-3xl font-black text-amber-700 dark:text-amber-400 tracking-tight tabular-nums">
                  {loading ? '...' : (summary?.pendingTransferRequestsCount || 0)}
                </span>
                <span className="text-xs text-slate-400 font-medium">pending</span>
              </div>
            </CardContent>
          </Card>

          {/* High-Priority & Urgent Repairs */}
          <Card className="mts-surface-card h-full rounded-2xl border-rose-200/80 dark:border-rose-900/50 bg-rose-50/20 dark:bg-rose-950/20 shadow-xs min-w-0">
            <CardContent className="p-3.5 sm:p-4 h-full flex flex-col justify-between">
              <div className="flex items-start justify-between gap-2 mb-2 min-w-0">
                <span className="text-[10.5px] sm:text-[11px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider leading-tight break-words min-w-0">
                  High / Urgent
                </span>
                <div className="w-8 h-8 rounded-xl bg-rose-100 dark:bg-rose-950/80 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Flame className="w-4 h-4 shrink-0" />
                </div>
              </div>
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-2xl sm:text-3xl font-black text-rose-700 dark:text-rose-300 tracking-tight tabular-nums">
                  {loading ? '...' : (summary?.highPriorityRepairsCount || 0)}
                </span>
                <span className="text-xs text-rose-600/80 dark:text-rose-400/90 font-bold tabular-nums">
                  ({summary?.urgentRepairsCount || 0} urgent)
                </span>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* ====================================================================
            2. FILTERS & SEARCH TOOLBAR
           ==================================================================== */}
        <div className="mts-surface-card bg-white dark:bg-slate-900 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs space-y-3 min-w-0">
          <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3 min-w-0">
            {/* Search */}
            <div className="relative flex-1 xl:max-w-sm min-w-0">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 shrink-0" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search technician by name, email, or phone..."
                className="mts-input-surface pl-9 pr-8 h-10 rounded-xl bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-xs sm:text-sm w-full"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Clear technician search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer p-1"
                >
                  <X className="w-3.5 h-3.5 shrink-0" />
                </button>
              )}
            </div>

            {/* Workload Status Filter Pills — Meaningful Lucide Icons & Semantic Colors */}
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {WORKLOAD_FILTER_CHIPS.map((chip) => {
                const ChipIcon = chip.icon;
                const isSelected = statusFilter === chip.key;
                const count = workloadCounts[chip.key];
                return (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={() => setStatusFilter(chip.key)}
                    aria-pressed={isSelected}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer min-h-[36px] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      isSelected ? chip.activeClass : chip.inactiveClass
                    }`}
                  >
                    <ChipIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>{chip.label}</span>
                    {chip.rangeLabel && (
                      <span className="text-[10px] opacity-75 font-semibold hidden sm:inline">
                        ({chip.rangeLabel})
                      </span>
                    )}
                    <span
                      className={`px-1.5 py-0.2 rounded-md text-[10px] font-mono tabular-nums ${
                        isSelected
                          ? 'bg-black/15 dark:bg-black/20'
                          : 'bg-black/5 dark:bg-white/10'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* ====================================================================
            3. TECHNICIAN STAFF WORKLOAD DIRECTORY (TABLE & MOBILE CARDS)
           ==================================================================== */}
        <div className="mts-surface-card bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs overflow-hidden min-w-0">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-extrabold text-sm sm:text-base text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
                <Users className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
                <span>Technician Staff Workload Directory</span>
                <span className="text-xs font-semibold text-slate-400 tabular-nums">
                  ({filteredTechnicians.length} active technician{filteredTechnicians.length !== 1 ? 's' : ''})
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Live capacity calculation based on active repair queues: 0–2 (Available), 3–6 (Normal), 7–9 (Heavy), 10+ (Overloaded).
              </p>
            </div>

            {onRefresh && (
              <Button
                variant="outline"
                size="sm"
                onClick={onRefresh}
                disabled={refreshing}
                className="mts-btn-secondary rounded-xl text-xs font-bold border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 shrink-0 cursor-pointer gap-1.5 min-h-[34px]"
              >
                <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${refreshing ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </Button>
            )}
          </div>

          {/* Mobile & Tablet Card Layout (< 1024px or narrow expanded-sidebar container) */}
          <div className={mobileCardVisibility}>
            {filteredTechnicians.length === 0 ? (
              <div className="py-10 text-center text-slate-400">
                <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                <p className="text-sm font-semibold">No technicians found matching filter criteria.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 @[640px]:grid-cols-2 gap-3">
                {paginatedTechnicians.map((tech) => {
                  const roleBadge = getRoleBadge(tech.role);
                  const workloadMeta = getWorkloadMeta(tech.workloadStatus);
                  const WorkloadIcon = workloadMeta.icon;
                  const capacityPct = Math.min(100, (tech.activeRepairsCount / 10) * 100);

                  return (
                    <Card
                      key={tech.id}
                      className="mts-surface-secondary rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 p-3.5 sm:p-4 space-y-3 min-w-0"
                    >
                      {/* Top Section: Avatar, Identity, Email Tooltip, Role & Workload Status Badge */}
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="flex items-start gap-3 min-w-0 flex-1">
                          <Avatar className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0">
                            {tech.profileImage ? (
                              <AvatarImage src={tech.profileImage} alt={tech.name} className="object-cover" />
                            ) : null}
                            <AvatarFallback className="bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-black text-xs">
                              {tech.name ? tech.name.substring(0, 2).toUpperCase() : 'TC'}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1 space-y-1">
                            <span className="font-extrabold text-sm text-slate-900 dark:text-white break-words leading-snug block">
                              {tech.name}
                            </span>
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <span
                                    tabIndex={0}
                                    className="text-xs text-slate-500 dark:text-slate-400 truncate block max-w-full focus:outline-none focus-visible:underline"
                                  >
                                    {tech.email}
                                  </span>
                                }
                              />
                              <TooltipContent side="top" className="text-xs font-medium break-all">
                                {tech.email}
                                {tech.phoneNumber ? ` · ${tech.phoneNumber}` : ''}
                              </TooltipContent>
                            </Tooltip>
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              <Badge variant="outline" className={`text-[10px] font-bold px-1.5 py-0.2 rounded-md border shrink-0 ${roleBadge.class}`}>
                                {roleBadge.label}
                              </Badge>
                            </div>
                          </div>
                        </div>

                        <Badge
                          variant="outline"
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-lg border shrink-0 inline-flex items-center gap-1 ${workloadMeta.badgeClass}`}
                        >
                          <WorkloadIcon className="w-3 h-3 shrink-0" />
                          <span>{workloadMeta.shortLabel}</span>
                        </Badge>
                      </div>

                      {/* Middle Section: Active Jobs & Progress Bar */}
                      <div className="space-y-1.5 pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-600 dark:text-slate-300">Active Jobs</span>
                          <span className="font-extrabold text-slate-900 dark:text-white tabular-nums">
                            {tech.activeRepairsCount} <span className="text-[11px] font-normal text-slate-400">/ 10+ max</span>
                          </span>
                        </div>
                        <div className="w-full h-2 bg-slate-200/80 dark:bg-slate-700/70 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${workloadMeta.barColor}`}
                            style={{ width: `${capacityPct}%` }}
                          />
                        </div>
                      </div>

                      {/* Bottom Section: 3x2 Workload Statistics Grid */}
                      <div className="grid grid-cols-3 gap-2 text-center text-xs pt-2 border-t border-slate-200/70 dark:border-slate-700/70">
                        <div className="mts-surface-card p-2 rounded-lg bg-white dark:bg-slate-900/90 border border-slate-200/60 dark:border-slate-800 min-w-0">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium leading-tight">Pending / Diag</span>
                          <span className="font-bold text-slate-800 dark:text-slate-200 tabular-nums mt-0.5 block">{tech.pendingCount}</span>
                        </div>
                        <div className="mts-surface-card p-2 rounded-lg bg-white dark:bg-slate-900/90 border border-slate-200/60 dark:border-slate-800 min-w-0">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium leading-tight">In Progress</span>
                          <span className="font-bold text-sky-600 dark:text-sky-400 tabular-nums mt-0.5 block">{tech.inProgressCount}</span>
                        </div>
                        <div className="mts-surface-card p-2 rounded-lg bg-white dark:bg-slate-900/90 border border-slate-200/60 dark:border-slate-800 min-w-0">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium leading-tight">Waiting Parts</span>
                          <span className="font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-0.5 block">{tech.waitingForPartsCount}</span>
                        </div>
                        <div className="mts-surface-card p-2 rounded-lg bg-white dark:bg-slate-900/90 border border-slate-200/60 dark:border-slate-800 min-w-0">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium leading-tight">Completed</span>
                          <span className="font-bold text-teal-600 dark:text-teal-400 tabular-nums mt-0.5 block">{tech.completedCount}</span>
                        </div>
                        <div className="mts-surface-card p-2 rounded-lg bg-white dark:bg-slate-900/90 border border-slate-200/60 dark:border-slate-800 min-w-0">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium leading-tight">Urgent / High</span>
                          <span className="font-bold text-rose-600 dark:text-rose-400 tabular-nums mt-0.5 block">{tech.highPriorityCount}</span>
                        </div>
                        <div className="mts-surface-card p-2 rounded-lg bg-white dark:bg-slate-900/90 border border-slate-200/60 dark:border-slate-800 min-w-0">
                          <span className="text-[10px] text-slate-500 dark:text-slate-400 block font-medium leading-tight">Total Assigned</span>
                          <span className="font-bold text-slate-700 dark:text-slate-300 tabular-nums mt-0.5 block">{tech.assignedRepairsCount}</span>
                        </div>
                      </div>

                      {/* Action CTA */}
                      <div className="pt-1">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedTechForModal(tech)}
                          className="w-full min-h-[42px] h-10.5 rounded-xl text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 border-slate-200 dark:border-slate-700 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 mr-1.5 shrink-0" />
                          <span>View Workload Queue ({tech.activeRepairsCount})</span>
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          {/* Desktop Table View (container >= 880px on lg+): Zero Horizontal Scroll, Proportional table-fixed Layout */}
          <div className={desktopTableVisibility}>
            <table className="w-full min-w-0 lg:min-w-0 table-fixed text-left border-collapse text-xs">
              <colgroup>
                <col className="w-[19.5%]" />
                <col className="w-[11%]" />
                <col className="w-[12.5%]" />
                <col className="w-[8%]" />
                <col className="w-[7.5%]" />
                <col className="w-[7.5%]" />
                <col className="w-[8%]" />
                <col className="w-[8.5%]" />
                <col className="w-[7.5%]" />
                <col className="w-[10%]" />
              </colgroup>
              <thead>
                <tr className="mts-table-header-row bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-200/80 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-bold uppercase text-[10px] tracking-tight xl:tracking-wider">
                  <th className={`py-3 ${isCompactDesktop ? 'pl-3 pr-1.5' : 'pl-3.5 xl:pl-4 pr-2'} text-left whitespace-normal break-words`}>Technician</th>
                  <th className="py-3 px-1.5 text-left whitespace-normal break-words">Role</th>
                  <th className="py-3 px-1.5 text-center leading-tight whitespace-normal break-words">Workload Status</th>
                  <th className="py-3 px-1 text-center leading-tight whitespace-normal break-words">Active Jobs</th>
                  <th className="py-3 px-1 text-center leading-tight whitespace-normal break-words">Pending / Diag</th>
                  <th className="py-3 px-1 text-center leading-tight whitespace-normal break-words">In Progress</th>
                  <th className="py-3 px-1 text-center leading-tight whitespace-normal break-words">Waiting Parts</th>
                  <th className="py-3 px-1 text-center leading-tight whitespace-normal break-words">Completed</th>
                  <th className="py-3 px-1 text-center leading-tight whitespace-normal break-words">Urgent / High</th>
                  <th className={`py-3 ${isCompactDesktop ? 'pl-1 pr-3' : 'pl-1.5 pr-3.5 xl:pr-4'} text-right whitespace-nowrap`}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {filteredTechnicians.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-400">
                      <Users className="w-8 h-8 mx-auto mb-2 opacity-40" />
                      <p className="text-sm font-semibold">No technicians found matching filter criteria.</p>
                    </td>
                  </tr>
                ) : (
                  paginatedTechnicians.map((tech) => {
                    const roleBadge = getRoleBadge(tech.role);
                    const workloadMeta = getWorkloadMeta(tech.workloadStatus);
                    const WorkloadIcon = workloadMeta.icon;
                    const capacityPct = Math.min(100, (tech.activeRepairsCount / 10) * 100);

                    return (
                      <tr
                        key={tech.id}
                        className="mts-table-body-row hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        {/* 1. Technician: Avatar + Name + Truncated Email with Tooltip */}
                        <td className={`py-3 ${isCompactDesktop ? 'pl-3 pr-1.5' : 'pl-3.5 xl:pl-4 pr-2'} min-w-0`}>
                          <div className="flex items-center gap-2 xl:gap-2.5 min-w-0">
                            <Avatar className="w-8 h-8 xl:w-9 xl:h-9 rounded-xl border border-slate-200 dark:border-slate-700 shrink-0 shadow-2xs">
                              {tech.profileImage ? (
                                <AvatarImage src={tech.profileImage} alt={tech.name} className="object-cover" />
                              ) : null}
                              <AvatarFallback className="bg-slate-900 text-white dark:bg-white dark:text-slate-900 font-black text-xs">
                                {tech.name ? tech.name.substring(0, 2).toUpperCase() : 'TC'}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <Tooltip content={tech.name} side="top">
                                <span className="font-extrabold text-slate-900 dark:text-white leading-snug break-words block">
                                  {tech.name}
                                </span>
                              </Tooltip>
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <span
                                      tabIndex={0}
                                      className="text-[11px] text-slate-500 dark:text-slate-400 truncate block max-w-full focus:outline-none focus-visible:underline"
                                    >
                                      {tech.email}
                                    </span>
                                  }
                                />
                                <TooltipContent side="top" className="text-xs font-medium break-all">
                                  {tech.email}
                                  {tech.phoneNumber ? ` · ${tech.phoneNumber}` : ''}
                                </TooltipContent>
                              </Tooltip>
                            </div>
                          </div>
                        </td>

                        {/* 2. Role */}
                        <td className="py-3 px-1.5 min-w-0">
                          <Tooltip content={roleBadge.label} side="top">
                            <Badge
                              variant="outline"
                              className={`text-[10px] font-bold px-1.5 xl:px-2 py-0.5 rounded-lg border inline-flex items-center max-w-full whitespace-normal text-left leading-tight break-words ${roleBadge.class}`}
                            >
                              <span>{roleBadge.label}</span>
                            </Badge>
                          </Tooltip>
                        </td>

                        {/* 3. Workload Status with Meaningful Lucide Icon */}
                        <td className="py-3 px-1.5 text-center min-w-0">
                          <Tooltip content={`${workloadMeta.label} (${workloadMeta.rangeLabel})`} side="top">
                            <Badge
                              variant="outline"
                              className={`text-[10px] font-bold px-1.5 xl:px-2 py-0.5 rounded-lg border inline-flex items-center justify-center gap-1 max-w-full whitespace-nowrap ${workloadMeta.badgeClass}`}
                            >
                              <WorkloadIcon className="w-3 h-3 xl:w-3.5 xl:h-3.5 shrink-0" />
                              <span>{workloadMeta.shortLabel}</span>
                            </Badge>
                          </Tooltip>
                        </td>

                        {/* 4. Active Jobs & Capacity Bar */}
                        <td className="py-3 px-1 text-center">
                          <div className="inline-flex flex-col items-center w-full max-w-[58px] mx-auto">
                            <span className="font-extrabold text-sm text-slate-900 dark:text-white tabular-nums">
                              {tech.activeRepairsCount}
                            </span>
                            <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden mt-1">
                              <div
                                className={`h-full rounded-full ${workloadMeta.barColor}`}
                                style={{ width: `${capacityPct}%` }}
                              />
                            </div>
                          </div>
                        </td>

                        {/* 5. Pending / Diagnosing */}
                        <td className="py-3 px-1 text-center font-bold text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                          {tech.pendingCount}
                        </td>

                        {/* 6. In Progress */}
                        <td className="py-3 px-1 text-center tabular-nums whitespace-nowrap">
                          <span className="inline-flex items-center justify-center px-2 py-0.5 rounded-md font-bold bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800/80">
                            {tech.inProgressCount}
                          </span>
                        </td>

                        {/* 7. Waiting for Parts */}
                        <td className="py-3 px-1 text-center font-semibold text-slate-600 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {tech.waitingForPartsCount}
                        </td>

                        {/* 8. Completed */}
                        <td className="py-3 px-1 text-center font-semibold text-teal-600 dark:text-teal-400 tabular-nums whitespace-nowrap">
                          {tech.completedCount}
                        </td>

                        {/* 9. Urgent / High */}
                        <td className="py-3 px-1 text-center tabular-nums whitespace-nowrap">
                          {tech.highPriorityCount > 0 ? (
                            <span className="px-1.5 py-0.5 rounded-md font-extrabold bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 inline-flex items-center justify-center gap-1">
                              <Flame className="w-3 h-3 shrink-0" />
                              <span>{tech.highPriorityCount}</span>
                            </span>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-700">-</span>
                          )}
                        </td>

                        {/* 10. Actions */}
                        <td className={`py-3 ${isCompactDesktop ? 'pl-1 pr-3' : 'pl-1.5 pr-3.5 xl:pr-4'} text-right`}>
                          <Tooltip content={`View Workload Queue (${tech.activeRepairsCount})`} side="top">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setSelectedTechForModal(tech)}
                              aria-label={`View workload queue for ${tech.name}`}
                              className="h-8 min-h-[32px] rounded-xl px-2 xl:px-2.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 cursor-pointer inline-flex items-center justify-center gap-1 shrink-0 whitespace-nowrap"
                            >
                              <Eye className="w-3.5 h-3.5 shrink-0" />
                              <span>View</span>
                            </Button>
                          </Tooltip>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Directory Anchored Pagination Footer */}
          <Pagination
            currentPage={techPage}
            totalItems={filteredTechnicians.length}
            pageSize={effectivePageSize}
            onPageChange={setTechPage}
            itemLabel="technician"
            itemsLabel="technicians"
            pageSizeOptions={DIRECTORY_PAGE_SIZE_OPTIONS}
            selectedPageSize={pageSize}
            onPageSizeChange={handlePageSizeChange}
            rangeFormat="to"
            showWhenEmpty
            className="rounded-none border-x-0 border-b-0 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/95"
          />
        </div>

        {/* ====================================================================
            4. TECHNICIAN ACTIVE QUEUE MODAL
           ==================================================================== */}
        <Dialog open={!!selectedTechForModal} onOpenChange={(open) => !open && setSelectedTechForModal(null)}>
          <DialogContent className="mts-modal-surface w-[calc(100vw-1rem)] sm:w-full max-w-3xl rounded-3xl p-4 sm:p-6 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 max-h-[88dvh] flex flex-col">
            <DialogHeader className="border-b border-slate-100 dark:border-slate-800 pb-4 pr-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar className="w-11 h-11 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm shrink-0">
                    {selectedTechForModal?.profileImage ? (
                      <AvatarImage src={selectedTechForModal.profileImage} alt={selectedTechForModal.name} />
                    ) : null}
                    <AvatarFallback className="bg-indigo-600 text-white font-black">
                      {selectedTechForModal?.name ? selectedTechForModal.name.substring(0, 2).toUpperCase() : 'TC'}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <DialogTitle className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                      <span className="truncate">{selectedTechForModal?.name}</span>
                      {selectedTechForModal && (() => {
                        const modalMeta = getWorkloadMeta(selectedTechForModal.workloadStatus);
                        const ModalIcon = modalMeta.icon;
                        return (
                          <Badge variant="outline" className={`text-[10px] font-bold inline-flex items-center gap-1 ${modalMeta.badgeClass}`}>
                            <ModalIcon className="w-3 h-3 shrink-0" />
                            <span>{modalMeta.shortLabel}</span>
                          </Badge>
                        );
                      })()}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                      Active Repair Workorders Queue ({selectedTechForModal?.activeRepairs.length || 0} jobs)
                    </DialogDescription>
                  </div>
                </div>

                {/* Device category distribution pills */}
                <div className="hidden sm:flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                  {selectedTechForModal && Object.entries(selectedTechForModal.deviceCategories)
                    .filter(([, count]) => count > 0)
                    .map(([cat, count]) => (
                      <span key={cat} className="px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 tabular-nums">
                        {cat}: {count}
                      </span>
                    ))}
                </div>
              </div>
            </DialogHeader>

            {/* Repairs List */}
            <div className="flex-1 overflow-y-auto space-y-2.5 py-4 pr-1 min-h-[220px]">
              {selectedTechForModal?.activeRepairs.length === 0 ? (
                <div className="py-12 text-center text-slate-400">
                  <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-emerald-500 opacity-60" />
                  <p className="text-sm font-bold text-slate-800 dark:text-slate-200">Bench Queue is Empty</p>
                  <p className="text-xs text-slate-400 mt-1">This technician currently has no active repair tickets assigned.</p>
                </div>
              ) : (
                paginatedModalRepairs.map((repair) => {
                  const priorityMeta = getPriorityMeta(repair);
                  const statusMeta = STATUS_STYLES[repair.status] || { label: repair.status, badge: 'bg-slate-100 text-slate-700' };

                  return (
                    <div
                      key={repair.id}
                      className="mts-surface-secondary p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40 hover:bg-white dark:hover:bg-slate-800 transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-black text-xs text-indigo-600 dark:text-indigo-400">
                            #{repair.repairNumber}
                          </span>
                          <Badge variant="outline" className={`text-[9.5px] font-extrabold px-1.5 py-0.2 rounded-md ${priorityMeta.badgeClass}`}>
                            {priorityMeta.indicatorText}
                          </Badge>
                          <Badge variant="outline" className={`text-[9.5px] font-bold px-1.5 py-0.2 rounded-md ${statusMeta.badge}`}>
                            {statusMeta.label}
                          </Badge>
                          <span className="text-[10px] text-slate-400 font-semibold">
                            Category: {repair.category}
                          </span>
                        </div>
                        <p className="font-extrabold text-xs text-slate-900 dark:text-white truncate">
                          {formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          Customer: <span className="font-semibold text-slate-700 dark:text-slate-300">{repair.customerName}</span> ({repair.customerPhone})
                        </p>
                        {repair.problemDescription && (
                          <p className="text-[11px] text-slate-400 line-clamp-1 italic">
                            &ldquo;{repair.problemDescription}&rdquo;
                          </p>
                        )}
                      </div>

                      {/* Management Action Buttons */}
                      <div className="flex items-center gap-1.5 shrink-0 w-full sm:w-auto justify-end pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-200 dark:border-slate-700">
                        {onOpenPriorityModal && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedTechForModal(null);
                              onOpenPriorityModal(repair);
                            }}
                            className="h-8 rounded-xl px-2.5 text-xs font-bold border-slate-200 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Flame className="w-3 h-3 mr-1 text-amber-500 shrink-0" />
                            <span>Priority</span>
                          </Button>
                        )}

                        {onOpenAssignModal && (
                          <Button
                            variant="default"
                            size="sm"
                            onClick={() => {
                              setSelectedTechForModal(null);
                              onOpenAssignModal(repair);
                            }}
                            className="mts-btn-primary h-8 rounded-xl px-3 text-xs font-bold cursor-pointer"
                          >
                            <ArrowRightLeft className="w-3 h-3 mr-1 shrink-0" />
                            <span>Reassign</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            {modalRepairs.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                <Pagination
                  compact
                  hideNavigationOnSinglePage
                  currentPage={modalPage}
                  totalItems={modalRepairs.length}
                  pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                  onPageChange={setModalPage}
                  itemLabel="repair"
                  itemsLabel="repairs"
                />
              </div>
            )}
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
};
