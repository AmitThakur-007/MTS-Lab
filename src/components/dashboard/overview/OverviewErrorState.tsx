import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface OverviewErrorStateProps {
  error: string;
  onRetry: () => void;
}

export const OverviewErrorState: React.FC<OverviewErrorStateProps> = ({ error, onRetry }) => {
  return (
    <div id="overview-error-state" className="bg-[var(--surface-primary)] border border-[var(--status-danger-border)] rounded-2xl p-8 text-center max-w-xl mx-auto mts-shell-card my-8 transition-colors">
      <div className="w-12 h-12 rounded-2xl bg-[var(--status-danger-bg)] border border-[var(--status-danger-border)] text-[var(--status-danger)] flex items-center justify-center mx-auto mb-4">
        <AlertCircle className="w-6 h-6" />
      </div>
      <h2 className="text-base sm:text-lg font-bold text-[var(--text-primary)] mb-1.5">
        Failed to load overview data
      </h2>
      <p className="text-xs sm:text-sm text-[var(--text-secondary)] mb-5">
        {error || 'An unexpected connection or database error occurred while fetching system statistics.'}
      </p>
      <Button
        onClick={onRetry}
        variant="accent"
        className="text-xs font-bold px-4 h-9 rounded-xl cursor-pointer"
      >
        <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
        <span>Retry Sync</span>
      </Button>
    </div>
  );
};
