import React from 'react';
import { cn } from '@/lib/utils';

export type NavCountBadgeVariant = 'default' | 'collapsed' | 'tooltip' | 'bell';
export type NavCountBadgeTone = 'crimson' | 'amber';

export interface NavCountBadgeProps {
  count: unknown;
  variant?: NavCountBadgeVariant;
  tone?: NavCountBadgeTone;
  maxDisplay?: number;
  className?: string;
  ariaLabel?: string;
}

/**
 * Normalizes any incoming count into a strictly positive finite integer (>= 1),
 * or returns null when the count is zero, negative, missing, or invalid.
 */
export function normalizeBadgeCount(value: unknown): number | null {
  if (value === null || value === undefined || typeof value === 'boolean') {
    return null;
  }

  let parsed: number;
  if (typeof value === 'number') {
    parsed = value;
  } else if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!trimmed) return null;
    parsed = Number(trimmed);
  } else {
    return null;
  }

  if (!Number.isFinite(parsed)) {
    return null;
  }

  const whole = Math.floor(parsed);
  return whole >= 1 ? whole : null;
}

/**
 * Formats a badge count for display, or returns null when nothing should be rendered.
 */
export function formatBadgeCount(value: unknown, maxDisplay?: number): string | null {
  const normalized = normalizeBadgeCount(value);
  if (normalized === null) {
    return null;
  }
  if (typeof maxDisplay === 'number' && maxDisplay > 0 && normalized > maxDisplay) {
    return `${maxDisplay}+`;
  }
  return String(normalized);
}

/**
 * Shared circular notification/reminder count badge for dashboard navigation menus.
 * Automatically renders nothing when count <= 0, null, undefined, or NaN.
 */
export const NavCountBadge: React.FC<NavCountBadgeProps> = ({
  count,
  variant = 'default',
  tone = 'crimson',
  maxDisplay,
  className,
  ariaLabel,
}) => {
  const formatted = formatBadgeCount(count, maxDisplay);
  if (formatted === null) {
    return null;
  }

  const toneClasses =
    tone === 'amber'
      ? 'bg-amber-500 text-slate-950'
      : variant === 'bell'
      ? 'bg-rose-600 text-white'
      : 'bg-rose-500 text-white';

  const variantClasses: Record<NavCountBadgeVariant, string> = {
    default:
      'flex items-center justify-center min-w-[20px] h-5 px-1.5 text-[10px] font-black rounded-full shadow-xs animate-pulse shrink-0',
    collapsed:
      'absolute -top-1 -right-1 flex items-center justify-center min-w-[18px] h-4.5 px-1 text-[9px] font-black rounded-full shadow-xs animate-pulse',
    tooltip: 'px-1.5 py-0.2 rounded-full text-[9px] font-black',
    bell:
      'absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full border-2 border-white dark:border-slate-900 shadow-xs flex items-center justify-center text-[9px] font-black leading-none',
  };

  return (
    <span
      data-testid="nav-count-badge"
      aria-label={ariaLabel}
      className={cn(variantClasses[variant], toneClasses, className)}
    >
      {formatted}
    </span>
  );
};

export default NavCountBadge;
