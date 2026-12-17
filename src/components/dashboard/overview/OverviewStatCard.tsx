import React from 'react';
import { LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

interface OverviewStatCardProps {
  id?: string;
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  colorScheme?: 'blue' | 'purple' | 'amber' | 'emerald' | 'rose' | 'indigo' | 'cyan' | 'teal' | 'gray';
  badgeText?: string;
  badgeVariant?: 'default' | 'outline' | 'secondary' | 'destructive';
  onClick?: () => void;
  isLoading?: boolean;
}

export const OverviewStatCard: React.FC<OverviewStatCardProps> = ({
  id,
  title,
  value,
  subtitle,
  icon: Icon,
  colorScheme = 'blue',
  badgeText,
  badgeVariant = 'secondary',
  onClick,
  isLoading = false,
}) => {
  const getColorStyles = () => {
    switch (colorScheme) {
      case 'purple':
        return {
          iconBg: 'bg-[var(--accent-subtle)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] border border-[var(--accent-border)]',
          borderHover: 'hover:border-[var(--accent-border)]',
        };
      case 'amber':
        return {
          iconBg: 'bg-[var(--status-warning-bg)] text-[var(--status-warning)] border border-[var(--status-warning-border)]',
          borderHover: 'hover:border-[var(--status-warning-border)]',
        };
      case 'emerald':
        return {
          iconBg: 'bg-[var(--status-success-bg)] text-[var(--status-success)] border border-[var(--status-success-border)]',
          borderHover: 'hover:border-[var(--status-success-border)]',
        };
      case 'rose':
        return {
          iconBg: 'bg-[var(--status-danger-bg)] text-[var(--status-danger)] border border-[var(--status-danger-border)]',
          borderHover: 'hover:border-[var(--status-danger-border)]',
        };
      case 'indigo':
        return {
          iconBg: 'bg-[var(--status-info-bg)] text-[var(--status-info)] border border-[var(--status-info-border)]',
          borderHover: 'hover:border-[var(--status-info-border)]',
        };
      case 'cyan':
        return {
          iconBg: 'bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 border border-cyan-500/25',
          borderHover: 'hover:border-cyan-500/40',
        };
      case 'teal':
        return {
          iconBg: 'bg-teal-500/10 text-teal-600 dark:text-teal-400 border border-teal-500/25',
          borderHover: 'hover:border-teal-500/40',
        };
      case 'gray':
        return {
          iconBg: 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] border border-[var(--border-default)]',
          borderHover: 'hover:border-[var(--accent-border)]',
        };
      case 'blue':
      default:
        return {
          iconBg: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/25',
          borderHover: 'hover:border-blue-500/40',
        };
    }
  };

  const styles = getColorStyles();

  return (
    <div
      id={id}
      onClick={onClick}
      className={`relative min-w-0 bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card transition-all duration-150 ${
        onClick ? `cursor-pointer hover:bg-[var(--surface-hover)]/40 ${styles.borderHover}` : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3 mb-2.5 min-w-0">
        <span className="text-xs sm:text-sm font-medium text-[var(--text-secondary)] leading-tight break-words min-w-0">
          {title}
        </span>
        <div className={`p-2 rounded-xl shrink-0 ${styles.iconBg}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2 min-w-0">
        <div className="min-w-0 flex-1">
          <div className="text-lg sm:text-2xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums break-words leading-snug">
            {isLoading ? (
              <div
                aria-hidden="true"
                className="h-7 w-16 bg-[var(--skeleton-bg)] motion-safe:animate-pulse motion-reduce:animate-none rounded-md"
              />
            ) : (
              value
            )}
          </div>
          {subtitle && (
            <p className="text-xs text-[var(--text-muted)] mt-1 leading-snug break-words">
              {subtitle}
            </p>
          )}
        </div>

        {badgeText && !isLoading && (
          <Badge variant={badgeVariant} className="text-[11px] font-semibold shrink-0 px-2 py-0.5 whitespace-nowrap rounded-lg">
            {badgeText}
          </Badge>
        )}
      </div>
    </div>
  );
};
