import { Router, Response } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import {
  BackgroundJobType,
  enqueueBackgroundJob,
  getBackgroundJobArtifactForActor,
  getBackgroundJobForActor,
  isRoleAuthorizedForJobType,
  listBackgroundJobsForActor,
  retryBackgroundJobForActor,
} from '../services/backgroundJobs';

const router = Router();
const JOB_EXPORT_ROLES = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'ACCOUNTANT'];

const SUPPORTED_JOB_TYPES = new Set<BackgroundJobType>([
  'REPAIR_PRICES_EXPORT',
  'REPAIRS_EXPORT',
  'BATTERY_WARRANTIES_EXPORT',
]);

function getActorFromReq(req: AuthRequest) {
  return {
    id: req.user!.id,
    email: req.user!.email,
    name: req.user!.name,
    role: req.user!.role,
  };
}

// POST /api/jobs/enqueue — Queue a background export job and acknowledge immediately
router.post('/enqueue', authenticate, authorize(JOB_EXPORT_ROLES), (req: AuthRequest, res: Response) => {
  const rawType = String(req.body?.type || '').toUpperCase().trim() as BackgroundJobType;
  if (!SUPPORTED_JOB_TYPES.has(rawType)) {
    return res.status(400).json({
      success: false,
      error: `Unsupported background job type "${rawType}".`,
    });
  }

  const actor = getActorFromReq(req);
  if (!isRoleAuthorizedForJobType(actor.role, rawType)) {
    return res.status(403).json({
      success: false,
      error: 'Forbidden: Your role is not authorized to queue this job.',
    });
  }

  const rawParams = req.body?.params && typeof req.body.params === 'object' ? req.body.params : {};
  const { job, deduplicated } = enqueueBackgroundJob(rawType, rawParams, actor);

  res.setHeader('Cache-Control', 'no-store');
  return res.status(202).json({
    success: true,
    queued: true,
    deduplicated,
    job,
    message: 'Export queued successfully. You can continue working while the report is generated.',
  });
});

// GET /api/jobs — List caller's recent background jobs
router.get('/', authenticate, authorize(JOB_EXPORT_ROLES), (req: AuthRequest, res: Response) => {
  const actor = getActorFromReq(req);
  const jobs = listBackgroundJobsForActor(actor);
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ success: true, jobs });
});

// GET /api/jobs/:id — Check job status
router.get('/:id', authenticate, authorize(JOB_EXPORT_ROLES), (req: AuthRequest, res: Response) => {
  const actor = getActorFromReq(req);
  const outcome = getBackgroundJobForActor(req.params.id, actor);
  res.setHeader('Cache-Control', 'no-store');

  if (outcome.status === 'NOT_FOUND') {
    return res.status(404).json({ success: false, error: 'Background job not found.' });
  }
  if (outcome.status === 'FORBIDDEN') {
    return res.status(403).json({ success: false, error: 'Forbidden: You do not have access to this job.' });
  }
  if (outcome.status !== 'OK') {
    return res.status(400).json({ success: false, error: 'Unable to retrieve background job.' });
  }
  return res.json({ success: true, job: outcome.job });
});

// POST /api/jobs/:id/retry — Safely retry a failed job
router.post('/:id/retry', authenticate, authorize(JOB_EXPORT_ROLES), (req: AuthRequest, res: Response) => {
  const actor = getActorFromReq(req);
  const outcome = retryBackgroundJobForActor(req.params.id, actor);
  res.setHeader('Cache-Control', 'no-store');

  if (outcome.status === 'NOT_FOUND') {
    return res.status(404).json({ success: false, error: 'Background job not found.' });
  }
  if (outcome.status === 'FORBIDDEN') {
    return res.status(403).json({ success: false, error: 'Forbidden: You cannot retry this job.' });
  }
  if (outcome.status === 'INVALID_STATE') {
    return res.status(409).json({ success: false, error: 'Only failed jobs can be retried.' });
  }
  if (outcome.status !== 'OK') {
    return res.status(400).json({ success: false, error: 'Unable to retry background job.' });
  }

  return res.status(202).json({
    success: true,
    queued: true,
    job: outcome.job,
    message: 'Export re-queued successfully. You can continue working while the report is generated.',
  });
});

// GET /api/jobs/:id/download — Download completed artifact
router.get('/:id/download', authenticate, authorize(JOB_EXPORT_ROLES), (req: AuthRequest, res: Response) => {
  const actor = getActorFromReq(req);
  const outcome = getBackgroundJobArtifactForActor(req.params.id, actor);

  if (outcome.status === 'NOT_FOUND') {
    return res.status(404).json({ success: false, error: 'Background job not found.' });
  }
  if (outcome.status === 'FORBIDDEN') {
    return res.status(403).json({ success: false, error: 'Forbidden: You do not have access to this job file.' });
  }
  if (outcome.status === 'NOT_READY') {
    return res.status(409).json({ success: false, error: 'Export is still being generated.' });
  }
  if (outcome.status === 'EXPIRED') {
    return res.status(410).json({
      success: false,
      error: 'Export file has expired from temporary cache. Please trigger a fresh export.',
    });
  }
  if (outcome.status !== 'OK') {
    return res.status(400).json({ success: false, error: 'Unable to download export.' });
  }

  const { artifact } = outcome;
  const safeName = artifact.filename.replace(/["\\\r\n]/g, '_');
  res.setHeader('Content-Type', artifact.contentType);
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(safeName)}`
  );
  res.setHeader('Content-Length', String(artifact.sizeBytes));
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).end(artifact.buffer);
});

export default router;
