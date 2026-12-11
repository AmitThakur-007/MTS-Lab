import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { exportBatteryWarrantiesExcelBuffer } from '../routes/batteryWarranties';
import { exportRepairPricesFile } from '../routes/repairPrices';
import { exportRepairsExcelBuffer } from '../routes/repairs';
import { logAudit } from './auditService';
import { normalizeRole } from '../middleware/rbac';

export type BackgroundJobType =
  | 'REPAIR_PRICES_EXPORT'
  | 'REPAIRS_EXPORT'
  | 'BATTERY_WARRANTIES_EXPORT';

export type BackgroundJobStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export interface BackgroundJobActor {
  id: string;
  email?: string;
  name?: string;
  role: string;
}

export interface BackgroundJobArtifact {
  buffer: Buffer;
  filename: string;
  contentType: string;
  sizeBytes: number;
  rowCount?: number;
  expiresAt: number;
}

export interface BackgroundJobPublicView {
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

interface InternalBackgroundJob extends BackgroundJobPublicView {
  params: Record<string, unknown>;
  dedupeKey: string;
  actor: BackgroundJobActor;
}

export interface BackgroundJobArtifactResult {
  buffer: Buffer;
  filename: string;
  contentType: string;
  rowCount?: number;
}

export type BackgroundJobHandler = (
  params: Record<string, unknown>,
  actor: BackgroundJobActor
) => Promise<BackgroundJobArtifactResult>;

const JOB_ROLE_REQUIREMENTS: Record<BackgroundJobType, string[]> = {
  REPAIR_PRICES_EXPORT: ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST'],
  REPAIRS_EXPORT: ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'ACCOUNTANT'],
  BATTERY_WARRANTIES_EXPORT: [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'RECEPTIONIST',
    'ACCOUNTANT',
    'LEAD_TECHNICIAN',
    'TECHNICIAN',
    'TECHNICAL_ASSISTANT',
    'STAFF',
  ],
};

const JOB_LABELS: Record<BackgroundJobType, string> = {
  REPAIR_PRICES_EXPORT: 'Repair Price Directory Export',
  REPAIRS_EXPORT: 'Repair Tickets Export',
  BATTERY_WARRANTIES_EXPORT: 'Battery Warranties Export',
};

const MAX_CONCURRENT_JOBS = 2;
const MAX_STORED_JOBS = 100;
const ARTIFACT_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_ARTIFACT_STORE_BYTES = 25 * 1024 * 1024; // 25 MB memory budget

const jobsMap = new Map<string, InternalBackgroundJob>();
const artifactsMap = new Map<string, BackgroundJobArtifact>();
const pendingQueue: string[] = [];
let activeWorkers = 0;

const customHandlers = new Map<BackgroundJobType, BackgroundJobHandler>();

export function registerBackgroundJobHandler(
  type: BackgroundJobType,
  handler: BackgroundJobHandler | null
): void {
  if (handler) {
    customHandlers.set(type, handler);
  } else {
    customHandlers.delete(type);
  }
}

export function resetBackgroundJobsForTesting(): void {
  jobsMap.clear();
  artifactsMap.clear();
  pendingQueue.length = 0;
  activeWorkers = 0;
  customHandlers.clear();
}

export function isRoleAuthorizedForJobType(role: string, type: BackgroundJobType): boolean {
  const normalized = normalizeRole(role || '');
  const allowed = JOB_ROLE_REQUIREMENTS[type];
  return Array.isArray(allowed) && allowed.includes(normalized);
}

export function canUserAccessJob(actor: BackgroundJobActor, job: InternalBackgroundJob): boolean {
  if (job.createdById === actor.id) return true;
  const role = normalizeRole(actor.role || '');
  return role === 'SUPER_ADMIN' || role === 'ADMIN';
}

