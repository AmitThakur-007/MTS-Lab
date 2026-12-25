import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import { waitUntil } from '@vercel/functions';
import { supabaseAdmin, supabasePublic, config } from '../config/supabase';
import { authenticate, AuthRequest, invalidateAuthCache } from '../middleware/auth';
import { logAudit } from '../services/auditService';
import { sendEmail } from '../services/emailService';
import { broadcastServerChange } from '../services/realtimeSync';

import {
  checkSharedRateLimit,
  escapeHtml,
  extractTrustedClientIp,
  isSafeHttpOrUploadUrl,
  isValidUuid,
  sanitizePostgrestLikeTerm,
} from '../utils/securityHelpers';
import { hashOtpCode, legacyOtpHashIfTransitioning } from '../utils/otpHash';
import {
  canUseDevSessionFallback,
  checkDeviceAuthorization,
  clearDevSessionsForUser,
  deleteAuthSessionById,
  deleteAuthSessionByRefreshToken,
  deleteAuthSessionsByIds,
  deleteAuthSessionsByUserId,
  findAuthSessionById,
  findAuthSessionByRefreshHash,
  incrementUserTokenVersion,
  insertAuthSession,
  isRlsPolicyError,
  isUndefinedColumnError,
  listActiveAuthSessions,
  restoreUserPasswordAndTokenVersion,
  revokeSessionsForDevice,
  rotateAuthSessionToken,
  sealShortLivedSecret,
  syncSupabaseUserPassword,
  unsealShortLivedSecret,
} from '../services/sessionSecurity';
import {
  canUseDevLockoutFallback,
  devClearLoginLockoutForUser,
  devCompleteLoginFailure,
  devReleaseLoginReservation,
  devReserveLoginAttempt,
  devResetLoginLockout,
  formatSafeRpcError,
  warnDevLockoutFallbackOnce,
  type CompleteFailureResult,
  type ReserveAttemptResult,
} from '../services/loginLockoutFallback';
import { isServerlessRuntime } from '../utils/localSnapshot';

const router = Router();

function hashRefreshToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function getClientIp(req: Request): string {
  return extractTrustedClientIp(req);
}

async function checkRateLimitShared(
  bucket: string,
  key: string,
  maxRequests: number,
  windowMs: number
) {
  return checkSharedRateLimit({
    bucket,
    key,
    maxRequests,
    windowMs,
    policy: 'fail_closed',
  });
}

function getCookieBaseOptions(path = '/api', req?: Request) {
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').toLowerCase();
  const isHttps = Boolean(
    req &&
      (req.secure ||
        String(req.headers?.['x-forwarded-proto'] || '')
          .toLowerCase()
          .includes('https'))
  );
  const isAiStudioPreview = host.includes('.run.app') || host.includes('aistudio.google.com');
  return {
    httpOnly: true,
    sameSite: (isAiStudioPreview && isHttps ? 'none' : 'lax') as 'none' | 'lax',
    secure: isHttps || process.env.NODE_ENV === 'production' || process.env.VERCEL === '1',
    path,
  };
}

function setAuthCookies(res: Response, token: string, refreshToken: string) {
  const req = res.req as Request | undefined;
  res.cookie('token', token, { ...getCookieBaseOptions('/api', req), maxAge: 15 * 60 * 1000 });
  res.cookie('refreshToken', refreshToken, { ...getCookieBaseOptions('/api/auth', req), maxAge: 7 * 24 * 60 * 60 * 1000 });
}

function clearAuthCookies(res: Response) {
  const req = res.req as Request | undefined;
  res.clearCookie('token', getCookieBaseOptions('/api', req));
  res.clearCookie('token', getCookieBaseOptions('/', req));
  res.clearCookie('refreshToken', getCookieBaseOptions('/api/auth', req));
  res.clearCookie('refreshToken', getCookieBaseOptions('/', req));
}

interface PendingPasswordChange {
  userId: string;
  passwordHash: string;
  sealedNewPassword: string;
  expiresAt: number;
}
const pendingPasswordChanges = new Map<string, PendingPasswordChange>();

function prunePendingPasswordChanges() {
  const now = Date.now();
  for (const [k, v] of pendingPasswordChanges.entries()) {
    if (v.expiresAt < now) pendingPasswordChanges.delete(k);
  }
}

async function persistAuthSession(params: {
  sessionId: string;
  userId: string;
  refreshToken: string;
  deviceIdentifier?: string | null;
  deviceName?: string | null;
  deviceType?: string | null;
  browser?: string | null;
  os?: string | null;
  userAgent?: string | null;
  ipAddress?: string | null;
}) {
  const nowIso = new Date().toISOString();
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const baseRow: Record<string, any> = {
    id: params.sessionId,
    userId: params.userId,
    refreshToken: hashRefreshToken(params.refreshToken),
    deviceIdentifier: params.deviceIdentifier || null,
    deviceName:
      params.deviceName ||
      (params.browser ? `${params.browser} on ${params.os || 'Workstation'}` : 'Workstation Browser'),
    deviceType: params.deviceType || 'DESKTOP',
    browser: params.browser || null,
    os: params.os || null,
    userAgent: params.userAgent || null,
    ipAddress: params.ipAddress || null,
    lastActiveAt: nowIso,
    isRevoked: false,
    expiresAt,
    createdAt: nowIso,
  };

  await insertAuthSession(baseRow);

  await broadcastServerChange('session', 'CREATE', params.sessionId, { userId: params.userId });
}

// Helper to generate short-lived (15m) revocable access JWT bound to sid & tokenVersion, plus 7d refresh JWT
function generateTokens(user: any, sessionId: string) {
  const tv = typeof user.tokenVersion === 'number' && Number.isFinite(user.tokenVersion) ? user.tokenVersion : 1;
  const token = jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      branchId: user.branchId,
      sid: sessionId,
      tv,
      jti: uuidv4(),
    },
    config.jwtSecret,
    { expiresIn: '15m' }
  );

  const refreshToken = jwt.sign(
    { id: user.id, sid: sessionId, tv, jti: uuidv4() },
    config.refreshSecret,
    { expiresIn: '7d' }
  );

  return { token, refreshToken, sessionId };
}

function normalizeStaffRole(role?: string | null): string {
  const r = role ? String(role).toUpperCase().replace(/\s+/g, '_').trim() : '';
  if (r === 'SUPERADMIN') return 'SUPER_ADMIN';
  if (r === 'HEAD_TECHNICIAN' || r === 'LEADTECHNICIAN') return 'LEAD_TECHNICIAN';
  return r;
}

type PostAuthDeviceResult =
  | { status: 'approved' }
  | { status: 'blocked' | 'pending_admin' | 'pending_email_code' | 'error'; httpStatus: number; body: Record<string, any> };

/**
 * Registers or evaluates a device ONLY AFTER all authentication steps succeed.
 * - Existing APPROVED devices remain APPROVED and have metadata updated.
 * - REVOKED / BLOCKED devices remain blocked.
 * - New devices are created as PENDING (never APPROVED) + queued in AccessRequest.
 * - SUPER_ADMIN only receives a one-time EMAIL_CODE challenge (never staff).
 */
