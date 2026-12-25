// api/_server/services/realtimeSync.ts
import crypto from 'node:crypto';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Response } from 'express';
import { supabaseAdmin, config } from '../config/supabase';
import { serverCache } from './serverCache';
import { normalizeRole } from '../middleware/rbac';

export interface RealtimeServerEvent {
  entity: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  id: string;
  data?: Record<string, unknown>;
  timestamp: number;
}

export type RealtimeScope = 'public' | 'staff' | 'admin';

const PUBLIC_CHANNEL_NAME = 'mts_app_db_changes';
const REALTIME_EVENT_NAME = 'db_event';
const HTTP_SEND_TIMEOUT_MS = 5000;
const MAX_EVENT_BUFFER = 200;
const recentEventsBuffer: RealtimeServerEvent[] = [];

let activeBroadcastCount = 0;

const PUBLIC_REALTIME_ENTITIES = new Set([
  'repairprice',
  'repairprices',
  'homeslide',
  'slide',
  'slides',
  'promotionalbanner',
  'promotionalbanners',
  'bannercategory',
  'slideshowsettings',
  'shopproduct',
  'product',
  'products',
  'shopcategory',
  'shopmedia',
  'shopbanner',
  'shopbanners',
  'shopsettings',
  'systemtheme',
]);

const ADMIN_REALTIME_ENTITIES = new Set([
  'auditlog',
  'auditlogs',
  'accessrequest',
  'accessrequests',
  'approveddevice',
  'approveddevices',
  'session',
  'sessions',
  'revenue',
  'finance',
  'appsetting',
  'appsettings',
]);

const STAFF_ROLES = new Set([
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTIONIST',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
  'INVENTORY_MANAGER',
  'ACCOUNTANT',
]);

const SAFE_DATA_FIELDS_BY_SCOPE: Record<'public' | 'staff' | 'admin', ReadonlySet<string>> = {
  public: new Set(['id', 'status', 'category', 'slug', 'updatedAt']),
  staff: new Set([
    'id',
    'repairId',
    'technicianId',
    'userId',
    'status',
    'priority',
    'type',
    'deviceBrand',
    'deviceModel',
    'repairNumber',
    'date',
    'updatedAt',
  ]),
  admin: new Set(['id', 'action', 'resource', 'status', 'role', 'updatedAt', 'createdAt']),
};

function normalizeEntityKey(entityName: string): string {
  return String(entityName || '')
    .toLowerCase()
    .replace(/[-_\s]/g, '');
}

export function getRealtimeScopeForEntity(entityName: string): RealtimeScope {
  const key = normalizeEntityKey(entityName);
  if (PUBLIC_REALTIME_ENTITIES.has(key)) return 'public';
  if (ADMIN_REALTIME_ENTITIES.has(key)) return 'admin';
  return 'staff';
}

export function getAuthorizedChannelName(scope: RealtimeScope): string {
  if (scope === 'public') return PUBLIC_CHANNEL_NAME;
  const digest = crypto
    .createHmac('sha256', config.jwtSecret)
    .update(`mts-realtime-channel:${scope}`)
    .digest('hex')
    .slice(0, 24);
  return `mts_${scope}_${digest}`;
}

export function getAuthorizedRealtimeChannelsForRole(role?: string | null): string[] {
  const normalized = normalizeRole(role || '');
  const channels = [PUBLIC_CHANNEL_NAME];
  if (STAFF_ROLES.has(normalized)) {
    channels.push(getAuthorizedChannelName('staff'));
  }
  if (normalized === 'SUPER_ADMIN' || normalized === 'ADMIN') {
    channels.push(getAuthorizedChannelName('admin'));
  }
  return channels;
}

export function sanitizeRealtimeData(
  entityName: string,
  id: string,
  data?: unknown
): Record<string, unknown> | undefined {
  const scope = getRealtimeScopeForEntity(entityName);
  const key = normalizeEntityKey(entityName);
  const sanitized: Record<string, unknown> = { id: String(id) };

  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return data !== undefined ? sanitized : undefined;
  }

  // Never include user/customer/audit details beyond minimal non-PII identifiers
  if (key === 'user' || key === 'users' || key === 'staff' || key === 'customer' || key === 'customers') {
    const raw = data as Record<string, unknown>;
    if (typeof raw.updatedAt === 'string') sanitized.updatedAt = raw.updatedAt;
    return sanitized;
  }

  const allowedFields = SAFE_DATA_FIELDS_BY_SCOPE[scope];
  const rawObj = data as Record<string, unknown>;

  for (const field of allowedFields) {
    if (field === 'id') continue;
    const val = rawObj[field];
    if (val !== undefined && val !== null && (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean')) {
      sanitized[field] = val;
    }
  }

  // Preserve safe nested technician/priority routing metadata without PII
  if (scope === 'staff' && rawObj.metadata && typeof rawObj.metadata === 'object' && !Array.isArray(rawObj.metadata)) {
    const rawMeta = rawObj.metadata as Record<string, unknown>;
    const safeMeta: Record<string, unknown> = {};
    for (const metaKey of ['technicianId', 'priority', 'repairNumber', 'repairId']) {
      const mVal = rawMeta[metaKey];
      if (typeof mVal === 'string' || typeof mVal === 'number') {
        safeMeta[metaKey] = mVal;
      }
    }
    if (Object.keys(safeMeta).length > 0) {
      sanitized.metadata = safeMeta;
    }
  }

  return sanitized;
}

