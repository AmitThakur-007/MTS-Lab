import { v4 as uuidv4 } from 'uuid';
import { checkRateLimit } from '../../api/_server/utils/securityHelpers';

export interface LoginReservation {
  id: string;
  userId: string;
  ipAddress: string;
  expiresAt: number;
  createdAt: number;
}

export interface MockRpcState {
  otps: Map<string, any>;
  loginIpAttempts?: Map<string, { failedAttempts: number; lockoutUntil: number | null }>;
  loginAcctAttempts?: Map<string, { windowStart: number; failedAttempts: number; lockoutUntil: number | null }>;
  loginReservations?: Map<string, LoginReservation>;
  otpUserWindows?: Map<string, { windowStart: number; issues: number; attempts: number }>;
}

export function seedApprovedDevice(
  approvedDevices: Map<string, any>,
  userId: string,
  deviceIdentifier: string,
  extra: Record<string, any> = {}
) {
  const id = uuidv4();
  const now = new Date().toISOString();
  approvedDevices.set(id, {
    id,
    userId,
    deviceIdentifier,
    deviceName: 'Mock Workstation',
    deviceType: 'DESKTOP',
    status: 'APPROVED',
    lastUsedAt: now,
    createdAt: now,
    updatedAt: now,
    ...extra,
  });
  return id;
}