async function evaluateOrQueueAuthenticatedDevice(params: {
  user: any;
  deviceIdentifier: string;
  deviceName: string | null;
  deviceType: string;
  browser: string | null;
  os: string | null;
  ipAddress: string | null;
  userAgent: string | null;
}): Promise<PostAuthDeviceResult> {
  const { user, deviceIdentifier, deviceName, deviceType, browser, os, ipAddress, userAgent } = params;
  const nowIso = new Date().toISOString();

  const { data: devRecord, error: devLookupErr } = await supabaseAdmin
    .from('ApprovedDevice')
    .select('id, status, deviceName')
    .eq('userId', user.id)
    .eq('deviceIdentifier', deviceIdentifier)
    .maybeSingle();

  if (devLookupErr) {
    console.error('[DEVICE LOOKUP ERROR]', formatSafeRpcError(devLookupErr));
    return {
      status: 'error',
      httpStatus: 503,
      body: { error: 'ServiceUnavailable', message: 'Unable to verify device authorization right now.' },
    };
  }

  if (devRecord && (devRecord.status === 'REVOKED' || devRecord.status === 'BLOCKED')) {
    await logAudit({
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userRole: user.role,
      action: 'LOGIN_BLOCKED_DEVICE',
      resource: 'ApprovedDevice',
      resourceId: devRecord.id,
      status: 'DENIED',
      ipAddress,
      userAgent,
      deviceInfo: { deviceIdentifier, deviceName, deviceType, browser, os },
      details: { reason: 'Login attempt from revoked/blocked device' },
    });
    return {
      status: 'blocked',
      httpStatus: 403,
      body: {
        error: 'DeviceBlocked',
        message: 'This device has been blocked or revoked from accessing MTS Lab. Please contact a Super Administrator.',
      },
    };
  }

  if (devRecord && devRecord.status === 'APPROVED') {
    await supabaseAdmin
      .from('ApprovedDevice')
      .update({
        deviceName: deviceName || undefined,
        deviceType: deviceType || 'DESKTOP',
        browser: browser || undefined,
        os: os || undefined,
        ipAddress,
        userAgent,
        lastUsedAt: nowIso,
        updatedAt: nowIso,
      })
      .eq('id', devRecord.id);
    return { status: 'approved' };
  }

  // New or PENDING device: ensure row exists with status = 'PENDING'
  let pendingDeviceId: string | null = devRecord?.id || null;
  if (!pendingDeviceId) {
    pendingDeviceId = uuidv4();
    const { error: insertErr } = await supabaseAdmin.from('ApprovedDevice').insert([
      {
        id: pendingDeviceId,
        userId: user.id,
        deviceIdentifier,
        deviceName: deviceName || 'Workstation',
        deviceType: deviceType || 'DESKTOP',
        browser,
        os,
        ipAddress,
        userAgent,
        status: 'PENDING',
        lastUsedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ]);
    if (insertErr) {
      // Handle race where a parallel request inserted the same (userId, deviceIdentifier)
      const { data: raced } = await supabaseAdmin
        .from('ApprovedDevice')
        .select('id, status')
        .eq('userId', user.id)
        .eq('deviceIdentifier', deviceIdentifier)
        .maybeSingle();
      if (!raced) {
        if (!isServerlessRuntime() && canUseDevSessionFallback() && isRlsPolicyError(insertErr)) {
          const meta = formatSafeRpcError(insertErr);
          console.warn(
            `[DEV AUTH FALLBACK] ApprovedDevice insert blocked by RLS (${meta.code}); configure SUPABASE_SERVICE_ROLE_KEY on the server to enable device registration.`
          );
          return {
            status: 'error',
            httpStatus: 503,
            body: {
              error: 'ServiceUnavailable',
              message:
                "We couldn't complete your sign-in right now. Please try again later or contact your administrator.",
            },
          };
        }
        console.error('[DEVICE PENDING INSERT ERROR]', formatSafeRpcError(insertErr));
        return {
          status: 'error',
          httpStatus: 500,
          body: { error: 'DeviceRegistrationFailed', message: 'Failed to register device for approval.' },
        };
      }
      if (raced.status === 'REVOKED' || raced.status === 'BLOCKED') {
        return {
          status: 'blocked',
          httpStatus: 403,
          body: {
            error: 'DeviceBlocked',
            message: 'This device has been blocked or revoked from accessing MTS Lab. Please contact a Super Administrator.',
          },
        };
      }
      if (raced.status === 'APPROVED') {
        return { status: 'approved' };
      }
      pendingDeviceId = raced.id;
    }
  } else {
    await supabaseAdmin
      .from('ApprovedDevice')
      .update({
        deviceName: deviceName || undefined,
        deviceType: deviceType || 'DESKTOP',
        browser: browser || undefined,
        os: os || undefined,
        ipAddress,
        userAgent,
        lastUsedAt: nowIso,
        updatedAt: nowIso,
      })
      .eq('id', pendingDeviceId);
  }

  // Queue in AccessRequest if not already PENDING for this (user, device)
  try {
    const { data: existingReq } = await supabaseAdmin
      .from('AccessRequest')
      .select('id')
      .eq('userId', user.id)
      .eq('deviceIdentifier', deviceIdentifier)
      .eq('status', 'PENDING')
      .limit(1);

    if (!existingReq || existingReq.length === 0) {
      await supabaseAdmin.from('AccessRequest').insert([
        {
          id: uuidv4(),
          userId: user.id,
          fullName: user.name || user.email,
          email: user.email,
          googleId: user.googleId || `device-approval:${user.id}`,
          profilePhoto: user.profileImage || user.profilePhoto || null,
          deviceIdentifier,
          deviceName: deviceName || 'Workstation',
          deviceType: deviceType || 'DESKTOP',
          browser,
          os,
          ipAddress,
          userAgent,
          requestedRole: normalizeStaffRole(user.role) || 'RECEPTIONIST',
          status: 'PENDING',
          requestNumber: 1,
          totalRequests: 1,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ]);
    }
  } catch (reqErr) {
    console.warn('[DEVICE ACCESS REQUEST QUEUE WARN]', reqErr);
  }

  await logAudit({
    userId: user.id,
    userEmail: user.email,
    userName: user.name,
    userRole: user.role,
    action: 'DEVICE_PENDING_APPROVAL',
    resource: 'ApprovedDevice',
    resourceId: pendingDeviceId || undefined,
    status: 'PENDING',
    ipAddress,
    userAgent,
    deviceInfo: { deviceIdentifier, deviceName, deviceType, browser, os },
    details: { method: normalizeStaffRole(user.role) === 'SUPER_ADMIN' ? 'EMAIL_CODE' : 'ADMIN_QUEUE' },
  });

  // Only SUPER_ADMIN receives a one-time email verification code for device approval
  if (normalizeStaffRole(user.role) === 'SUPER_ADMIN') {
    const { data: issueRows, error: issueErr } = await supabaseAdmin.rpc('check_and_record_otp_issue', {
      p_user_id: user.id,
      p_purpose: 'DEVICE_APPROVAL',
      p_max_issues: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });
    if (issueErr) {
      console.error('[DEVICE APPROVAL OTP LIMIT ERROR]', formatSafeRpcError(issueErr));
      return {
        status: 'error',
        httpStatus: 503,
        body: { error: 'ServiceUnavailable', message: 'Verification service is temporarily unavailable. Please try again.' },
      };
    }
    const issueState = Array.isArray(issueRows) ? issueRows[0] : issueRows;
    if (!issueState?.allowed) {
      return {
        status: 'error',
        httpStatus: 429,
        body: {
          error: 'TooManyRequests',
          message: 'Too many device verification code requests. Please wait before trying again.',
        },
      };
    }

    await supabaseAdmin
      .from('OTPVerification')
      .update({ isUsed: true })
      .eq('userId', user.id)
      .eq('purpose', 'DEVICE_APPROVAL')
      .eq('isUsed', false);

    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = hashOtpCode(code, 'DEVICE_APPROVAL');
    const otpId = uuidv4();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    await supabaseAdmin.from('OTPVerification').insert([
      {
        id: otpId,
        userId: user.id,
        email: user.email,
        codeHash,
        purpose: 'DEVICE_APPROVAL',
        expiresAt,
        isUsed: false,
        attempts: 0,
        createdAt: nowIso,
      },
    ]);

    const sent = await sendEmail({
      to: user.email,
      subject: 'MTS Lab — Super Admin New Device Approval Code',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
          <h2 style="color: #0f172a;">Approve New Device Sign-In</h2>
          <p>Hello <strong>${escapeHtml(user.name)}</strong>,</p>
          <p>A sign-in attempt was made from a new device: <strong>${escapeHtml(deviceName || 'Workstation')}</strong> (${escapeHtml(browser || 'Browser')} on ${escapeHtml(os || 'OS')}, IP: ${escapeHtml(ipAddress || 'unknown')}).</p>
          <p>Enter this one-time code to approve this device and complete sign-in:</p>
          <div style="background-color: #f3f4f6; padding: 15px; text-align: center; border-radius: 6px; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #1e293b;">
            ${code}
          </div>
          <p style="color: #64748b; font-size: 13px; margin-top: 20px;">This code expires in 10 minutes. If you did not attempt this sign-in, change your password immediately and do not share this code.</p>
        </div>
      `,
    });

    if (!sent) {
      await supabaseAdmin.from('OTPVerification').update({ isUsed: true }).eq('id', otpId);
      await logAudit({
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        userRole: user.role,
        action: 'DEVICE_APPROVAL_EMAIL_FAILED',
        resource: 'ApprovedDevice',
        resourceId: pendingDeviceId || undefined,
        status: 'FAILED',
        ipAddress,
        userAgent,
        details: { deviceIdentifier },
      });
      return {
        status: 'error',
        httpStatus: 502,
        body: {
          error: 'EmailDeliveryFailed',
          message: 'Unable to send the device approval verification code right now. Please try again later or approve this device via your security console.',
        },
      };
    }

    return {
      status: 'pending_email_code',
      httpStatus: 200,
      body: {
        success: true,
        requiresDeviceApproval: true,
        deviceApprovalMethod: 'EMAIL_CODE',
        deviceApprovalTicket: otpId,
        emailMasked: maskEmailAddress(user.email),
        message: 'A one-time device approval code has been sent to your registered email address.',
      },
    };
  }

  return {
    status: 'pending_admin',
    httpStatus: 200,
    body: {
      success: true,
      requiresDeviceApproval: true,
      deviceApprovalMethod: 'ADMIN_QUEUE',
      message: 'This device is pending administrator approval. A request has been added to the approval queue.',
    },
  };
}

// 1. POST /api/auth/login
router.post('/login', async (req: Request, res: Response) => {
  try {
    const clientIp = getClientIp(req);
    const ipLimit = await checkRateLimitShared('login-ip', clientIp, 30, 15 * 60 * 1000);
    if (ipLimit.storeUnavailable) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds || 30));
      return res.status(503).json({
        error: 'ServiceUnavailable',
        message: "We couldn't complete your sign-in right now. Please try again later or contact your administrator.",
      });
    }
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      return res.status(429).json({
        error: 'Too many login attempts. Please wait a few minutes and try again.',
      });
    }

    const { email: emailField, identity, password } = req.body;
    const emailOrUsername = emailField || identity;

    if (!emailOrUsername || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const normalizedIdentifier = String(emailOrUsername).toLowerCase().trim();
    const safeIdentifier = sanitizePostgrestLikeTerm(normalizedIdentifier, 160);
    if (!safeIdentifier) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Extract device details safely without trusting client-spoofed IP headers
    const dev = (req.body && typeof req.body.device === 'object' && req.body.device) ? req.body.device : {};
    const rawDevId = req.body.deviceIdentifier || dev.deviceIdentifier || (req.headers['x-device-identifier'] as string) || null;
    const deviceIdentifier = rawDevId ? String(rawDevId).trim().slice(0, 128) : null;
    if (!deviceIdentifier) {
      return res.status(400).json({
        error: 'DeviceIdentifierRequired',
        message: 'A valid device identifier is required to sign in. Please refresh the page and try again.',
      });
    }
    const deviceName = req.body.deviceName || dev.deviceName ? String(req.body.deviceName || dev.deviceName).slice(0, 120) : null;
    const deviceType = req.body.deviceType || dev.deviceType ? String(req.body.deviceType || dev.deviceType).slice(0, 40) : 'DESKTOP';
    const browser = req.body.browser || dev.browser ? String(req.body.browser || dev.browser).slice(0, 80) : null;
    const os = req.body.os || dev.os ? String(req.body.os || dev.os).slice(0, 80) : null;
    const ipAddress = clientIp;

    // Query authoritative User record from public.User by sanitized email or username
    let query = supabaseAdmin
      .from('User')
      .select('*')
      .or(`email.ilike.${safeIdentifier},username.ilike.${safeIdentifier}`)
      .is('deletedAt', null)
      .limit(1);

    let { data: users, error: userErr } = await query;

    if ((!users || users.length === 0) && normalizedIdentifier.includes('@')) {
      const { data: directUsers } = await supabaseAdmin
        .from('User')
        .select('*')
        .eq('email', normalizedIdentifier)
        .is('deletedAt', null)
        .limit(1);
      if (directUsers && directUsers.length > 0) {
        users = directUsers;
        userErr = null;
      }
    }

    if (userErr || !users || users.length === 0) {
      await logAudit({
        userEmail: normalizedIdentifier,
        action: 'FAILED_LOGIN',
        resource: 'Auth',
        status: 'FAILED',
        ipAddress,
        userAgent: req.headers['user-agent'] || null,
        deviceInfo: { deviceIdentifier, deviceName, browser, os },
        details: { reason: 'User account not found', enteredIdentifier: normalizedIdentifier },
      });
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = users[0];

    // Atomically check active lockouts, reclaim expired leases, and reserve a
    // short-lived slot BEFORE running bcrypt so parallel bursts cannot bypass
    // the 10-per-IP or 50-account-wide limits.
    const reservationId = uuidv4();
    const lockoutParams = {
      userId: user.id,
      ipAddress: ipAddress || 'unknown',
      reservationId,
      maxAttempts: 10,
      lockoutMinutes: 15,
      accountMaxAttempts: 50,
      accountLockoutMinutes: 5,
      accountWindowMinutes: 15,
      leaseSeconds: 30,
    };
    let usedDevLockoutFallback = false;
    let reserveState: ReserveAttemptResult | Record<string, any> | null = null;

    const { data: reserveRows, error: reserveErr } = await supabaseAdmin.rpc('reserve_login_attempt', {
      p_user_id: lockoutParams.userId,
      p_ip_address: lockoutParams.ipAddress,
      p_reservation_id: lockoutParams.reservationId,
      p_max_attempts: lockoutParams.maxAttempts,
      p_lockout_minutes: lockoutParams.lockoutMinutes,
      p_account_max_attempts: lockoutParams.accountMaxAttempts,
      p_account_lockout_minutes: lockoutParams.accountLockoutMinutes,
      p_account_window_minutes: lockoutParams.accountWindowMinutes,
      p_lease_seconds: lockoutParams.leaseSeconds,
    });

    if (reserveErr) {
      if (canUseDevLockoutFallback(reserveErr)) {
        warnDevLockoutFallbackOnce(reserveErr);
        usedDevLockoutFallback = true;
        reserveState = devReserveLoginAttempt(lockoutParams);
      } else {
        console.error('[LOGIN LOCKOUT CHECK ERROR]', formatSafeRpcError(reserveErr));
        return res.status(503).json({
          error: 'ServiceUnavailable',
          message: 'Authentication service is temporarily unavailable. Please try again shortly.',
        });
      }
    } else {
      reserveState = Array.isArray(reserveRows) ? reserveRows[0] : reserveRows;
    }
    if (!reserveState?.allowed) {
      const lockScope = reserveState?.lock_scope === 'account_wide' ? 'account_wide' : 'ip_and_account';
      const retrySeconds = Math.max(
        1,
        Number(reserveState?.retry_after_seconds) || (lockScope === 'account_wide' ? 300 : 900)
      );
      res.setHeader('Retry-After', String(retrySeconds));
      await logAudit({
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        userRole: user.role,
        action: 'LOGIN_LOCKED_OUT',
        resource: 'User',
        resourceId: user.id,
        status: 'DENIED',
        ipAddress,
        userAgent: req.headers['user-agent'] || null,
        deviceInfo: { deviceIdentifier, deviceName, browser, os },
        details: {
          lockoutUntil: reserveState?.lockout_until || null,
          scopedBy: lockScope,
          reason: reserveState?.reason || 'LOCKED',
          accountFailedAttempts: reserveState?.account_failed_attempts ?? 0,
        },
      });
      return res.status(429).json({
        error: 'AccountLocked',
        message:
          lockScope === 'account_wide'
            ? 'Too many failed login attempts across multiple networks. Sign-in is temporarily paused for a few minutes.'
            : 'Too many failed login attempts. Your account is temporarily locked from this network. Please try again later.',
      });
    }

    let reservationHeld = true;
    const releaseReservationSafely = async () => {
      if (!reservationHeld) return;
      reservationHeld = false;
      if (usedDevLockoutFallback) {
        devReleaseLoginReservation(user.id, reservationId);
        return;
      }
      try {
        const { error: relErr } = await supabaseAdmin.rpc('release_login_reservation', {
          p_user_id: user.id,
          p_reservation_id: reservationId,
        });
        if (relErr) {
          console.error('[LOGIN RESERVATION RELEASE ERROR]', formatSafeRpcError(relErr));
        }
      } catch (relEx) {
        console.error('[LOGIN RESERVATION RELEASE ERROR]', formatSafeRpcError(relEx));
      }
    };

    try {
      // Check account status
      if (
        user.accountStatus === 'REJECTED' ||
        user.accountStatus === 'DISABLED' ||
        user.accountStatus === 'SUSPENDED' ||
        user.isActive === false
      ) {
        await logAudit({
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          userRole: user.role,
          action: 'LOGIN_DISABLED_ACCOUNT',
          resource: 'User',
          resourceId: user.id,
          status: 'DENIED',
          ipAddress,
          userAgent: req.headers['user-agent'] || null,
          deviceInfo: { deviceIdentifier, deviceName, browser, os },
          details: { accountStatus: user.accountStatus, isActive: user.isActive, reason: 'Account disabled or pending approval' },
        });
        return res.status(403).json({
          error: 'Forbidden',
          message: 'Your account is currently disabled or pending approval. Contact the administrator.',
        });
      }

      // Check if device is explicitly blocked / revoked
      if (deviceIdentifier) {
        const { data: existingDevice } = await supabaseAdmin
          .from('ApprovedDevice')
          .select('*')
          .eq('userId', user.id)
          .eq('deviceIdentifier', deviceIdentifier)
          .maybeSingle();

        if (existingDevice && (existingDevice.status === 'REVOKED' || existingDevice.status === 'BLOCKED')) {
          await logAudit({
            userId: user.id,
            userEmail: user.email,
            userName: user.name,
            userRole: user.role,
            action: 'LOGIN_BLOCKED_DEVICE',
            resource: 'ApprovedDevice',
            resourceId: existingDevice.id,
            status: 'FAILED',
            ipAddress,
            userAgent: req.headers['user-agent'] || null,
            deviceInfo: { deviceIdentifier, deviceName, browser, os },
            details: { reason: 'Login attempt from revoked/blocked device' },
          });

          return res.status(403).json({
            error: 'DeviceBlocked',
            message: 'This device has been blocked or revoked from accessing MTS Lab. Please contact a Super Administrator.',
          });
        }
      }

      // Authenticate password authoritatively — never allow an outdated credential store to accept an old password
      let passwordMatches = false;

      if (user.password) {
        passwordMatches = await bcrypt.compare(password, user.password);
      } else if (user.supabaseUid) {
        try {
          const { data: authData, error: authError } = await supabasePublic.auth.signInWithPassword({
            email: user.email,
            password: password,
          });

          if (!authError && authData?.user) {
            passwordMatches = true;
          }
        } catch (authCheckErr) {
          console.warn('[SUPABASE LOGIN VERIFY WARN]', authCheckErr);
        }
      }

      if (!passwordMatches) {
        let failState: CompleteFailureResult | Record<string, any> | null = null;
        if (usedDevLockoutFallback) {
          failState = devCompleteLoginFailure(lockoutParams);
        } else {
          const { data: failRows, error: failErr } = await supabaseAdmin.rpc('complete_login_failure', {
            p_user_id: lockoutParams.userId,
            p_ip_address: lockoutParams.ipAddress,
            p_reservation_id: lockoutParams.reservationId,
            p_max_attempts: lockoutParams.maxAttempts,
            p_lockout_minutes: lockoutParams.lockoutMinutes,
            p_account_max_attempts: lockoutParams.accountMaxAttempts,
            p_account_lockout_minutes: lockoutParams.accountLockoutMinutes,
            p_account_window_minutes: lockoutParams.accountWindowMinutes,
          });

          if (failErr) {
            console.error('[LOGIN LOCKOUT RECORD ERROR]', formatSafeRpcError(failErr));
            return res.status(503).json({
              error: 'ServiceUnavailable',
              message: 'Authentication service is temporarily unavailable. Please try again shortly.',
            });
          }
          failState = Array.isArray(failRows) ? failRows[0] : failRows;
        }

        reservationHeld = false;
        const attempts = Number(failState?.failed_attempts) || 1;
        const accountAttempts = Number(failState?.account_failed_attempts) || 1;
        const shouldLock = Boolean(failState?.is_locked);
        const lockScope = failState?.lock_scope === 'account_wide' ? 'account_wide' : 'ip_and_account';
        const retrySeconds = Math.max(
          1,
          Number(failState?.retry_after_seconds) || (lockScope === 'account_wide' ? 300 : 900)
        );

        await logAudit({
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          userRole: user.role,
          action: 'FAILED_LOGIN',
          resource: 'User',
          resourceId: user.id,
          status: 'FAILED',
          ipAddress,
          userAgent: req.headers['user-agent'] || null,
          deviceInfo: { deviceIdentifier, deviceName, browser, os },
          details: {
            attemptNumber: attempts,
            accountFailedAttempts: accountAttempts,
            locked: shouldLock,
            scopedBy: shouldLock ? lockScope : 'ip_and_account',
          },
        });

        if (shouldLock) {
          res.setHeader('Retry-After', String(retrySeconds));
          return res.status(429).json({
            error: 'AccountLocked',
            message:
              lockScope === 'account_wide'
                ? 'Too many failed login attempts across multiple networks. Sign-in is temporarily paused for 5 minutes.'
                : 'Too many failed login attempts. Access from this network has been temporarily locked for 15 minutes.',
          });
        }
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
    } finally {
      await releaseReservationSafely();
    }

    // Reset per-(IP + account) failed attempts & clear legacy User lockout fields
    const nowIso = new Date().toISOString();
    if (usedDevLockoutFallback) {
      devResetLoginLockout(lockoutParams.userId, lockoutParams.ipAddress);
    } else {
      const { error: resetLockoutErr } = await supabaseAdmin.rpc('reset_login_lockout', {
        p_user_id: lockoutParams.userId,
        p_ip_address: lockoutParams.ipAddress,
      });
      if (resetLockoutErr) {
        if (canUseDevLockoutFallback(resetLockoutErr)) {
          warnDevLockoutFallbackOnce(resetLockoutErr);
          devResetLoginLockout(lockoutParams.userId, lockoutParams.ipAddress);
        } else {
          console.error('[LOGIN LOCKOUT RESET ERROR]', formatSafeRpcError(resetLockoutErr));
        }
      }
    }

    await supabaseAdmin
      .from('User')
      .update({
        failedLoginAttempts: 0,
        lockoutUntil: null,
        lastLoginAt: nowIso,
        lastActiveAt: nowIso,
      })
      .eq('id', user.id);

    // Device is NOT registered or approved here (prevents approval before 2FA finishes).
    // Check if 2FA is required first.
    const is2FA = user.twoFactorEnabled === true || user.twoFactorEnabled === 'true' || user.twoFactorEnabled === 1;

    if (is2FA) {
      const { data: issueRows, error: issueErr } = await supabaseAdmin.rpc('check_and_record_otp_issue', {
        p_user_id: user.id,
        p_purpose: 'LOGIN_2FA',
        p_max_issues: 5,
        p_max_user_attempts: 10,
        p_window_minutes: 15,
      });

      if (issueErr) {
        console.error('[2FA ISSUE LIMIT ERROR]', issueErr);
        return res.status(503).json({
          error: 'ServiceUnavailable',
          message: 'Verification service is temporarily unavailable. Please try again shortly.',
        });
      }

      const issueState = Array.isArray(issueRows) ? issueRows[0] : issueRows;
      if (!issueState?.allowed) {
        const retrySeconds = Math.max(1, Number(issueState?.retry_after_seconds) || 60);
        res.setHeader('Retry-After', String(retrySeconds));
        return res.status(429).json({
          error: 'TooManyRequests',
          message: 'Too many verification code requests or failed attempts. Please wait before trying again.',
        });
      }

      const code = crypto.randomInt(100000, 1000000).toString();
      const codeHash = hashOtpCode(code, 'LOGIN_2FA');
      const mfaTicket = uuidv4();
      const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

      await supabaseAdmin.from('OTPVerification').insert([
        {
          id: mfaTicket,
          userId: user.id,
          email: user.email,
          codeHash,
          purpose: 'LOGIN_2FA',
          expiresAt,
          isUsed: false,
          attempts: 0,
          createdAt: new Date().toISOString(),
        },
      ]);

      // Send 2FA code email via Resend
      await sendEmail({
        to: user.email,
        subject: 'MTS Lab — Two-Factor Authentication (2FA) Code',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
            <h2 style="color: #2563eb;">MTS Lab Security Verification</h2>
            <p>Hello <strong>${escapeHtml(user.name)}</strong>,</p>
            <p>Your two-factor authentication verification code is:</p>
            <div style="background-color: #f3f4f6; padding: 15px; text-align: center; border-radius: 6px; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #1e293b;">
              ${code}
            </div>
            <p style="color: #64748b; font-size: 14px; margin-top: 20px;">This code will expire in 10 minutes. If you did not attempt to log in, please secure your account immediately.</p>
          </div>
        `,
      });

      await logAudit({
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        userRole: user.role,
        action: 'OTP_REQUESTED',
        resource: 'Auth',
        resourceId: mfaTicket,
        status: 'SUCCESS',
        ipAddress,
        userAgent: req.headers['user-agent'] || null,
        deviceInfo: { deviceIdentifier, deviceName, deviceType, browser, os },
        details: { email: user.email, purpose: 'LOGIN_2FA' },
      });

      return res.json({
        success: true,
        requires2FA: true,
        mfaTicket,
        email: user.email,
        twoFactorType: user.twoFactorType || 'EMAIL',
        message: 'A 2FA verification code has been sent to your email.',
      });
    }

    // Direct Login without 2FA: evaluate/queue device ONLY after password succeeded
    const deviceEval = await evaluateOrQueueAuthenticatedDevice({
      user,
      deviceIdentifier,
      deviceName,
      deviceType,
      browser,
      os,
      ipAddress,
      userAgent: (req.headers['user-agent'] as string) || null,
    });
    if (deviceEval.status !== 'approved') {
      return res.status(deviceEval.httpStatus).json(deviceEval.body);
    }

    // Record login activity only after auth + device approval both succeed
    try {
      await supabaseAdmin.from('LoginActivity').insert([
        {
          id: uuidv4(),
          userId: user.id,
          ipAddress,
          userAgent: req.headers['user-agent'] || null,
          deviceIdentifier,
          deviceName,
          deviceType,
          browser,
          os,
          status: 'SUCCESS',
          createdAt: nowIso,
        },
      ]);
    } catch (_) { }

    const sessionId = uuidv4();
    const { token, refreshToken } = generateTokens(user, sessionId);

    await persistAuthSession({
      sessionId,
      userId: user.id,
      refreshToken,
      deviceIdentifier,
      deviceName,
      deviceType,
      browser,
      os,
      userAgent: (req.headers['user-agent'] as string) || null,
      ipAddress,
    });

    await logAudit({
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userRole: user.role,
      action: 'LOGIN_SUCCESS',
      resource: 'User',
      resourceId: user.id,
      status: 'SUCCESS',
      ipAddress,
      userAgent: req.headers['user-agent'] || null,
      deviceInfo: { deviceIdentifier, deviceName, deviceType, browser, os },
      details: { email: user.email, role: user.role, method: 'PASSWORD' },
    });

    setAuthCookies(res, token, refreshToken);

    return res.json({
      success: true,
      token,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        username: user.username,
        role: user.role,
        branchId: user.branchId,
        phoneNumber: user.phoneNumber,
        department: user.department,
        address: user.address,
        profileImage: user.profileImage,
      },
    });
  } catch (err: any) {
    console.error('[LOGIN ERROR]', err);
    return res.status(500).json({ error: 'An unexpected error occurred during login.' });
  }
});