function canonicalizeParams(input: unknown): unknown {
  if (input === null || input === undefined) return null;
  if (Array.isArray(input)) return input.map(canonicalizeParams);
  if (typeof input === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(input as Record<string, unknown>).sort()) {
      const val = (input as Record<string, unknown>)[k];
      if (val !== undefined && val !== '') {
        sorted[k] = canonicalizeParams(val);
      }
    }
    return sorted;
  }
  return input;
}

function buildDedupeKey(userId: string, type: BackgroundJobType, params: Record<string, unknown>): string {
  return crypto
    .createHash('sha256')
    .update(JSON.stringify({ userId, type, params: canonicalizeParams(params) }))
    .digest('hex');
}

function pruneArtifacts(): void {
  const now = Date.now();
  for (const [jobId, artifact] of artifactsMap.entries()) {
    if (artifact.expiresAt <= now) {
      artifactsMap.delete(jobId);
      const job = jobsMap.get(jobId);
      if (job) job.downloadAvailable = false;
    }
  }

  let totalBytes = 0;
  for (const artifact of artifactsMap.values()) {
    totalBytes += artifact.sizeBytes;
  }

  if (totalBytes > MAX_ARTIFACT_STORE_BYTES) {
    for (const [jobId, artifact] of artifactsMap.entries()) {
      if (totalBytes <= MAX_ARTIFACT_STORE_BYTES) break;
      artifactsMap.delete(jobId);
      totalBytes -= artifact.sizeBytes;
      const job = jobsMap.get(jobId);
      if (job) job.downloadAvailable = false;
    }
  }
}

function pruneOldJobs(): void {
  if (jobsMap.size <= MAX_STORED_JOBS) return;
  for (const [jobId, job] of jobsMap.entries()) {
    if (jobsMap.size <= MAX_STORED_JOBS) break;
    if (job.status === 'COMPLETED' || job.status === 'FAILED') {
      jobsMap.delete(jobId);
      artifactsMap.delete(jobId);
    }
  }
}

function toPublicView(job: InternalBackgroundJob, deduplicated = false): BackgroundJobPublicView {
  const artifact = artifactsMap.get(job.id);
  const downloadAvailable = Boolean(artifact && artifact.expiresAt > Date.now() && job.status === 'COMPLETED');
  return {
    id: job.id,
    type: job.type,
    label: job.label,
    status: job.status,
    createdById: job.createdById,
    createdByName: job.createdByName,
    attempts: job.attempts,
    maxAttempts: job.maxAttempts,
    createdAt: job.createdAt,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    filename: job.filename,
    contentType: job.contentType,
    sizeBytes: job.sizeBytes,
    rowCount: job.rowCount,
    error: job.error,
    downloadAvailable,
    ...(deduplicated ? { deduplicated: true } : {}),
  };
}

function isTransientJobError(err: any): boolean {
  const status = err?.status || err?.statusCode;
  if (status === 400 || status === 401 || status === 403 || status === 404 || status === 422) {
    return false;
  }
  const msg = String(err?.message || '').toLowerCase();
  if (
    msg.includes('validation') ||
    msg.includes('unauthorized') ||
    msg.includes('forbidden') ||
    msg.includes('select at least one') ||
    msg.includes('no selected records')
  ) {
    return false;
  }
  return true;
}

async function runJobHandler(job: InternalBackgroundJob): Promise<BackgroundJobArtifactResult> {
  const custom = customHandlers.get(job.type);
  if (custom) {
    return custom(job.params, job.actor);
  }

  switch (job.type) {
    case 'REPAIR_PRICES_EXPORT': {
      const res = await exportRepairPricesFile(job.params as any);
      return {
        buffer: res.buffer,
        filename: res.filename,
        contentType: res.contentType,
        rowCount: res.rowCount,
      };
    }
    case 'REPAIRS_EXPORT': {
      return exportRepairsExcelBuffer(job.params as any);
    }
    case 'BATTERY_WARRANTIES_EXPORT': {
      return exportBatteryWarrantiesExcelBuffer(job.params as any);
    }
    default:
      throw new Error(`Unsupported background job type: ${job.type}`);
  }
}

