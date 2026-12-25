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
import { REPAIR_STATUS_LABELS } from '@/lib/repairStatus';

export type SemanticBadgeTone =
  | 'success'
  | 'warning'
  | 'danger'
  | 'info'
  | 'accent'
  | 'neutral';

const TONE_CLASSES: Record<SemanticBadgeTone, string> = {
  success: 'bg-[var(--ok-soft)] text-[var(--ok)] border-transparent',
  warning: 'bg-[var(--warn-soft)] text-[var(--warn)] border-transparent',
  danger: 'bg-[var(--bad-soft)] text-[var(--bad)] border-transparent',
  info: 'bg-[var(--info-soft)] text-[var(--info)] border-transparent',
  accent: 'bg-[var(--brand-soft)] text-[var(--brand)] border-transparent',
  neutral: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]',
};

const TONE_DOT_CLASSES: Record<SemanticBadgeTone, string> = {
  success: 'bg-[var(--ok)]',
  warning: 'bg-[var(--warn)]',
  danger: 'bg-[var(--bad)]',
  info: 'bg-[var(--info)]',
  accent: 'bg-[var(--brand)]',
  neutral: 'bg-[var(--ink-2)]',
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
      return { label: REPAIR_STATUS_LABELS.PENDING, tone: 'warning', icon: Clock };
    case 'RECEIVED':
      return { label: 'Received', tone: 'info', icon: Package };
    case 'DIAGNOSING':
      return { label: REPAIR_STATUS_LABELS.DIAGNOSING, tone: 'accent', icon: Wrench };
    case 'IN_PROCESS':
    case 'IN_PROGRESS':
    case 'REPAIRING':
      return { label: REPAIR_STATUS_LABELS.IN_PROCESS, tone: 'info', icon: Wrench };
    case 'TESTING':
      return { label: REPAIR_STATUS_LABELS.TESTING, tone: 'info', icon: Wrench };
    case 'WAITING_FOR_PARTS':
      return { label: REPAIR_STATUS_LABELS.WAITING_FOR_PARTS, tone: 'accent', icon: Package };
    case 'REPAIRED':
      return { label: REPAIR_STATUS_LABELS.REPAIRED, tone: 'success', icon: CheckCircle2 };
    case 'REPROBLEM_FIXED':
      return { label: REPAIR_STATUS_LABELS.REPROBLEM_FIXED, tone: 'success', icon: CheckCircle2 };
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
      return { label: REPAIR_STATUS_LABELS.CANNOT_REPAIR, tone: 'danger', icon: XCircle };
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

  return (
    <span
      data-slot="status-badge"
      data-tone={resolvedTone}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap shrink-0 leading-none select-none transition-colors',
        size === 'xs' ? 'px-2.5 py-0.5 text-[11px]' : 'px-2.5 py-0.5 text-xs',
        TONE_CLASSES[resolvedTone],
        className
      )}
    >
      {showIcon && (
        <span
          aria-hidden="true"
          className={cn('w-1.5 h-1.5 rounded-full shrink-0', TONE_DOT_CLASSES[resolvedTone])}
        />
      )}
      <span>{resolvedLabel}</span>
    </span>
  );
};

export default StatusBadge;