// 2. POST /api/auth/2fa/verify
router.post('/2fa/verify', async (req: Request, res: Response) => {
  try {
    const clientIp = getClientIp(req);
    const ipLimit = await checkRateLimitShared('2fa-verify', clientIp, 20, 15 * 60 * 1000);
    if (ipLimit.storeUnavailable) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds || 30));
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      return res.status(429).json({ error: 'Too many 2FA verification attempts. Please wait and try again.' });
    }

    const { mfaTicket, code } = req.body || {};

    if (!isValidUuid(mfaTicket)) {
      return res.status(400).json({ error: 'Valid MFA verification ticket is required.' });
    }

    if (!code || typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
      return res.status(400).json({ error: 'Valid 6-digit verification code is required.' });
    }

    const inputHash = hashOtpCode(code.trim(), 'LOGIN_2FA');
    const legacyHash = legacyOtpHashIfTransitioning(code.trim());

    const { data: verifyRows, error: verifyErr } = await supabaseAdmin.rpc('verify_and_consume_otp', {
      p_otp_id: mfaTicket.trim(),
      p_purpose: 'LOGIN_2FA',
      p_user_id: null,
      p_expected_hash: inputHash,
      p_legacy_hash: legacyHash,
      p_max_attempts: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });

    if (verifyErr) {
      console.error('[2FA VERIFY RPC ERROR]', verifyErr);
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }

    const vResult = Array.isArray(verifyRows) ? verifyRows[0] : verifyRows;
    const outcome = vResult?.outcome;

    if (!vResult || outcome === 'NOT_FOUND' || outcome === 'ALREADY_USED') {
      return res.status(400).json({ error: outcome === 'ALREADY_USED' ? 'This 2FA verification session has already been used.' : 'Invalid or expired 2FA verification session.' });
    }

    if (outcome === 'EXPIRED') {
      await logAudit({
        userId: vResult.user_id,
        userEmail: vResult.email,
        action: 'OTP_VERIFICATION_FAILED',
        resource: 'Auth',
        resourceId: vResult.otp_id,
        status: 'FAILED',
        ipAddress: clientIp,
        userAgent: req.headers['user-agent'] || null,
        details: { reason: 'Verification code expired', email: vResult.email },
      });
      return res.status(400).json({ error: 'Verification code has expired. Please request a new code.' });
    }

    if (outcome === 'USER_LIMIT_EXCEEDED' || outcome === 'MAX_ATTEMPTS') {
      if (vResult.retry_after_seconds) {
        res.setHeader('Retry-After', String(Math.max(1, Number(vResult.retry_after_seconds))));
      }
      await logAudit({
        userId: vResult.user_id,
        userEmail: vResult.email,
        action: 'OTP_VERIFICATION_FAILED',
        resource: 'Auth',
        resourceId: vResult.otp_id,
        status: 'FAILED',
        ipAddress: clientIp,
        userAgent: req.headers['user-agent'] || null,
        details: { attemptNumber: vResult.attempt_number, userFailedAttempts: vResult.user_failed_attempts, locked: true, reason: outcome, email: vResult.email },
      });
      return res.status(429).json({ error: 'Maximum 2FA attempts exceeded. Please log in again.' });
    }

    if (outcome !== 'OK') {
      await logAudit({
        userId: vResult.user_id,
        userEmail: vResult.email,
        action: 'OTP_VERIFICATION_FAILED',
        resource: 'Auth',
        resourceId: vResult.otp_id,
        status: 'FAILED',
        ipAddress: clientIp,
        userAgent: req.headers['user-agent'] || null,
        details: { attemptNumber: vResult.attempt_number, userFailedAttempts: vResult.user_failed_attempts, locked: false, reason: 'Incorrect verification code', email: vResult.email },
      });
      return res.status(400).json({ error: 'Incorrect verification code. Please try again.' });
    }

    const otp = { id: vResult.otp_id, userId: vResult.user_id, email: vResult.email };

    // Fetch authoritative user and verify active state
    const { data: users } = await supabaseAdmin
      .from('User')
      .select('*')
      .eq('id', otp.userId)
      .is('deletedAt', null)
      .limit(1);

    if (!users || users.length === 0) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    const user = users[0];
    if (
      user.isActive === false ||
      user.accountStatus === 'DISABLED' ||
      user.accountStatus === 'REJECTED' ||
      user.accountStatus === 'SUSPENDED'
    ) {
      return res.status(403).json({ error: 'Account is disabled or suspended.' });
    }

    const dev = (req.body && typeof req.body.device === 'object' && req.body.device) ? req.body.device : {};
    const rawDevId = req.body?.deviceIdentifier || dev.deviceIdentifier || (req.headers['x-device-identifier'] as string) || null;
    const normalizedDevId = rawDevId ? String(rawDevId).trim().slice(0, 128) : null;

    if (!normalizedDevId) {
      return res.status(400).json({
        error: 'DeviceIdentifierRequired',
        message: 'A valid device identifier is required to complete sign-in. Please refresh and try again.',
      });
    }

    const deviceName = req.body?.deviceName || dev.deviceName ? String(req.body?.deviceName || dev.deviceName).slice(0, 120) : null;
    const deviceType = req.body?.deviceType || dev.deviceType ? String(req.body?.deviceType || dev.deviceType).slice(0, 40) : 'DESKTOP';
    const browser = req.body?.browser || dev.browser ? String(req.body?.browser || dev.browser).slice(0, 80) : null;
    const os = req.body?.os || dev.os ? String(req.body?.os || dev.os).slice(0, 80) : null;

    // Register / check device ONLY AFTER password AND 2FA verification both succeed
    const deviceEval = await evaluateOrQueueAuthenticatedDevice({
      user,
      deviceIdentifier: normalizedDevId,
      deviceName,
      deviceType,
      browser,
      os,
      ipAddress: clientIp,
      userAgent: (req.headers['user-agent'] as string) || null,
    });
    if (deviceEval.status !== 'approved') {
      return res.status(deviceEval.httpStatus).json(deviceEval.body);
    }

    try {
      await supabaseAdmin.from('LoginActivity').insert([
        {
          id: uuidv4(),
          userId: user.id,
          ipAddress: clientIp,
          userAgent: req.headers['user-agent'] || null,
          deviceIdentifier: normalizedDevId,
          deviceName,
          deviceType,
          browser,
          os,
          status: 'SUCCESS',
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (_) { }

    const sessionId = uuidv4();
    const { token, refreshToken } = generateTokens(user, sessionId);

    await persistAuthSession({
      sessionId,
      userId: user.id,
      refreshToken,
      deviceIdentifier: normalizedDevId,
      deviceName,
      deviceType,
      browser,
      os,
      userAgent: (req.headers['user-agent'] as string) || null,
      ipAddress: clientIp,
    });

    await logAudit({
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userRole: user.role,
      action: 'OTP_VERIFICATION_SUCCESS',
      resource: 'Auth',
      resourceId: user.id,
      status: 'SUCCESS',
      ipAddress: clientIp,
      userAgent: req.headers['user-agent'] || null,
      details: { email: user.email, method: '2FA_OTP' },
    });

    setAuthCookies(res, token, refreshToken);

    return res.json({
      success: true,
      token,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        username: user.username,
        role: user.role,
        branchId: user.branchId,
        phoneNumber: user.phoneNumber,
        department: user.department,
        address: user.address,
        profileImage: user.profileImage,
      },
    });
  } catch (err: any) {
    console.error('[2FA VERIFY ERROR]', err);
    return res.status(500).json({ error: 'Failed to verify 2FA code.' });
  }
});

