import { canUseDevSessionFallback } from './sessionSecurity';
import { isServerlessRuntime } from '../utils/localSnapshot';

interface IpLockoutRecord {
  failedAttempts: number;
  lockoutUntil: number | null;
}

interface AccountLockoutRecord {
  windowStart: number;
  failedAttempts: number;
  lockoutUntil: number | null;
}

interface LoginReservationRecord {
  id: string;
  userId: string;
  ipAddress: string;
  expiresAt: number;
  createdAt: number;
}

interface DevLockoutStore {
  ipAttempts: Map<string, IpLockoutRecord>;
  acctAttempts: Map<string, AccountLockoutRecord>;
  reservations: Map<string, LoginReservationRecord>;
  warned: boolean;
}

export interface ReserveAttemptParams {
  userId: string;
  ipAddress: string;
  reservationId: string;
  maxAttempts?: number;
  lockoutMinutes?: number;
  accountMaxAttempts?: number;
  accountLockoutMinutes?: number;
  accountWindowMinutes?: number;
  leaseSeconds?: number;
}

export interface ReserveAttemptResult {
  allowed: boolean;
  lock_scope: 'account_wide' | 'ip_and_account' | null;
  reason: 'LOCKED' | 'IN_FLIGHT_LIMIT' | null;
  retry_after_seconds: number;
  lockout_until: string | null;
  failed_attempts: number;
  account_failed_attempts: number;
  in_flight_ip: number;
  in_flight_account: number;
}

export interface CompleteFailureResult {
  failed_attempts: number;
  account_failed_attempts: number;
  is_locked: boolean;
  lock_scope: 'account_wide' | 'ip_and_account' | null;
  lockout_until: string | null;
  retry_after_seconds: number;
}

const lockoutGlobal = globalThis as typeof globalThis & {
  __mtsDevLoginLockoutStore?: DevLockoutStore;
};

function getStore(): DevLockoutStore {
  if (!lockoutGlobal.__mtsDevLoginLockoutStore) {
    lockoutGlobal.__mtsDevLoginLockoutStore = {
      ipAttempts: new Map(),
      acctAttempts: new Map(),
      reservations: new Map(),
      warned: false,
    };
  }
  return lockoutGlobal.__mtsDevLoginLockoutStore;
}

function normalizeIp(ipAddress: string): string {
  return String(ipAddress || 'unknown').trim().slice(0, 128) || 'unknown';
}

function pruneExpiredReservations(store: DevLockoutStore, userId: string, now: number): void {
  for (const [id, r] of store.reservations.entries()) {
    if (r.expiresAt <= now && (r.userId === userId || store.reservations.size > 500)) {
      store.reservations.delete(id);
    }
  }
}

export function isMissingLockoutRpcOrPermissionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as Record<string, unknown>;
  const code = String(record.code || '').toUpperCase();
  const msg = String(record.message || record.details || '').toLowerCase();
  return (
    code === 'PGRST202' ||
    code === '42883' ||
    code === '42501' ||
    msg.includes('could not find the function') ||
    (msg.includes('function') && msg.includes('does not exist')) ||
    msg.includes('permission denied for function')
  );
}

/**
 * Strictly non-production local-dev fallback when SUPABASE_SERVICE_ROLE_KEY is
 * absent and the Task 3 lockout RPCs are either not yet applied or denied under
 * the anon key. ALWAYS returns false in production, Vercel/serverless runtimes,
 * whenever SUPABASE_SERVICE_ROLE_KEY is configured, or on real DB/network errors.
 */
export function canUseDevLockoutFallback(err: unknown): boolean {
  if (isServerlessRuntime()) return false;
  if (!canUseDevSessionFallback()) return false;
  return isMissingLockoutRpcOrPermissionError(err);
}

export function warnDevLockoutFallbackOnce(err: unknown): void {
  const store = getStore();
  if (store.warned) return;
  store.warned = true;
  const meta = formatSafeRpcError(err);
  console.warn(
    `[DEV AUTH FALLBACK] Login lockout RPC unavailable in non-production dev (${meta.code}); enforcing identical in-memory 10/IP and 50/account-wide lockout limits.`
  );
}

export function formatSafeRpcError(err: unknown): { code: string; message: string } {
  if (!err || typeof err !== 'object') {
    return { code: 'UNKNOWN', message: String(err || 'Unknown RPC error').slice(0, 200) };
  }
  const record = err as Record<string, unknown>;
  return {
    code: String(record.code || 'UNKNOWN').slice(0, 40),
    message: String(record.message || 'Database RPC error').slice(0, 240),
  };
}

