import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { supabaseAdmin, supabasePublic, config } from '../config/supabase';
import { setTelemetryAuthMs } from '../services/telemetryService';
import { isValidUuid } from '../utils/securityHelpers';
import {
  checkDeviceAuthorization,
  deleteAuthSessionById,
  findAuthSessionById,
  isUndefinedColumnError,
} from '../services/sessionSecurity';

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
  tokenVersion?: number;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
  sessionId?: string;
}

const AUTH_USER_COLUMNS_BASE =
  'id, email, name, role, branchId, phoneNumber, department, address, profileImage, accountStatus, isActive, emailVerified, twoFactorEnabled';
const AUTH_USER_COLUMNS_WITH_TV = `${AUTH_USER_COLUMNS_BASE}, tokenVersion`;

const PRESENCE_THROTTLE_MS = 60_000;
const lastPresenceUpdateMap = new Map<string, number>();

// Kept for backward API compatibility; authentication no longer relies on local-memory token caching
// so session/token revocation takes effect immediately across all serverless instances.
export function invalidateAuthCache(_userId?: string): void {
  // Intentionally a no-op since auth is validated authoritatively per request against DB.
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

async function queryUserForAuth(userEmail: string | null, authUid: string | null) {
  const buildQuery = (columns: string) => {
    let q = supabaseAdmin.from('User').select(columns).is('deletedAt', null);
    if (userEmail) {
      q = q.eq('email', userEmail.toLowerCase().trim());
    } else if (authUid && isValidUuid(authUid)) {
      q = q.or(`id.eq.${authUid},supabaseUid.eq.${authUid}`);
    }
    return q.limit(1);
  };

  let res = await buildQuery(AUTH_USER_COLUMNS_WITH_TV);
  if (res.error && isUndefinedColumnError(res.error)) {
    res = await buildQuery(AUTH_USER_COLUMNS_BASE);
  }

  if ((!res.data || res.data.length === 0) && authUid && isValidUuid(authUid) && userEmail) {
    let uidRes: any = await supabaseAdmin
      .from('User')
      .select(AUTH_USER_COLUMNS_WITH_TV)
      .or(`id.eq.${authUid},supabaseUid.eq.${authUid}`)
      .is('deletedAt', null)
      .limit(1);
    if (uidRes.error && isUndefinedColumnError(uidRes.error)) {
      uidRes = await supabaseAdmin
        .from('User')
        .select(AUTH_USER_COLUMNS_BASE)
        .or(`id.eq.${authUid},supabaseUid.eq.${authUid}`)
        .is('deletedAt', null)
        .limit(1);
    }
    if (uidRes.data && uidRes.data.length > 0) {
      return { users: uidRes.data, error: null };
    }
  }

  return { users: res.data, error: res.error };
}

async function querySessionById(sessionId: string) {
  return findAuthSessionById(sessionId);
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

    const rawDeviceIdentifier =
      (req.headers['x-device-identifier'] as string) ||
      (req.body?.deviceIdentifier as string) ||
      (req.query?.deviceIdentifier as string);
    const deviceIdentifier =
      typeof rawDeviceIdentifier === 'string' && rawDeviceIdentifier.trim().length > 0
        ? rawDeviceIdentifier.trim().slice(0, 128)
        : undefined;

    let userEmail: string | null = null;
    let authUid: string | null = null;
    let sessionId: string | null = null;
    let tokenVersionClaim: number | undefined;
    let verifiedLocally = false;

    // 1. Verify HS256 access JWT
    try {
      const decoded = jwt.verify(token, config.jwtSecret) as any;
      if (decoded) {
        userEmail = typeof decoded.email === 'string' ? decoded.email : null;
        const candidateUid = decoded.id || decoded.sub || null;
        authUid = isValidUuid(candidateUid) ? candidateUid.trim() : null;
        sessionId = isValidUuid(decoded.sid) ? decoded.sid.trim() : null;
        if (typeof decoded.tv === 'number' && Number.isFinite(decoded.tv)) {
          tokenVersionClaim = decoded.tv;
        } else if (typeof decoded.tokenVersion === 'number' && Number.isFinite(decoded.tokenVersion)) {
          tokenVersionClaim = decoded.tokenVersion;
        }
        verifiedLocally = Boolean(userEmail || authUid);
      }
    } catch {
      verifiedLocally = false;
    }

    // 2. Reject local JWTs missing a valid session ID (sid) so unrevocable access tokens cannot be used
    if (verifiedLocally && !sessionId) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'Invalid or legacy session token. Please log in again.',
      });
    }

    // 3. Fallback to Supabase Auth verification when token is a Supabase session token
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

    // 4. Query authoritative Staff Profile from public.User
    const { users, error: dbError } = await queryUserForAuth(userEmail, authUid);

    if (dbError || !users || users.length === 0) {
      return res.status(401).json({
        error: 'Unauthorized',
        message: 'User account not found or has been deactivated.',
      });
    }

    const dbUser: any = users[0];

    // 5. Validate Account Status
    if (
      dbUser.accountStatus === 'REJECTED' ||
      dbUser.accountStatus === 'DISABLED' ||
      dbUser.accountStatus === 'SUSPENDED' ||
      dbUser.isActive === false
    ) {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Your account is disabled or access has been revoked. Contact administrator.',
      });
    }

    let verifiedSessionDeviceId: string | null = null;
    // 6. Validate tokenVersion & active Session row across all serverless instances
    if (verifiedLocally) {
      if (typeof dbUser.tokenVersion === 'number') {
        if (tokenVersionClaim === undefined || tokenVersionClaim !== dbUser.tokenVersion) {
          return res.status(401).json({
            error: 'Unauthorized',
            message: 'Session has been invalidated. Please log in again.',
          });
        }
      }

      const { data: sessionRow, error: sessionErr } = await querySessionById(sessionId!);
      if (
        sessionErr ||
        !sessionRow ||
        sessionRow.userId !== dbUser.id ||
        Boolean((sessionRow as any).isRevoked) ||
        Boolean((sessionRow as any).revokedAt) ||
        (sessionRow.expiresAt && new Date(sessionRow.expiresAt).getTime() <= Date.now())
      ) {
        return res.status(401).json({
          error: 'Unauthorized',
          message: 'Session has been revoked or expired. Please log in again.',
        });
      }

      req.sessionId = sessionRow.id;
      verifiedSessionDeviceId = (sessionRow as any).deviceIdentifier || null;
    }

    // 7. Device-Level Security Enforcement (Server-bound session device + client fingerprint + APPROVED record)
    const deviceAuthz = await checkDeviceAuthorization({
      userId: dbUser.id,
      sessionDeviceId: verifiedLocally ? verifiedSessionDeviceId : undefined,
      clientDeviceId: deviceIdentifier,
      requireApproved: true,
    });
    if (!deviceAuthz.allowed) {
      const blockedInfo = deviceAuthz as {
        allowed: false;
        reason: 'blocked' | 'mismatch' | 'missing_identifier' | 'pending' | 'unapproved';
        deviceName: string;
        deviceId?: string;
      };
      if (req.sessionId && (blockedInfo.reason === 'blocked' || blockedInfo.reason === 'mismatch')) {
        await deleteAuthSessionById(req.sessionId);
      }
      const message =
        blockedInfo.reason === 'mismatch'
          ? 'This session is bound to a different device and cannot be used from this device.'
          : blockedInfo.reason === 'missing_identifier'
            ? 'Device identifier is required for authenticated requests. Please refresh and sign in again.'
            : blockedInfo.reason === 'pending'
              ? 'This device is pending approval before it can access MTS Lab.'
              : blockedInfo.reason === 'unapproved'
                ? 'This device has not been approved to access MTS Lab. Please sign in to request approval.'
                : `This device (${blockedInfo.deviceName}) has been revoked or blocked from accessing MTS Lab by a security administrator.`;
      return res.status(403).json({
        error: blockedInfo.reason === 'pending' ? 'DevicePendingApproval' : 'DeviceBlocked',
        message,
      });
    }

    // 8. Throttled presence update (max once per 60s per user/device)
    maybeUpdatePresence(dbUser.id, verifiedSessionDeviceId || deviceIdentifier, req);

    // 9. Attach authoritative user to request
    req.user = {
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
      ...(typeof dbUser.tokenVersion === 'number' ? { tokenVersion: dbUser.tokenVersion } : {}),
    };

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
