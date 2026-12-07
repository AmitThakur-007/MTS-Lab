import React from 'react';
import { LucideIcon, Inbox, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  actionIcon?: LucideIcon;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  className?: string;
  compact?: boolean;
}

export function EmptyState({
  icon: Icon = Inbox,
  title,
  description,
  actionLabel,
  onAction,
  actionIcon: ActionIcon = Plus,
  secondaryActionLabel,
  onSecondaryAction,
  className,
  compact = false,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'w-full flex flex-col items-center justify-center text-center rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--surface-secondary)] transition-colors',
        compact ? 'p-6 sm:p-8' : 'p-10 sm:p-14',
        className
      )}
    >
      <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[var(--surface-primary)] border border-[var(--border-default)] flex items-center justify-center text-[var(--text-muted)] mb-4 shadow-2xs">
        <Icon className="w-6 h-6 sm:w-7 sm:h-7 stroke-[1.75]" />
      </div>

      <h3 className="text-base sm:text-lg font-bold text-[var(--text-primary)] tracking-tight mb-1.5">
        {title}
      </h3>

      <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-md mb-6 leading-relaxed">
        {description}
      </p>

      {(actionLabel || secondaryActionLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-3">
          {actionLabel && onAction && (
            <Button
              variant="accent"
              onClick={onAction}
              className="rounded-xl px-4 py-2 text-xs sm:text-sm font-bold shadow-sm cursor-pointer whitespace-nowrap shrink-0"
            >
              {ActionIcon && <ActionIcon className="w-4 h-4 mr-1.5" />}
              {actionLabel}
            </Button>
          )}

          {secondaryActionLabel && onSecondaryAction && (
            <Button
              variant="outline"
              onClick={onSecondaryAction}
              className="rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              {secondaryActionLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