async function executeJob(jobId: string): Promise<void> {
  const job = jobsMap.get(jobId);
  if (!job) return;

  job.status = 'PROCESSING';
  job.startedAt = job.startedAt || new Date().toISOString();
  job.error = undefined;

  while (job.attempts < job.maxAttempts) {
    job.attempts += 1;
    try {
      const result = await runJobHandler(job);
      const artifact: BackgroundJobArtifact = {
        buffer: result.buffer,
        filename: result.filename,
        contentType: result.contentType,
        sizeBytes: result.buffer.length,
        rowCount: result.rowCount,
        expiresAt: Date.now() + ARTIFACT_TTL_MS,
      };
      artifactsMap.set(job.id, artifact);
      pruneArtifacts();

      job.status = 'COMPLETED';
      job.completedAt = new Date().toISOString();
      job.filename = artifact.filename;
      job.contentType = artifact.contentType;
      job.sizeBytes = artifact.sizeBytes;
      job.rowCount = artifact.rowCount;
      job.downloadAvailable = true;
      job.error = undefined;

      logAudit({
        userId: job.actor.id,
        userEmail: job.actor.email,
        userName: job.actor.name,
        userRole: job.actor.role,
        action: 'BACKGROUND_JOB_COMPLETED',
        resource: 'BackgroundJob',
        resourceId: job.id,
        status: 'SUCCESS',
        details: {
          type: job.type,
          filename: job.filename,
          sizeBytes: job.sizeBytes,
          rowCount: job.rowCount,
          attempts: job.attempts,
        },
      }).catch(() => {});

      return;
    } catch (err: any) {
      const message = err?.message || 'Background job execution failed.';
      const canRetry = job.attempts < job.maxAttempts && isTransientJobError(err);
      console.error(
        `[BACKGROUND_JOB] id=${job.id} type=${job.type} attempt=${job.attempts}/${job.maxAttempts} error=${message}`
      );
      if (canRetry) {
        const delayMs = 200 * Math.pow(2, job.attempts - 1);
        await new Promise((resolve) => setTimeout(resolve, delayMs));
        continue;
      }

      job.status = 'FAILED';
      job.completedAt = new Date().toISOString();
      job.error = message;
      job.downloadAvailable = false;

      logAudit({
        userId: job.actor.id,
        userEmail: job.actor.email,
        userName: job.actor.name,
        userRole: job.actor.role,
        action: 'BACKGROUND_JOB_FAILED',
        resource: 'BackgroundJob',
        resourceId: job.id,
        status: 'FAILED',
        details: {
          type: job.type,
          error: message,
          attempts: job.attempts,
        },
      }).catch(() => {});
      return;
    }
  }
}

function scheduleDrain(): void {
  if (activeWorkers >= MAX_CONCURRENT_JOBS || pendingQueue.length === 0) {
    return;
  }

  while (activeWorkers < MAX_CONCURRENT_JOBS && pendingQueue.length > 0) {
    const nextJobId = pendingQueue.shift();
    if (!nextJobId) continue;
    activeWorkers += 1;
    Promise.resolve()
      .then(() => executeJob(nextJobId))
      .catch((err) => {
        console.error(`[BACKGROUND_JOB] unhandled worker crash id=${nextJobId}:`, err);
      })
      .finally(() => {
        activeWorkers = Math.max(0, activeWorkers - 1);
        scheduleDrain();
      });
  }
}