export function createMockRpc(state: MockRpcState) {
  const ipAttempts = state.loginIpAttempts || new Map();
  const acctAttempts = state.loginAcctAttempts || new Map();
  const reservations = state.loginReservations || new Map<string, LoginReservation>();
  const otpWindows = state.otpUserWindows || new Map();

  const pruneExpiredReservations = (userId: string, now: number) => {
    for (const [id, r] of reservations.entries()) {
      if (r.userId === userId && r.expiresAt <= now) {
        reservations.delete(id);
      }
    }
  };

  const recordFailedInternal = (args: Record<string, any>, now: number) => {
    const maxIp = Number(args.p_max_attempts) || 10;
    const minsIp = Number(args.p_lockout_minutes) || 15;
    const maxAcct = Number(args.p_account_max_attempts) || 50;
    const minsAcct = Number(args.p_account_lockout_minutes) || 5;
    const winAcctMs = (Number(args.p_account_window_minutes) || 15) * 60_000;

    const ipKey = `${args.p_user_id}:${String(args.p_ip_address || 'unknown').trim()}`;
    let ipRec = ipAttempts.get(ipKey);
    if (!ipRec || (ipRec.lockoutUntil && ipRec.lockoutUntil <= now)) {
      ipRec = { failedAttempts: 1, lockoutUntil: 1 >= maxIp ? now + minsIp * 60_000 : null };
    } else if (!ipRec.lockoutUntil) {
      ipRec.failedAttempts += 1;
      if (ipRec.failedAttempts >= maxIp) ipRec.lockoutUntil = now + minsIp * 60_000;
    }
    ipAttempts.set(ipKey, ipRec);

    let acctRec = acctAttempts.get(args.p_user_id);
    if (!acctRec || (acctRec.lockoutUntil && acctRec.lockoutUntil <= now) || (!acctRec.lockoutUntil && acctRec.windowStart + winAcctMs <= now)) {
      acctRec = { windowStart: now, failedAttempts: 1, lockoutUntil: 1 >= maxAcct ? now + minsAcct * 60_000 : null };
    } else if (!acctRec.lockoutUntil) {
      acctRec.failedAttempts += 1;
      if (acctRec.failedAttempts >= maxAcct) acctRec.lockoutUntil = now + minsAcct * 60_000;
    }
    acctAttempts.set(args.p_user_id, acctRec);

    const ipLocked = Boolean(ipRec.lockoutUntil && ipRec.lockoutUntil > now);
    const acctLocked = Boolean(acctRec.lockoutUntil && acctRec.lockoutUntil > now);
    const ipRetry = ipLocked ? Math.max(1, Math.ceil((ipRec.lockoutUntil! - now) / 1000)) : 0;
    const acctRetry = acctLocked ? Math.max(1, Math.ceil((acctRec.lockoutUntil! - now) / 1000)) : 0;

    if (acctLocked && (!ipLocked || acctRetry > ipRetry)) {
      return { data: [{ failed_attempts: ipRec.failedAttempts, account_failed_attempts: acctRec.failedAttempts, is_locked: true, lock_scope: 'account_wide', lockout_until: new Date(acctRec.lockoutUntil!).toISOString(), retry_after_seconds: acctRetry }], error: null };
    }
    if (ipLocked) {
      return { data: [{ failed_attempts: ipRec.failedAttempts, account_failed_attempts: acctRec.failedAttempts, is_locked: true, lock_scope: 'ip_and_account', lockout_until: new Date(ipRec.lockoutUntil!).toISOString(), retry_after_seconds: ipRetry }], error: null };
    }
    return { data: [{ failed_attempts: ipRec.failedAttempts, account_failed_attempts: acctRec.failedAttempts, is_locked: false, lock_scope: null, lockout_until: null, retry_after_seconds: 0 }], error: null };
  };

  return async (fnName: string, args: Record<string, any> = {}) => {
    const now = Date.now();

    if (fnName === 'check_login_lockout') {
      const ipKey = `${args.p_user_id}:${String(args.p_ip_address || 'unknown').trim()}`;
      const ipRec = ipAttempts.get(ipKey);
      let ipLocked = false;
      let ipRetry = 0;
      let ipCount = 0;
      let ipUntil: string | null = null;
      if (ipRec) {
        if (ipRec.lockoutUntil && ipRec.lockoutUntil <= now) {
          ipAttempts.delete(ipKey);
        } else if (ipRec.lockoutUntil && ipRec.lockoutUntil > now) {
          ipLocked = true;
          ipRetry = Math.max(1, Math.ceil((ipRec.lockoutUntil - now) / 1000));
          ipCount = ipRec.failedAttempts;
          ipUntil = new Date(ipRec.lockoutUntil).toISOString();
        } else {
          ipCount = ipRec.failedAttempts;
        }
      }

      const acctRec = acctAttempts.get(args.p_user_id);
      let acctLocked = false;
      let acctRetry = 0;
      let acctCount = 0;
      let acctUntil: string | null = null;
      if (acctRec) {
        if ((acctRec.lockoutUntil && acctRec.lockoutUntil <= now) || (!acctRec.lockoutUntil && acctRec.windowStart + 15 * 60_000 <= now)) {
          acctAttempts.delete(args.p_user_id);
        } else if (acctRec.lockoutUntil && acctRec.lockoutUntil > now) {
          acctLocked = true;
          acctRetry = Math.max(1, Math.ceil((acctRec.lockoutUntil - now) / 1000));
          acctCount = acctRec.failedAttempts;
          acctUntil = new Date(acctRec.lockoutUntil).toISOString();
        } else {
          acctCount = acctRec.failedAttempts;
        }
      }

      if (acctLocked && (!ipLocked || acctRetry > ipRetry)) {
        return { data: [{ is_locked: true, retry_after_seconds: acctRetry, lockout_until: acctUntil, failed_attempts: ipCount, account_failed_attempts: acctCount, lock_scope: 'account_wide' }], error: null };
      }
      if (ipLocked) {
        return { data: [{ is_locked: true, retry_after_seconds: ipRetry, lockout_until: ipUntil, failed_attempts: ipCount, account_failed_attempts: acctCount, lock_scope: 'ip_and_account' }], error: null };
      }
      return { data: [{ is_locked: false, retry_after_seconds: 0, lockout_until: null, failed_attempts: ipCount, account_failed_attempts: acctCount, lock_scope: null }], error: null };
    }

    if (fnName === 'reserve_login_attempt') {
      const userId = String(args.p_user_id || '');
      const ip = String(args.p_ip_address || 'unknown').trim().slice(0, 128) || 'unknown';
      const reservationId = String(args.p_reservation_id || '');
      const maxIp = Math.max(1, Number(args.p_max_attempts) || 10);
      const maxAcct = Math.max(maxIp, Number(args.p_account_max_attempts) || 50);
      const winAcctMs = Math.max(1, Number(args.p_account_window_minutes) || 15) * 60_000;
      const leaseSecs = Math.max(5, Math.min(120, Number(args.p_lease_seconds) || 30));

      pruneExpiredReservations(userId, now);

      const ipKey = `${userId}:${ip}`;
      const ipRec = ipAttempts.get(ipKey);
      let ipLocked = false;
      let ipRetry = 0;
      let ipCount = 0;
      let ipUntil: string | null = null;
      if (ipRec) {
        if (ipRec.lockoutUntil && ipRec.lockoutUntil <= now) {
          ipAttempts.delete(ipKey);
        } else if (ipRec.lockoutUntil && ipRec.lockoutUntil > now) {
          ipLocked = true;
          ipRetry = Math.max(1, Math.ceil((ipRec.lockoutUntil - now) / 1000));
          ipCount = ipRec.failedAttempts;
          ipUntil = new Date(ipRec.lockoutUntil).toISOString();
        } else {
          ipCount = ipRec.failedAttempts;
        }
      }

      const acctRec = acctAttempts.get(userId);
      let acctLocked = false;
      let acctRetry = 0;
      let acctCount = 0;
      let acctUntil: string | null = null;
      if (acctRec) {
        if ((acctRec.lockoutUntil && acctRec.lockoutUntil <= now) || (!acctRec.lockoutUntil && acctRec.windowStart + winAcctMs <= now)) {
          acctAttempts.delete(userId);
        } else if (acctRec.lockoutUntil && acctRec.lockoutUntil > now) {
          acctLocked = true;
          acctRetry = Math.max(1, Math.ceil((acctRec.lockoutUntil - now) / 1000));
          acctCount = acctRec.failedAttempts;
          acctUntil = new Date(acctRec.lockoutUntil).toISOString();
        } else {
          acctCount = acctRec.failedAttempts;
        }
      }

      let ipReserved = 0;
      let acctReserved = 0;
      let earliestIpExp: number | null = null;
      let earliestAcctExp: number | null = null;
      for (const r of reservations.values()) {
        if (r.userId === userId && r.expiresAt > now) {
          acctReserved += 1;
          if (earliestAcctExp === null || r.expiresAt < earliestAcctExp) earliestAcctExp = r.expiresAt;
          if (r.ipAddress === ip) {
            ipReserved += 1;
            if (earliestIpExp === null || r.expiresAt < earliestIpExp) earliestIpExp = r.expiresAt;
          }
        }
      }

      if (acctLocked && (!ipLocked || acctRetry > ipRetry)) {
        return { data: [{ allowed: false, lock_scope: 'account_wide', reason: 'LOCKED', retry_after_seconds: acctRetry, lockout_until: acctUntil, failed_attempts: ipCount, account_failed_attempts: acctCount, in_flight_ip: ipReserved, in_flight_account: acctReserved }], error: null };
      }
      if (ipLocked) {
        return { data: [{ allowed: false, lock_scope: 'ip_and_account', reason: 'LOCKED', retry_after_seconds: ipRetry, lockout_until: ipUntil, failed_attempts: ipCount, account_failed_attempts: acctCount, in_flight_ip: ipReserved, in_flight_account: acctReserved }], error: null };
      }
      if (acctCount + acctReserved >= maxAcct) {
        const retry = earliestAcctExp !== null ? Math.max(1, Math.ceil((earliestAcctExp - now) / 1000)) : leaseSecs;
        return { data: [{ allowed: false, lock_scope: 'account_wide', reason: 'IN_FLIGHT_LIMIT', retry_after_seconds: retry, lockout_until: null, failed_attempts: ipCount, account_failed_attempts: acctCount, in_flight_ip: ipReserved, in_flight_account: acctReserved }], error: null };
      }
      if (ipCount + ipReserved >= maxIp) {
        const retry = earliestIpExp !== null ? Math.max(1, Math.ceil((earliestIpExp - now) / 1000)) : leaseSecs;
        return { data: [{ allowed: false, lock_scope: 'ip_and_account', reason: 'IN_FLIGHT_LIMIT', retry_after_seconds: retry, lockout_until: null, failed_attempts: ipCount, account_failed_attempts: acctCount, in_flight_ip: ipReserved, in_flight_account: acctReserved }], error: null };
      }

      reservations.set(reservationId, {
        id: reservationId,
        userId,
        ipAddress: ip,
        expiresAt: now + leaseSecs * 1000,
        createdAt: now,
      });

      return { data: [{ allowed: true, lock_scope: null, reason: null, retry_after_seconds: 0, lockout_until: null, failed_attempts: ipCount, account_failed_attempts: acctCount, in_flight_ip: ipReserved + 1, in_flight_account: acctReserved + 1 }], error: null };
    }

    if (fnName === 'release_login_reservation') {
      const userId = String(args.p_user_id || '');
      const reservationId = String(args.p_reservation_id || '');
      if (reservationId) reservations.delete(reservationId);
      if (userId) pruneExpiredReservations(userId, now);
      return { data: null, error: null };
    }

    if (fnName === 'complete_login_failure') {
      const userId = String(args.p_user_id || '');
      const reservationId = String(args.p_reservation_id || '');
      if (reservationId) reservations.delete(reservationId);
      if (userId) pruneExpiredReservations(userId, now);
      return recordFailedInternal(args, now);
    }

    if (fnName === 'record_failed_login') {
      return recordFailedInternal(args, now);
    }

    if (fnName === 'reset_login_lockout') {
      const ipKey = `${args.p_user_id}:${String(args.p_ip_address || 'unknown').trim()}`;
      ipAttempts.delete(ipKey);
      return { data: null, error: null };
    }

    if (fnName === 'clear_login_lockout_for_user') {
      const prefix = `${args.p_user_id}:`;
      for (const key of Array.from(ipAttempts.keys())) {
        if (key.startsWith(prefix)) ipAttempts.delete(key);
      }
      acctAttempts.delete(args.p_user_id);
      return { data: null, error: null };
    }

    if (fnName === 'check_and_record_otp_issue') {
      const winKey = `${args.p_user_id}:${args.p_purpose}`;
      const winMs = (Number(args.p_window_minutes) || 15) * 60_000;
      const maxIssues = Number(args.p_max_issues) || 5;
      const maxAttempts = Number(args.p_max_user_attempts) || 10;
      let w = otpWindows.get(winKey);
      if (!w || w.windowStart + winMs <= now) {
        w = { windowStart: now, issues: 0, attempts: 0 };
      }
      if (w.attempts >= maxAttempts || w.issues >= maxIssues) {
        const retry = Math.max(1, Math.ceil((w.windowStart + winMs - now) / 1000));
        return { data: [{ allowed: false, reason: w.attempts >= maxAttempts ? 'USER_ATTEMPT_LIMIT' : 'USER_ISSUE_LIMIT', retry_after_seconds: retry }], error: null };
      }
      w.issues += 1;
      otpWindows.set(winKey, w);
      return { data: [{ allowed: true, reason: null, retry_after_seconds: 0 }], error: null };
    }

    if (fnName === 'verify_and_consume_otp') {
      const otp = state.otps.get(args.p_otp_id);
      if (!otp || otp.purpose !== args.p_purpose || (args.p_user_id && otp.userId !== args.p_user_id)) {
        return { data: [{ outcome: 'NOT_FOUND', otp_id: null, user_id: null, email: null, attempt_number: 0, user_failed_attempts: 0, retry_after_seconds: 0 }], error: null };
      }
      if (otp.isUsed) {
        return { data: [{ outcome: 'ALREADY_USED', otp_id: otp.id, user_id: otp.userId, email: otp.email, attempt_number: otp.attempts || 0, user_failed_attempts: 0, retry_after_seconds: 0 }], error: null };
      }
      if (new Date(otp.expiresAt).getTime() < now) {
        otp.isUsed = true;
        return { data: [{ outcome: 'EXPIRED', otp_id: otp.id, user_id: otp.userId, email: otp.email, attempt_number: otp.attempts || 0, user_failed_attempts: 0, retry_after_seconds: 0 }], error: null };
      }
      const winKey = `${otp.userId}:${otp.purpose}`;
      const winMs = (Number(args.p_window_minutes) || 15) * 60_000;
      const maxAttempts = Number(args.p_max_attempts) || 5;
      const maxUserAttempts = Number(args.p_max_user_attempts) || 10;
      let w = otpWindows.get(winKey);
      if (!w || w.windowStart + winMs <= now) {
        w = { windowStart: now, issues: 0, attempts: 0 };
      }
      if (w.attempts >= maxUserAttempts) {
        const retry = Math.max(1, Math.ceil((w.windowStart + winMs - now) / 1000));
        return { data: [{ outcome: 'USER_LIMIT_EXCEEDED', otp_id: otp.id, user_id: otp.userId, email: otp.email, attempt_number: otp.attempts || 0, user_failed_attempts: w.attempts, retry_after_seconds: retry }], error: null };
      }
      if ((otp.attempts || 0) >= maxAttempts) {
        otp.isUsed = true;
        return { data: [{ outcome: 'MAX_ATTEMPTS', otp_id: otp.id, user_id: otp.userId, email: otp.email, attempt_number: otp.attempts, user_failed_attempts: w.attempts, retry_after_seconds: 60 }], error: null };
      }

      const matchesPrimary = args.p_expected_hash && otp.codeHash === args.p_expected_hash;
      const matchesLegacy = args.p_legacy_hash && otp.codeHash === args.p_legacy_hash;
      if (!matchesPrimary && !matchesLegacy) {
        otp.attempts = (otp.attempts || 0) + 1;
        w.attempts += 1;
        otpWindows.set(winKey, w);
        const userLimited = w.attempts >= maxUserAttempts;
        const codeLimited = otp.attempts >= maxAttempts;
        if (userLimited || codeLimited) otp.isUsed = true;
        if (userLimited) {
          const retry = Math.max(1, Math.ceil((w.windowStart + winMs - now) / 1000));
          return { data: [{ outcome: 'USER_LIMIT_EXCEEDED', otp_id: otp.id, user_id: otp.userId, email: otp.email, attempt_number: otp.attempts, user_failed_attempts: w.attempts, retry_after_seconds: retry }], error: null };
        }
        return { data: [{ outcome: codeLimited ? 'MAX_ATTEMPTS' : 'INVALID_CODE', otp_id: otp.id, user_id: otp.userId, email: otp.email, attempt_number: otp.attempts, user_failed_attempts: w.attempts, retry_after_seconds: codeLimited ? 60 : 0 }], error: null };
      }

      otp.attempts = (otp.attempts || 0) + 1;
      otp.isUsed = true;
      w.attempts = 0;
      otpWindows.set(winKey, w);
      return { data: [{ outcome: 'OK', otp_id: otp.id, user_id: otp.userId, email: otp.email, attempt_number: otp.attempts, user_failed_attempts: 0, retry_after_seconds: 0 }], error: null };
    }

    if (fnName === 'consume_shared_rate_limit') {
      const res = checkRateLimit(
        String(args.p_bucket || 'default'),
        String(args.p_key || 'anonymous'),
        Number(args.p_max_requests) || 1,
        Number(args.p_window_ms) || 60_000,
        {
          checkOnly: Boolean(args.p_check_only),
          dupHash: args.p_dup_hash ? String(args.p_dup_hash) : undefined,
          dupWindowMs: Number(args.p_dup_window_ms) || 0,
        }
      );
      return {
        data: [
          {
            allowed: res.allowed,
            retry_after_seconds: res.retryAfterSeconds,
            remaining: res.remaining,
            is_duplicate: Boolean(res.isDuplicate),
          },
        ],
        error: null,
      };
    }

    return { data: null, error: { message: `Unknown mock RPC: ${fnName}` } };
  };
}
