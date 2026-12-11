// api/_server/services/realtimeSync.ts
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { Response } from 'express';
import { supabaseAdmin } from '../config/supabase';
import { serverCache } from './serverCache';

export interface RealtimeServerEvent {
  entity: string;
  action: 'CREATE' | 'UPDATE' | 'DELETE';
  id: string;
  data?: any;
  timestamp: number;
}

const REALTIME_CHANNEL_NAME = 'mts_app_db_changes';
const REALTIME_EVENT_NAME = 'db_event';
const HTTP_SEND_TIMEOUT_MS = 5000;
const MAX_EVENT_BUFFER = 200;
const recentEventsBuffer: RealtimeServerEvent[] = [];

let activeBroadcastCount = 0;

/**
 * Register an active SSE client connection (no-op in serverless environment to prevent memory leaks)
 */
export function registerSSEClient(_id: string, _res: Response, _user?: { id?: string; role?: string } | null): () => void {
  return () => {};
}

/**
 * Get recent events broadcasted since a given timestamp (for client reconnect / offline recovery)
 */
export function getRecentEvents(sinceTimestamp: number = 0): RealtimeServerEvent[] {
  if (!sinceTimestamp || isNaN(sinceTimestamp)) {
    return recentEventsBuffer.slice(-50);
  }
  return recentEventsBuffer.filter((e) => e.timestamp > sinceTimestamp);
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
 * Broadcast change to Supabase Realtime channel via explicit REST httpSend()
 * and append synchronously to the in-memory recovery buffer.
 */
export async function broadcastServerChange(
  entityName: string,
  action: 'CREATE' | 'UPDATE' | 'DELETE',
  id: string,
  data?: any
): Promise<void> {
  const entityLower = entityName.toLowerCase();
  invalidateCachesForEntity(entityLower);

  const payload: RealtimeServerEvent = {
    entity: entityLower,
    action,
    id: String(id),
    data,
    timestamp: Date.now(),
  };

  // Add to in-memory sliding buffer synchronously for offline/reconnect catching up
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
    channel = supabaseAdmin.channel(REALTIME_CHANNEL_NAME);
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



