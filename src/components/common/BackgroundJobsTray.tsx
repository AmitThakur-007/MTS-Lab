import React from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { BackgroundJobItem, useBackgroundJobs } from '@/hooks/useBackgroundJobs';

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function StatusBadge({ status }: { status: BackgroundJobItem['status'] }) {
  switch (status) {
    case 'QUEUED':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--warn-soft)] text-[var(--warn)]">
          <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[var(--warn)] shrink-0" />
          Queued
        </span>
      );
    case 'PROCESSING':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--info-soft)] text-[var(--info)]">
          <Loader2 className="w-3 h-3 animate-spin" />
          Processing
        </span>
      );
    case 'COMPLETED':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--ok-soft)] text-[var(--ok)]">
          <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[var(--ok)] shrink-0" />
          Completed
        </span>
      );
    case 'FAILED':
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--bad-soft)] text-[var(--bad)]">
          <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[var(--bad)] shrink-0" />
          Failed
        </span>
      );
  }
}

export function BackgroundJobsTray() {
  const { jobs, activeCount, completedCount, downloadJob, retryJob, dismissFinishedJobs } =
    useBackgroundJobs(true);

  if (jobs.length === 0) {
    return null;
  }

  return (
    <DropdownMenu>
      <Tooltip
        content={
          activeCount > 0
            ? `${activeCount} export job${activeCount === 1 ? '' : 's'} running`
            : `${completedCount} export${completedCount === 1 ? '' : 's'} ready`
        }
        side="bottom"
        sideOffset={8}
      >
        <DropdownMenuTrigger
          aria-label="Background export jobs"
          data-testid="background-jobs-trigger"
          className="outline-none relative rounded-xl h-9 w-9 lg:h-10 lg:w-10 bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--border-default)] flex items-center justify-center transition-colors cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          {activeCount > 0 ? (
            <Loader2 className="h-4 w-4 text-[var(--info)] animate-spin shrink-0" />
          ) : (
            <FileSpreadsheet className="h-4 w-4 text-[var(--ok)] shrink-0" />
          )}
          {(activeCount > 0 || completedCount > 0) && (
            <span
              className={cn(
                'absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-[var(--on-brand)] flex items-center justify-center',
                activeCount > 0 ? 'bg-[var(--info)]' : 'bg-[var(--ok)]'
              )}
            >
              {activeCount > 0 ? activeCount : completedCount}
            </span>
          )}
        </DropdownMenuTrigger>
      </Tooltip>

      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-[calc(100vw-24px)] max-w-sm sm:w-96 rounded-2xl p-0 mts-popover-shadow border border-[var(--border-default)] bg-[var(--modal-surface)] text-[var(--text-primary)] overflow-hidden"
      >
        <div className="flex items-center justify-between p-3.5 bg-[var(--surface-secondary)] border-b border-[var(--border-default)]">
          <div>
            <h4 className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)]">
              Background Exports
            </h4>
            <p className="text-[11px] text-[var(--text-muted)]">
              {activeCount > 0
                ? `${activeCount} generating in background...`
                : 'Ready exports remain cached for 15 minutes.'}
            </p>
          </div>
          {jobs.some((j) => j.status === 'COMPLETED' || j.status === 'FAILED') && (
            <Button
              variant="ghost"
              size="sm"
              onClick={dismissFinishedJobs}
              className="h-7 px-2 text-xs font-bold text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1" />
              Clear
            </Button>
          )}
        </div>

        <div className="max-h-80 overflow-y-auto divide-y divide-[var(--border-subtle)]">
          {jobs.map((job) => (
            <div key={job.id} className="p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-[var(--text-primary)] truncate">
                    {job.label}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                    {job.filename || `Attempt ${Math.max(1, job.attempts)} of ${job.maxAttempts}`}
                    {job.sizeBytes ? ` · ${formatBytes(job.sizeBytes)}` : ''}
                    {typeof job.rowCount === 'number' ? ` · ${job.rowCount} rows` : ''}
                  </p>
                </div>
                <StatusBadge status={job.status} />
              </div>

              {job.status === 'FAILED' && job.error && (
                <p className="text-[11px] text-[var(--bad)] font-medium line-clamp-2">
                  {job.error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                {job.status === 'COMPLETED' && job.downloadAvailable && (
                  <Button
                    size="sm"
                    onClick={() => downloadJob(job.id, job.filename)}
                    className="h-7 px-2.5 rounded-lg text-[11px] font-bold bg-[var(--brand-fill)] hover:bg-[var(--brand-fill-hover)] text-[var(--on-brand)]"
                  >
                    <Download className="w-3 h-3 mr-1" />
                    Download File
                  </Button>
                )}

                {job.status === 'FAILED' && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => retryJob(job.id)}
                    className="h-7 px-2.5 rounded-lg text-[11px] font-bold border-[var(--line-strong)]"
                  >
                    <RotateCcw className="w-3 h-3 mr-1" />
                    Retry Export
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