/**
 * Register an active SSE client connection (no-op in serverless environment to prevent memory leaks)
 */
export function registerSSEClient(_id: string, _res: Response, _user?: { id?: string; role?: string } | null): () => void {
  return () => {};
}

/**
 * Get recent events broadcasted since a given timestamp (for internal use & tests)
 */
export function getRecentEvents(sinceTimestamp: number = 0): RealtimeServerEvent[] {
  if (!sinceTimestamp || isNaN(sinceTimestamp)) {
    return recentEventsBuffer.slice(-50);
  }
  return recentEventsBuffer.filter((e) => e.timestamp > sinceTimestamp);
}

/**
 * Get recent events filtered strictly by caller role
 */
export function getRecentEventsForRole(sinceTimestamp: number = 0, userRole?: string | null): RealtimeServerEvent[] {
  const normalized = normalizeRole(userRole || '');
  const isAdmin = normalized === 'SUPER_ADMIN' || normalized === 'ADMIN';
  const isStaff = STAFF_ROLES.has(normalized);

  return getRecentEvents(sinceTimestamp).filter((ev) => {
    const scope = getRealtimeScopeForEntity(ev.entity);
    if (scope === 'public') return true;
    if (scope === 'staff') return isStaff;
    if (scope === 'admin') return isAdmin;
    return false;
  });
}

/**
 * Get public-only catalog/theme invalidation signals (zero PII or internal IDs)
 */
export function getRecentPublicCatalogEvents(
  sinceTimestamp: number = 0
): Array<{ entity: string; action: 'CREATE' | 'UPDATE' | 'DELETE'; timestamp: number }> {
  return getRecentEvents(sinceTimestamp)
    .filter((ev) => getRealtimeScopeForEntity(ev.entity) === 'public')
    .map((ev) => ({
      entity: ev.entity,
      action: ev.action,
      timestamp: ev.timestamp,
    }));
}

function invalidateCachesForEntity(entityLower: string): void {
  if (entityLower.includes('repairprice')) {
    serverCache.invalidateNamespace('repair-prices');
  }
  if (entityLower.includes('shop') || entityLower === 'product') {
    serverCache.invalidateNamespace('shop-public');
  }
  if (
    entityLower.includes('promotionalbanner') ||
    entityLower.includes('bannercategory') ||
    entityLower.includes('slideshowsettings')
  ) {
    serverCache.invalidateNamespace('promo-banners');
  }
  if (entityLower.includes('homeslide') || entityLower === 'slide') {
    serverCache.invalidateNamespace('public-slides');
  }
  if (entityLower === 'system_theme') {
    serverCache.invalidateNamespace('system-theme');
  }
}

/**
 * Broadcast sanitized change to authorized Supabase Realtime channel via explicit REST httpSend()
 * and append synchronously to the in-memory recovery buffer.
 */
export async function broadcastServerChange(
  entityName: string,
  action: 'CREATE' | 'UPDATE' | 'DELETE',
  id: string,
  data?: any
): Promise<void> {
  const entityLower = String(entityName || '').toLowerCase();
  invalidateCachesForEntity(entityLower);

  const scope = getRealtimeScopeForEntity(entityLower);
  const targetChannel = getAuthorizedChannelName(scope);
  const safeData = sanitizeRealtimeData(entityLower, id, data);

  const payload: RealtimeServerEvent = {
    entity: entityLower,
    action,
    id: String(id),
    ...(safeData ? { data: safeData } : {}),
    timestamp: Date.now(),
  };

  // Add sanitized event to in-memory sliding buffer synchronously for authorized reconnect catch-up
  recentEventsBuffer.push(payload);
  if (recentEventsBuffer.length > MAX_EVENT_BUFFER) {
    recentEventsBuffer.shift();
  }

  if (!supabaseAdmin) {
    return;
  }

  let channel: RealtimeChannel | null = null;
  activeBroadcastCount += 1;

  try {
    channel = supabaseAdmin.channel(targetChannel, {
      config: {
        private: true,
        broadcast: { self: false },
      },
    });
    const result = await channel.httpSend(REALTIME_EVENT_NAME, payload, {
      timeout: HTTP_SEND_TIMEOUT_MS,
    });

    if ('error' in result) {
      console.warn(
        `[SERVER REALTIME] Explicit httpSend did not confirm delivery for ${entityLower}:${action}`,
        { id: payload.id, status: result.status, error: result.error }
      );
    }
  } catch (err) {
    // Non-fatal: Realtime notifications must never fail or corrupt primary database writes
    const message = err instanceof Error ? err.message : String(err);
    console.warn(
      `[SERVER REALTIME] Explicit httpSend failed for ${entityLower}:${action}:`,
      message
    );
  } finally {
    activeBroadcastCount = Math.max(0, activeBroadcastCount - 1);
    if (channel && activeBroadcastCount === 0) {
      await supabaseAdmin.removeChannel(channel).catch((cleanupErr) => {
        const message = cleanupErr instanceof Error ? cleanupErr.message : String(cleanupErr);
        console.warn('[SERVER REALTIME] Channel cleanup notice:', message);
      });
    }
  }
}
