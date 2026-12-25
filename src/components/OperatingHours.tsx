import React from 'react';
import { Clock, PhoneCall } from 'lucide-react';
import { cn } from '@/lib/utils';
import { OPERATING_HOURS } from '@/lib/businessHours';
import { Tooltip } from '@/components/ui/tooltip';

export interface OperatingHoursProps {
  /**
   * Layout style:
   * - 'footer': Compact stacked layout for global footer
   * - 'card': Full standalone card (used in Contact page / Service Detail)
   * - 'home': Format tailored for Home page "Visit Service Center" box
   * - 'badge': Compact status badge for About page
   * - 'compact': Minimal two-line format
   */
  variant?: 'footer' | 'card' | 'home' | 'badge' | 'compact';
  className?: string;
  showIcon?: boolean;
  theme?: 'dark' | 'light' | 'auto';
}

export default function OperatingHours({
  variant = 'compact',
  className,
  showIcon = true,
  theme = 'auto',
}: OperatingHoursProps) {
  // Footer Variant (Always permanently dark to match the global dark footer)
  if (variant === 'footer') {
    return (
      <div className={cn('flex items-start gap-2.5', className)}>
        {showIcon && <Clock className="w-4 h-4 shrink-0 mt-0.5 text-[var(--footer-accent)]" aria-hidden="true" />}
        <div className="space-y-0.5">
          <span className="text-[11px] uppercase tracking-wider block font-semibold text-[#94A3B8]">
            {OPERATING_HOURS.title}
          </span>
          <div className="font-medium text-xs sm:text-sm text-[#CBD5E1]">
            <span>{OPERATING_HOURS.regularSchedule}</span>
            <span className="mx-1.5 text-[#64748B]" aria-hidden="true">
              •
            </span>
            <span className="inline-flex items-center gap-1 text-[#CBD5E1]">
              {OPERATING_HOURS.saturdayDayLabel}:{' '}
              <Tooltip content={`Call MTS Lab at ${OPERATING_HOURS.phone}`} side="top">
                <a
                  href={OPERATING_HOURS.phoneTel}
                  className="text-[#CBD5E1] hover:text-[#FFFFFF] underline underline-offset-4 decoration-[var(--footer-border)] hover:decoration-[var(--footer-accent)] font-semibold transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
                >
                  {OPERATING_HOURS.saturdayActionLabel}
                </a>
              </Tooltip>
            </span>
          </div>
        </div>
      </div>
    );
  }

  // Home Page Variant (Rendered inside the permanently dark Home contact showcase card)
  if (variant === 'home') {
    return (
      <div className={cn('flex flex-col xs:flex-row xs:items-start gap-1 xs:gap-3', className)}>
        <span className="font-bold text-[#FFFFFF] xs:w-28 shrink-0 flex items-center gap-1.5">
          {showIcon && <Clock className="h-3.5 w-3.5 text-[var(--footer-accent)] shrink-0 hidden xs:inline" />}
          <span>{OPERATING_HOURS.title}:</span>
        </span>
        <div className="text-[#E2E8F0]">
          <div>{OPERATING_HOURS.regularSchedule}</div>
          <div className="text-[#CBD5E1]">
            {OPERATING_HOURS.saturdayDayLabel}:{' '}
            <Tooltip content={`Call MTS Lab at ${OPERATING_HOURS.phone}`} side="top">
              <a
                href={OPERATING_HOURS.phoneTel}
                className="text-[var(--footer-accent)] hover:text-[var(--footer-accent-hover)] underline underline-offset-2 font-semibold transition-colors rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--footer-ring)]"
              >
                {OPERATING_HOURS.saturdayActionLabel}
              </a>
            </Tooltip>
          </div>
        </div>
      </div>
    );
  }

  // Badge Variant (About Page Kathmandu Laboratory)
  if (variant === 'badge') {
    return (
      <div
        className={cn(
          'border border-[var(--line-strong)] rounded-2xl p-2.5 sm:p-3 bg-[var(--surface)] text-[var(--ink-2)] text-xs font-semibold flex flex-col sm:flex-row items-center gap-1.5 sm:gap-2 text-center shadow-[var(--shadow)]',
          className
        )}
      >
        <div className="inline-flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[var(--ok)] animate-pulse shrink-0" />
          <span>{OPERATING_HOURS.title}:</span>
          <span className="text-[var(--ink)] font-bold">{OPERATING_HOURS.regularSchedule}</span>
        </div>
        <span className="text-[var(--ink-3)] hidden sm:inline">•</span>
        <div className="inline-flex items-center gap-1 text-[var(--ink-2)]">
          <span>{OPERATING_HOURS.saturdayDayLabel}:</span>
          <Tooltip content={`Call MTS Lab at ${OPERATING_HOURS.phone}`} side="top">
            <a
              href={OPERATING_HOURS.phoneTel}
              className="text-[var(--warn)] hover:opacity-80 underline underline-offset-2 font-bold transition-opacity"
            >
              {OPERATING_HOURS.saturdayActionLabel}
            </a>
          </Tooltip>
        </div>
      </div>
    );
  }

  // Card Variant (Contact Page / Service Detail Sidebar)
  if (variant === 'card') {
    const isForcedDark = theme === 'dark';
    return (
      <div
        className={cn(
          'rounded-2xl p-5 sm:p-6 border transition-colors flex flex-col justify-between space-y-4',
          isForcedDark
            ? 'bg-[#111827] border-[#1E293B] text-[#F8FAFC]'
            : 'bg-[var(--surface)] border-[var(--line)] text-[var(--ink)] shadow-xs',
          className
        )}
      >
        <div className="space-y-3 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <div className="h-10 w-10 rounded-xl bg-[var(--warn-soft)] text-[var(--warn)] flex items-center justify-center shrink-0 border border-[var(--line)]">
              <Clock className="h-5 w-5 shrink-0" />
            </div>
            <span
              className={cn(
                'text-[11px] font-bold px-2 py-0.5 rounded-full',
                isForcedDark
                  ? 'text-[#CBD5E1] bg-[#1E293B]'
                  : 'text-[var(--ink-2)] bg-[var(--raised)]'
              )}
            >
              Nepal Time
            </span>
          </div>

          <div className="min-w-0">
            <h3
              className={cn(
                'text-base font-bold',
                isForcedDark ? 'text-[#F8FAFC]' : 'text-[var(--ink)]'
              )}
            >
              {OPERATING_HOURS.title}
            </h3>
            <p
              className={cn(
                'text-xs mt-0.5',
                isForcedDark ? 'text-[#94A3B8]' : 'text-[var(--ink-2)]'
              )}
            >
              Laboratory schedule
            </p>
          </div>

          <div className="space-y-2 pt-1 text-xs min-w-0">
            <div className="flex items-start justify-between gap-2">
              <span
                className={cn(
                  'font-semibold',
                  isForcedDark ? 'text-[#CBD5E1]' : 'text-[var(--ink-2)]'
                )}
              >
                {OPERATING_HOURS.regularDays}:
              </span>
              <span
                className={cn(
                  'font-bold text-right',
                  isForcedDark ? 'text-[#F8FAFC]' : 'text-[var(--ink)]'
                )}
              >
                {OPERATING_HOURS.openTime} – {OPERATING_HOURS.closeTime}
              </span>
            </div>
            <div className="flex items-start justify-between gap-2">
              <span
                className={cn(
                  'font-semibold',
                  isForcedDark ? 'text-[#CBD5E1]' : 'text-[var(--ink-2)]'
                )}
              >
                {OPERATING_HOURS.saturdayDayLabel}:
              </span>
              <Tooltip content={`Call MTS Lab at ${OPERATING_HOURS.phone}`} side="top">
                <a
                  href={OPERATING_HOURS.phoneTel}
                  className={cn(
                    'hover:underline font-bold text-right flex items-center gap-1',
                    isForcedDark ? 'text-amber-400' : 'text-[var(--warn)]'
                  )}
                >
                  <PhoneCall className="w-3 h-3" />
                  <span>{OPERATING_HOURS.saturdayActionLabel}</span>
                </a>
              </Tooltip>
            </div>
            <p
              className={cn(
                'text-[11px] pt-0.5',
                isForcedDark ? 'text-[#94A3B8]' : 'text-[var(--ink-2)]'
              )}
            >
              {OPERATING_HOURS.saturdayInstruction} (Emergency intake &amp; scheduled deliveries)
            </p>
          </div>
        </div>

        <div
          className={cn(
            'pt-2 border-t text-[11px]',
            isForcedDark
              ? 'border-[#1E293B] text-[#94A3B8]'
              : 'border-[var(--line)] text-[var(--ink-2)]'
          )}
        >
          Public holiday adjustments announced on Facebook
        </div>
      </div>
    );
  }

  // Compact Variant (Default)
  return (
    <div className={cn('text-xs sm:text-sm space-y-1', className)}>
      <div className="font-bold text-[var(--ink)] flex items-center gap-1.5">
        {showIcon && <Clock className="w-3.5 h-3.5 text-[var(--warn)] shrink-0" />}
        <span>{OPERATING_HOURS.title}</span>
      </div>
      <div className="text-[var(--ink-2)]">
        <div>{OPERATING_HOURS.regularSchedule}</div>
        <div className="flex items-center gap-1">
          <span>{OPERATING_HOURS.saturdayDayLabel}:</span>
          <a
            href={OPERATING_HOURS.phoneTel}
            className="text-[var(--warn)] hover:underline font-semibold"
          >
            {OPERATING_HOURS.saturdayActionLabel}
          </a>
        </div>
      </div>
    </div>
  );
}