// 3. POST /api/auth/2fa/resend
router.post('/2fa/resend', async (req: Request, res: Response) => {
  try {
    const clientIp = getClientIp(req);
    const ipLimit = await checkRateLimitShared('2fa-resend', clientIp, 10, 15 * 60 * 1000);
    if (ipLimit.storeUnavailable) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds || 30));
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      return res.status(429).json({ error: 'Too many resend attempts. Please wait and try again.' });
    }

    const { mfaTicket } = req.body || {};

    if (!isValidUuid(mfaTicket)) {
      return res.status(400).json({ error: 'Valid MFA session ticket is required.' });
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = hashOtpCode(code, 'LOGIN_2FA');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const { data: resendRows, error: resendErr } = await supabaseAdmin.rpc('resend_otp_atomic', {
      p_otp_id: mfaTicket.trim(),
      p_purpose: 'LOGIN_2FA',
      p_new_code_hash: codeHash,
      p_expires_at: expiresAt,
      p_cooldown_seconds: 60,
      p_max_resends: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });

    if (resendErr) {
      console.error('[2FA RESEND RPC ERROR]', resendErr);
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }

    const rResult = Array.isArray(resendRows) ? resendRows[0] : resendRows;
    if (!rResult || rResult.outcome === 'NOT_FOUND') {
      return res.status(400).json({ error: 'Session not found. Please log in again.' });
    }

    if (rResult.outcome === 'SESSION_CLOSED') {
      return res.status(400).json({ error: '2FA session has expired or is locked. Please log in again.' });
    }

    if (rResult.outcome === 'COOLDOWN') {
      const waitSec = Math.max(1, Number(rResult.retry_after_seconds) || 60);
      res.setHeader('Retry-After', String(waitSec));
      return res.status(429).json({
        error: `Please wait ${waitSec} seconds before requesting a new verification code.`,
      });
    }

    if (rResult.outcome === 'RESEND_LIMIT' || rResult.outcome === 'USER_ATTEMPT_LIMIT') {
      const waitSec = Math.max(1, Number(rResult.retry_after_seconds) || 60);
      res.setHeader('Retry-After', String(waitSec));
      return res.status(429).json({
        error: 'Too many resend attempts or failed verifications. Please wait and log in again.',
      });
    }

    if (rResult.outcome !== 'OK') {
      return res.status(400).json({ error: '2FA session is no longer active. Please log in again.' });
    }

    const otp = { id: rResult.otp_id, userId: rResult.user_id, email: rResult.email };

    await sendEmail({
      to: otp.email,
      subject: 'MTS Lab — Resent 2FA Verification Code',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
          <h2 style="color: #2563eb;">MTS Lab Security Verification</h2>
          <p>Your new verification code is:</p>
          <div style="background-color: #f3f4f6; padding: 15px; text-align: center; border-radius: 6px; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #1e293b;">
            ${code}
          </div>
          <p style="color: #64748b; font-size: 14px; margin-top: 20px;">This code will expire in 10 minutes.</p>
        </div>
      `,
    });

    await logAudit({
      userId: otp.userId,
      userEmail: otp.email,
      action: 'OTP_RESENT',
      resource: 'Auth',
      resourceId: otp.id,
      status: 'SUCCESS',
      ipAddress: clientIp,
      userAgent: req.headers['user-agent'] || null,
      details: { email: otp.email, purpose: 'LOGIN_2FA' },
    });

    return res.json({ success: true, mfaTicket: otp.id, message: 'Verification code resent successfully.' });
  } catch (err: any) {
    console.error('[2FA RESEND ERROR]', err);
    return res.status(500).json({ error: 'Failed to resend verification code.' });
  }
});

// 3b. POST /api/auth/device-approval/verify — One-time email code approval (SUPER_ADMIN only)
router.post('/device-approval/verify', async (req: Request, res: Response) => {
  try {
    const clientIp = getClientIp(req);
    const ipLimit = await checkRateLimitShared('device-approval-verify', clientIp, 15, 15 * 60 * 1000);
    if (ipLimit.storeUnavailable) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds || 30));
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      return res.status(429).json({ error: 'Too many verification attempts. Please wait and try again.' });
    }

    const { deviceApprovalTicket, code } = req.body || {};
    const dev = (req.body && typeof req.body.device === 'object' && req.body.device) ? req.body.device : {};
    const rawDevId = req.body?.deviceIdentifier || dev.deviceIdentifier || (req.headers['x-device-identifier'] as string) || null;
    const normalizedDevId = rawDevId ? String(rawDevId).trim().slice(0, 128) : null;

    if (!isValidUuid(deviceApprovalTicket)) {
      return res.status(400).json({ error: 'Valid device approval ticket is required.' });
    }
    if (!normalizedDevId) {
      return res.status(400).json({
        error: 'DeviceIdentifierRequired',
        message: 'A valid device identifier is required to approve this device.',
      });
    }
    if (!code || typeof code !== 'string' || !/^\d{6}$/.test(code.trim())) {
      return res.status(400).json({ error: 'Valid 6-digit verification code is required.' });
    }

    const cleanCode = code.trim();
    const inputHash = hashOtpCode(cleanCode, 'DEVICE_APPROVAL');
    const legacyHash = legacyOtpHashIfTransitioning(cleanCode);

    const { data: verifyRows, error: verifyErr } = await supabaseAdmin.rpc('verify_and_consume_otp', {
      p_otp_id: deviceApprovalTicket.trim(),
      p_purpose: 'DEVICE_APPROVAL',
      p_user_id: null,
      p_expected_hash: inputHash,
      p_legacy_hash: legacyHash,
      p_max_attempts: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });

    if (verifyErr) {
      console.error('[DEVICE APPROVAL VERIFY RPC ERROR]', verifyErr);
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }

    const vResult = Array.isArray(verifyRows) ? verifyRows[0] : verifyRows;
    const outcome = vResult?.outcome;
    if (!vResult || outcome === 'NOT_FOUND' || outcome === 'ALREADY_USED') {
      return res.status(400).json({ error: 'Invalid or already used device approval session.' });
    }
    if (outcome === 'EXPIRED') {
      return res.status(400).json({ error: 'Device approval code has expired. Please sign in again.' });
    }
    if (outcome === 'MAX_ATTEMPTS' || outcome === 'USER_LIMIT_EXCEEDED') {
      if (vResult.retry_after_seconds) {
        res.setHeader('Retry-After', String(Math.max(1, Number(vResult.retry_after_seconds))));
      }
      return res.status(429).json({ error: 'Maximum verification attempts exceeded. Please sign in again.' });
    }
    if (outcome !== 'OK') {
      return res.status(400).json({ error: 'Incorrect device approval code. Please try again.' });
    }

    const { data: users } = await supabaseAdmin
      .from('User')
      .select('*')
      .eq('id', vResult.user_id)
      .is('deletedAt', null)
      .limit(1);

    if (!users || users.length === 0) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    const user = users[0];
    if (
      user.isActive === false ||
      user.accountStatus === 'DISABLED' ||
      user.accountStatus === 'REJECTED' ||
      user.accountStatus === 'SUSPENDED'
    ) {
      return res.status(403).json({ error: 'Account is disabled or suspended.' });
    }

    // Defense in depth: email-code self-approval is strictly for SUPER_ADMIN only
    if (normalizeStaffRole(user.role) !== 'SUPER_ADMIN') {
      return res.status(403).json({
        error: 'Forbidden',
        message: 'Staff devices must be approved by an administrator through the approval queue.',
      });
    }

    const { data: deviceRow, error: devErr } = await supabaseAdmin
      .from('ApprovedDevice')
      .select('*')
      .eq('userId', user.id)
      .eq('deviceIdentifier', normalizedDevId)
      .maybeSingle();

    if (devErr || !deviceRow) {
      return res.status(404).json({ error: 'Pending device record not found. Please sign in again.' });
    }

    if (deviceRow.status === 'REVOKED' || deviceRow.status === 'BLOCKED') {
      return res.status(403).json({
        error: 'DeviceBlocked',
        message: 'This device has been revoked or blocked and cannot be approved via email code.',
      });
    }

    const nowIso = new Date().toISOString();
    if (deviceRow.status === 'PENDING') {
      const { error: approveErr } = await supabaseAdmin
        .from('ApprovedDevice')
        .update({
          status: 'APPROVED',
          approvedBy: user.id,
          approvedAt: nowIso,
          lastUsedAt: nowIso,
          updatedAt: nowIso,
        })
        .eq('id', deviceRow.id)
        .eq('status', 'PENDING');

      if (approveErr) {
        console.error('[DEVICE APPROVAL UPDATE ERROR]', approveErr);
        return res.status(500).json({ error: 'Failed to approve device.' });
      }
    }

    await supabaseAdmin
      .from('AccessRequest')
      .update({
        status: 'APPROVED',
        approvedBy: user.id,
        approvedAt: nowIso,
        updatedAt: nowIso,
      })
      .eq('userId', user.id)
      .eq('deviceIdentifier', normalizedDevId)
      .eq('status', 'PENDING');

    const deviceName = req.body?.deviceName || dev.deviceName || deviceRow.deviceName || null;
    const deviceType = req.body?.deviceType || dev.deviceType || deviceRow.deviceType || 'DESKTOP';
    const browser = req.body?.browser || dev.browser || deviceRow.browser || null;
    const os = req.body?.os || dev.os || deviceRow.os || null;

    await logAudit({
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userRole: user.role,
      action: 'DEVICE_APPROVED_VIA_EMAIL_CODE',
      resource: 'ApprovedDevice',
      resourceId: deviceRow.id,
      status: 'SUCCESS',
      ipAddress: clientIp,
      userAgent: req.headers['user-agent'] || null,
      deviceInfo: { deviceIdentifier: normalizedDevId, deviceName, deviceType, browser, os },
    });

    const sessionId = uuidv4();
    const { token, refreshToken } = generateTokens(user, sessionId);

    await persistAuthSession({
      sessionId,
      userId: user.id,
      refreshToken,
      deviceIdentifier: normalizedDevId,
      deviceName,
      deviceType,
      browser,
      os,
      userAgent: (req.headers['user-agent'] as string) || null,
      ipAddress: clientIp,
    });

    setAuthCookies(res, token, refreshToken);

    return res.json({
      success: true,
      token,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        username: user.username,
        role: user.role,
        branchId: user.branchId,
        phoneNumber: user.phoneNumber,
        department: user.department,
        address: user.address,
        profileImage: user.profileImage,
      },
    });
  } catch (err: any) {
    console.error('[DEVICE APPROVAL VERIFY ERROR]', err);
    return res.status(500).json({ error: 'Failed to verify device approval code.' });
  }
});

// 3c. POST /api/auth/device-approval/resend — Resend device approval OTP (SUPER_ADMIN only)
router.post('/device-approval/resend', async (req: Request, res: Response) => {
  try {
    const clientIp = getClientIp(req);
    const ipLimit = await checkRateLimitShared('device-approval-resend', clientIp, 10, 15 * 60 * 1000);
    if (ipLimit.storeUnavailable) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds || 30));
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      return res.status(429).json({ error: 'Too many resend attempts. Please wait and try again.' });
    }

    const { deviceApprovalTicket } = req.body || {};
    if (!isValidUuid(deviceApprovalTicket)) {
      return res.status(400).json({ error: 'Valid device approval ticket is required.' });
    }

    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = hashOtpCode(code, 'DEVICE_APPROVAL');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

    const { data: resendRows, error: resendErr } = await supabaseAdmin.rpc('resend_otp_atomic', {
      p_otp_id: deviceApprovalTicket.trim(),
      p_purpose: 'DEVICE_APPROVAL',
      p_new_code_hash: codeHash,
      p_expires_at: expiresAt,
      p_cooldown_seconds: 60,
      p_max_resends: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });

    if (resendErr) {
      console.error('[DEVICE APPROVAL RESEND RPC ERROR]', resendErr);
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }

    const rResult = Array.isArray(resendRows) ? resendRows[0] : resendRows;
    if (!rResult || rResult.outcome === 'NOT_FOUND') {
      return res.status(400).json({ error: 'Device approval session not found. Please sign in again.' });
    }
    if (rResult.outcome === 'SESSION_CLOSED') {
      return res.status(400).json({ error: 'Device approval session has expired or is locked. Please sign in again.' });
    }
    if (rResult.outcome === 'COOLDOWN') {
      const waitSec = Math.max(1, Number(rResult.retry_after_seconds) || 60);
      res.setHeader('Retry-After', String(waitSec));
      return res.status(429).json({ error: `Please wait ${waitSec} seconds before requesting a new code.` });
    }
    if (rResult.outcome === 'RESEND_LIMIT' || rResult.outcome === 'USER_ATTEMPT_LIMIT') {
      const waitSec = Math.max(1, Number(rResult.retry_after_seconds) || 60);
      res.setHeader('Retry-After', String(waitSec));
      return res.status(429).json({ error: 'Too many resend attempts or failed verifications. Please wait and sign in again.' });
    }
    if (rResult.outcome !== 'OK') {
      return res.status(400).json({ error: 'Device approval session is no longer active.' });
    }

    await sendEmail({
      to: rResult.email,
      subject: 'MTS Lab — Resent Super Admin Device Approval Code',
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 8px;">
          <h2 style="color: #0f172a;">Approve New Device Sign-In</h2>
          <p>Your new one-time device approval code is:</p>
          <div style="background-color: #f3f4f6; padding: 15px; text-align: center; border-radius: 6px; font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #1e293b;">
            ${code}
          </div>
          <p style="color: #64748b; font-size: 13px; margin-top: 20px;">This code expires in 10 minutes.</p>
        </div>
      `,
    });

    return res.json({ success: true, deviceApprovalTicket: rResult.otp_id, message: 'Device approval code resent successfully.' });
  } catch (err: any) {
    console.error('[DEVICE APPROVAL RESEND ERROR]', err);
    return res.status(500).json({ error: 'Failed to resend device approval code.' });
  }
});

