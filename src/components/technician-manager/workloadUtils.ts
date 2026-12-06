import {
  Layers,
  CheckCircle2,
  Gauge,
  AlertTriangle,
  Flame,
  type LucideIcon,
} from 'lucide-react';
import type { WorkloadStatus } from './types';

export interface WorkloadVisualMeta {
  status: WorkloadStatus;
  label: string;
  shortLabel: string;
  rangeLabel: string;
  icon: LucideIcon;
  badgeClass: string;
  activePillClass: string;
  inactivePillClass: string;
  barColor: string;
  iconColorClass: string;
}

const WORKLOAD_META_MAP: Record<WorkloadStatus, WorkloadVisualMeta> = {
  AVAILABLE: {
    status: 'AVAILABLE',
    label: 'Available',
    shortLabel: 'Available',
    rangeLabel: '0–2 jobs',
    icon: CheckCircle2,
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
    activePillClass:
      'bg-emerald-600 text-white border-emerald-600 dark:bg-emerald-500 dark:text-slate-950 dark:border-emerald-400 shadow-xs',
    inactivePillClass:
      'bg-emerald-50/70 hover:bg-emerald-100/80 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/50 dark:text-emerald-300 dark:border-emerald-800/80',
    barColor: 'bg-emerald-500',
    iconColorClass: 'text-emerald-600 dark:text-emerald-400',
  },
  NORMAL: {
    status: 'NORMAL',
    label: 'Normal Workload',
    shortLabel: 'Normal',
    rangeLabel: '3–6 jobs',
    icon: Gauge,
    badgeClass:
      'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800',
    activePillClass:
      'bg-blue-600 text-white border-blue-600 dark:bg-blue-500 dark:text-slate-950 dark:border-blue-400 shadow-xs',
    inactivePillClass:
      'bg-blue-50/70 hover:bg-blue-100/80 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:hover:bg-blue-900/50 dark:text-blue-300 dark:border-blue-800/80',
    barColor: 'bg-blue-500',
    iconColorClass: 'text-blue-600 dark:text-blue-400',
  },
  HEAVY: {
    status: 'HEAVY',
    label: 'Heavy Workload',
    shortLabel: 'Heavy',
    rangeLabel: '7–9 jobs',
    icon: AlertTriangle,
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
    activePillClass:
      'bg-amber-600 text-white border-amber-600 dark:bg-amber-500 dark:text-slate-950 dark:border-amber-400 shadow-xs',
    inactivePillClass:
      'bg-amber-50/70 hover:bg-amber-100/80 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:hover:bg-amber-900/50 dark:text-amber-300 dark:border-amber-800/80',
    barColor: 'bg-amber-500',
    iconColorClass: 'text-amber-600 dark:text-amber-400',
  },
  OVERLOADED: {
    status: 'OVERLOADED',
    label: 'Overloaded',
    shortLabel: 'Overloaded',
    rangeLabel: '10+ jobs',
    icon: Flame,
    badgeClass:
      'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800',
    activePillClass:
      'bg-red-600 text-white border-red-600 dark:bg-red-500 dark:text-white dark:border-red-400 shadow-xs',
    inactivePillClass:
      'bg-red-50/70 hover:bg-red-100/80 text-red-700 border-red-200 dark:bg-red-950/40 dark:hover:bg-red-900/50 dark:text-red-300 dark:border-red-800/80',
    barColor: 'bg-red-500',
    iconColorClass: 'text-red-600 dark:text-red-400',
  },
};

export function getWorkloadMeta(status?: string | null): WorkloadVisualMeta {
  const normalized = String(status || '').toUpperCase() as WorkloadStatus;
  return WORKLOAD_META_MAP[normalized] || WORKLOAD_META_MAP.AVAILABLE;
}

export interface WorkloadFilterChip {
  key: 'ALL' | WorkloadStatus;
  label: string;
  rangeLabel?: string;
  icon: LucideIcon;
  activeClass: string;
  inactiveClass: string;
}

export const WORKLOAD_FILTER_CHIPS: WorkloadFilterChip[] = [
  {
    key: 'ALL',
    label: 'All Workloads',
    icon: Layers,
    activeClass:
      'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-950 dark:border-white shadow-xs',
    inactiveClass:
      'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-300 dark:border-slate-700',
  },
  {
    key: 'AVAILABLE',
    label: 'Available',
    rangeLabel: '0–2',
    icon: CheckCircle2,
    activeClass: WORKLOAD_META_MAP.AVAILABLE.activePillClass,
    inactiveClass: WORKLOAD_META_MAP.AVAILABLE.inactivePillClass,
  },
  {
    key: 'NORMAL',
    label: 'Normal',
    rangeLabel: '3–6',
    icon: Gauge,
    activeClass: WORKLOAD_META_MAP.NORMAL.activePillClass,
    inactiveClass: WORKLOAD_META_MAP.NORMAL.inactivePillClass,
  },
  {
    key: 'HEAVY',
    label: 'Heavy',
    rangeLabel: '7–9',
    icon: AlertTriangle,
    activeClass: WORKLOAD_META_MAP.HEAVY.activePillClass,
    inactiveClass: WORKLOAD_META_MAP.HEAVY.inactivePillClass,
  },
  {
    key: 'OVERLOADED',
    label: 'Overloaded',
    rangeLabel: '10+',
    icon: Flame,
    activeClass: WORKLOAD_META_MAP.OVERLOADED.activePillClass,
    inactiveClass: WORKLOAD_META_MAP.OVERLOADED.inactivePillClass,
  },
];
