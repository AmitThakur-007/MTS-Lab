import crypto from 'node:crypto';
import { config, supabaseAdmin } from '../config/supabase';

const SESSION_COLUMNS_BASE = 'id, userId, deviceIdentifier, expiresAt';
const SESSION_COLUMNS_WITH_REV = `${SESSION_COLUMNS_BASE}, isRevoked, revokedAt`;
const SESSION_LIST_COLUMNS_BASE =
  'id, userId, deviceIdentifier, deviceName, deviceType, browser, os, userAgent, ipAddress, lastActiveAt, expiresAt, createdAt';
const SESSION_LIST_COLUMNS_WITH_REV = `${SESSION_LIST_COLUMNS_BASE}, isRevoked, revokedAt`;

const devSessionGlobal = globalThis as typeof globalThis & {
  __mtsDevSessionStore?: Map<string, Record<string, any>>;
  __mtsDevSessionWarned?: boolean;
};

function getDevSessionStore(): Map<string, Record<string, any>> {
  if (!devSessionGlobal.__mtsDevSessionStore) {
    devSessionGlobal.__mtsDevSessionStore = new Map<string, Record<string, any>>();
  }
  return devSessionGlobal.__mtsDevSessionStore;
}

export function isRlsPolicyError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || err.details || '');
  return code === '42501' || /row-level security policy/i.test(msg);
}

/**
 * Only allow in-memory dev session fallback when explicitly running outside production
 * AND without a configured SUPABASE_SERVICE_ROLE_KEY (e.g. local/AI Studio preview).
 * Production environments require SUPABASE_SERVICE_ROLE_KEY at startup and never fall back.
 */
export function canUseDevSessionFallback(): boolean {
  if (process.env.NODE_ENV === 'production' || process.env.VERCEL === '1') {
    return false;
  }
  if (config.isProductionRuntime || config.hasServiceRoleKey) {
    return false;
  }
  return true;
}

function deriveSealKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(`mts-short-seal:${secret}`).digest();
}

