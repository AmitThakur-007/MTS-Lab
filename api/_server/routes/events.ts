import { Router, Request, Response } from 'express';
import { authenticate, AuthRequest } from '../middleware/auth';
import {
  getAuthorizedRealtimeChannelsForRole,
  getRecentEventsForRole,
  getRecentPublicCatalogEvents,
} from '../services/realtimeSync';

const router = Router();

// GET /api/events
// Real-time notifications and synchronization are handled directly by Supabase Realtime
// over WebSockets (avoiding long-lived serverless function execution on Vercel Fluid Compute).
router.get('/', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');

  const acceptsSSE = req.headers.accept && req.headers.accept.includes('text/event-stream');
  if (acceptsSSE) {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Connection', 'close');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    res.write(`event: connected\ndata: ${JSON.stringify({ status: 'connected', engine: 'supabase', timestamp: Date.now() })}\n\n`);
    return res.end();
  }

  return res.json({
    status: 'active',
    engine: 'supabase-realtime',
    timestamp: Date.now(),
  });
});

/**
 * GET /api/events/channels — Return authorized realtime broadcast channels for the authenticated user's role
 */
router.get('/channels', authenticate, (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  const channels = getAuthorizedRealtimeChannelsForRole(req.user?.role);
  return res.json({
    success: true,
    channels,
    serverTimestamp: Date.now(),
  });
});

/**
 * GET /api/events/public-recent — Safe, unauthenticated catalog/theme invalidation replay (no PII or internal IDs)
 */
router.get('/public-recent', (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  const since = req.query.since ? parseInt(String(req.query.since), 10) : 0;
  const events = getRecentPublicCatalogEvents(since);
  return res.json({
    success: true,
    count: events.length,
    events,
    serverTimestamp: Date.now(),
  });
});

/**
 * GET /api/events/recent — Retrieve sanitized events missed during temporary disconnection (authenticated + role-scoped)
 */
router.get('/recent', authenticate, (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  const since = req.query.since ? parseInt(String(req.query.since), 10) : 0;
  const events = getRecentEventsForRole(since, req.user?.role);
  return res.json({
    success: true,
    count: events.length,
    events,
    serverTimestamp: Date.now(),
  });
});

export default router;
