import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface PublicSupabaseEnv {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

export interface PublicSupabaseConfig {
  supabaseUrl: string;
  supabaseAnonKey: string;
}

const MISSING_PUBLIC_CONFIG_ERROR =
  'Missing public Supabase configuration. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.';

function isPlaceholderConfigValue(val: string): boolean {
  if (!val) return true;
  const lower = val.toLowerCase();
  return (
    lower.includes('your-project') ||
    lower.includes('example.com') ||
    lower.includes('placeholder') ||
    lower.includes('changeme') ||
    val.includes('...')
  );
}

const NEW_PUBLISHABLE_KEY_RE = /^sb_publishable_[A-Za-z0-9_-]{20,}$/;
const SECRET_KEY_PREFIX = ['sb', 'secret', ''].join('_');
const JWT_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;

function decodeJwtRole(token: string): string | null {
  if (!token || token.startsWith('sb_')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  if (!parts.every((p) => p.length > 0 && JWT_SEGMENT_RE.test(p))) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const decoded =
      typeof atob === 'function'
        ? atob(padded)
        : Buffer.from(padded, 'base64').toString('utf-8');
    const payload = JSON.parse(decoded);
    return typeof payload?.role === 'string' ? payload.role : null;
  } catch {
    return null;
  }
}

function readPublicEnvValue(
  key: 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_ANON_KEY',
  envOverride?: PublicSupabaseEnv
): string {
  if (envOverride) {
    return String(envOverride[key] ?? '').trim();
  }

  let viteValue = '';
  try {
    if (typeof import.meta !== 'undefined' && (import.meta as any).env) {
      viteValue = String((import.meta as any).env[key] ?? '').trim();
    }
  } catch {
    viteValue = '';
  }

  if (viteValue) {
    return viteValue;
  }

  try {
    if (typeof process !== 'undefined' && process.env) {
      return String(process.env[key] ?? '').trim();
    }
  } catch {
    return '';
  }

  return '';
}

/**
 * Resolves browser-safe public Supabase configuration exclusively from VITE_SUPABASE_URL
 * and VITE_SUPABASE_ANON_KEY. Never falls back to server-only credentials or hardcoded keys.
 */
export function resolvePublicSupabaseConfig(envOverride?: PublicSupabaseEnv): PublicSupabaseConfig {
  const rawUrl = readPublicEnvValue('VITE_SUPABASE_URL', envOverride);
  const rawAnonKey = readPublicEnvValue('VITE_SUPABASE_ANON_KEY', envOverride);

  if (
    !rawUrl ||
    isPlaceholderConfigValue(rawUrl) ||
    (!rawUrl.startsWith('https://') && !rawUrl.startsWith('http://'))
  ) {
    throw new Error(MISSING_PUBLIC_CONFIG_ERROR);
  }

  if (!rawAnonKey || isPlaceholderConfigValue(rawAnonKey)) {
    throw new Error(MISSING_PUBLIC_CONFIG_ERROR);
  }

  const jwtRole = decodeJwtRole(rawAnonKey);
  if (rawAnonKey.startsWith(SECRET_KEY_PREFIX) || jwtRole === ['service', 'role'].join('_')) {
    throw new Error(
      'Invalid public Supabase configuration: privileged server keys must never be exposed in VITE_SUPABASE_ANON_KEY.'
    );
  }

  const isValidPublishable = NEW_PUBLISHABLE_KEY_RE.test(rawAnonKey);
  const isValidLegacyAnon = rawAnonKey.length > 50 && jwtRole === 'anon';
  if (!isValidPublishable && !isValidLegacyAnon) {
    throw new Error(MISSING_PUBLIC_CONFIG_ERROR);
  }

  return {
    supabaseUrl: rawUrl,
    supabaseAnonKey: rawAnonKey,
  };
}

let supabaseInstance: SupabaseClient | null = null;
let supabaseInstanceSignature: string | null = null;

function stripOpaqueKeyFromBearer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (init?.headers) {
    const headers = new Headers(init.headers);
    const auth = headers.get('authorization');
    if (auth && /^Bearer\s+sb_(?:publishable|secret)_/i.test(auth.trim())) {
      headers.delete('authorization');
      return fetch(input, { ...init, headers });
    }
  }
  return fetch(input, init);
}

export function getSupabaseClient(): SupabaseClient {
  const { supabaseUrl, supabaseAnonKey } = resolvePublicSupabaseConfig();
  const signature = `${supabaseUrl}::${supabaseAnonKey}`;

  if (!supabaseInstance || supabaseInstanceSignature !== signature) {
    supabaseInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: typeof window !== 'undefined',
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
      global: {
        fetch: stripOpaqueKeyFromBearer,
      },
      realtime: {
        params: {
          eventsPerSecond: 20,
        },
      },
    });
    supabaseInstanceSignature = signature;
  }

  return supabaseInstance;
}

