import React, { useState, useMemo, useEffect } from 'react';
import {
  Activity,
  UserCheck,
  AlertTriangle,
  Flame,
  Zap,
  Wrench,
  CheckCircle2,
  Package,
  Clock,
  ArrowRightLeft,
  ChevronRight,
  Filter,
  BarChart3,
  Smartphone,
  Tablet,
  Laptop,
  Tv,
  Eye,
  SlidersHorizontal
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { TechnicianPerformance } from './types';
import { getWorkloadMeta } from './workloadUtils';
import { STATUS_STYLES, getPriorityMeta, DEVICE_CATEGORIES, DeviceCategory } from '@/pages/technician/types';
import { formatTimeAgo } from '@/lib/timeUtils';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { formatDeviceName } from '@/lib/device';
import { TechnicianManagerWorkloadSkeleton } from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';
import type { LoadErrorState } from '@/lib/loadError';

interface TechnicianWorkloadTabProps {
  technicians: TechnicianPerformance[];
  loading: boolean;
  loaded?: boolean;
  error?: LoadErrorState | null;
  onOpenAssignModal?: (repair: any) => void;
  onOpenPriorityModal?: (repair: any) => void;
  onRefresh?: () => void;
  containerWidth?: number;
}

export const TechnicianWorkloadTab: React.FC<TechnicianWorkloadTabProps> = ({
  technicians,
  loading,
  loaded = true,
  error = null,
  onOpenAssignModal,
  onOpenPriorityModal,
  onRefresh,
  containerWidth = 1200,
}) => {
  const [selectedTechId, setSelectedTechId] = useState<string>('ALL');
  const [selectedCategory, setSelectedCategory] = useState<DeviceCategory>('ALL');
  const [selectedStatus, setSelectedStatus] = useState<string>('ALL');
  const [techPage, setTechPage] = useState(1);
  const [benchPages, setBenchPages] = useState<Record<string, number>>({});

  // Filter technicians
  const displayedTechnicians = useMemo(() => {
    if (selectedTechId === 'ALL') return technicians;
    return technicians.filter(t => t.id === selectedTechId);
  }, [technicians, selectedTechId]);

  useEffect(() => {
    setTechPage(1);
  }, [selectedTechId, selectedCategory, selectedStatus]);

  useEffect(() => {
    setTechPage((prev) => clampPage(prev, displayedTechnicians.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [displayedTechnicians.length]);

  useEffect(() => {
    setBenchPages({});
  }, [selectedCategory]);

  const { data: paginatedTechnicians } = useMemo(
    () => paginateArray(displayedTechnicians, techPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [displayedTechnicians, techPage]
  );

  // Overall capacity aggregates
  const capacityStats = useMemo(() => {
    let totalActive = 0;
    let availableCount = 0;
    let normalCount = 0;
    let heavyCount = 0;
    let overloadedCount = 0;

    technicians.forEach(t => {
      totalActive += t.activeRepairsCount;
      if (t.workloadStatus === 'AVAILABLE') availableCount++;
      else if (t.workloadStatus === 'NORMAL') normalCount++;
      else if (t.workloadStatus === 'HEAVY') heavyCount++;
      else if (t.workloadStatus === 'OVERLOADED') overloadedCount++;
    });

    return {
      totalActive,
      availableCount,
      normalCount,
      heavyCount,
      overloadedCount,
    };
  }, [technicians]);

  if (loading && technicians.length === 0) {
    return <TechnicianManagerWorkloadSkeleton containerWidth={containerWidth} />;
  }

  if (error && !loaded && technicians.length === 0) {
    return (
      <ErrorState
        compact
        title="Couldn't load workload data"
        message={error.message}
        onRetry={error.forbidden ? undefined : onRefresh}
      />
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <ErrorState
          inline
          message={error.message}
          onRetry={error.forbidden ? undefined : onRefresh}
        />
      )}
      {/* ====================================================================
          1. COMPARATIVE WORKLOAD CAPACITY OVERVIEW
         ==================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Available Capacity */}
        <Card className="rounded-2xl border-[var(--ok)]/30 bg-[var(--ok-soft)] shadow-xs">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-[var(--ok)] uppercase tracking-wider">
                Available Capacity
              </span>
              <div className="w-8 h-8 rounded-xl bg-[var(--ok-soft)] text-[var(--ok)] flex items-center justify-center">
                <UserCheck className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-[var(--ok)]">
                {capacityStats.availableCount}
              </span>
              <span className="text-xs text-[var(--ink-2)] font-semibold">
                technicians (0-2 jobs)
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Normal Capacity */}
        <Card className="rounded-2xl border-[var(--info)]/30 bg-[var(--info-soft)] shadow-xs">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-[var(--info)] uppercase tracking-wider">
                Normal Workload
              </span>
              <div className="w-8 h-8 rounded-xl bg-[var(--info-soft)] text-[var(--info)] flex items-center justify-center">
                <Activity className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-[var(--info)]">
                {capacityStats.normalCount}
              </span>
              <span className="text-xs text-[var(--ink-2)] font-semibold">
                technicians (3-6 jobs)
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Heavy Capacity */}
        <Card className="rounded-2xl border-[var(--warn)]/30 bg-[var(--warn-soft)] shadow-xs">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-[var(--warn)] uppercase tracking-wider">
                Heavy Workload
              </span>
              <div className="w-8 h-8 rounded-xl bg-[var(--warn-soft)] text-[var(--warn)] flex items-center justify-center">
                <Flame className="w-4 h-4 text-[var(--warn)]" />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-[var(--warn)]">
                {capacityStats.heavyCount}
              </span>
              <span className="text-xs text-[var(--ink-2)] font-semibold">
                technicians (7-9 jobs)
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Overloaded */}
        <Card className="rounded-2xl border-[var(--bad)]/30 bg-[var(--bad-soft)] shadow-xs">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold text-[var(--bad)] uppercase tracking-wider">
                Overloaded Benches
              </span>
              <div className="w-8 h-8 rounded-xl bg-[var(--bad-soft)] text-[var(--bad)] flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4 text-[var(--bad)] shrink-0" />
              </div>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-black text-[var(--bad)]">
                {capacityStats.overloadedCount}
              </span>
              <span className="text-xs text-[var(--ink-2)] font-semibold">
                technicians (10+ jobs)
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ====================================================================
          2. FILTER TOOLBAR
         ==================================================================== */}
      <div className="mts-surface-card bg-[var(--surface)] p-4 sm:p-5 rounded-2xl border border-[var(--line)] shadow-xs flex flex-wrap items-center justify-between gap-3">
        {/* Technician Filter Pill */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:pb-0 max-w-full">
          <button
            type="button"
            onClick={() => setSelectedTechId('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer ${
              selectedTechId === 'ALL'
                ? 'mts-btn-primary'
                : 'mts-surface-secondary text-[var(--ink-2)]'
            }`}
          >
            All Technicians ({technicians.length})
          </button>
          {technicians.map(t => {
            const wMeta = getWorkloadMeta(t.workloadStatus);
            const WIcon = wMeta.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSelectedTechId(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                  selectedTechId === t.id
                    ? 'mts-btn-primary'
                    : 'mts-surface-secondary text-[var(--ink-2)]'
                }`}
              >
                <WIcon className={`w-3.5 h-3.5 shrink-0 ${selectedTechId === t.id ? '' : wMeta.iconColorClass}`} />
                <span>{t.name}</span>
                <span className="text-[10px] opacity-75 tabular-nums">({t.activeRepairsCount})</span>
              </button>
            );
          })}
        </div>

        {/* Device Category Filter */}
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-bold text-[var(--ink-3)]">Category:</span>
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value as any)}
            className="mts-input-surface h-9 px-3 rounded-xl bg-[var(--raised)] border border-[var(--line)] text-xs font-bold text-[var(--ink)] cursor-pointer"
          >
            {DEVICE_CATEGORIES.map(c => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* ====================================================================
          3. COMPARATIVE TECHNICIAN CARDS & QUEUES
         ==================================================================== */}
      <div className={`grid grid-cols-1 ${containerWidth >= 1200 ? 'md:grid-cols-2 xl:grid-cols-3' : 'md:grid-cols-2'} gap-4 sm:gap-5 min-w-0`}>
        {paginatedTechnicians.map((tech) => {
          // Filter repair queue by category if selected
          const filteredActiveRepairs = tech.activeRepairs.filter(r => {
            if (selectedCategory !== 'ALL' && r.category !== selectedCategory) {
              return false;
            }
            return true;
          });
          const currentBenchPage = clampPage(benchPages[tech.id] || 1, filteredActiveRepairs.length, DEFAULT_DASHBOARD_PAGE_SIZE);
          const { data: paginatedBenchRepairs } = paginateArray(
            filteredActiveRepairs,
            currentBenchPage,
            DEFAULT_DASHBOARD_PAGE_SIZE
          );

          return (
            <div
              key={tech.id}
              className="mts-surface-card bg-[var(--surface)] rounded-3xl border border-[var(--line)] shadow-xs overflow-hidden flex flex-col"
            >
              {/* Header Box */}
              <div className="mts-surface-secondary p-4 sm:p-5 border-b border-[var(--border-subtle)] bg-[var(--raised)]">
                <div className="flex items-start justify-between gap-3 min-w-0">
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar className="w-10 h-10 rounded-2xl border border-[var(--line)] shrink-0">
                      {tech.profileImage ? (
                        <AvatarImage src={tech.profileImage} alt={tech.name} />
                      ) : null}
                      <AvatarFallback className="bg-[var(--accent-primary)] text-white font-black text-xs">
                        {tech.name ? tech.name.substring(0, 2).toUpperCase() : 'TC'}
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <span className="font-black text-sm text-[var(--ink)] truncate block">
                        {tech.name}
                      </span>
                      <span className="text-[11px] font-semibold text-[var(--ink-3)] truncate block">
                        {tech.role.replace(/_/g, ' ')}
                      </span>
                    </div>
                  </div>

                  {(() => {
                    const wMeta = getWorkloadMeta(tech.workloadStatus);
                    const WIcon = wMeta.icon;
                    return (
                      <Badge variant="outline" className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-lg border inline-flex items-center gap-1 shrink-0 ${wMeta.badgeClass}`}>
                        <WIcon className="w-3 h-3 shrink-0" />
                        <span>{wMeta.shortLabel}</span>
                      </Badge>
                    );
                  })()}
                </div>

                {/* Capacity Progress Bar */}
                <div className="mt-3.5 space-y-1">
                  <div className="flex items-center justify-between text-[11px] font-bold">
                    <span className="text-[var(--ink-2)]">Active Workload Capacity</span>
                    <span className="text-[var(--ink)] font-mono">{tech.activeRepairsCount} / 10 jobs</span>
                  </div>
                  <div className="w-full h-2 bg-[var(--raised)] rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        tech.activeRepairsCount >= 10
                          ? 'bg-[var(--bad)]'
                          : tech.activeRepairsCount >= 7
                          ? 'bg-[var(--warn)]'
                          : 'bg-[var(--ok)]'
                      }`}
                      style={{ width: `${Math.min(100, (tech.activeRepairsCount / 10) * 100)}%` }}
                    />
                  </div>
                </div>

                {/* Hardware Category Pills */}
                <div className="mt-3 flex flex-wrap gap-1">
                  {Object.entries(tech.deviceCategories)
                    .filter(([_, count]) => count > 0)
                    .map(([cat, count]) => (
                      <span
                        key={cat}
                        className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[var(--surface)] border border-[var(--line)] text-[var(--ink-2)]"
                      >
                        {cat}: {count}
                      </span>
                    ))}
                </div>
              </div>

              {/* Status Counters Strip */}
              <div className="grid grid-cols-4 p-3 border-b border-[var(--border-subtle)] text-center divide-x divide-[var(--border-subtle)] text-xs">
                <div>
                  <span className="text-[10px] text-[var(--ink-3)] font-bold uppercase block">Pending</span>
                  <span className="font-extrabold text-[var(--ink)]">{tech.pendingCount}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--info)] font-bold uppercase block">In Prog</span>
                  <span className="font-extrabold text-[var(--info)]">{tech.inProgressCount}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--warn)] font-bold uppercase block">Parts</span>
                  <span className="font-extrabold text-[var(--warn)]">{tech.waitingForPartsCount}</span>
                </div>
                <div>
                  <span className="text-[10px] text-[var(--bad)] font-bold uppercase block">Urgent</span>
                  <span className="font-extrabold text-[var(--bad)]">{tech.highPriorityCount}</span>
                </div>
              </div>

              {/* Active Repairs List */}
              <div className="flex-1 p-3.5 space-y-2.5 overflow-y-auto max-h-[360px] min-h-[160px]">
                {filteredActiveRepairs.length === 0 ? (
                  <div className="py-8 text-center text-[var(--ink-3)]">
                    <CheckCircle2 className="w-6 h-6 mx-auto mb-1 text-[var(--ok)] opacity-50" />
                    <p className="text-xs font-semibold">No active jobs in this view</p>
                  </div>
                ) : (
                  paginatedBenchRepairs.map((repair) => {
                    const priorityMeta = getPriorityMeta(repair);
                    const statusMeta = STATUS_STYLES[repair.status] || { label: repair.status, badge: 'bg-[var(--raised)] text-[var(--ink-2)]' };

                    return (
                      <div
                        key={repair.id}
                        className="mts-surface-secondary p-3 rounded-2xl border border-[var(--line)] bg-[var(--raised)] hover:bg-[var(--raised)] transition-colors space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-black text-xs text-[var(--accent-primary)]">
                            #{repair.repairNumber}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <Badge variant="outline" className={`text-[9px] font-extrabold px-2 py-0.5 whitespace-nowrap shrink-0 ${priorityMeta.badgeClass}`}>
                              {priorityMeta.indicatorText}
                            </Badge>
                            <Badge variant="outline" className={`text-[9px] font-bold px-2.5 py-0.5 whitespace-nowrap shrink-0 ${statusMeta.badge}`}>
                              {statusMeta.label}
                            </Badge>
                          </div>
                        </div>

                        <p className="font-bold text-xs text-[var(--ink)] truncate">
                          {formatDeviceName(repair.deviceBrand, repair.deviceModel).fullName}
                        </p>
                        <p className="text-[10.5px] text-[var(--ink-2)] truncate">
                          Customer: {repair.customerName}
                        </p>

                        {/* Reassign / Priority Quick Bar */}
                        <div className="pt-1.5 flex items-center justify-between border-t border-[var(--border-subtle)] text-[10px]">
                          <span className="text-[var(--ink-3)]">
                            {formatTimeAgo(repair.updatedAt)}
                          </span>

                          <div className="flex items-center gap-1">
                            {onOpenPriorityModal && (
                              <button
                                type="button"
                                onClick={() => onOpenPriorityModal(repair)}
                                className="px-2 py-0.5 rounded-md font-bold text-[var(--warn)] hover:bg-[var(--warn-soft)] cursor-pointer"
                              >
                                Priority
                              </button>
                            )}
                            {onOpenAssignModal && (
                              <button
                                type="button"
                                onClick={() => onOpenAssignModal(repair)}
                                className="px-2 py-0.5 rounded-md font-bold text-[var(--accent-primary)] hover:bg-[var(--accent-subtle)] cursor-pointer"
                              >
                                Reassign
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <Pagination
                compact
                hideNavigationOnSinglePage
                currentPage={currentBenchPage}
                totalItems={filteredActiveRepairs.length}
                pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                onPageChange={(nextPage) => setBenchPages((prev) => ({ ...prev, [tech.id]: nextPage }))}
                itemLabel="job"
                itemsLabel="jobs"
                className="mts-surface-secondary rounded-none border-x-0 border-b-0"
              />
            </div>
          );
        })}
      </div>

      <Pagination
        currentPage={techPage}
        totalItems={displayedTechnicians.length}
        pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
        onPageChange={setTechPage}
        itemLabel="technician bench"
        itemsLabel="technician benches"
        hideNavigationOnSinglePage
      />
    </div>
  );
};
