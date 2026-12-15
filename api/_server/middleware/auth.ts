import crypto from 'node:crypto';
import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { supabaseAdmin, supabasePublic, config } from '../config/supabase';
import { setTelemetryAuthMs } from '../services/telemetryService';
import { isValidUuid } from '../utils/securityHelpers';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: string;
  branchId?: string | null;
  phoneNumber?: string | null;
  department?: string | null;
  address?: string | null;
  profileImage?: string | null;
  accountStatus?: string;
  isActive?: boolean;
  emailVerified?: boolean;
  twoFactorEnabled?: boolean;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

const AUTH_USER_COLUMNS =
  'id, email, name, role, branchId, phoneNumber, department, address, profileImage, accountStatus, isActive, emailVerified, twoFactorEnabled';

const AUTH_CACHE_TTL_MS = 15_000;
const AUTH_CACHE_MAX = 500;
const PRESENCE_THROTTLE_MS = 60_000;

interface CachedAuthEntry {
  user: AuthenticatedUser;
  userId: string;
  cacheExpiresAt: number;
  tokenExpiresAtMs: number | null;
  revokedDevices: Set<string>;
  checkedDevices: Map<string, number>;
}

const tokenAuthCache = new Map<string, CachedAuthEntry>();
const lastPresenceUpdateMap = new Map<string, number>();

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function extractJwtExpMs(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (typeof payload?.exp === 'number' && Number.isFinite(payload.exp)) {
      return payload.exp * 1000;
    }
  } catch {
    // Ignore malformed JWT metadata
  }
  return null;
}

export function invalidateAuthCache(userId?: string): void {
  if (!userId) {
    tokenAuthCache.clear();
    return;
  }
  for (const [k, entry] of tokenAuthCache.entries()) {
    if (entry.userId === userId) {
      tokenAuthCache.delete(k);
    }
  }
}

function setCachedAuth(tokenHash: string, entry: CachedAuthEntry): void {
  const now = Date.now();
  for (const [k, existing] of tokenAuthCache.entries()) {
    if (now >= existing.cacheExpiresAt) tokenAuthCache.delete(k);
  }
  while (tokenAuthCache.size >= AUTH_CACHE_MAX) {
    const oldest = tokenAuthCache.keys().next().value;
    if (!oldest) break;
    tokenAuthCache.delete(oldest);
  }
  tokenAuthCache.set(tokenHash, entry);
}

function maybeUpdatePresence(userId: string, deviceIdentifier: string | undefined, req: Request): void {
  const now = Date.now();
  const userKey = `u:${userId}`;
  const lastUserTouch = lastPresenceUpdateMap.get(userKey) || 0;
  const nowIso = new Date(now).toISOString();

  if (now - lastUserTouch >= PRESENCE_THROTTLE_MS) {
    lastPresenceUpdateMap.set(userKey, now);
    if (lastPresenceUpdateMap.size > 2000) {
      const oldest = lastPresenceUpdateMap.keys().next().value;
      if (oldest) lastPresenceUpdateMap.delete(oldest);
    }
    Promise.resolve(supabaseAdmin.from('User').update({ lastActiveAt: nowIso }).eq('id', userId)).catch(() => {});
  }

  if (deviceIdentifier) {
    const devKey = `d:${userId}:${deviceIdentifier}`;
    const lastDevTouch = lastPresenceUpdateMap.get(devKey) || 0;
    if (now - lastDevTouch >= PRESENCE_THROTTLE_MS) {
      lastPresenceUpdateMap.set(devKey, now);
      Promise.resolve(
        supabaseAdmin
          .from('ApprovedDevice')
          .update({
            lastUsedAt: nowIso,
            ipAddress: req.ip || null,
            userAgent: req.headers['user-agent'] || null,
          })
          .eq('userId', userId)
          .eq('deviceIdentifier', deviceIdentifier)
      ).catch(() => {});
    }
  }
}

