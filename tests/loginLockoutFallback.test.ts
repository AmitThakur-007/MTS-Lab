import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { supabaseAdmin } from '../api/_server/config/supabase';
import { checkRateLimit, resetRateLimitBuckets } from '../api/_server/utils/securityHelpers';
import {
  canUseDevLockoutFallback,
  devClearLoginLockoutForUser,
  devCompleteLoginFailure,
  devReserveLoginAttempt,
  formatSafeRpcError,
  resetDevLoginLockoutStoreForTests,
} from '../api/_server/services/loginLockoutFallback';
import { seedApprovedDevice } from './helpers/phase1MockRpc';

test('canUseDevLockoutFallback fails closed in production, Vercel, serverless, and on non-RPC DB errors', () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevVercel = process.env.VERCEL;
  const prevVercelEnv = process.env.VERCEL_ENV;
  const prevLambda = process.env.AWS_LAMBDA_FUNCTION_NAME;

  const missingRpcErr = { code: 'PGRST202', message: 'Could not find the function public.reserve_login_attempt in the schema cache' };
  const undefinedFnErr = { code: '42883', message: 'function public.reserve_login_attempt does not exist' };
  const permDeniedErr = { code: '42501', message: 'permission denied for function reserve_login_attempt' };
  const timeoutErr = { code: '57014', message: 'canceling statement due to statement timeout' };
  const connErr = { code: '08006', message: 'connection failure' };

  try {
    process.env.NODE_ENV = 'development';
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;
    delete process.env.AWS_LAMBDA_FUNCTION_NAME;

    // Non-prod dev without service role key: ONLY missing-RPC / anon-denied codes qualify
    assert.equal(canUseDevLockoutFallback(missingRpcErr), true);
    assert.equal(canUseDevLockoutFallback(undefinedFnErr), true);
    assert.equal(canUseDevLockoutFallback(permDeniedErr), true);
    assert.equal(canUseDevLockoutFallback(timeoutErr), false);
    assert.equal(canUseDevLockoutFallback(connErr), false);
    assert.equal(canUseDevLockoutFallback(null), false);

    // Production must ALWAYS fail closed
    process.env.NODE_ENV = 'production';
    assert.equal(canUseDevLockoutFallback(missingRpcErr), false);
    assert.equal(canUseDevLockoutFallback(undefinedFnErr), false);
    assert.equal(canUseDevLockoutFallback(permDeniedErr), false);

    // Vercel Preview/Production must ALWAYS fail closed even if NODE_ENV !== production
    process.env.NODE_ENV = 'development';
    process.env.VERCEL = '1';
    assert.equal(canUseDevLockoutFallback(missingRpcErr), false);
    delete process.env.VERCEL;

    process.env.VERCEL_ENV = 'preview';
    assert.equal(canUseDevLockoutFallback(missingRpcErr), false);
    delete process.env.VERCEL_ENV;

    // Serverless Lambda must ALWAYS fail closed
    process.env.AWS_LAMBDA_FUNCTION_NAME = 'mts-api';
    assert.equal(canUseDevLockoutFallback(missingRpcErr), false);

    // Safe formatter never leaks unexpected properties
    const formatted = formatSafeRpcError({ code: 'PGRST202', message: 'Missing RPC', details: 'secret-stuff', hint: 'internal' });
    assert.deepEqual(Object.keys(formatted).sort(), ['code', 'message']);
    assert.equal(formatted.code, 'PGRST202');
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercelEnv;
    if (prevLambda === undefined) delete process.env.AWS_LAMBDA_FUNCTION_NAME;
    else process.env.AWS_LAMBDA_FUNCTION_NAME = prevLambda;
  }
});

