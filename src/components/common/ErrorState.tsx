import React from 'react';
import { AlertTriangle, RefreshCw, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  onBack?: () => void;
  className?: string;
  isRetrying?: boolean;
  compact?: boolean;
  inline?: boolean;
}

export function ErrorState({
  title = "Couldn't load this data",
  message = 'Please try again.',
  onRetry,
  onBack,
  className,
  isRetrying = false,
  compact = false,
  inline = false,
}: ErrorStateProps) {
  if (inline) {
    return (
      <div
        role="alert"
        className={cn(
          'w-full flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-[var(--bad)]/30 bg-[var(--bad-soft)] px-3.5 py-2.5 text-left transition-colors',
          className
        )}
      >
        <div className="flex items-start sm:items-center gap-2 min-w-0 flex-1">
          <AlertTriangle className="w-4 h-4 shrink-0 text-[var(--bad)] mt-0.5 sm:mt-0" aria-hidden="true" />
          <div className="min-w-0 flex-1 text-xs sm:text-sm leading-snug">
            <span className="font-bold text-[var(--ink)]">{title}</span>
            {message && (
              <span className="text-[var(--ink-2)] ml-1.5 break-words">{message}</span>
            )}
          </div>
        </div>

        {(onRetry || onBack) && (
          <div className="flex items-center gap-2 shrink-0">
            {onRetry && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onRetry}
                disabled={isRetrying}
                className="rounded-lg h-8 px-3 text-xs font-semibold border-[var(--bad)]/30 text-[var(--ink)] bg-[var(--surface)] hover:bg-[var(--raised)] cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className={cn('w-3.5 h-3.5 mr-1.5', isRetrying && 'animate-spin')} aria-hidden="true" />
                {isRetrying ? 'Retrying...' : 'Retry'}
              </Button>
            )}
            {onBack && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onBack}
                className="rounded-lg h-8 px-3 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-3.5 h-3.5 mr-1.5" aria-hidden="true" />
                Go Back
              </Button>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={cn(
        'w-full flex flex-col items-center justify-center text-center rounded-2xl border border-[var(--line)] bg-[var(--bad-soft)] transition-colors',
        compact ? 'p-6 sm:p-8' : 'p-10 sm:p-14',
        className
      )}
    >
      <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[var(--surface)] border border-[var(--line)] flex items-center justify-center text-[var(--bad)] mb-4">
        <AlertTriangle className="w-6 h-6 sm:w-7 sm:h-7 stroke-[1.75]" aria-hidden="true" />
      </div>

      <h3 className="text-base sm:text-lg font-bold text-[var(--ink)] tracking-tight mb-1.5">
        {title}
      </h3>

      <p className="text-xs sm:text-sm text-[var(--ink-2)] max-w-md mb-6 leading-relaxed">
        {message}
      </p>

      <div className="flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <Button
            type="button"
            variant="destructive"
            onClick={onRetry}
            disabled={isRetrying}
            className="rounded-xl px-4 py-2 text-xs sm:text-sm font-bold cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={cn('w-4 h-4 mr-1.5', isRetrying && 'animate-spin')} aria-hidden="true" />
            {isRetrying ? 'Retrying...' : 'Retry'}
          </Button>
        )}

        {onBack && (
          <Button
            type="button"
            variant="outline"
            onClick={onBack}
            className="rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" aria-hidden="true" />
            Go Back
          </Button>
        )}
      </div>
    </div>
  );
}