export async function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const authStartedAt = performance.now();
  try {
    const authHeader = req.headers.authorization;
    let token = '';

    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7).trim();
    } else if (req.cookies && req.cookies.token) {
      token = req.cookies.token;
    }

    if (!token) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Authentication token missing or invalid.',
      });
    }

    const tokenHash = hashToken(token);
    const rawDeviceIdentifier =
      (req.headers['x-device-identifier'] as string) ||
      (req.body?.deviceIdentifier as string) ||
      (req.query?.deviceIdentifier as string);
    const deviceIdentifier =
      typeof rawDeviceIdentifier === 'string' && rawDeviceIdentifier.trim().length > 0
        ? rawDeviceIdentifier.trim().slice(0, 128)
        : undefined;

    const now = Date.now();
    const cached = tokenAuthCache.get(tokenHash);
    if (
      cached &&
      now < cached.cacheExpiresAt &&
      (cached.tokenExpiresAtMs === null || now < cached.tokenExpiresAtMs)
    ) {
      if (deviceIdentifier) {
        if (cached.revokedDevices.has(deviceIdentifier)) {
          return res.status(403).json({
            error: 'DeviceBlocked',
            message: 'This device has been revoked or blocked from accessing MTS Lab by a security administrator.',
          });
        }
        const deviceCheckedUntil = cached.checkedDevices.get(deviceIdentifier) || 0;
        if (now >= deviceCheckedUntil) {
          try {
            const { data: devRecord } = await supabaseAdmin
              .from('ApprovedDevice')
              .select('status, deviceName')
              .eq('userId', cached.userId)
              .eq('deviceIdentifier', deviceIdentifier)
              .maybeSingle();

            if (devRecord && (devRecord.status === 'REVOKED' || devRecord.status === 'BLOCKED')) {
              cached.revokedDevices.add(deviceIdentifier);
              return res.status(403).json({
                error: 'DeviceBlocked',
                message: `This device (${devRecord.deviceName || 'Unidentified Hardware'}) has been revoked or blocked from accessing MTS Lab by a security administrator.`,
              });
            }
            cached.checkedDevices.set(deviceIdentifier, now + AUTH_CACHE_TTL_MS);
          } catch {
            // Non-blocking fallback
          }
        }
      }

      maybeUpdatePresence(cached.userId, deviceIdentifier, req);
      req.user = { ...cached.user };
      return next();
    }

    let userEmail: string | null = null;
    let authUid: string | null = null;
    let tokenExpiresAtMs: number | null = extractJwtExpMs(token);

    // 1. Try verifying local HS256 JWT first when format matches (zero network round-trip on local JWTs)
    let verifiedLocally = false;
    try {
      const decoded = jwt.verify(token, config.jwtSecret) as any;
      if (decoded) {
        userEmail = typeof decoded.email === 'string' ? decoded.email : null;
        const candidateUid = decoded.id || decoded.sub || null;
        authUid = isValidUuid(candidateUid) ? candidateUid.trim() : null;
        if (typeof decoded.exp === 'number') {
          tokenExpiresAtMs = decoded.exp * 1000;
        }
        verifiedLocally = Boolean(userEmail || authUid);
      }
    } catch {
      verifiedLocally = false;
    }

    // 2. Fallback to Supabase Auth verification when token is a Supabase session token
    if (!verifiedLocally) {
      try {
        const { data: supabaseUser, error } = await supabasePublic.auth.getUser(token);
        if (!error && supabaseUser?.user) {
          userEmail = supabaseUser.user.email || null;
          authUid = isValidUuid(supabaseUser.user.id) ? supabaseUser.user.id : null;
        }
      } catch (_) {
        // Handled below
      }
    }

    if (!userEmail && !authUid) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid or expired session token. Please log in again.',
      });
    }

    // 3. Query authoritative Staff Profile from public.User using explicit safe columns
    let query = supabaseAdmin.from('User').select(AUTH_USER_COLUMNS).is('deletedAt', null);

    if (userEmail) {
      query = query.eq('email', userEmail.toLowerCase().trim());
    } else if (authUid && isValidUuid(authUid)) {
      query = query.or(`id.eq.${authUid},supabaseUid.eq.${authUid}`);
    } else {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid or expired session token. Please log in again.',
      });
    }

    let { data: users, error: dbError } = await query.limit(1);

    if ((!users || users.length === 0) && authUid && isValidUuid(authUid) && userEmail) {
      const { data: uidUsers } = await supabaseAdmin
        .from('User')
        .select(AUTH_USER_COLUMNS)
        .or(`id.eq.${authUid},supabaseUid.eq.${authUid}`)
        .is('deletedAt', null)
        .limit(1);
      if (uidUsers && uidUsers.length > 0) {
        users = uidUsers;
        dbError = null;
      }
    }

    if (dbError || !users || users.length === 0) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'User account not found or has been deactivated.',
      });
    }

    const dbUser = users[0];

    // 4. Validate Account Status
    if (dbUser.accountStatus === 'REJECTED' || dbUser.accountStatus === 'DISABLED' || dbUser.isActive === false) {
      invalidateAuthCache(dbUser.id);
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Your account is disabled or access has been revoked. Contact administrator.',
      });
    }

    // 5. Device-Level Security Enforcement (Hardware Fingerprint Validation)
    const checkedDevices = new Map<string, number>();
    if (deviceIdentifier) {
      try {
        const { data: devRecord } = await supabaseAdmin
          .from('ApprovedDevice')
          .select('status, deviceName')
          .eq('userId', dbUser.id)
          .eq('deviceIdentifier', deviceIdentifier)
          .maybeSingle();

        if (devRecord && (devRecord.status === 'REVOKED' || devRecord.status === 'BLOCKED')) {
          return res.status(403).json({
            error: 'DeviceBlocked',
            message: `This device (${devRecord.deviceName || 'Unidentified Hardware'}) has been revoked or blocked from accessing MTS Lab by a security administrator.`,
          });
        }
        checkedDevices.set(deviceIdentifier, Date.now() + AUTH_CACHE_TTL_MS);
      } catch {
        // Non-blocking fallback
      }
    }

    // 6. Throttled presence update (max once per 60s per user/device)
    maybeUpdatePresence(dbUser.id, deviceIdentifier, req);

    // 7. Attach authoritative user to request & populate short-lived auth cache
    const authenticatedUser: AuthenticatedUser = {
      id: dbUser.id,
      email: dbUser.email,
      name: dbUser.name,
      role: dbUser.role,
      branchId: dbUser.branchId,
      phoneNumber: dbUser.phoneNumber,
      department: dbUser.department,
      address: dbUser.address,
      profileImage: dbUser.profileImage,
      accountStatus: dbUser.accountStatus,
      isActive: dbUser.isActive,
      emailVerified: dbUser.emailVerified,
      twoFactorEnabled: dbUser.twoFactorEnabled,
    };

    const cacheUntil = Math.min(
      Date.now() + AUTH_CACHE_TTL_MS,
      tokenExpiresAtMs ?? Date.now() + AUTH_CACHE_TTL_MS
    );

    setCachedAuth(tokenHash, {
      user: authenticatedUser,
      userId: dbUser.id,
      cacheExpiresAt: cacheUntil,
      tokenExpiresAtMs,
      revokedDevices: new Set(),
      checkedDevices,
    });

    req.user = authenticatedUser;
    return next();
  } catch (err: any) {
    console.error('[AUTHENTICATION MIDDLEWARE ERROR]', err?.message || err);
    return res.status(500).json({
      error: 'Internal Server Error',
      message: 'Failed to authenticate user request.',
    });
  } finally {
    setTelemetryAuthMs(performance.now() - authStartedAt);
  }
}