// 4. POST /api/auth/refresh
router.post('/refresh', async (req: Request, res: Response) => {
  try {
    const refreshToken =
      req.body?.refreshToken || req.headers['x-refresh-token'] || req.cookies?.refreshToken;

    if (!refreshToken || typeof refreshToken !== 'string') {
      return res.status(401).json({ error: 'Refresh token required.' });
    }

    let decoded: any;
    try {
      decoded = jwt.verify(refreshToken, config.refreshSecret);
    } catch {
      return res.status(401).json({ error: 'Invalid or expired refresh token.' });
    }

    if (!decoded?.id || !isValidUuid(decoded.id)) {
      return res.status(401).json({ error: 'Invalid refresh token payload.' });
    }

    const incomingHash = hashRefreshToken(refreshToken);

    // Require an active, non-expired, non-revoked database session bound to the hashed refresh token
    const sessRes = await findAuthSessionByRefreshHash(incomingHash, decoded.id);

    const existingSession: any = sessRes.data;
    if (
      sessRes.error ||
      !existingSession ||
      Boolean(existingSession.isRevoked) ||
      Boolean(existingSession.revokedAt)
    ) {
      return res.status(401).json({ error: 'Session revoked or expired. Please log in again.' });
    }

    if (decoded.sid && isValidUuid(decoded.sid) && decoded.sid !== existingSession.id) {
      return res.status(401).json({ error: 'Session mismatch. Please log in again.' });
    }

    if (existingSession.expiresAt && new Date(existingSession.expiresAt).getTime() <= Date.now()) {
      await deleteAuthSessionById(existingSession.id);
      return res.status(401).json({ error: 'Session expired. Please log in again.' });
    }

    const { data: users } = await supabaseAdmin
      .from('User')
      .select('*')
      .eq('id', decoded.id)
      .is('deletedAt', null)
      .limit(1);

    if (
      !users ||
      users.length === 0 ||
      users[0].isActive === false ||
      users[0].accountStatus === 'DISABLED' ||
      users[0].accountStatus === 'REJECTED' ||
      users[0].accountStatus === 'SUSPENDED'
    ) {
      await deleteAuthSessionsByUserId(decoded.id);
      return res.status(401).json({ error: 'User session expired or account disabled.' });
    }

    const user = users[0];
    if (typeof user.tokenVersion === 'number' && typeof decoded.tv === 'number' && decoded.tv !== user.tokenVersion) {
      await deleteAuthSessionById(existingSession.id);
      return res.status(401).json({ error: 'Session invalidated. Please log in again.' });
    }

    const rawRefreshDevId =
      (req.headers['x-device-identifier'] as string) ||
      (req.body?.deviceIdentifier as string) ||
      null;
    const clientRefreshDevId =
      typeof rawRefreshDevId === 'string' && rawRefreshDevId.trim().length > 0
        ? rawRefreshDevId.trim().slice(0, 128)
        : null;

    const refreshDevAuthz = await checkDeviceAuthorization({
      userId: user.id,
      sessionDeviceId: existingSession.deviceIdentifier,
      clientDeviceId: clientRefreshDevId,
      requireApproved: true,
    });
    if (!refreshDevAuthz.allowed) {
      const blockedInfo = refreshDevAuthz as {
        allowed: false;
        reason: 'blocked' | 'mismatch' | 'missing_identifier' | 'pending' | 'unapproved';
        deviceName: string;
        deviceId?: string;
      };
      if (blockedInfo.reason === 'blocked' || blockedInfo.reason === 'mismatch') {
        await deleteAuthSessionById(existingSession.id);
      }
      const message =
        blockedInfo.reason === 'mismatch'
          ? 'This session is bound to a different device and cannot be refreshed from this device.'
          : blockedInfo.reason === 'missing_identifier'
            ? 'Device identifier is required to refresh your session. Please sign in again.'
            : blockedInfo.reason === 'pending'
              ? 'This device is pending approval before it can access MTS Lab.'
              : blockedInfo.reason === 'unapproved'
                ? 'This device has not been approved to access MTS Lab.'
                : `This device (${blockedInfo.deviceName}) has been revoked or blocked from accessing MTS Lab.`;
      return res.status(403).json({
        error: blockedInfo.reason === 'pending' ? 'DevicePendingApproval' : 'DeviceBlocked',
        message,
      });
    }

    const { token: newToken, refreshToken: newRefreshToken } = generateTokens(user, existingSession.id);
    const newRefreshHash = hashRefreshToken(newRefreshToken);

    // Atomic optimistic-lock rotation prevents concurrent refresh token replay while preserving sid
    const rotated = await rotateAuthSessionToken({
      sessionId: existingSession.id,
      previousHash: incomingHash,
      newHash: newRefreshHash,
      nowIso: new Date().toISOString(),
      newExpiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      inDevStore: sessRes.inDevStore,
    });

    if (!rotated) {
      return res.status(401).json({ error: 'Refresh session already rotated or revoked.' });
    }

    setAuthCookies(res, newToken, newRefreshToken);

    return res.json({
      success: true,
      token: newToken,
      refreshToken: newRefreshToken,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        username: user.username,
        role: user.role,
        branchId: user.branchId,
        phoneNumber: user.phoneNumber,
        department: user.department,
        address: user.address,
        profileImage: user.profileImage,
      },
    });
  } catch (err: any) {
    console.error('[REFRESH ERROR]', err);
    return res.status(500).json({ error: 'Failed to refresh authentication session.' });
  }
});

// 5. POST /api/auth/logout — Revoke only the current session
router.post('/logout', async (req: Request, res: Response) => {
  try {
    const authHeader = req.headers.authorization;
    let token = '';
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.substring(7).trim();
    } else if (req.cookies && req.cookies.token) {
      token = req.cookies.token;
    }

    const refreshToken = req.body?.refreshToken || req.headers['x-refresh-token'] || req.cookies?.refreshToken;
    const deviceIdentifier = req.headers['x-device-identifier'] as string | undefined;
    let revokedSpecificSession = false;

    if (token) {
      try {
        const decoded = jwt.verify(token, config.jwtSecret) as any;
        if (decoded && decoded.id) {
          invalidateAuthCache(decoded.id);
          if (isValidUuid(decoded.sid)) {
            await deleteAuthSessionById(decoded.sid, decoded.id);
            revokedSpecificSession = true;
          }
          await logAudit({
            userId: decoded.id,
            userEmail: decoded.email,
            userRole: decoded.role,
            action: 'LOGOUT',
            resource: 'User',
            resourceId: decoded.id,
            status: 'SUCCESS',
            ipAddress: getClientIp(req),
            userAgent: (req.headers['user-agent'] as string) || null,
            details: { message: 'User logged out', sessionId: decoded.sid || null },
          });
        }
      } catch (err) {
        console.warn('[LOGOUT TOKEN VERIFY WARN]', (err as any)?.message || err);
      }
    }

    if (refreshToken && typeof refreshToken === 'string') {
      const hashed = hashRefreshToken(refreshToken);
      const removed = await deleteAuthSessionByRefreshToken(hashed, refreshToken);
      if (removed) revokedSpecificSession = true;
    }

    // Legacy fallback only when neither access sid nor refresh token identified a session
    if (!revokedSpecificSession && token && deviceIdentifier) {
      try {
        const decoded = jwt.decode(token) as any;
        if (decoded?.id && isValidUuid(decoded.id)) {
          await revokeSessionsForDevice(decoded.id, deviceIdentifier);
        }
      } catch (err) {
        console.warn('[LOGOUT DEVICE FALLBACK WARN]', err);
      }
    }
  } catch (err) {
    console.warn('[LOGOUT ERROR]', err);
  }
  clearAuthCookies(res);
  return res.json({ success: true, message: 'Logged out successfully.' });
});

// 6. GET /api/auth/me
router.get('/me', authenticate, async (req: AuthRequest, res: Response) => {
  return res.json({ user: req.user });
});

// 6b. PATCH /api/auth/profile — Self-service profile update (non-email identity & contact details)
router.patch('/profile', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { name, username, phoneNumber, department, address, profileImage } = req.body || {};
    const updatePayload: Record<string, any> = {
      updatedAt: new Date().toISOString(),
    };

    if (name !== undefined) {
      const trimmed = String(name).trim();
      if (trimmed.length < 2) {
        return res.status(400).json({ error: 'Name must be at least 2 characters long.' });
      }
      updatePayload.name = trimmed;
    }

    if (username !== undefined) {
      const normalizedUsername = username ? String(username).trim().toLowerCase() : null;
      if (normalizedUsername) {
        const { data: conflict } = await supabaseAdmin
          .from('User')
          .select('id')
          .ilike('username', normalizedUsername)
          .neq('id', req.user!.id)
          .is('deletedAt', null)
          .limit(1);
        if (conflict && conflict.length > 0) {
          return res.status(409).json({ error: 'That username is already in use by another staff member.' });
        }
      }
      updatePayload.username = normalizedUsername;
    }

    if (phoneNumber !== undefined) updatePayload.phoneNumber = phoneNumber ? String(phoneNumber).trim() : null;
    if (department !== undefined) updatePayload.department = department ? String(department).trim() : null;
    if (address !== undefined) updatePayload.address = address ? String(address).trim() : null;
    if (profileImage !== undefined) {
      if (profileImage && !isSafeHttpOrUploadUrl(profileImage)) {
        return res.status(400).json({ error: 'Invalid profile image URL.' });
      }
      updatePayload.profileImage = profileImage ? String(profileImage).trim() : null;
    }

    const { data: updated, error: updateErr } = await supabaseAdmin
      .from('User')
      .update(updatePayload)
      .eq('id', req.user!.id)
      .select('id, email, username, name, role, phoneNumber, department, address, profileImage, branchId, accountStatus, isActive, emailVerified, twoFactorEnabled')
      .single();

    if (updateErr || !updated) {
      return res.status(500).json({ error: 'Failed to update profile.' });
    }

    await logAudit({
      userId: req.user!.id,
      userEmail: updated.email,
      userName: updated.name,
      userRole: updated.role,
      action: 'PROFILE_UPDATED',
      resource: 'User',
      resourceId: req.user!.id,
      status: 'SUCCESS',
      details: { changedFields: Object.keys(updatePayload).filter((k) => k !== 'updatedAt') },
    });

    await broadcastServerChange('User', 'UPDATE', req.user!.id, updated);

    return res.json({
      ...updated,
      user: updated,
      success: true,
    });
  } catch (err: any) {
    console.error('[PROFILE UPDATE ERROR]', err);
    return res.status(500).json({ error: 'Failed to update profile details.' });
  }
});

// 6c. POST /api/auth/password-change/request — Verify current password & send OTP
router.post('/password-change/request', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const rateCheck = await checkRateLimitShared('pwd-change-req', req.user!.id, 5, 15 * 60 * 1000);
    if (rateCheck.storeUnavailable) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds || 30));
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    if (!rateCheck.allowed) {
      res.setHeader('Retry-After', String(rateCheck.retryAfterSeconds));
      return res.status(429).json({ error: 'Too many password change requests. Please try again later.' });
    }

    prunePendingPasswordChanges();
    const { currentPassword, newPassword } = req.body || {};

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ error: 'Current password and new password are required.' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
    }

    const { data: user, error: userErr } = await supabaseAdmin
      .from('User')
      .select('*')
      .eq('id', req.user!.id)
      .is('deletedAt', null)
      .single();

    if (userErr || !user) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    let passwordMatches = false;
    if (user.password) {
      passwordMatches = await bcrypt.compare(currentPassword, user.password);
    } else if (user.supabaseUid) {
      try {
        const { data: authData, error: authErr } = await supabasePublic.auth.signInWithPassword({
          email: user.email,
          password: currentPassword,
        });
        if (!authErr && authData?.user) passwordMatches = true;
      } catch (supaCheckErr) {
        console.warn('[PASSWORD CHANGE VERIFY WARN]', supaCheckErr);
      }
    }

    if (!passwordMatches) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const { data: pwdIssueRows, error: pwdIssueErr } = await supabaseAdmin.rpc('check_and_record_otp_issue', {
      p_user_id: user.id,
      p_purpose: 'PASSWORD_CHANGE',
      p_max_issues: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });

    if (pwdIssueErr) {
      console.error('[PASSWORD CHANGE OTP LIMIT ERROR]', pwdIssueErr);
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }

    const pwdIssueState = Array.isArray(pwdIssueRows) ? pwdIssueRows[0] : pwdIssueRows;
    if (!pwdIssueState?.allowed) {
      res.setHeader('Retry-After', String(Math.max(1, Number(pwdIssueState?.retry_after_seconds) || 60)));
      return res.status(429).json({ error: 'Too many password-change verification requests. Please wait before trying again.' });
    }

    await supabaseAdmin
      .from('OTPVerification')
      .update({ isUsed: true })
      .eq('userId', user.id)
      .eq('purpose', 'PASSWORD_CHANGE')
      .eq('isUsed', false);

    const otpId = uuidv4();
    const code = crypto.randomInt(100000, 1000000).toString();
    const codeHash = hashOtpCode(code, 'PASSWORD_CHANGE');
    const expiresAtMs = Date.now() + 10 * 60 * 1000;
    const newPasswordHash = await bcrypt.hash(newPassword, 10);
    const sealedNewPassword = sealShortLivedSecret(newPassword, config.jwtSecret);

    // Seal password change metadata in a signed ticket so confirmation works across serverless instances
    const pwdTicket = jwt.sign(
      {
        purpose: 'PASSWORD_CHANGE_TICKET',
        otpId,
        userId: user.id,
        passwordHash: newPasswordHash,
        sealedNewPassword,
      },
      config.jwtSecret,
      { expiresIn: '10m' }
    );

    pendingPasswordChanges.set(otpId, {
      userId: user.id,
      passwordHash: newPasswordHash,
      sealedNewPassword,
      expiresAt: expiresAtMs,
    });

    await supabaseAdmin.from('OTPVerification').insert([
      {
        id: otpId,
        userId: user.id,
        email: user.email,
        codeHash,
        purpose: 'PASSWORD_CHANGE',
        expiresAt: new Date(expiresAtMs).toISOString(),
        isUsed: false,
        attempts: 0,
        createdAt: new Date().toISOString(),
      },
    ]);

    const sent = await sendEmail({
      to: user.email,
      subject: 'MTS Lab — Confirm Password Change Verification Code',
      html: `
        <div style="font-family: sans-serif; max-width: 560px; margin: auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #0f172a; margin-top: 0;">Password Change Verification</h2>
          <p>Hello <strong>${escapeHtml(user.name)}</strong>,</p>
          <p>Use this 6-digit verification code to confirm changing your account password:</p>
          <div style="background: #f8fafc; padding: 16px; text-align: center; border-radius: 8px; font-size: 28px; font-weight: 800; letter-spacing: 6px; color: #0f172a;">
            ${code}
          </div>
          <p style="color: #64748b; font-size: 13px; margin-top: 16px;">This code expires in 10 minutes. If you did not initiate this request, keep your account safe and ignore this message.</p>
        </div>
      `,
    });

    if (!sent) {
      pendingPasswordChanges.delete(otpId);
      await supabaseAdmin.from('OTPVerification').update({ isUsed: true }).eq('id', otpId);
      return res.status(502).json({ error: 'Unable to send verification email at this moment.' });
    }

    return res.json({
      success: true,
      pwdTicket,
      emailMasked: maskEmailAddress(user.email),
    });
  } catch (err: any) {
    console.error('[PASSWORD CHANGE REQUEST ERROR]', err);
    return res.status(500).json({ error: 'Failed to initiate password change.' });
  }
});