export function sealShortLivedSecret(plaintext: string, secret: string): string {
  const key = deriveSealKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${ciphertext.toString('base64url')}`;
}

export function unsealShortLivedSecret(sealed: string, secret: string): string | null {
  if (!sealed || typeof sealed !== 'string') return null;
  const parts = sealed.split('.');
  if (parts.length !== 3) return null;
  try {
    const [ivStr, tagStr, ctStr] = parts;
    const key = deriveSealKey(secret);
    const iv = Buffer.from(ivStr, 'base64url');
    const tag = Buffer.from(tagStr, 'base64url');
    const ct = Buffer.from(ctStr, 'base64url');
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ct), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function isUndefinedColumnError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || err.details || '');
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    /column\s+["\w.]+\s+does not exist/i.test(msg) ||
    /could not find the ['"]?\w+['"]? column/i.test(msg)
  );
}

export async function insertAuthSession(baseRow: Record<string, any>): Promise<void> {
  let { error } = await supabaseAdmin.from('Session').insert([baseRow]);
  if (error && isUndefinedColumnError(error)) {
    const { isRevoked: _omit, ...compatRow } = baseRow;
    const retryRes = await supabaseAdmin.from('Session').insert([compatRow]);
    error = retryRes.error;
  }

  if (!error) {
    return;
  }

  if (canUseDevSessionFallback() && isRlsPolicyError(error)) {
    if (!devSessionGlobal.__mtsDevSessionWarned) {
      devSessionGlobal.__mtsDevSessionWarned = true;
      console.warn(
        '[DEV AUTH FALLBACK] SUPABASE_SERVICE_ROLE_KEY is not configured and Supabase RLS blocked Session insert; using non-production in-memory session store.'
      );
    }
    getDevSessionStore().set(baseRow.id, { ...baseRow });
    return;
  }

  throw new Error(`Failed to persist session: ${error.message || 'Database error'}`);
}

export async function findAuthSessionById(sessionId: string): Promise<{ data: any | null; error: any }> {
  let res: any = await supabaseAdmin
    .from('Session')
    .select(SESSION_COLUMNS_WITH_REV)
    .eq('id', sessionId)
    .maybeSingle();

  if (res.error && isUndefinedColumnError(res.error)) {
    res = await supabaseAdmin
      .from('Session')
      .select(SESSION_COLUMNS_BASE)
      .eq('id', sessionId)
      .maybeSingle();
  }

  if (res.data) {
    return { data: res.data, error: null };
  }

  if (canUseDevSessionFallback() && (!res.error || isRlsPolicyError(res.error))) {
    const devRow = getDevSessionStore().get(sessionId);
    if (devRow) {
      return { data: { ...devRow }, error: null };
    }
  }

  return { data: null, error: res.error || null };
}

export async function findAuthSessionByRefreshHash(
  refreshHash: string,
  userId: string
): Promise<{ data: any | null; error: any; inDevStore: boolean }> {
  let res: any = await supabaseAdmin
    .from('Session')
    .select(SESSION_COLUMNS_WITH_REV)
    .eq('refreshToken', refreshHash)
    .eq('userId', userId)
    .maybeSingle();

  if (res.error && isUndefinedColumnError(res.error)) {
    res = await supabaseAdmin
      .from('Session')
      .select(SESSION_COLUMNS_BASE)
      .eq('refreshToken', refreshHash)
      .eq('userId', userId)
      .maybeSingle();
  }

  if (res.data) {
    return { data: res.data, error: null, inDevStore: false };
  }

  if (canUseDevSessionFallback() && (!res.error || isRlsPolicyError(res.error))) {
    for (const row of getDevSessionStore().values()) {
      if (row.refreshToken === refreshHash && row.userId === userId) {
        return { data: { ...row }, error: null, inDevStore: true };
      }
    }
  }

  return { data: null, error: res.error || null, inDevStore: false };
}

export async function rotateAuthSessionToken(params: {
  sessionId: string;
  previousHash: string;
  newHash: string;
  nowIso: string;
  newExpiresAt: string;
  inDevStore?: boolean;
}): Promise<boolean> {
  if (!params.inDevStore) {
    const { data: rotatedRows, error: rotateErr } = await supabaseAdmin
      .from('Session')
      .update({
        refreshToken: params.newHash,
        lastActiveAt: params.nowIso,
        expiresAt: params.newExpiresAt,
      })
      .eq('id', params.sessionId)
      .eq('refreshToken', params.previousHash)
      .select('id');

    if (!rotateErr && rotatedRows && rotatedRows.length > 0) {
      return true;
    }
  }

  if (canUseDevSessionFallback()) {
    const devRow = getDevSessionStore().get(params.sessionId);
    if (
      devRow &&
      devRow.refreshToken === params.previousHash &&
      !devRow.isRevoked &&
      !devRow.revokedAt
    ) {
      devRow.refreshToken = params.newHash;
      devRow.lastActiveAt = params.nowIso;
      devRow.expiresAt = params.newExpiresAt;
      return true;
    }
  }

  return false;
}

export async function listActiveAuthSessions(userId: string, nowIso: string): Promise<any[]> {
  let sessRes: any = await supabaseAdmin
    .from('Session')
    .select(SESSION_LIST_COLUMNS_WITH_REV)
    .eq('userId', userId)
    .gte('expiresAt', nowIso)
    .order('lastActiveAt', { ascending: false });

  if (sessRes.error && isUndefinedColumnError(sessRes.error)) {
    sessRes = await supabaseAdmin
      .from('Session')
      .select(SESSION_LIST_COLUMNS_BASE)
      .eq('userId', userId)
      .gte('expiresAt', nowIso)
      .order('lastActiveAt', { ascending: false });
  }

  if (sessRes.error && !(canUseDevSessionFallback() && isRlsPolicyError(sessRes.error))) {
    console.warn('[GET SESSIONS QUERY WARN]', sessRes.error);
  }

  const rawList = Array.isArray(sessRes.data) ? sessRes.data : [];
  const active = rawList.filter((s: any) => !s.isRevoked && !s.revokedAt);

  if (canUseDevSessionFallback()) {
    const seenIds = new Set(active.map((s: any) => s.id));
    for (const row of getDevSessionStore().values()) {
      if (
        row.userId === userId &&
        !row.isRevoked &&
        !row.revokedAt &&
        (!row.expiresAt || row.expiresAt >= nowIso) &&
        !seenIds.has(row.id)
      ) {
        const { refreshToken: _rt, ...safeDevRow } = row;
        active.push(safeDevRow);
        seenIds.add(row.id);
      }
    }
    active.sort((a: any, b: any) =>
      String(b.lastActiveAt || '').localeCompare(String(a.lastActiveAt || ''))
    );
  }

  return active;
}

export async function deleteAuthSessionById(
  sessionId: string,
  userId?: string
): Promise<{ error: any }> {
  let query = supabaseAdmin.from('Session').delete().eq('id', sessionId);
  if (userId) {
    query = query.eq('userId', userId);
  }
  const { error } = await query;

  if (canUseDevSessionFallback()) {
    const store = getDevSessionStore();
    const existing = store.get(sessionId);
    if (existing && (!userId || existing.userId === userId)) {
      store.delete(sessionId);
    }
    if (error && isRlsPolicyError(error)) {
      return { error: null };
    }
  }

  return { error };
}

export async function deleteAuthSessionsByIds(sessionIds: string[]): Promise<{ error: any }> {
  if (!sessionIds || sessionIds.length === 0) return { error: null };
  const { error } = await supabaseAdmin.from('Session').delete().in('id', sessionIds);

  if (canUseDevSessionFallback()) {
    const store = getDevSessionStore();
    for (const id of sessionIds) {
      store.delete(id);
    }
    if (error && isRlsPolicyError(error)) {
      return { error: null };
    }
  }

  return { error };
}

export function clearDevSessionsForUser(userId: string): void {
  if (!userId || !canUseDevSessionFallback()) return;
  const store = getDevSessionStore();
  for (const [id, row] of store.entries()) {
    if (row.userId === userId) {
      store.delete(id);
    }
  }
}

export async function deleteAuthSessionsByUserId(userId: string): Promise<{ error: any }> {
  if (!userId) return { error: null };
  const { error } = await supabaseAdmin.from('Session').delete().eq('userId', userId);

  if (canUseDevSessionFallback()) {
    clearDevSessionsForUser(userId);
    if (error && isRlsPolicyError(error)) {
      return { error: null };
    }
  }

  return { error };
}

export async function deleteAuthSessionByRefreshToken(
  hashedToken: string,
  rawToken: string
): Promise<boolean> {
  const { data: delByHash } = await supabaseAdmin
    .from('Session')
    .delete()
    .eq('refreshToken', hashedToken)
    .select('id');
  await supabaseAdmin.from('Session').delete().eq('refreshToken', rawToken);

  let removed = Boolean(delByHash && delByHash.length > 0);
  if (canUseDevSessionFallback()) {
    const store = getDevSessionStore();
    for (const [id, row] of store.entries()) {
      if (row.refreshToken === hashedToken || row.refreshToken === rawToken) {
        store.delete(id);
        removed = true;
      }
    }
  }
  return removed;
}

export async function syncSupabaseUserPassword(
  supabaseUid: string,
  newPassword: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const result = await supabaseAdmin.auth.admin.updateUserById(supabaseUid, {
      password: newPassword,
    });
    if (result?.error) {
      return {
        ok: false,
        error: result.error.message || 'Authentication provider rejected password update.',
      };
    }
    return { ok: true };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || 'Failed to communicate with authentication provider.',
    };
  }
}

export async function getUserTokenVersion(userId: string): Promise<number | undefined> {
  try {
    const { data, error } = await supabaseAdmin
      .from('User')
      .select('tokenVersion')
      .eq('id', userId)
      .maybeSingle();

    if (error) {
      if (isUndefinedColumnError(error)) return undefined;
      return undefined;
    }
    if (data && typeof (data as any).tokenVersion === 'number') {
      return (data as any).tokenVersion;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export async function incrementUserTokenVersion(
  userId: string,
  knownCurrentVersion?: number | null
): Promise<{ previousVersion?: number; nextVersion?: number }> {
  try {
    let current = typeof knownCurrentVersion === 'number' ? knownCurrentVersion : undefined;
    if (current === undefined) {
      current = await getUserTokenVersion(userId);
    }
    const base = typeof current === 'number' && Number.isFinite(current) ? current : 1;
    const nextVersion = base + 1;

    const { error } = await supabaseAdmin
      .from('User')
      .update({
        tokenVersion: nextVersion,
        updatedAt: new Date().toISOString(),
      })
      .eq('id', userId);

    if (error) {
      if (isUndefinedColumnError(error)) {
        return { previousVersion: current, nextVersion: undefined };
      }
      console.warn('[TOKEN VERSION INCREMENT WARN]', error);
      return { previousVersion: current, nextVersion: undefined };
    }
    return { previousVersion: base, nextVersion };
  } catch (err) {
    console.warn('[TOKEN VERSION INCREMENT EXCEPTION]', err);
    return {};
  }
}

export async function restoreUserPasswordAndTokenVersion(
  userId: string,
  previousPasswordHash: string,
  previousTokenVersion?: number
): Promise<void> {
  const rollbackPayload: Record<string, any> = {
    password: previousPasswordHash,
    updatedAt: new Date().toISOString(),
  };
  if (typeof previousTokenVersion === 'number') {
    rollbackPayload.tokenVersion = previousTokenVersion;
  }

  const { error } = await supabaseAdmin
    .from('User')
    .update(rollbackPayload)
    .eq('id', userId);

  if (error && isUndefinedColumnError(error) && 'tokenVersion' in rollbackPayload) {
    delete rollbackPayload.tokenVersion;
    await supabaseAdmin.from('User').update(rollbackPayload).eq('id', userId);
  }
}

export type DeviceAuthzResult =
  | { allowed: true }
  | {
      allowed: false;
      reason: 'blocked' | 'mismatch' | 'missing_identifier' | 'pending' | 'unapproved';
      deviceName: string;
      deviceId?: string;
    };

export async function checkDeviceAuthorization(params: {
  userId: string;
  sessionDeviceId?: string | null;
  clientDeviceId?: string | null;
  requireApproved?: boolean;
}): Promise<DeviceAuthzResult> {
  const requireApproved = params.requireApproved !== false;
  const sessionDev =
    typeof params.sessionDeviceId === 'string' && params.sessionDeviceId.trim().length > 0
      ? params.sessionDeviceId.trim().slice(0, 128)
      : null;
  const clientDev =
    typeof params.clientDeviceId === 'string' && params.clientDeviceId.trim().length > 0
      ? params.clientDeviceId.trim().slice(0, 128)
      : null;

  if (requireApproved && (!clientDev || (params.sessionDeviceId !== undefined && !sessionDev))) {
    return {
      allowed: false,
      reason: 'missing_identifier',
      deviceName: 'Unidentified Device',
    };
  }

  if (!sessionDev && !clientDev) {
    return {
      allowed: false,
      reason: 'missing_identifier',
      deviceName: 'Unidentified Device',
    };
  }

  if (sessionDev && clientDev && sessionDev !== clientDev) {
    return {
      allowed: false,
      reason: 'mismatch',
      deviceName: 'Unrecognized Device',
    };
  }

  const identifiers = Array.from(new Set([sessionDev, clientDev].filter((v): v is string => Boolean(v))));
  for (const devId of identifiers) {
    const { data: devRecord, error: devErr } = await supabaseAdmin
      .from('ApprovedDevice')
      .select('id, status, deviceName')
      .eq('userId', params.userId)
      .eq('deviceIdentifier', devId)
      .maybeSingle();

    if (devErr) {
      return {
        allowed: false,
        reason: 'unapproved',
        deviceName: 'Unverified Device',
      };
    }

    if (!devRecord) {
      if (requireApproved) {
        return {
          allowed: false,
          reason: 'unapproved',
          deviceName: 'Unregistered Device',
        };
      }
      continue;
    }

    if (devRecord.status === 'REVOKED' || devRecord.status === 'BLOCKED') {
      return {
        allowed: false,
        reason: 'blocked',
        deviceName: devRecord.deviceName || 'Unidentified Hardware',
        deviceId: devRecord.id,
      };
    }

    if (devRecord.status === 'PENDING') {
      return {
        allowed: false,
        reason: 'pending',
        deviceName: devRecord.deviceName || 'Pending Workstation',
        deviceId: devRecord.id,
      };
    }

    if (requireApproved && devRecord.status !== 'APPROVED') {
      return {
        allowed: false,
        reason: 'unapproved',
        deviceName: devRecord.deviceName || 'Unapproved Workstation',
        deviceId: devRecord.id,
      };
    }
  }

  return { allowed: true };
}

export async function revokeSessionsForDevice(
  userId: string,
  deviceIdentifier?: string | null
): Promise<void> {
  if (!userId) return;
  try {
    const normalizedDev =
      typeof deviceIdentifier === 'string' && deviceIdentifier.trim().length > 0
        ? deviceIdentifier.trim().slice(0, 128)
        : null;

    let query = supabaseAdmin.from('Session').delete().eq('userId', userId);
    if (normalizedDev) {
      query = query.eq('deviceIdentifier', normalizedDev);
    }
    const { error } = await query;
    if (error && !(canUseDevSessionFallback() && isRlsPolicyError(error))) {
      console.warn('[DEVICE SESSION REVOKE WARN]', error);
    }

    if (canUseDevSessionFallback()) {
      const store = getDevSessionStore();
      for (const [id, row] of store.entries()) {
        if (row.userId === userId && (!normalizedDev || row.deviceIdentifier === normalizedDev)) {
          store.delete(id);
        }
      }
    }
  } catch (err) {
    console.warn('[DEVICE SESSION REVOKE EXCEPTION]', err);
  }
}

