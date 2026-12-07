import React from 'react';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  XCircle,
  Wrench,
  Package,
  Truck,
  ShieldCheck,
  Activity,
  CircleDot,
  LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

export type SemanticBadgeTone =
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'accent'
  | 'neutral';

const TONE_CLASSES: Record<SemanticBadgeTone, string> = {
  success:
    'bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]',
  warning:
    'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]',
  danger:
    'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]',
  info:
    'bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]',
  accent:
    'bg-[var(--accent-subtle)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] border-[var(--accent-border)]',
  neutral:
    'bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--border-default)]',
};

export interface StatusMeta {
  label: string;
  tone: SemanticBadgeTone;
  icon: LucideIcon;
}

export function getRepairStatusMeta(status?: string | null): StatusMeta {
  const s = (status || '').toUpperCase().trim();
  switch (s) {
    case 'PENDING':
      return { label: 'Pending', tone: 'warning', icon: Clock };
    case 'RECEIVED':
      return { label: 'Received', tone: 'info', icon: Package };
    case 'DIAGNOSING':
      return { label: 'Diagnosing', tone: 'accent', icon: Wrench };
    case 'IN_PROCESS':
    case 'IN_PROGRESS':
    case 'REPAIRING':
    case 'TESTING':
      return { label: 'In Progress', tone: 'info', icon: Wrench };
    case 'WAITING_FOR_PARTS':
      return { label: 'Waiting Parts', tone: 'accent', icon: Package };
    case 'REPAIRED':
    case 'REPROBLEM_FIXED':
    case 'WARRANTY_FIXED':
      return { label: 'Repaired', tone: 'success', icon: CheckCircle2 };
    case 'READY':
    case 'READY_FOR_PICKUP':
    case 'READY_FOR_DELIVERY':
      return { label: 'Ready for Pickup', tone: 'success', icon: CheckCircle2 };
    case 'DISPATCHED_VIA_COURIER':
    case 'COURIER_DISPATCHED':
      return { label: 'Dispatched', tone: 'info', icon: Truck };
    case 'DELIVERED':
    case 'COMPLETED':
      return { label: 'Delivered', tone: 'neutral', icon: ShieldCheck };
    case 'RE_PROBLEM':
    case 'REPROBLEM':
      return { label: 'Re-Problem', tone: 'danger', icon: AlertTriangle };
    case 'CANNOT_REPAIR':
      return { label: 'Cannot Repair', tone: 'danger', icon: XCircle };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'neutral', icon: XCircle };
    default:
      return {
        label: s ? s.replace(/_/g, ' ') : 'Unknown',
        tone: 'neutral',
        icon: CircleDot,
      };
  }
}

export function getPriorityMeta(priority?: string | null): StatusMeta {
  const p = (priority || 'NORMAL').toUpperCase().trim();
  switch (p) {
    case 'URGENT':
      return { label: 'Urgent', tone: 'danger', icon: AlertTriangle };
    case 'HIGH':
      return { label: 'High', tone: 'warning', icon: AlertTriangle };
    case 'LOW':
      return { label: 'Low', tone: 'neutral', icon: CircleDot };
    case 'NORMAL':
    default:
      return { label: 'Normal', tone: 'info', icon: CircleDot };
  }
}

export function getPaymentStatusMeta(status?: string | null): StatusMeta {
  const s = (status || '').toUpperCase().trim();
  switch (s) {
    case 'PAID':
    case 'SETTLED':
    case 'COMPLETED':
      return { label: 'Paid', tone: 'success', icon: CheckCircle2 };
    case 'PARTIAL':
    case 'ADVANCE':
    case 'ADVANCE_PAID':
      return { label: 'Partial', tone: 'warning', icon: Clock };
    case 'UNPAID':
    case 'PENDING':
    case 'DUE':
      return { label: 'Due', tone: 'danger', icon: AlertTriangle };
    case 'REFUNDED':
      return { label: 'Refunded', tone: 'neutral', icon: XCircle };
    default:
      return {
        label: s ? s.replace(/_/g, ' ') : 'Pending',
        tone: 'neutral',
        icon: CircleDot,
      };
  }
}

export function getGenericStatusMeta(status?: string | null): StatusMeta {
  const s = (status || '').toUpperCase().trim();
  if (
    ['APPROVED', 'ACTIVE', 'PRESENT', 'SENT', 'DELIVERED', 'HEALTHY', 'COMPLETED', 'RESOLVED', 'VERIFIED'].includes(
      s
    )
  ) {
    return { label: s.replace(/_/g, ' '), tone: 'success', icon: CheckCircle2 };
  }
  if (['PENDING', 'LATE', 'LOW_STOCK', 'IN_TRANSIT', 'WAITING', 'REQUESTED', 'HALF_DAY'].includes(s)) {
    return { label: s.replace(/_/g, ' '), tone: 'warning', icon: Clock };
  }
  if (['REJECTED', 'FAILED', 'EXPIRED', 'OUT_OF_STOCK', 'ABSENT', 'BLOCKED', 'REVOKED', 'CLAIMED'].includes(s)) {
    return { label: s.replace(/_/g, ' '), tone: 'danger', icon: XCircle };
  }
  if (['PROCESSING', 'ASSIGNED', 'IN_PROGRESS', 'INFO'].includes(s)) {
    return { label: s.replace(/_/g, ' '), tone: 'info', icon: Activity };
  }
  return { label: s ? s.replace(/_/g, ' ') : 'Neutral', tone: 'neutral', icon: CircleDot };
}

export interface StatusBadgeProps {
  label?: string;
  status?: string | null;
  kind?: 'repair' | 'priority' | 'payment' | 'generic';
  tone?: SemanticBadgeTone;
  showIcon?: boolean;
  size?: 'xs' | 'sm';
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  status,
  kind = 'generic',
  tone,
  showIcon = true,
  size = 'xs',
  className,
}) => {
  const meta =
    kind === 'repair'
      ? getRepairStatusMeta(status)
      : kind === 'priority'
      ? getPriorityMeta(status)
      : kind === 'payment'
      ? getPaymentStatusMeta(status)
      : getGenericStatusMeta(status);

  const resolvedTone = tone || meta.tone;
  const resolvedLabel = label || meta.label;
  const Icon = meta.icon;

  return (
    <span
      data-slot="status-badge"
      data-tone={resolvedTone}
      className={cn(
        'inline-flex items-center gap-1 rounded-lg border font-semibold whitespace-nowrap shrink-0 leading-none select-none transition-colors',
        size === 'xs' ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1 text-xs',
        TONE_CLASSES[resolvedTone],
        className
      )}
    >
      {showIcon && <Icon className={cn(size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5', 'shrink-0')} />}
      <span>{resolvedLabel}</span>
    </span>
  );
};

export default StatusBadge;