// 6d. POST /api/auth/password-change/confirm — Confirm OTP & update password
router.post('/password-change/confirm', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    prunePendingPasswordChanges();
    const { pwdTicket, code } = req.body || {};

    if (!pwdTicket || typeof pwdTicket !== 'string' || !code) {
      return res.status(400).json({ error: 'Verification ticket and 6-digit code are required.' });
    }

    let otpId: string | null = null;
    let resolvedPasswordHash: string | null = null;
    let sealedNewPassword: string | null = null;

    if (isValidUuid(pwdTicket)) {
      const pending = pendingPasswordChanges.get(pwdTicket);
      if (pending && pending.userId === req.user!.id && pending.expiresAt >= Date.now()) {
        otpId = pwdTicket;
        resolvedPasswordHash = pending.passwordHash;
        sealedNewPassword = pending.sealedNewPassword || null;
      }
    } else {
      try {
        const decoded = jwt.verify(pwdTicket, config.jwtSecret) as any;
        if (
          decoded &&
          decoded.purpose === 'PASSWORD_CHANGE_TICKET' &&
          decoded.userId === req.user!.id &&
          isValidUuid(decoded.otpId) &&
          typeof decoded.passwordHash === 'string'
        ) {
          otpId = decoded.otpId;
          resolvedPasswordHash = decoded.passwordHash;
          sealedNewPassword = typeof decoded.sealedNewPassword === 'string' ? decoded.sealedNewPassword : null;
        }
      } catch {
        // invalid or expired ticket handled below
      }
    }

    if (!otpId || !resolvedPasswordHash) {
      return res.status(400).json({ error: 'Password change session expired. Please submit the form again.' });
    }

    const decryptedNewPassword = sealedNewPassword
      ? unsealShortLivedSecret(sealedNewPassword, config.jwtSecret)
      : null;

    const { data: targetUser, error: targetUserErr } = await supabaseAdmin
      .from('User')
      .select('id, email, name, role, supabaseUid, password')
      .eq('id', req.user!.id)
      .is('deletedAt', null)
      .maybeSingle();

    if (targetUserErr || !targetUser) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    if (targetUser.supabaseUid && !decryptedNewPassword) {
      return res.status(400).json({ error: 'Password change session invalid or expired. Please submit the form again.' });
    }

    const cleanCode = String(code).trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      return res.status(400).json({ error: 'Verification ticket and 6-digit code are required.' });
    }

    const inputHash = hashOtpCode(cleanCode, 'PASSWORD_CHANGE');
    const legacyHash = legacyOtpHashIfTransitioning(cleanCode);

    const { data: verifyRows, error: verifyErr } = await supabaseAdmin.rpc('verify_and_consume_otp', {
      p_otp_id: otpId,
      p_purpose: 'PASSWORD_CHANGE',
      p_user_id: req.user!.id,
      p_expected_hash: inputHash,
      p_legacy_hash: legacyHash,
      p_max_attempts: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });

    if (verifyErr) {
      console.error('[PASSWORD CHANGE VERIFY RPC ERROR]', verifyErr);
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }

    const vResult = Array.isArray(verifyRows) ? verifyRows[0] : verifyRows;
    const outcome = vResult?.outcome;

    if (!vResult || outcome === 'NOT_FOUND' || outcome === 'ALREADY_USED') {
      return res.status(400).json({ error: 'Invalid or already used verification session.' });
    }

    if (outcome === 'EXPIRED') {
      pendingPasswordChanges.delete(otpId);
      return res.status(400).json({ error: 'Verification code has expired.' });
    }

    if (outcome === 'MAX_ATTEMPTS' || outcome === 'USER_LIMIT_EXCEEDED') {
      pendingPasswordChanges.delete(otpId);
      if (vResult.retry_after_seconds) {
        res.setHeader('Retry-After', String(Math.max(1, Number(vResult.retry_after_seconds))));
      }
      return res.status(429).json({ error: 'Maximum verification attempts exceeded.' });
    }

    if (outcome !== 'OK') {
      return res.status(400).json({ error: 'Incorrect verification code. Please check your email.' });
    }

    const otp = { id: vResult.otp_id };

    const previousPasswordHash = targetUser.password;
    const { error: updateErr } = await supabaseAdmin
      .from('User')
      .update({
        password: resolvedPasswordHash,
        failedLoginAttempts: 0,
        lockoutUntil: null,
        updatedAt: new Date().toISOString(),
      })
      .eq('id', req.user!.id);

    if (updateErr) {
      await supabaseAdmin.from('OTPVerification').update({ isUsed: false }).eq('id', otp.id);
      return res.status(500).json({ error: 'Failed to update password.' });
    }

    // Synchronize Supabase Auth password when user has a linked supabaseUid; rollback local hash on failure
    if (targetUser.supabaseUid && decryptedNewPassword) {
      const syncResult = await syncSupabaseUserPassword(targetUser.supabaseUid, decryptedNewPassword);
      if (!syncResult.ok) {
        await restoreUserPasswordAndTokenVersion(targetUser.id, previousPasswordHash);
        await supabaseAdmin.from('OTPVerification').update({ isUsed: false }).eq('id', otp.id);
        await logAudit({
          userId: targetUser.id,
          userEmail: targetUser.email,
          userName: targetUser.name,
          userRole: targetUser.role,
          action: 'PASSWORD_SYNC_FAILED',
          resource: 'User',
          resourceId: targetUser.id,
          status: 'FAILED',
          ipAddress: getClientIp(req),
          userAgent: (req.headers['user-agent'] as string) || null,
          details: { method: 'SETTINGS_OTP_CONFIRM', reason: (syncResult as { error?: string }).error },
        });
        return res.status(502).json({
          error: 'Failed to synchronize password with authentication provider. Password change was rolled back.',
        });
      }
    }

    pendingPasswordChanges.delete(otpId);

    await incrementUserTokenVersion(targetUser.id);
    const { error: sessDelErr } = await deleteAuthSessionsByUserId(req.user!.id);
    if (sessDelErr) {
      console.error('[PASSWORD CHANGE SESSION REVOKE ERROR]', sessDelErr);
    }
    invalidateAuthCache(req.user!.id);
    clearAuthCookies(res);

    await logAudit({
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'PASSWORD_CHANGED',
      resource: 'User',
      resourceId: req.user!.id,
      status: 'SUCCESS',
      ipAddress: getClientIp(req),
      userAgent: (req.headers['user-agent'] as string) || null,
      details: { method: 'SETTINGS_OTP_CONFIRM' },
    });

    return res.json({ success: true, message: 'Password updated successfully.' });
  } catch (err: any) {
    console.error('[PASSWORD CHANGE CONFIRM ERROR]', err);
    return res.status(500).json({ error: 'Failed to confirm password change.' });
  }
});

// Helper to mask email address uniformly without disclosing user details
export function maskEmailAddress(email: string): string {
  if (!email || typeof email !== 'string') return '';
  const parts = email.trim().split('@');
  if (parts.length !== 2) return email;
  const [local, domain] = parts;
  if (local.length <= 2) {
    return `${local[0] || '*'}***@${domain}`;
  }
  return `${local[0]}***${local[local.length - 1]}@${domain}`;
}

export const UNIFORM_FORGOT_PASSWORD_MESSAGE =
  'A 6-digit recovery code has been sent to your email.';

export const EMAIL_NOT_REGISTERED_MESSAGE = 'This email is not registered.';

export const INVALID_STAFF_EMAIL_MESSAGE =
  'Invalid email address. Please enter the email registered with your staff account.';

// Authorized Staff Roles eligible for staff portal password recovery
export const AUTHORIZED_STAFF_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
  'RECEPTIONIST',
  'INVENTORY_MANAGER',
  'ACCOUNTANT',
];

// Single-use token cache for password resets to guarantee zero-replay security
const consumedResetTokens = new Set<string>();
function markResetTokenConsumed(tokenId: string) {
  if (consumedResetTokens.size > 10000) {
    consumedResetTokens.clear();
  }
  consumedResetTokens.add(tokenId);
}

/**
 * Schedules background work to complete reliably after the HTTP response is sent
 * using Vercel's official waitUntil helper from @vercel/functions.
 */
function runAfterResponse(promise: Promise<unknown>): void {
  const safePromise = promise.catch((err) => {
    console.error('[POST-RESPONSE TASK ERROR]', err);
  });
  waitUntil(safePromise);
}

