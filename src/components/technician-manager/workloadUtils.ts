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
    badgeClass: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--line)]',
    activePillClass: 'bg-[var(--brand-fill)] text-[var(--on-brand)] border-[var(--brand-fill)]',
    inactivePillClass:
      'bg-[var(--raised)] hover:bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)]',
    barColor: 'bg-[var(--ok)]',
    iconColorClass: 'text-[var(--ok)]',
  },
  NORMAL: {
    status: 'NORMAL',
    label: 'Normal Workload',
    shortLabel: 'Normal',
    rangeLabel: '3–6 jobs',
    icon: Gauge,
    badgeClass: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--line)]',
    activePillClass: 'bg-[var(--brand-fill)] text-[var(--on-brand)] border-[var(--brand-fill)]',
    inactivePillClass:
      'bg-[var(--raised)] hover:bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)]',
    barColor: 'bg-[var(--info)]',
    iconColorClass: 'text-[var(--info)]',
  },
  HEAVY: {
    status: 'HEAVY',
    label: 'Heavy Workload',
    shortLabel: 'Heavy',
    rangeLabel: '7–9 jobs',
    icon: AlertTriangle,
    badgeClass: 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--line)]',
    activePillClass: 'bg-[var(--brand-fill)] text-[var(--on-brand)] border-[var(--brand-fill)]',
    inactivePillClass:
      'bg-[var(--raised)] hover:bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)]',
    barColor: 'bg-[var(--warn)]',
    iconColorClass: 'text-[var(--warn)]',
  },
  OVERLOADED: {
    status: 'OVERLOADED',
    label: 'Overloaded',
    shortLabel: 'Overloaded',
    rangeLabel: '10+ jobs',
    icon: Flame,
    badgeClass: 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--line)]',
    activePillClass: 'bg-[var(--brand-fill)] text-[var(--on-brand)] border-[var(--brand-fill)]',
    inactivePillClass:
      'bg-[var(--raised)] hover:bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)]',
    barColor: 'bg-[var(--bad)]',
    iconColorClass: 'text-[var(--bad)]',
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
    activeClass: 'bg-[var(--brand-fill)] text-[var(--on-brand)] border-[var(--brand-fill)]',
    inactiveClass: 'bg-[var(--raised)] hover:bg-[var(--surface)] text-[var(--ink-2)] border-[var(--line)]',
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
