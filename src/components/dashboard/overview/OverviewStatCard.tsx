import React from 'react';
import { LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';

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
      case 'amber':
        return {
          iconBg: 'bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--line)]',
          borderHover: 'hover:border-[var(--line-strong)]',
        };
      case 'emerald':
        return {
          iconBg: 'bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--line)]',
          borderHover: 'hover:border-[var(--line-strong)]',
        };
      case 'rose':
        return {
          iconBg: 'bg-[var(--bad-soft)] text-[var(--bad)] border border-[var(--line)]',
          borderHover: 'hover:border-[var(--line-strong)]',
        };
      default:
        return {
          iconBg: 'bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)]',
          borderHover: 'hover:border-[var(--line-strong)]',
        };
    }
  };

  const styles = getColorStyles();

  return (
    <div
      id={id}
      onClick={onClick}
      className={`relative min-w-0 bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 shadow-[var(--shadow)] transition-colors duration-150 ${
        onClick ? `cursor-pointer hover:bg-[var(--raised)] ${styles.borderHover}` : ''
      }`}
    >
      <div className="flex items-start justify-between gap-3 mb-2.5 min-w-0">
        <span className="text-xs sm:text-sm font-medium text-[var(--ink-2)] leading-tight break-words min-w-0">
          {title}
        </span>
        <div className={`p-2 rounded-xl shrink-0 ${styles.iconBg}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>

      <div className="flex flex-wrap items-baseline justify-between gap-2 min-w-0">
        <div className="min-w-0 flex-1">
          <div className="text-lg sm:text-2xl font-bold tracking-tight text-[var(--ink)] tabular-nums break-words leading-snug">
            {isLoading ? (
              <span
                role="status"
                aria-busy="true"
                aria-label="Loading metric value"
                className="inline-flex items-center motion-reduce:animate-none"
              >
                <span className="sr-only">Loading metric...</span>
                <Skeleton className="h-7 w-16 rounded-md" />
              </span>
            ) : (
              value
            )}
          </div>
          {subtitle && (
            <p className="text-xs text-[var(--ink-2)] mt-1 leading-snug break-words">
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