export const supabase: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const client = getSupabaseClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

export default supabase;

/**
 * Sanitize repair object for Supabase Realtime synchronization (strict non-PII allowlist)
 */
export function sanitizeRepairForSupabase(repair: any) {
  if (!repair) return null;
  return {
    id: String(repair.id || ''),
    status: String(repair.status || 'RECEIVED'),
    priority: String(repair.priority || 'NORMAL').toUpperCase().trim(),
    updatedAt: new Date().toISOString(),
    lastSyncTimestamp: Date.now()
  };
}

/**
 * Broadcast an entity update or sync to Supabase Realtime Channel
 */
let sharedBroadcastChannel: ReturnType<SupabaseClient['channel']> | null = null;

function getSharedBroadcastChannel() {
  if (!sharedBroadcastChannel && supabase) {
    sharedBroadcastChannel = supabase.channel('mts_app_db_changes');
  }
  return sharedBroadcastChannel;
}

async function broadcastClientChannelEvent(
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  const channel = getSharedBroadcastChannel();
  if (!channel) return;

  // Use WebSocket delivery only when socket is actively connected AND channel is joined;
  // otherwise use explicit REST httpSend() so we never trigger the deprecated send() fallback.
  const canUseWebSocket = Boolean(
    supabase?.realtime?.isConnected() && channel.state === 'joined'
  );

  if (canUseWebSocket) {
    const status = await channel.send({
      type: 'broadcast',
      event,
      payload,
    });
    if (status === 'ok') {
      return;
    }
  }

  const result = await channel.httpSend(event, payload, { timeout: 5000 });
  if ('error' in result) {
    console.warn(`[SUPABASE REALTIME] httpSend failed for ${event}:`, result.error);
  }
}

export async function syncRepairToSupabase(repair: any) {
  if (!repair || !repair.id) return;
  try {
    const sanitized = sanitizeRepairForSupabase(repair);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('mts-realtime-update', {
          detail: {
            entity: 'repair',
            action: 'UPDATE',
            id: String(repair.id),
            data: sanitized,
            timestamp: Date.now()
          }
        })
      );
    }
    await broadcastClientChannelEvent('repair_sync', {
      entity: 'repair',
      action: 'UPDATE',
      id: String(repair.id),
      data: sanitized,
    });
  } catch (err) {
    console.warn('[SUPABASE REALTIME] Sync repair notice:', err);
  }
}

/**
 * Broadcast repair deletion to Supabase Realtime Channel
 */
export async function deleteRepairFromSupabase(repairId: string) {
  if (!repairId) return;
  try {
    await broadcastClientChannelEvent('repair_delete', {
      id: repairId,
      timestamp: Date.now()
    });
  } catch (err) {
    console.warn('[SUPABASE REALTIME] Delete repair notice:', err);
  }
}

/**
 * Broadcast minimal non-PII entity sync signal to Supabase Realtime Channel
 */
export async function syncEntityToSupabase(entityName: string, id: string, data: any) {
  if (!entityName || !id || !data) return;
  try {
    await broadcastClientChannelEvent(`${entityName.toLowerCase()}_sync`, {
      entity: entityName.toLowerCase(),
      id: String(id),
      updatedAt: data.updatedAt ? new Date(data.updatedAt).toISOString() : new Date().toISOString(),
      lastSyncTimestamp: Date.now()
    });
  } catch (err) {
    console.warn(`[SUPABASE REALTIME] Sync ${entityName} notice:`, err);
  }
}

/**
 * Broadcast general entity deletion to Supabase Realtime Channel
 */
export async function deleteEntityFromSupabase(entityName: string, id: string) {
  if (!entityName || !id) return;
  try {
    await broadcastClientChannelEvent(`${entityName.toLowerCase()}_delete`, {
      entity: entityName.toLowerCase(),
      id: String(id),
      timestamp: Date.now()
    });
  } catch (err) {
    console.warn(`[SUPABASE REALTIME] Delete ${entityName} notice:`, err);
  }
}

// Aliases for compatibility during migration
export const syncRepairToRtdb = syncRepairToSupabase;
export const deleteRepairFromRtdb = deleteRepairFromSupabase;
export const syncEntityToRtdb = syncEntityToSupabase;
export const deleteEntityFromRtdb = deleteEntityFromSupabase;