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
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
          <Clock className="w-3 h-3" />
          Queued
        </span>
      );
    case 'PROCESSING':
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
          <Loader2 className="w-3 h-3 animate-spin" />
          Processing
        </span>
      );
    case 'COMPLETED':
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
          <CheckCircle2 className="w-3 h-3" />
          Completed
        </span>
      );
    case 'FAILED':
      return (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
          <XCircle className="w-3 h-3" />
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
          className="outline-none relative rounded-xl h-9 w-9 lg:h-10 lg:w-10 bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] border border-[var(--border-default)] flex items-center justify-center transition-colors cursor-pointer shadow-2xs shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
        >
          {activeCount > 0 ? (
            <Loader2 className="h-4 w-4 text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
          ) : (
            <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          )}
          {(activeCount > 0 || completedCount > 0) && (
            <span
              className={cn(
                'absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-black text-white flex items-center justify-center shadow-xs',
                activeCount > 0 ? 'bg-blue-600' : 'bg-emerald-600'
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
                <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium line-clamp-2">
                  {job.error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                {job.status === 'COMPLETED' && job.downloadAvailable && (
                  <Button
                    size="sm"
                    onClick={() => downloadJob(job.id, job.filename)}
                    className="h-7 px-2.5 rounded-lg text-[11px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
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
                    className="h-7 px-2.5 rounded-lg text-[11px] font-bold border-slate-200 dark:border-slate-700"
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