export function devReserveLoginAttempt(params: ReserveAttemptParams): ReserveAttemptResult {
  const store = getStore();
  const now = Date.now();
  const userId = String(params.userId || '');
  const ip = normalizeIp(params.ipAddress);
  const maxIp = Math.max(1, Number(params.maxAttempts) || 10);
  const maxAcct = Math.max(maxIp, Number(params.accountMaxAttempts) || 50);
  const winAcctMs = Math.max(1, Number(params.accountWindowMinutes) || 15) * 60_000;
  const leaseSecs = Math.max(5, Math.min(120, Number(params.leaseSeconds) || 30));

  pruneExpiredReservations(store, userId, now);

  const ipKey = `${userId}:${ip}`;
  const ipRec = store.ipAttempts.get(ipKey);
  let ipLocked = false;
  let ipRetry = 0;
  let ipCount = 0;
  let ipUntil: string | null = null;
  if (ipRec) {
    if (ipRec.lockoutUntil && ipRec.lockoutUntil <= now) {
      store.ipAttempts.delete(ipKey);
    } else if (ipRec.lockoutUntil && ipRec.lockoutUntil > now) {
      ipLocked = true;
      ipRetry = Math.max(1, Math.ceil((ipRec.lockoutUntil - now) / 1000));
      ipCount = ipRec.failedAttempts;
      ipUntil = new Date(ipRec.lockoutUntil).toISOString();
    } else {
      ipCount = ipRec.failedAttempts;
    }
  }

  const acctRec = store.acctAttempts.get(userId);
  let acctLocked = false;
  let acctRetry = 0;
  let acctCount = 0;
  let acctUntil: string | null = null;
  if (acctRec) {
    if (
      (acctRec.lockoutUntil && acctRec.lockoutUntil <= now) ||
      (!acctRec.lockoutUntil && acctRec.windowStart + winAcctMs <= now)
    ) {
      store.acctAttempts.delete(userId);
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
  for (const r of store.reservations.values()) {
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
    return {
      allowed: false,
      lock_scope: 'account_wide',
      reason: 'LOCKED',
      retry_after_seconds: acctRetry,
      lockout_until: acctUntil,
      failed_attempts: ipCount,
      account_failed_attempts: acctCount,
      in_flight_ip: ipReserved,
      in_flight_account: acctReserved,
    };
  }
  if (ipLocked) {
    return {
      allowed: false,
      lock_scope: 'ip_and_account',
      reason: 'LOCKED',
      retry_after_seconds: ipRetry,
      lockout_until: ipUntil,
      failed_attempts: ipCount,
      account_failed_attempts: acctCount,
      in_flight_ip: ipReserved,
      in_flight_account: acctReserved,
    };
  }
  if (acctCount + acctReserved >= maxAcct) {
    const retry = earliestAcctExp !== null ? Math.max(1, Math.ceil((earliestAcctExp - now) / 1000)) : leaseSecs;
    return {
      allowed: false,
      lock_scope: 'account_wide',
      reason: 'IN_FLIGHT_LIMIT',
      retry_after_seconds: retry,
      lockout_until: null,
      failed_attempts: ipCount,
      account_failed_attempts: acctCount,
      in_flight_ip: ipReserved,
      in_flight_account: acctReserved,
    };
  }
  if (ipCount + ipReserved >= maxIp) {
    const retry = earliestIpExp !== null ? Math.max(1, Math.ceil((earliestIpExp - now) / 1000)) : leaseSecs;
    return {
      allowed: false,
      lock_scope: 'ip_and_account',
      reason: 'IN_FLIGHT_LIMIT',
      retry_after_seconds: retry,
      lockout_until: null,
      failed_attempts: ipCount,
      account_failed_attempts: acctCount,
      in_flight_ip: ipReserved,
      in_flight_account: acctReserved,
    };
  }

  store.reservations.set(params.reservationId, {
    id: params.reservationId,
    userId,
    ipAddress: ip,
    expiresAt: now + leaseSecs * 1000,
    createdAt: now,
  });

  return {
    allowed: true,
    lock_scope: null,
    reason: null,
    retry_after_seconds: 0,
    lockout_until: null,
    failed_attempts: ipCount,
    account_failed_attempts: acctCount,
    in_flight_ip: ipReserved + 1,
    in_flight_account: acctReserved + 1,
  };
}

export function devReleaseLoginReservation(userId: string, reservationId: string): void {
  const store = getStore();
  if (reservationId) store.reservations.delete(reservationId);
  if (userId) pruneExpiredReservations(store, userId, Date.now());
}

export function devCompleteLoginFailure(params: ReserveAttemptParams): CompleteFailureResult {
  const store = getStore();
  const now = Date.now();
  const userId = String(params.userId || '');
  const ip = normalizeIp(params.ipAddress);
  const maxIp = Math.max(1, Number(params.maxAttempts) || 10);
  const minsIp = Math.max(1, Number(params.lockoutMinutes) || 15);
  const maxAcct = Math.max(maxIp, Number(params.accountMaxAttempts) || 50);
  const minsAcct = Math.max(1, Number(params.accountLockoutMinutes) || 5);
  const winAcctMs = Math.max(1, Number(params.accountWindowMinutes) || 15) * 60_000;

  if (params.reservationId) store.reservations.delete(params.reservationId);
  pruneExpiredReservations(store, userId, now);

  const ipKey = `${userId}:${ip}`;
  let ipRec = store.ipAttempts.get(ipKey);
  if (!ipRec || (ipRec.lockoutUntil && ipRec.lockoutUntil <= now)) {
    ipRec = { failedAttempts: 1, lockoutUntil: 1 >= maxIp ? now + minsIp * 60_000 : null };
  } else if (!ipRec.lockoutUntil) {
    ipRec.failedAttempts += 1;
    if (ipRec.failedAttempts >= maxIp) ipRec.lockoutUntil = now + minsIp * 60_000;
  }
  store.ipAttempts.set(ipKey, ipRec);

  let acctRec = store.acctAttempts.get(userId);
  if (
    !acctRec ||
    (acctRec.lockoutUntil && acctRec.lockoutUntil <= now) ||
    (!acctRec.lockoutUntil && acctRec.windowStart + winAcctMs <= now)
  ) {
    acctRec = { windowStart: now, failedAttempts: 1, lockoutUntil: 1 >= maxAcct ? now + minsAcct * 60_000 : null };
  } else if (!acctRec.lockoutUntil) {
    acctRec.failedAttempts += 1;
    if (acctRec.failedAttempts >= maxAcct) acctRec.lockoutUntil = now + minsAcct * 60_000;
  }
  store.acctAttempts.set(userId, acctRec);

  const ipLocked = Boolean(ipRec.lockoutUntil && ipRec.lockoutUntil > now);
  const acctLocked = Boolean(acctRec.lockoutUntil && acctRec.lockoutUntil > now);
  const ipRetry = ipLocked ? Math.max(1, Math.ceil((ipRec.lockoutUntil! - now) / 1000)) : 0;
  const acctRetry = acctLocked ? Math.max(1, Math.ceil((acctRec.lockoutUntil! - now) / 1000)) : 0;

  if (acctLocked && (!ipLocked || acctRetry > ipRetry)) {
    return {
      failed_attempts: ipRec.failedAttempts,
      account_failed_attempts: acctRec.failedAttempts,
      is_locked: true,
      lock_scope: 'account_wide',
      lockout_until: new Date(acctRec.lockoutUntil!).toISOString(),
      retry_after_seconds: acctRetry,
    };
  }
  if (ipLocked) {
    return {
      failed_attempts: ipRec.failedAttempts,
      account_failed_attempts: acctRec.failedAttempts,
      is_locked: true,
      lock_scope: 'ip_and_account',
      lockout_until: new Date(ipRec.lockoutUntil!).toISOString(),
      retry_after_seconds: ipRetry,
    };
  }
  return {
    failed_attempts: ipRec.failedAttempts,
    account_failed_attempts: acctRec.failedAttempts,
    is_locked: false,
    lock_scope: null,
    lockout_until: null,
    retry_after_seconds: 0,
  };
}

export function devResetLoginLockout(userId: string, ipAddress: string): void {
  const store = getStore();
  store.ipAttempts.delete(`${String(userId || '')}:${normalizeIp(ipAddress)}`);
}

export function devClearLoginLockoutForUser(userId: string): void {
  const store = getStore();
  const prefix = `${String(userId || '')}:`;
  for (const key of Array.from(store.ipAttempts.keys())) {
    if (key.startsWith(prefix)) store.ipAttempts.delete(key);
  }
  store.acctAttempts.delete(String(userId || ''));
  for (const [id, r] of store.reservations.entries()) {
    if (r.userId === userId) store.reservations.delete(id);
  }
}

export function resetDevLoginLockoutStoreForTests(): void {
  const store = getStore();
  store.ipAttempts.clear();
  store.acctAttempts.clear();
  store.reservations.clear();
  store.warned = false;
}
