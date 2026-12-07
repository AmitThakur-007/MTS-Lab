import React from 'react';
import { Search, X, Calendar, Filter, RotateCcw } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export type DateFilterPreset = 'ALL' | 'TODAY' | 'YESTERDAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'CUSTOM';

export interface FilterOption {
  value: string;
  label: string;
  count?: number;
}

export interface AdvancedFilterBarProps {
  searchValue: string;
  onSearchChange: (value: string) => void;
  searchPlaceholder?: string;
  
  // Status Filter
  statusValue?: string;
  onStatusChange?: (value: string) => void;
  statusOptions?: FilterOption[];
  statusLabel?: string;

  // Date Preset Filter
  datePreset?: DateFilterPreset;
  onDatePresetChange?: (preset: DateFilterPreset) => void;
  customStartDate?: string;
  customEndDate?: string;
  onCustomDateChange?: (start: string, end: string) => void;

  // Generic Extra Selectors (e.g., technician, category)
  extraFilters?: {
    id: string;
    label: string;
    value: string;
    onChange: (value: string) => void;
    options: FilterOption[];
  }[];

  // Actions
  onResetAll?: () => void;
  hasActiveFilters?: boolean;
  className?: string;
}

/**
 * Calculates start and end dates based on Asia/Kathmandu (+05:45) timezone
 */
export function getKathmanduDateRange(preset: DateFilterPreset): { startDate: string; endDate: string } {
  // Current time in Kathmandu
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const ktmTime = new Date(utc + 5.75 * 3600000);

  const formatDate = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const todayStr = formatDate(ktmTime);

  switch (preset) {
    case 'TODAY':
      return { startDate: todayStr, endDate: todayStr };
    case 'YESTERDAY': {
      const y = new Date(ktmTime);
      y.setDate(y.getDate() - 1);
      const yStr = formatDate(y);
      return { startDate: yStr, endDate: yStr };
    }
    case 'THIS_WEEK': {
      const w = new Date(ktmTime);
      const day = w.getDay(); // 0 is Sunday
      w.setDate(w.getDate() - day);
      return { startDate: formatDate(w), endDate: todayStr };
    }
    case 'THIS_MONTH': {
      const m = new Date(ktmTime.getFullYear(), ktmTime.getMonth(), 1);
      return { startDate: formatDate(m), endDate: todayStr };
    }
    default:
      return { startDate: '', endDate: '' };
  }
}

export function AdvancedFilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search records by number, customer, phone...',
  statusValue,
  onStatusChange,
  statusOptions = [],
  statusLabel = 'Status',
  datePreset,
  onDatePresetChange,
  customStartDate = '',
  customEndDate = '',
  onCustomDateChange,
  extraFilters = [],
  onResetAll,
  hasActiveFilters = false,
  className,
}: AdvancedFilterBarProps) {
  const datePresets: { value: DateFilterPreset; label: string }[] = [
    { value: 'ALL', label: 'All Time' },
    { value: 'TODAY', label: 'Today' },
    { value: 'YESTERDAY', label: 'Yesterday' },
    { value: 'THIS_WEEK', label: 'This Week' },
    { value: 'THIS_MONTH', label: 'This Month' },
    { value: 'CUSTOM', label: 'Custom Range' },
  ];

  return (
    <div
      className={cn(
        'p-3.5 sm:p-4 bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl mts-shell-card space-y-3 transition-colors',
        className
      )}
    >
      {/* Top Row: Search Input + Date Preset Tabs + Reset Button */}
      <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        {/* Search */}
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)] shrink-0 pointer-events-none" />
          <Input
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="pl-9 pr-8 h-9.5 text-xs sm:text-sm rounded-xl"
          />
          {searchValue && (
            <button
              onClick={() => onSearchChange('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Date Presets Segmented Buttons */}
        {onDatePresetChange && (
          <div className="flex items-center gap-1 p-1 bg-[var(--surface-secondary)] border border-[var(--border-default)] rounded-xl overflow-x-auto max-w-full">
            {datePresets.map((preset) => (
              <button
                key={preset.value}
                onClick={() => onDatePresetChange(preset.value)}
                className={cn(
                  'px-2.5 py-1 text-xs font-bold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer',
                  datePreset === preset.value
                    ? 'bg-[var(--accent-primary)] text-white shadow-2xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-hover)]'
                )}
              >
                {preset.label}
              </button>
            ))}
          </div>
        )}

        {/* Reset Filter Button */}
        {hasActiveFilters && onResetAll && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onResetAll}
            className="rounded-xl h-9 text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
            Clear Filters
          </Button>
        )}
      </div>

      {/* Custom Date Pickers (Shown if CUSTOM selected) */}
      {datePreset === 'CUSTOM' && onCustomDateChange && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)] text-xs">
          <span className="font-bold text-[var(--text-secondary)] flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" /> Custom Date (Kathmandu Time):
          </span>
          <div className="flex items-center gap-2">
            <Input
              type="date"
              value={customStartDate}
              onChange={(e) => onCustomDateChange(e.target.value, customEndDate)}
              className="h-8 text-xs rounded-lg w-36"
            />
            <span className="text-[var(--text-muted)]">to</span>
            <Input
              type="date"
              value={customEndDate}
              onChange={(e) => onCustomDateChange(customStartDate, e.target.value)}
              className="h-8 text-xs rounded-lg w-36"
            />
          </div>
        </div>
      )}

      {/* Second Row: Status filters & extra dropdowns */}
      {(statusOptions.length > 0 || extraFilters.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
          {/* Status selector */}
          {statusOptions.length > 0 && onStatusChange && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wide mr-1">
                {statusLabel}:
              </span>
              <div className="flex items-center gap-1 flex-wrap">
                {statusOptions.map((opt) => (
                  <button
                    key={opt.value}
                    onClick={() => onStatusChange(opt.value)}
                    className={cn(
                      'px-2.5 py-1 text-xs font-semibold rounded-lg border transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5',
                      statusValue === opt.value
                        ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)] font-bold shadow-2xs'
                        : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--border-default)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                    )}
                  >
                    <span>{opt.label}</span>
                    {typeof opt.count === 'number' && (
                      <span
                        className={cn(
                          'text-[10px] px-1.5 py-0.2 rounded-full tabular-nums font-mono',
                          statusValue === opt.value
                            ? 'bg-white/20 text-white'
                            : 'bg-[var(--surface-primary)] text-[var(--text-secondary)]'
                        )}
                      >
                        {opt.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Extra filters */}
          {extraFilters.map((flt) => (
            <div key={flt.id} className="flex items-center gap-1.5 ml-auto">
              <span className="text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wide">
                {flt.label}:
              </span>
              <select
                value={flt.value}
                onChange={(e) => flt.onChange(e.target.value)}
                className="h-8 px-2.5 text-xs font-semibold rounded-lg bg-[var(--surface-secondary)] border border-[var(--border-default)] text-[var(--text-primary)] cursor-pointer outline-none focus:border-[var(--accent-primary)]"
              >
                {flt.options.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