test('POST /api/auth/login returns 503 fail-closed on PGRST202 in Vercel/production and enforces full 10/IP + 50/account limits in non-prod dev fallback', async () => {
  const userId = '33333333-3333-4333-8333-333333333333';
  const passwordPlain = 'DevFallback#2026!';
  const passwordHash = await bcrypt.hash(passwordPlain, 4);

  const users = new Map<string, any>([
    [
      userId,
      {
        id: userId,
        email: 'devlock@mtslab.test',
        name: 'Dev Lock',
        role: 'TECHNICIAN',
        password: passwordHash,
        supabaseUid: null,
        isActive: true,
        accountStatus: 'ACTIVE',
        twoFactorEnabled: false,
        tokenVersion: 1,
        deletedAt: null,
      },
    ],
  ]);
  const sessions = new Map<string, any>();
  const approvedDevices = new Map<string, any>();
  seedApprovedDevice(approvedDevices, userId, 'dev-fallback-device');

  const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
  const origRpc = (supabaseAdmin as any).rpc?.bind(supabaseAdmin);
  const origCompare = bcrypt.compare;
  const origConsoleError = console.error;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevVercel = process.env.VERCEL;

  let rpcError: any = {
    code: 'PGRST202',
    message: 'Could not find the function public.reserve_login_attempt in the schema cache',
  };
  let bcryptCalls = 0;
  let errorLogs: unknown[][] = [];

  console.error = (...args: unknown[]) => {
    errorLogs.push(args);
  };
  (bcrypt as any).compare = async (data: string | Buffer, encrypted: string) => {
    bcryptCalls += 1;
    return origCompare(data, encrypted);
  };

  (supabaseAdmin as any).from = (table: string) => {
    const store =
      table === 'User'
        ? users
        : table === 'Session'
          ? sessions
          : table === 'ApprovedDevice'
            ? approvedDevices
            : new Map<string, any>();
    let filters: Array<(r: any) => boolean> = [];
    let updatePayload: any = null;
    const matchRows = () => Array.from(store.values()).filter((r) => filters.every((f) => f(r)));
    const chain: any = {
      select: () => chain,
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return chain;
      },
      neq: (col: string, val: any) => {
        filters.push((r) => r[col] !== val);
        return chain;
      },
      ilike: (col: string, val: any) => {
        const target = String(val).toLowerCase();
        filters.push((r) => typeof r[col] === 'string' && r[col].toLowerCase() === target);
        return chain;
      },
      is: (col: string, val: any) => {
        filters.push((r) => (val === null ? r[col] == null : r[col] === val));
        return chain;
      },
      or: (expr: string) => {
        const parts = expr.split(',').map((p) => p.trim());
        filters.push((r) =>
          parts.some((p) => {
            const m = /^(\w+)\.(?:eq|ilike)\.(.+)$/.exec(p);
            if (!m) return false;
            return String(r[m[1]] ?? '').toLowerCase() === m[2].toLowerCase();
          })
        );
        return chain;
      },
      order: () => chain,
      update: (payload: any) => {
        updatePayload = payload;
        return chain;
      },
      delete: () => ({ eq: async () => ({ data: [], error: null }) }),
      insert: (docs: any) => {
        const arr = Array.isArray(docs) ? docs : [docs];
        const inserted = arr.map((d) => {
          const row = { id: d.id || uuidv4(), ...d };
          store.set(row.id, row);
          return { ...row };
        });
        return {
          select: () => ({
            single: async () => ({ data: inserted[0], error: null }),
            maybeSingle: async () => ({ data: inserted[0] || null, error: null }),
            then: (resolve: any, reject: any) => Promise.resolve({ data: inserted, error: null }).then(resolve, reject),
          }),
          then: (resolve: any, reject: any) => Promise.resolve({ data: inserted, error: null }).then(resolve, reject),
        };
      },
      limit: () => chain,
      maybeSingle: async () => ({ data: matchRows()[0] || null, error: null }),
      single: async () => {
        const first = matchRows()[0] || null;
        return { data: first, error: first ? null : { code: 'PGRST116' } };
      },
      then: (resolve: any, reject: any) => {
        const rows = matchRows();
        if (updatePayload) {
          for (const r of rows) Object.assign(r, updatePayload);
        }
        return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
      },
    };
    return chain;
  };

  (supabaseAdmin as any).rpc = async (fnName: string, args: Record<string, any> = {}) => {
    if (fnName === 'consume_shared_rate_limit') {
      const rl = checkRateLimit(
        String(args.p_bucket || 'default'),
        String(args.p_key || 'anonymous'),
        Number(args.p_max_requests) || 1,
        Number(args.p_window_ms) || 60_000
      );
      return {
        data: [{ allowed: rl.allowed, retry_after_seconds: rl.retryAfterSeconds, remaining: rl.remaining, is_duplicate: false }],
        error: null,
      };
    }
    return { data: null, error: rpcError };
  };

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  const postLogin = (password: string) =>
    fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        'X-Requested-With': 'XMLHttpRequest',
        'x-device-identifier': 'dev-fallback-device',
      },
      body: JSON.stringify({
        email: 'devlock@mtslab.test',
        password,
        deviceIdentifier: 'dev-fallback-device',
      }),
    });

  try {
    // 1. In Vercel runtime, missing RPC MUST fail closed with 503 and structured log
    resetRateLimitBuckets();
    resetDevLoginLockoutStoreForTests();
    process.env.VERCEL = '1';
    errorLogs = [];
    bcryptCalls = 0;

    const vercelRes = await postLogin(passwordPlain);
    assert.equal(vercelRes.status, 503);
    assert.equal(bcryptCalls, 0, 'Vercel fail-closed must not run bcrypt');
    assert.ok(errorLogs.some((args) => args[0] === '[LOGIN LOCKOUT CHECK ERROR]'));

    // 2. In non-prod dev on real DB timeout (not missing RPC), MUST still fail closed with 503
    delete process.env.VERCEL;
    process.env.NODE_ENV = 'development';
    rpcError = { code: '57014', message: 'statement timeout' };
    resetRateLimitBuckets();
    const timeoutRes = await postLogin(passwordPlain);
    assert.equal(timeoutRes.status, 503);

    // 3. In non-prod dev on PGRST202: login works AND enforces exact 10-attempt lockout (9 wrong + 10th correct succeeds)
    rpcError = {
      code: 'PGRST202',
      message: 'Could not find the function public.reserve_login_attempt in the schema cache',
    };
    resetRateLimitBuckets();
    resetDevLoginLockoutStoreForTests();
    errorLogs = [];
    bcryptCalls = 0;

    for (let i = 1; i <= 9; i++) {
      assert.equal((await postLogin('Wrong#1')).status, 401);
    }
    assert.equal((await postLogin(passwordPlain)).status, 200, '10th attempt with correct password must succeed');
    assert.equal(bcryptCalls, 10);
    assert.equal(
      errorLogs.some((args) => String(args[0] || '').includes('LOGIN LOCKOUT')),
      false,
      'Non-prod dev missing-RPC fallback should not emit [LOGIN LOCKOUT CHECK ERROR]'
    );

    // 10 wrong attempts lock out 11th before bcrypt
    resetRateLimitBuckets();
    resetDevLoginLockoutStoreForTests();
    bcryptCalls = 0;
    for (let i = 1; i <= 9; i++) {
      assert.equal((await postLogin('Wrong#2')).status, 401);
    }
    assert.equal((await postLogin('Wrong#2')).status, 429);
    assert.equal((await postLogin(passwordPlain)).status, 429);
    assert.equal(bcryptCalls, 10, '11th attempt must be blocked before bcrypt');

    // Account-wide 50-attempt cap enforced in fallback store across IPs
    resetDevLoginLockoutStoreForTests();
    for (let i = 1; i <= 50; i++) {
      const r = devReserveLoginAttempt({ userId, ipAddress: `10.0.0.${i}`, reservationId: `r-${i}` });
      assert.equal(r.allowed, true);
      devCompleteLoginFailure({ userId, ipAddress: `10.0.0.${i}`, reservationId: `r-${i}` });
    }
    const overAcct = devReserveLoginAttempt({ userId, ipAddress: '10.0.1.1', reservationId: 'r-51' });
    assert.equal(overAcct.allowed, false);
    assert.equal(overAcct.lock_scope, 'account_wide');

    devClearLoginLockoutForUser(userId);
    assert.equal(
      devReserveLoginAttempt({ userId, ipAddress: '10.0.1.1', reservationId: 'r-after-clear' }).allowed,
      true
    );
  } finally {
    console.error = origConsoleError;
    (bcrypt as any).compare = origCompare;
    (supabaseAdmin as any).from = origFrom;
    (supabaseAdmin as any).rpc = origRpc;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    resetRateLimitBuckets();
    resetDevLoginLockoutStoreForTests();
    await new Promise<void>((resolve) => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      server.close(() => resolve());
    });
  }
});