// 7. POST /api/auth/forgot-password
router.post('/forgot-password', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  const minResponseMs = 150;
  const sendUniformResponse = async (normalizedEmail: string, ticketId: string) => {
    const elapsed = Date.now() - startedAt;
    const jitter = crypto.randomInt(0, 40);
    const remaining = minResponseMs + jitter - elapsed;
    if (remaining > 0) {
      await new Promise((resolve) => setTimeout(resolve, remaining));
    }
    return res.status(200).json({
      success: true,
      message: UNIFORM_FORGOT_PASSWORD_MESSAGE,
      resetTicket: ticketId,
      emailMasked: maskEmailAddress(normalizedEmail),
    });
  };

  try {
    const clientIp = getClientIp(req);
    const ipLimit = await checkRateLimitShared('forgot-password-ip', clientIp, 15, 15 * 60 * 1000);
    if (ipLimit.storeUnavailable) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds || 30));
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      return res.status(429).json({ error: 'Please wait a moment before requesting another recovery code.' });
    }

    const { email } = req.body;
    if (!email || typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ error: 'Please enter your email address.' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    // RFC 5322 compliant email regex
    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
    if (!emailRegex.test(normalizedEmail) || normalizedEmail.length > 254) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const syntheticTicketId = uuidv4();

    // 1. Query staff user strictly from public.User table using case-insensitive email match
    // Critical restriction: Customer, Repair contacts, and unrelated tables are never checked
    const { data: users, error: dbErr } = await supabaseAdmin
      .from('User')
      .select('id, email, name, role, accountStatus, isActive, deletedAt')
      .ilike('email', normalizedEmail)
      .is('deletedAt', null)
      .limit(1);

    if (dbErr) {
      console.error('[FORGOT PASSWORD DB ERROR]', dbErr);
      return res.status(503).json({
        success: false,
        error: 'Verification service is temporarily unavailable. Please try again.',
        message: 'Verification service is temporarily unavailable. Please try again.',
      });
    }

    const user = users && users.length > 0 ? users[0] : null;

    // 2. Unregistered / soft-deleted Email Handling:
    // Do not generate recovery code, do not send email, do not create OTP challenge.
    if (!user) {
      await logAudit({
        userEmail: normalizedEmail,
        action: 'PASSWORD_RESET_ATTEMPT_UNREGISTERED',
        resource: 'Auth',
        status: 'DENIED',
        ipAddress: clientIp,
        userAgent: req.headers['user-agent'] || null,
        details: {
          reason: 'Email not registered in staff management database',
          enteredEmail: normalizedEmail,
        },
      });

      return res.status(400).json({
        success: false,
        error: EMAIL_NOT_REGISTERED_MESSAGE,
        message: EMAIL_NOT_REGISTERED_MESSAGE,
      });
    }

    const userRole = user.role ? user.role.toUpperCase().replace(/\s+/g, '_').trim() : '';
    const normalizedRole = userRole === 'SUPERADMIN' ? 'SUPER_ADMIN' : (userRole === 'HEAD_TECHNICIAN' || userRole === 'LEADTECHNICIAN') ? 'LEAD_TECHNICIAN' : userRole;

    // 3. Role verification: Customers and non-staff roles never receive a recovery code
    if (normalizedRole === 'CUSTOMER' || !AUTHORIZED_STAFF_ROLES.includes(normalizedRole)) {
      await logAudit({
        userId: user.id,
        userEmail: user.email,
        action: 'PASSWORD_RESET_ATTEMPT_NON_STAFF',
        resource: 'Auth',
        status: 'DENIED',
        ipAddress: clientIp,
        userAgent: req.headers['user-agent'] || null,
        details: {
          reason: 'Non-staff account attempted staff password recovery',
          role: user.role,
        },
      });

      return res.status(400).json({
        success: false,
        error: EMAIL_NOT_REGISTERED_MESSAGE,
        message: EMAIL_NOT_REGISTERED_MESSAGE,
      });
    }

    // 4. Staff Account Status Eligibility Check
    // Exclude soft-deleted, deactivated, suspended, disabled, or pending accounts
    if (
      user.deletedAt ||
      user.isActive === false ||
      user.accountStatus === 'REJECTED' ||
      user.accountStatus === 'DISABLED' ||
      user.accountStatus === 'SUSPENDED' ||
      user.accountStatus === 'PENDING'
    ) {
      await logAudit({
        userId: user.id,
        userEmail: user.email,
        action: 'PASSWORD_RESET_ATTEMPT_INACTIVE_STAFF',
        resource: 'Auth',
        status: 'DENIED',
        ipAddress: clientIp,
        userAgent: req.headers['user-agent'] || null,
        details: {
          reason: 'Staff account inactive, disabled, or pending',
          accountStatus: user.accountStatus,
          isActive: user.isActive,
        },
      });

      return res.status(400).json({
        success: false,
        error: EMAIL_NOT_REGISTERED_MESSAGE,
        message: EMAIL_NOT_REGISTERED_MESSAGE,
      });
    }

    // Rate-limiting check: enforce a 30-second cooldown between consecutive OTP requests for the same staff user
    // Return uniform response so cooldown cannot be used to enumerate valid staff emails
    const { data: recentOtps } = await supabaseAdmin
      .from('OTPVerification')
      .select('createdAt')
      .eq('userId', user.id)
      .eq('purpose', 'PASSWORD_RESET')
      .order('createdAt', { ascending: false })
      .limit(1);

    if (recentOtps && recentOtps.length > 0) {
      const lastCreated = new Date(recentOtps[0].createdAt).getTime();
      const elapsedMs = Date.now() - lastCreated;
      if (elapsedMs < 30 * 1000) {
        await logAudit({
          userId: user.id,
          userEmail: user.email,
          action: 'OTP_REQUEST_COOLDOWN',
          resource: 'Auth',
          status: 'DENIED',
          ipAddress: clientIp,
          userAgent: req.headers['user-agent'] || null,
          details: { purpose: 'PASSWORD_RESET', elapsedMs },
        });
        return await sendUniformResponse(normalizedEmail, syntheticTicketId);
      }
    }

    // Enforce cross-code per-user issue/attempt cap (return uniform response to prevent enumeration)
    const { data: resetIssueRows, error: resetIssueErr } = await supabaseAdmin.rpc('check_and_record_otp_issue', {
      p_user_id: user.id,
      p_purpose: 'PASSWORD_RESET',
      p_max_issues: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });
    if (resetIssueErr) {
      console.error('[PASSWORD RESET OTP LIMIT ERROR]', resetIssueErr);
      return await sendUniformResponse(normalizedEmail, syntheticTicketId);
    }
    const resetIssueState = Array.isArray(resetIssueRows) ? resetIssueRows[0] : resetIssueRows;
    if (!resetIssueState?.allowed) {
      await logAudit({
        userId: user.id,
        userEmail: user.email,
        action: 'OTP_REQUEST_RATE_LIMITED',
        resource: 'Auth',
        status: 'DENIED',
        ipAddress: clientIp,
        userAgent: req.headers['user-agent'] || null,
        details: { purpose: 'PASSWORD_RESET', reason: resetIssueState?.reason },
      });
      return await sendUniformResponse(normalizedEmail, syntheticTicketId);
    }

    // Invalidate any previous unused password-reset OTPs for this staff user
    await supabaseAdmin
      .from('OTPVerification')
      .update({ isUsed: true })
      .eq('userId', user.id)
      .eq('purpose', 'PASSWORD_RESET')
      .eq('isUsed', false);

    // Generate cryptographically secure 6-digit recovery code
    const secureCode = crypto.randomInt(100000, 1000000).toString();
    const codeHash = hashOtpCode(secureCode, 'PASSWORD_RESET');
    const otpId = syntheticTicketId;
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString(); // 15-minute expiration

    // Insert hashed OTP challenge into OTPVerification table
    await supabaseAdmin.from('OTPVerification').insert([
      {
        id: otpId,
        userId: user.id,
        email: user.email, // Authoritative staff email retrieved strictly from database
        codeHash,
        purpose: 'PASSWORD_RESET',
        expiresAt,
        isUsed: false,
        attempts: 0,
        createdAt: new Date().toISOString(),
      },
    ]);

    // Dispatch recovery email AFTER scheduling it with Vercel waitUntil so the HTTP
    // response never waits on SMTP latency (eliminates email-delivery timing oracle).
    const requestIp = clientIp;
    const requestUserAgent = req.headers['user-agent'] || null;
    const emailDispatchTask = (async () => {
      const emailResult = await sendEmail({
        to: user.email,
        subject: 'MTS Lab — Staff Password Recovery Code',
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
            <div style="text-align: center; margin-bottom: 24px;">
              <h2 style="color: #0f172a; margin: 0 0 6px 0; font-size: 22px; font-weight: 800;">MTS Lab Staff Portal</h2>
              <p style="color: #64748b; margin: 0; font-size: 13px;">Security & Password Recovery Verification</p>
            </div>
            <p style="color: #334155; font-size: 14px; line-height: 1.6;">Hello <strong>${escapeHtml(user.name || 'MTS Team Member')}</strong>,</p>
            <p style="color: #334155; font-size: 14px; line-height: 1.6;">A request was received to reset your staff account password. Use the verification code below to proceed:</p>
            <div style="background-color: #f8fafc; border: 2px dashed #06b6d4; padding: 18px; text-align: center; border-radius: 10px; margin: 24px 0;">
              <span style="font-family: 'SF Mono', Consolas, Monaco, monospace; font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #0891b2;">${secureCode}</span>
            </div>
            <p style="color: #64748b; font-size: 13px; line-height: 1.5; margin: 0 0 8px 0;">
              This recovery code will expire in <strong>15 minutes</strong> and can only be used once. If you did not initiate this request, your account remains secure and no action is required.
            </p>
            <div style="border-top: 1px solid #e2e8f0; margin-top: 24px; padding-top: 16px; font-size: 11px; color: #94a3b8; text-align: center;">
              MTS Lab &bull; Mobile Technology Station &bull; Authorized Personnel Only &bull; Kathmandu, Nepal
            </div>
          </div>
        `,
        text: `MTS Lab Staff Password Recovery\n\nYour 6-digit verification code is: ${secureCode}\nThis code expires in 15 minutes.\n\nIf you did not request this, please disregard.`,
      });

      if (!emailResult) {
        // Invalidate the OTP challenge so failed delivery cannot be exploited
        await supabaseAdmin.from('OTPVerification').update({ isUsed: true }).eq('id', otpId);

        await logAudit({
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          userRole: user.role,
          action: 'OTP_DELIVERY_FAILED',
          resource: 'Auth',
          resourceId: otpId,
          status: 'FAILED',
          ipAddress: requestIp,
          userAgent: requestUserAgent,
          details: { email: user.email, purpose: 'PASSWORD_RESET', error: 'Email service provider failed to deliver code' },
        });
        return;
      }

      await logAudit({
        userId: user.id,
        userEmail: user.email,
        userName: user.name,
        userRole: user.role,
        action: 'OTP_REQUESTED',
        resource: 'Auth',
        resourceId: otpId,
        status: 'SUCCESS',
        ipAddress: requestIp,
        userAgent: requestUserAgent,
        details: { email: user.email, purpose: 'PASSWORD_RESET', emailDelivered: true },
      });
    })();

    runAfterResponse(emailDispatchTask);

    return await sendUniformResponse(normalizedEmail, otpId);
  } catch (err: any) {
    console.error('[FORGOT PASSWORD ERROR]', err);
    return res.status(500).json({ error: 'Failed to process forgot password request.' });
  }
});

// 8. POST /api/auth/verify-otp
router.post('/verify-otp', async (req: Request, res: Response) => {
  const startedAt = Date.now();
  const minVerifyMs = 150;
  const UNIFORM_VERIFY_ERROR = 'Invalid or expired recovery code.';
  const sendUniformVerifyError = async () => {
    const elapsed = Date.now() - startedAt;
    const jitter = crypto.randomInt(0, 40);
    const remaining = minVerifyMs + jitter - elapsed;
    if (remaining > 0) {
      await new Promise((resolve) => setTimeout(resolve, remaining));
    }
    return res.status(400).json({ error: UNIFORM_VERIFY_ERROR });
  };

  try {
    const clientIp = getClientIp(req);
    const ipLimit = await checkRateLimitShared('verify-otp-ip', clientIp, 20, 15 * 60 * 1000);
    if (ipLimit.storeUnavailable) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds || 30));
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      return res.status(429).json({ error: 'Too many verification attempts. Please try again shortly.' });
    }

    const { email, resetTicket, code } = req.body;

    if (!code || typeof code !== 'string') {
      return res.status(400).json({ error: 'Please enter your 6-digit recovery code.' });
    }

    const cleanCode = String(code).trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      return res.status(400).json({ error: 'Please enter a valid 6-digit recovery code.' });
    }

    const inputHash = hashOtpCode(cleanCode, 'PASSWORD_RESET');
    const legacyHash = legacyOtpHashIfTransitioning(cleanCode);

    // Resolve target OTP record ID first, then verify and consume atomically via PostgreSQL row lock
    let candidateOtpId: string | null = null;
    if (resetTicket) {
      if (!isValidUuid(resetTicket)) {
        return await sendUniformVerifyError();
      }
      candidateOtpId = resetTicket.trim();
    } else if (email) {
      const { data: lookupRows, error: lookupErr } = await supabaseAdmin
        .from('OTPVerification')
        .select('id')
        .eq('purpose', 'PASSWORD_RESET')
        .ilike('email', String(email).toLowerCase().trim())
        .order('createdAt', { ascending: false })
        .limit(1);
      if (lookupErr || !lookupRows || lookupRows.length === 0) {
        return await sendUniformVerifyError();
      }
      candidateOtpId = lookupRows[0].id;
    } else {
      return res.status(400).json({ error: 'Session identifier or email is required.' });
    }

    const { data: verifyRows, error: verifyErr } = await supabaseAdmin.rpc('verify_and_consume_otp', {
      p_otp_id: candidateOtpId,
      p_purpose: 'PASSWORD_RESET',
      p_user_id: null,
      p_expected_hash: inputHash,
      p_legacy_hash: legacyHash,
      p_max_attempts: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });

    if (verifyErr) {
      console.error('[VERIFY OTP RPC ERROR]', verifyErr);
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }

    const vResult = Array.isArray(verifyRows) ? verifyRows[0] : verifyRows;
    const outcome = vResult?.outcome;

    // Return identical status, body, headers, and minimum response time for fake and real
    // invalid/used/expired/locked tickets so /verify-otp cannot be used to enumerate staff emails.
    if (!vResult || outcome !== 'OK') {
      if (vResult && outcome && outcome !== 'NOT_FOUND') {
        await logAudit({
          userId: vResult.user_id,
          userEmail: vResult.email,
          action: 'OTP_VERIFICATION_FAILED',
          resource: 'Auth',
          resourceId: vResult.otp_id,
          status: 'FAILED',
          ipAddress: clientIp,
          userAgent: req.headers['user-agent'] || null,
          details: {
            attemptNumber: vResult.attempt_number,
            userFailedAttempts: vResult.user_failed_attempts,
            reason: outcome,
            email: vResult.email,
          },
        });
      }
      return await sendUniformVerifyError();
    }

    const otp = { id: vResult.otp_id, userId: vResult.user_id, email: vResult.email };
    const resetTokenId = uuidv4();

    const resetExpiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
    // Persist single-use reset token marker in PostgreSQL so replay is blocked across serverless instances
    await supabaseAdmin.from('OTPVerification').insert([
      {
        id: resetTokenId,
        userId: otp.userId,
        email: otp.email,
        codeHash: hashRefreshToken(resetTokenId),
        purpose: 'PASSWORD_RESET_TOKEN',
        expiresAt: resetExpiresAt,
        isUsed: false,
        attempts: 0,
        createdAt: new Date().toISOString(),
      },
    ]);

    // Issue single-use, cryptographically signed reset token valid for 15 minutes
    const resetToken = jwt.sign(
      {
        userId: otp.userId,
        otpId: otp.id,
        tokenId: resetTokenId,
        purpose: 'RESET_PASSWORD',
      },
      config.jwtSecret,
      { expiresIn: '15m' }
    );

    await logAudit({
      userId: otp.userId,
      userEmail: otp.email,
      action: 'OTP_VERIFICATION_SUCCESS',
      resource: 'Auth',
      resourceId: otp.id,
      status: 'SUCCESS',
      ipAddress: clientIp,
      userAgent: req.headers['user-agent'] || null,
      details: { email: otp.email, purpose: 'PASSWORD_RESET' },
    });

    return res.json({
      success: true,
      resetToken,
      message: 'Recovery code verified successfully. You may now set your new password.',
    });
  } catch (err: any) {
    console.error('[VERIFY OTP ERROR]', err);
    return res.status(500).json({ error: 'Failed to verify recovery code.' });
  }
});

// 9. POST /api/auth/reset-password
router.post('/reset-password', async (req: Request, res: Response) => {
  try {
    const clientIp = getClientIp(req);
    const ipLimit = await checkRateLimitShared('reset-password-ip', clientIp, 15, 15 * 60 * 1000);
    if (ipLimit.storeUnavailable) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds || 30));
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      return res.status(429).json({ error: 'Too many password reset attempts. Please try again later.' });
    }

    const { resetToken, newPassword } = req.body;
    if (!resetToken || !newPassword) {
      return res.status(400).json({ error: 'Reset token and new password are required.' });
    }

    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    if (!/[0-9!@#$%^&*(),.?":{}|<>]/.test(newPassword)) {
      return res.status(400).json({ error: 'Password must include at least one number or special symbol.' });
    }

    let decoded: any;
    try {
      decoded = jwt.verify(resetToken, config.jwtSecret);
    } catch {
      return res.status(400).json({ error: 'Invalid or expired password reset token.' });
    }

    if (decoded.purpose !== 'RESET_PASSWORD' || !isValidUuid(decoded.userId) || !isValidUuid(decoded.tokenId)) {
      return res.status(400).json({ error: 'Invalid password reset token purpose.' });
    }

    // Enforce single-use token across memory AND PostgreSQL before updating password
    if (consumedResetTokens.has(decoded.tokenId)) {
      return res.status(400).json({ error: 'This reset token has already been used. Please request a new recovery code.' });
    }

    const { data: consumedDbTokens, error: tokenConsumeErr } = await supabaseAdmin
      .from('OTPVerification')
      .update({ isUsed: true })
      .eq('id', decoded.tokenId)
      .eq('userId', decoded.userId)
      .eq('purpose', 'PASSWORD_RESET_TOKEN')
      .eq('isUsed', false)
      .select('id, expiresAt');

    if (tokenConsumeErr || !consumedDbTokens || consumedDbTokens.length === 0) {
      markResetTokenConsumed(decoded.tokenId);
      return res.status(400).json({ error: 'This reset token has already been used. Please request a new recovery code.' });
    }

    if (new Date(consumedDbTokens[0].expiresAt).getTime() < Date.now()) {
      markResetTokenConsumed(decoded.tokenId);
      return res.status(400).json({ error: 'Invalid or expired password reset token.' });
    }

    // Verify user exists and is active in public.User
    const { data: users, error: userErr } = await supabaseAdmin
      .from('User')
      .select('id, email, name, role, supabaseUid, password, isActive, accountStatus')
      .eq('id', decoded.userId)
      .is('deletedAt', null)
      .limit(1);

    if (userErr || !users || users.length === 0) {
      return res.status(404).json({ error: 'User account not found or deactivated.' });
    }

    const user = users[0];
    const previousPasswordHash = user.password;
    const passwordHash = await bcrypt.hash(newPassword, 10);
    const nowIso = new Date().toISOString();

    // Update staff user password in PostgreSQL
    const { error: updateErr } = await supabaseAdmin
      .from('User')
      .update({
        password: passwordHash,
        failedLoginAttempts: 0,
        lockoutUntil: null,
        updatedAt: nowIso,
      })
      .eq('id', user.id);

    if (updateErr) {
      console.error('[RESET PASSWORD DB UPDATE ERROR]', updateErr);
      await supabaseAdmin.from('OTPVerification').update({ isUsed: false }).eq('id', decoded.tokenId);
      return res.status(500).json({ error: 'Failed to update user password.' });
    }

    // Sync new password to Supabase Auth if user has a linked auth record; rollback local hash on failure
    if (user.supabaseUid) {
      const syncResult = await syncSupabaseUserPassword(user.supabaseUid, newPassword);
      if (!syncResult.ok) {
        await restoreUserPasswordAndTokenVersion(user.id, previousPasswordHash);
        await supabaseAdmin.from('OTPVerification').update({ isUsed: false }).eq('id', decoded.tokenId);
        await logAudit({
          userId: user.id,
          userEmail: user.email,
          userName: user.name,
          userRole: user.role,
          action: 'PASSWORD_SYNC_FAILED',
          resource: 'User',
          resourceId: user.id,
          status: 'FAILED',
          ipAddress: clientIp,
          userAgent: req.headers['user-agent'] || null,
          details: { email: user.email, method: 'RECOVERY_CODE_RESET', reason: (syncResult as { error?: string }).error },
        });
        return res.status(502).json({
          error: 'Failed to synchronize password with authentication provider. Password reset was rolled back.',
        });
      }
    }

    await incrementUserTokenVersion(user.id);

    // Clear both per-(IP + account) and account-wide lockout records after verified password reset
    devClearLoginLockoutForUser(user.id);
    const { error: clearLockoutErr } = await supabaseAdmin.rpc('clear_login_lockout_for_user', {
      p_user_id: user.id,
    });
    if (clearLockoutErr && !canUseDevLockoutFallback(clearLockoutErr)) {
      console.error('[RESET PASSWORD LOCKOUT CLEAR ERROR]', formatSafeRpcError(clearLockoutErr));
    }

    // Revoke all existing sessions and refresh tokens for this staff user
    const { error: sessDelErr } = await supabaseAdmin.from('Session').delete().eq('userId', user.id);
    clearDevSessionsForUser(user.id);
    if (sessDelErr && !(canUseDevSessionFallback() && isRlsPolicyError(sessDelErr))) {
      console.error('[RESET PASSWORD SESSION REVOKE ERROR]', sessDelErr);
    }
    invalidateAuthCache(user.id);
    clearAuthCookies(res);

    // Mark token ID as consumed immediately
    markResetTokenConsumed(decoded.tokenId);

    await logAudit({
      userId: user.id,
      userEmail: user.email,
      userName: user.name,
      userRole: user.role,
      action: 'PASSWORD_RESET',
      resource: 'User',
      resourceId: user.id,
      status: 'SUCCESS',
      ipAddress: clientIp,
      userAgent: req.headers['user-agent'] || null,
      details: { email: user.email, method: 'RECOVERY_CODE_RESET' },
    });

    return res.json({
      success: true,
      message: 'Password updated successfully. Please log in with your new password.',
    });
  } catch (err: any) {
    console.error('[RESET PASSWORD ERROR]', err);
    return res.status(500).json({ error: 'Failed to reset password.' });
  }
});

// 10. POST /api/auth/verify-email-status
router.post('/verify-email-status', async (req: Request, res: Response) => {
  try {
    const clientIp = getClientIp(req);
    const ipLimit = await checkRateLimitShared('verify-email-status', clientIp, 20, 15 * 60 * 1000);
    if (ipLimit.storeUnavailable) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds || 30));
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      return res.status(429).json({ error: 'Too many requests. Please wait a moment.' });
    }

    const { email, token: verificationToken, password } = req.body || {};

    // Check if caller is an authenticated admin/receptionist
    let isPrivilegedCaller = false;
    const authHeader = req.headers.authorization;
    const bearer = authHeader?.startsWith('Bearer ') ? authHeader.substring(7).trim() : req.cookies?.token;
    if (bearer) {
      try {
        const decoded = jwt.verify(bearer, config.jwtSecret) as any;
        if (decoded?.role && ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'].includes(String(decoded.role).toUpperCase())) {
          isPrivilegedCaller = true;
        }
      } catch {
        // Not a privileged JWT
      }
    }

    // If a Supabase email verification token was supplied, verify via Supabase Auth
    if (verificationToken && typeof verificationToken === 'string') {
      try {
        const { data: supaRes, error: supaErr } = await supabasePublic.auth.getUser(verificationToken);
        if (!supaErr && supaRes?.user?.email) {
          const verifiedEmail = supaRes.user.email.toLowerCase().trim();
          const isConfirmed = Boolean(supaRes.user.email_confirmed_at || supaRes.user.confirmed_at);
          if (isConfirmed) {
            await supabaseAdmin
              .from('User')
              .update({ emailVerified: true, updatedAt: new Date().toISOString() })
              .eq('email', verifiedEmail);
          }
          return res.json({ emailVerified: isConfirmed, isVerified: isConfirmed });
        }
      } catch {
        // Fall through safely
      }
    }

    if (!email || typeof email !== 'string') {
      return res.status(400).json({ error: 'Email is required.' });
    }

    const normalizedEmail = email.toLowerCase().trim();
    const { data: users } = await supabaseAdmin
      .from('User')
      .select('id, email, password, emailVerified')
      .eq('email', normalizedEmail)
      .is('deletedAt', null)
      .limit(1);

    if (!users || users.length === 0) {
      return res.json({ emailVerified: false, isVerified: false });
    }

    const user = users[0];

    // Only disclose verification state if privileged caller OR caller proves password ownership
    let passwordConfirmed = false;
    if (!isPrivilegedCaller && typeof password === 'string' && password.length > 0 && user.password) {
      passwordConfirmed = await bcrypt.compare(password, user.password);
    }

    if (!isPrivilegedCaller && !passwordConfirmed) {
      return res.json({ emailVerified: false, isVerified: false });
    }

    const verified = Boolean(user.emailVerified);
    return res.json({
      emailVerified: verified,
      isVerified: verified,
    });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to verify email status.' });
  }
});

// 11. POST /api/auth/resend-verification
router.post('/resend-verification', async (req: Request, res: Response) => {
  try {
    const clientIp = getClientIp(req);
    const ipLimit = await checkRateLimitShared('resend-verif', clientIp, 10, 15 * 60 * 1000);
    if (ipLimit.storeUnavailable) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds || 30));
      return res.status(503).json({ error: 'Verification service is temporarily unavailable. Please try again.' });
    }
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSeconds));
      return res.status(429).json({ error: 'Please wait before requesting another verification email.' });
    }
    return res.json({ success: true, message: 'If the account requires verification, instructions will be sent to your email.' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to process verification email request.' });
  }
});

// 12. GET /api/auth/activity
router.get('/activity', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { data: activities } = await supabaseAdmin
      .from('LoginActivity')
      .select('*')
      .eq('userId', req.user!.id)
      .order('createdAt', { ascending: false })
      .limit(20);

    return res.json(activities || []);
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to load activity logs.' });
  }
});

// 13. GET /api/auth/sessions — Real persisted sessions from DB
router.get('/sessions', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const currentDeviceId = (req.headers['x-device-identifier'] as string) || null;
    const currentRefreshToken = (req.headers['x-refresh-token'] as string) || null;
    const nowIso = new Date().toISOString();

    const list = await listActiveAuthSessions(req.user!.id, nowIso);

    if (list.length === 0) {
      return res.json([]);
    }

    let matchedCurrent = false;
    const mapped = list.map((s: any, idx: number) => {
      const matchesSid = Boolean(req.sessionId && s.id === req.sessionId);
      const matchesDevice = Boolean(!req.sessionId && currentDeviceId && s.deviceIdentifier && s.deviceIdentifier === currentDeviceId);
      const isCurrent = matchesSid || (!matchedCurrent && matchesDevice) || (!req.sessionId && !currentDeviceId && !currentRefreshToken && idx === 0);
      if (isCurrent) matchedCurrent = true;
      const { isRevoked: _ir, revokedAt: _ra, ...safeSession } = s;
      return {
        ...safeSession,
        isCurrent,
      };
    });

    if (!matchedCurrent && mapped.length > 0) {
      mapped[0].isCurrent = true;
    }

    return res.json(mapped);
  } catch (err: any) {
    console.error('[GET SESSIONS ERROR]', err);
    return res.status(500).json({ error: 'Failed to load active sessions.' });
  }
});

// 13b. DELETE /api/auth/sessions/:id — Revoke specific session
router.delete('/sessions/:id', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (id === 'current-browser-session' || (req.sessionId && id === req.sessionId)) {
      return res.status(400).json({ error: 'Use sign out to end your current session.' });
    }

    const { data: sessionRow } = await findAuthSessionById(id);

    if (!sessionRow) {
      return res.status(404).json({ error: 'Session not found.' });
    }
    if (sessionRow.userId !== req.user!.id) {
      return res.status(403).json({ error: 'Access denied: Cannot revoke another user session.' });
    }

    const { error: delErr } = await deleteAuthSessionById(id, req.user!.id);
    if (delErr) {
      return res.status(500).json({ error: 'Failed to revoke session.' });
    }
    await broadcastServerChange('session', 'DELETE', id, { userId: req.user!.id });

    await logAudit({
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'SESSION_REVOKED',
      resource: 'Session',
      resourceId: id,
      status: 'SUCCESS',
      details: { revokedSessionId: id },
    });

    return res.json({ success: true, message: 'Session revoked successfully.' });
  } catch (err: any) {
    console.error('[REVOKE SESSION ERROR]', err);
    return res.status(500).json({ error: 'Failed to revoke session.' });
  }
});

// 13c. DELETE /api/auth/sessions-revoke-other — Revoke all other device sessions
router.delete('/sessions-revoke-other', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    const currentDeviceId = (req.headers['x-device-identifier'] as string) || null;
    const list = await listActiveAuthSessions(req.user!.id, new Date(0).toISOString());

    const keepSession =
      (req.sessionId && list.find((s) => s.id === req.sessionId)) ||
      (currentDeviceId && list.find((s) => s.deviceIdentifier === currentDeviceId)) ||
      list[0];

    const idsToDelete = list.filter((s) => !keepSession || s.id !== keepSession.id).map((s) => s.id);
    if (idsToDelete.length > 0) {
      await deleteAuthSessionsByIds(idsToDelete);
      await broadcastServerChange('session', 'DELETE', 'other-sessions', { userId: req.user!.id });
    }

    await logAudit({
      userId: req.user!.id,
      userEmail: req.user!.email,
      userName: req.user!.name,
      userRole: req.user!.role,
      action: 'OTHER_SESSIONS_REVOKED',
      resource: 'Session',
      status: 'SUCCESS',
      details: { revokedCount: idsToDelete.length },
    });

    return res.json({ success: true, revokedCount: idsToDelete.length, message: 'Other sessions revoked.' });
  } catch (err: any) {
    console.error('[REVOKE OTHER SESSIONS ERROR]', err);
    return res.status(500).json({ error: 'Failed to revoke other sessions.' });
  }
});

// 14. POST /api/auth/logout-all
router.post('/logout-all', authenticate, async (req: AuthRequest, res: Response) => {
  try {
    if (req.user) {
      invalidateAuthCache(req.user.id);
      await incrementUserTokenVersion(req.user.id, req.user.tokenVersion);
      const { error: delErr } = await deleteAuthSessionsByUserId(req.user.id);
      if (delErr) {
        console.error('[LOGOUT ALL SESSION DELETE ERROR]', delErr);
      }
      await broadcastServerChange('session', 'DELETE', 'all', { userId: req.user.id });

      await logAudit({
        userId: req.user.id,
        userEmail: req.user.email,
        userName: req.user.name,
        userRole: req.user.role,
        action: 'LOGOUT',
        resource: 'Auth',
        status: 'SUCCESS',
        ipAddress: getClientIp(req),
        userAgent: (req.headers['user-agent'] as string) || null,
        details: { message: 'User terminated sessions on all devices' },
      });
    }

    clearAuthCookies(res);
    return res.json({ success: true, message: 'Logged out from all devices.' });
  } catch (err: any) {
    return res.status(500).json({ error: 'Failed to logout from all devices.' });
  }
});

export default router;