export function enqueueBackgroundJob(
  type: BackgroundJobType,
  params: Record<string, unknown>,
  actor: BackgroundJobActor,
  options: { maxAttempts?: number } = {}
): { job: BackgroundJobPublicView; deduplicated: boolean } {
  const dedupeKey = buildDedupeKey(actor.id, type, params || {});

  // Prevent duplicate execution for active identical jobs owned by the same user
  for (const existing of jobsMap.values()) {
    if (
      existing.dedupeKey === dedupeKey &&
      (existing.status === 'QUEUED' || existing.status === 'PROCESSING')
    ) {
      return { job: toPublicView(existing, true), deduplicated: true };
    }
  }

  const maxAttempts = Math.min(5, Math.max(1, options.maxAttempts ?? 3));
  const job: InternalBackgroundJob = {
    id: uuidv4(),
    type,
    label: JOB_LABELS[type] || type,
    status: 'QUEUED',
    createdById: actor.id,
    createdByName: actor.name,
    attempts: 0,
    maxAttempts,
    createdAt: new Date().toISOString(),
    downloadAvailable: false,
    params: { ...(params || {}) },
    dedupeKey,
    actor,
  };

  jobsMap.set(job.id, job);
  pruneOldJobs();
  pendingQueue.push(job.id);

  logAudit({
    userId: actor.id,
    userEmail: actor.email,
    userName: actor.name,
    userRole: actor.role,
    action: 'BACKGROUND_JOB_QUEUED',
    resource: 'BackgroundJob',
    resourceId: job.id,
    status: 'SUCCESS',
    details: { type: job.type },
  }).catch(() => {});

  // Defer worker start to the next tick so callers immediately receive 202 + QUEUED status
  process.nextTick(() => {
    scheduleDrain();
  });

  return { job: toPublicView(job, false), deduplicated: false };
}

export function listBackgroundJobsForActor(actor: BackgroundJobActor): BackgroundJobPublicView[] {
  pruneArtifacts();
  const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(normalizeRole(actor.role || ''));
  return Array.from(jobsMap.values())
    .filter((job) => (isAdmin ? canUserAccessJob(actor, job) : job.createdById === actor.id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 30)
    .map((j) => toPublicView(j));
}

export function getBackgroundJobForActor(
  jobId: string,
  actor: BackgroundJobActor
): { status: 'OK'; job: BackgroundJobPublicView } | { status: 'NOT_FOUND' | 'FORBIDDEN' } {
  pruneArtifacts();
  const job = jobsMap.get(jobId);
  if (!job) return { status: 'NOT_FOUND' };
  if (!canUserAccessJob(actor, job)) return { status: 'FORBIDDEN' };
  return { status: 'OK', job: toPublicView(job) };
}

export function getBackgroundJobArtifactForActor(
  jobId: string,
  actor: BackgroundJobActor
):
  | { status: 'OK'; job: BackgroundJobPublicView; artifact: BackgroundJobArtifact }
  | { status: 'NOT_FOUND' | 'FORBIDDEN' | 'NOT_READY' | 'EXPIRED' } {
  pruneArtifacts();
  const job = jobsMap.get(jobId);
  if (!job) return { status: 'NOT_FOUND' };
  if (!canUserAccessJob(actor, job)) return { status: 'FORBIDDEN' };
  if (job.status !== 'COMPLETED') return { status: 'NOT_READY' };
  const artifact = artifactsMap.get(jobId);
  if (!artifact || artifact.expiresAt <= Date.now()) {
    job.downloadAvailable = false;
    return { status: 'EXPIRED' };
  }
  return { status: 'OK', job: toPublicView(job), artifact };
}

export function retryBackgroundJobForActor(
  jobId: string,
  actor: BackgroundJobActor
):
  | { status: 'OK'; job: BackgroundJobPublicView }
  | { status: 'NOT_FOUND' | 'FORBIDDEN' | 'INVALID_STATE' } {
  const job = jobsMap.get(jobId);
  if (!job) return { status: 'NOT_FOUND' };
  if (!canUserAccessJob(actor, job)) return { status: 'FORBIDDEN' };
  if (job.status !== 'FAILED') return { status: 'INVALID_STATE' };

  job.status = 'QUEUED';
  job.attempts = 0;
  job.completedAt = undefined;
  job.error = undefined;
  job.downloadAvailable = false;
  pendingQueue.push(job.id);

  process.nextTick(() => {
    scheduleDrain();
  });

  return { status: 'OK', job: toPublicView(job) };
}