test('ApprovedDevice RLS insert error fails closed without bypassing device approval (503 in dev preview, 500 in Vercel)', async () => {
  const userId = '44444444-4444-4444-8444-444444444444';
  const passwordPlain = 'DeviceRls#2026!';
  const passwordHash = await bcrypt.hash(passwordPlain, 4);

  const users = new Map<string, any>([
    [
      userId,
      {
        id: userId,
        email: 'devicerls@mtslab.test',
        name: 'Device RLS',
        role: 'TECHNICIAN',
        password: passwordHash,
        supabaseUid: null,
        isActive: true,
        accountStatus: 'ACTIVE',
        twoFactorEnabled: false,
        tokenVersion: 1,
        deletedAt: null,
      },
    ],
  ]);

  const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
  const origRpc = (supabaseAdmin as any).rpc?.bind(supabaseAdmin);
  const origConsoleError = console.error;
  const origConsoleWarn = console.warn;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevVercel = process.env.VERCEL;

  let errorLogs: unknown[][] = [];
  let warnLogs: unknown[][] = [];
  console.error = (...args: unknown[]) => {
    errorLogs.push(args);
  };
  console.warn = (...args: unknown[]) => {
    warnLogs.push(args);
  };

  (supabaseAdmin as any).from = (table: string) => {
    let filters: Array<(r: any) => boolean> = [];
    const matchRows = () =>
      table === 'User' ? Array.from(users.values()).filter((r) => filters.every((f) => f(r))) : [];
    const chain: any = {
      select: () => chain,
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return chain;
      },
      neq: (col: string, val: any) => {
        filters.push((r) => r[col] !== val);
        return chain;
      },
      ilike: (col: string, val: any) => {
        const target = String(val).toLowerCase();
        filters.push((r) => typeof r[col] === 'string' && r[col].toLowerCase() === target);
        return chain;
      },
      is: (col: string, val: any) => {
        filters.push((r) => (val === null ? r[col] == null : r[col] === val));
        return chain;
      },
      or: (expr: string) => {
        const parts = expr.split(',').map((p) => p.trim());
        filters.push((r) =>
          parts.some((p) => {
            const m = /^(\w+)\.(?:eq|ilike)\.(.+)$/.exec(p);
            if (!m) return false;
            return String(r[m[1]] ?? '').toLowerCase() === m[2].toLowerCase();
          })
        );
        return chain;
      },
      order: () => chain,
      limit: () => chain,
      update: () => chain,
      delete: () => ({ eq: async () => ({ data: [], error: null }) }),
      insert: async () => {
        if (table === 'ApprovedDevice') {
          return {
            data: null,
            error: { code: '42501', message: 'new row violates row-level security policy for table "ApprovedDevice"' },
          };
        }
        return { data: [], error: null };
      },
      maybeSingle: async () => ({ data: matchRows()[0] || null, error: null }),
      single: async () => {
        const first = matchRows()[0] || null;
        return { data: first, error: first ? null : { code: 'PGRST116' } };
      },
      then: (resolve: any, reject: any) => Promise.resolve({ data: matchRows(), error: null }).then(resolve, reject),
    };
    return chain;
  };

  (supabaseAdmin as any).rpc = async (fnName: string, args: Record<string, any> = {}) => {
    if (fnName === 'consume_shared_rate_limit') {
      const rl = checkRateLimit(
        String(args.p_bucket || 'default'),
        String(args.p_key || 'anonymous'),
        Number(args.p_max_requests) || 1,
        Number(args.p_window_ms) || 60_000
      );
      return {
        data: [{ allowed: rl.allowed, retry_after_seconds: rl.retryAfterSeconds, remaining: rl.remaining, is_duplicate: false }],
        error: null,
      };
    }
    if (fnName === 'reserve_login_attempt') {
      return { data: [{ allowed: true, failed_attempts: 0, account_failed_attempts: 0 }], error: null };
    }
    return { data: null, error: null };
  };

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  const postLogin = () =>
    fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        'X-Requested-With': 'XMLHttpRequest',
        'x-device-identifier': 'brand-new-device',
      },
      body: JSON.stringify({
        email: 'devicerls@mtslab.test',
        password: passwordPlain,
        deviceIdentifier: 'brand-new-device',
      }),
    });

  try {
    // 1. Non-prod dev without service role key: clear 503 fail-closed, no raw error object log
    delete process.env.VERCEL;
    process.env.NODE_ENV = 'development';
    errorLogs = [];
    warnLogs = [];
    resetRateLimitBuckets();

    const devRes = await postLogin();
    assert.equal(devRes.status, 503);
    const devBody = (await devRes.json()) as any;
    assert.equal(devBody.error, 'ServiceUnavailable');
    assert.equal(
      devBody.message,
      "We couldn't complete your sign-in right now. Please try again later or contact your administrator."
    );
    const serializedDevBody = JSON.stringify(devBody);
    assert.doesNotMatch(
      serializedDevBody,
      /SUPABASE|SERVICE_ROLE|RLS|ApprovedDevice|database|table|function|env/i,
      'User-facing response must never expose internal config, RLS, table, or function details'
    );
    assert.equal(devBody.token, undefined, 'Must never issue a token when device approval fails');
    assert.equal(
      errorLogs.some((args) => String(args[0] || '').includes('DEVICE PENDING INSERT ERROR')),
      false
    );
    assert.ok(warnLogs.some((args) => String(args[0] || '').includes('ApprovedDevice insert blocked by RLS')));

    // 2. Vercel/production: keep 500 DeviceRegistrationFailed with sanitized { code, message } log
    process.env.VERCEL = '1';
    errorLogs = [];
    warnLogs = [];
    resetRateLimitBuckets();

    const prodRes = await postLogin();
    assert.equal(prodRes.status, 500);
    const prodBody = (await prodRes.json()) as any;
    assert.equal(prodBody.error, 'DeviceRegistrationFailed');
    assert.equal(prodBody.token, undefined, 'Must never issue a token in Vercel when device approval fails');
    const errEntry = errorLogs.find((args) => args[0] === '[DEVICE PENDING INSERT ERROR]');
    assert.ok(errEntry);
    assert.deepEqual(Object.keys((errEntry as any)[1]).sort(), ['code', 'message']);
    assert.equal((errEntry as any)[1].code, '42501');
  } finally {
    console.error = origConsoleError;
    console.warn = origConsoleWarn;
    (supabaseAdmin as any).from = origFrom;
    (supabaseAdmin as any).rpc = origRpc;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    resetRateLimitBuckets();
    await new Promise<void>((resolve) => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      server.close(() => resolve());
    });
  }
});
