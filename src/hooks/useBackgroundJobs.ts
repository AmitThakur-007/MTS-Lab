import { useEffect, useState } from 'react';
import { api } from '@/services/api';
import { toast } from 'sonner';

export type BackgroundJobType =
  | 'REPAIR_PRICES_EXPORT'
  | 'REPAIRS_EXPORT'
  | 'BATTERY_WARRANTIES_EXPORT';

export type BackgroundJobStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface BackgroundJobItem {
  id: string;
  type: BackgroundJobType;
  label: string;
  status: BackgroundJobStatus;
  createdById: string;
  createdByName?: string;
  attempts: number;
  maxAttempts: number;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  filename?: string;
  contentType?: string;
  sizeBytes?: number;
  rowCount?: number;
  error?: string;
  downloadAvailable: boolean;
  deduplicated?: boolean;
}

type Listener = (jobs: BackgroundJobItem[]) => void;

let jobsState: BackgroundJobItem[] = [];
const listeners = new Set<Listener>();
const notifiedJobStates = new Map<string, BackgroundJobStatus>();
let pollTimer: number | null = null;
let isPolling = false;
let initializedFromServer = false;

function emitJobs() {
  const snapshot = [...jobsState];
  listeners.forEach((fn) => fn(snapshot));
}

function mergeJobsList(nextJobs: BackgroundJobItem[]) {
  nextJobs.forEach((job) => {
    const prev = notifiedJobStates.get(job.id);
    if (prev && prev !== job.status) {
      if (job.status === 'COMPLETED') {
        toast.success(`${job.label} ready to download.`);
      } else if (job.status === 'FAILED') {
        toast.error(job.error || `${job.label} failed.`);
      }
    }
    notifiedJobStates.set(job.id, job.status);
  });

  jobsState = nextJobs;
  emitJobs();
  syncPollingLoop();
}

function upsertJob(job: BackgroundJobItem) {
  const prev = notifiedJobStates.get(job.id);
  notifiedJobStates.set(job.id, job.status);
  if (prev && prev !== job.status && job.status === 'COMPLETED') {
    toast.success(`${job.label} ready to download.`);
  }
  const idx = jobsState.findIndex((j) => j.id === job.id);
  if (idx >= 0) {
    const copy = [...jobsState];
    copy[idx] = job;
    jobsState = copy;
  } else {
    jobsState = [job, ...jobsState].slice(0, 30);
  }
  emitJobs();
  syncPollingLoop();
}

async function fetchJobsFromServer(): Promise<void> {
  if (isPolling) return;
  isPolling = true;
  try {
    const res = await api.get<{ success: boolean; jobs: BackgroundJobItem[] }>('/jobs');
    if (Array.isArray(res?.jobs)) {
      mergeJobsList(res.jobs);
    }
  } catch {
    // Ignore transient polling failures
  } finally {
    isPolling = false;
  }
}

function syncPollingLoop() {
  if (typeof window === 'undefined') return;
  const hasActive = jobsState.some((j) => j.status === 'QUEUED' || j.status === 'PROCESSING');
  if (hasActive && listeners.size > 0) {
    if (pollTimer === null) {
      pollTimer = window.setInterval(() => {
        fetchJobsFromServer();
      }, 1500);
    }
  } else if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

export async function enqueueExportJob(
  type: BackgroundJobType,
  params: Record<string, unknown> = {}
): Promise<{ job: BackgroundJobItem; deduplicated: boolean; message: string }> {
  const res = await api.post<{
    success: boolean;
    queued: boolean;
    deduplicated: boolean;
    job: BackgroundJobItem;
    message: string;
  }>('/jobs/enqueue', { type, params });

  if (res?.job) {
    upsertJob(res.job);
  }

  const message =
    res?.message || 'Export queued successfully. You can continue working while the report is generated.';
  toast.success(message);
  return {
    job: res.job,
    deduplicated: Boolean(res?.deduplicated),
    message,
  };
}

export async function retryBackgroundJob(jobId: string): Promise<BackgroundJobItem | null> {
  const res = await api.post<{
    success: boolean;
    job: BackgroundJobItem;
    message?: string;
  }>(`/jobs/${encodeURIComponent(jobId)}/retry`, {});

  if (res?.job) {
    upsertJob(res.job);
  }
  toast.success(res?.message || 'Export re-queued successfully.');
  return res?.job || null;
}

export async function downloadBackgroundJob(
  jobId: string,
  fallbackFilename = 'MTS_Export.xlsx'
): Promise<void> {
  const target = jobsState.find((j) => j.id === jobId);
  await api.download(
    `/jobs/${encodeURIComponent(jobId)}/download`,
    target?.filename || fallbackFilename
  );
  toast.success('Downloaded completed export.');
}

export function dismissFinishedJobs() {
  jobsState = jobsState.filter((j) => j.status === 'QUEUED' || j.status === 'PROCESSING');
  emitJobs();
}

export function useBackgroundJobs(enabled = true) {
  const [jobs, setJobs] = useState<BackgroundJobItem[]>(jobsState);

  useEffect(() => {
    if (!enabled) return;

    const listener: Listener = (next) => setJobs(next);
    listeners.add(listener);

    if (!initializedFromServer) {
      initializedFromServer = true;
      fetchJobsFromServer();
    } else {
      syncPollingLoop();
    }

    return () => {
      listeners.delete(listener);
      if (listeners.size === 0 && pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };
  }, [enabled]);

  const activeCount = jobs.filter((j) => j.status === 'QUEUED' || j.status === 'PROCESSING').length;
  const completedCount = jobs.filter((j) => j.status === 'COMPLETED' && j.downloadAvailable).length;

  return {
    jobs,
    activeCount,
    completedCount,
    enqueueExportJob,
    retryJob: retryBackgroundJob,
    downloadJob: downloadBackgroundJob,
    dismissFinishedJobs,
    refreshJobs: fetchJobsFromServer,
  };
}
