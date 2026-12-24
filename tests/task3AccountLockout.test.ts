import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import { getClientIp } from '../api/_server/routes/auth';
import { resetRateLimitBuckets } from '../api/_server/utils/securityHelpers';
import { createMockRpc, seedApprovedDevice, type LoginReservation } from './helpers/phase1MockRpc';

const projectRoot = process.cwd();

test('Task 3 SQL migration & rollback satisfy security, idempotency, and lock rules', () => {
  const sql = fs.readFileSync(
    path.join(projectRoot, 'supabase/migrations/20261222_task3_account_lockout.sql'),
    'utf-8'
  );
  const rollback = fs.readFileSync(
    path.join(projectRoot, 'supabase/migrations/ROLLBACK_20261222_task3_account_lockout.sql'),
    'utf-8'
  );

  // Idempotency
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public."LoginAttemptLockout"'));
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public."LoginAccountLockout"'));
  assert.ok(sql.includes('CREATE INDEX IF NOT EXISTS "LoginAttemptLockout_lockoutUntil_idx"'));
  assert.ok(sql.includes('CREATE INDEX IF NOT EXISTS "LoginAccountLockout_lockoutUntil_idx"'));

  // RLS enabled + privileges restricted on tables
  assert.ok(sql.includes('ALTER TABLE public."LoginAttemptLockout" ENABLE ROW LEVEL SECURITY;'));
  assert.ok(sql.includes('ALTER TABLE public."LoginAccountLockout" ENABLE ROW LEVEL SECURITY;'));
  assert.ok(sql.includes('REVOKE ALL ON TABLE public."LoginAttemptLockout" FROM PUBLIC, anon, authenticated;'));
  assert.ok(sql.includes('REVOKE ALL ON TABLE public."LoginAccountLockout" FROM PUBLIC, anon, authenticated;'));
  assert.ok(sql.includes('GRANT ALL ON TABLE public."LoginAttemptLockout" TO service_role;'));
  assert.ok(sql.includes('GRANT ALL ON TABLE public."LoginAccountLockout" TO service_role;'));

  // All 4 SECURITY DEFINER functions set safe search_path & restrict EXECUTE to service_role
  const fnDefs = sql.match(/SECURITY DEFINER/g) || [];
  const searchPaths = sql.match(/SET search_path = public, pg_temp/g) || [];
  assert.equal(fnDefs.length, 4, 'Expected 4 SECURITY DEFINER functions');
  assert.equal(searchPaths.length, 4, 'Every SECURITY DEFINER function must set search_path = public, pg_temp');

  for (const sig of [
    'public.check_login_lockout(TEXT, TEXT)',
    'public.record_failed_login(TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER)',
    'public.reset_login_lockout(TEXT, TEXT)',
    'public.clear_login_lockout_for_user(TEXT)',
  ]) {
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC, anon, authenticated;`), `Revoke missing for ${sig}`);
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION ${sig} TO service_role;`), `Grant missing for ${sig}`);
    assert.ok(rollback.includes(`DROP FUNCTION IF EXISTS ${sig};`), `Rollback drop missing for ${sig}`);
  }

  // Atomic first-attempt upsert and rollback table drops
  assert.ok(sql.includes('ON CONFLICT ("userId", "ipAddress") DO UPDATE'));
  assert.ok(sql.includes('ON CONFLICT ("userId") DO UPDATE'));
  assert.ok(rollback.includes('DROP TABLE IF EXISTS public."LoginAccountLockout";'));
  assert.ok(rollback.includes('DROP TABLE IF EXISTS public."LoginAttemptLockout";'));
});

test('getClientIp prevents header spoofing and trusts validated Vercel edge IP only when VERCEL=1', () => {
  const prevVercel = process.env.VERCEL;
  try {
    delete process.env.VERCEL;
    assert.equal(
      getClientIp({
        headers: {
          'x-vercel-forwarded-for': '198.51.100.7',
          'x-forwarded-for': '198.51.100.8',
          'x-real-ip': '198.51.100.9',
        },
        ip: '::ffff:203.0.113.10',
        socket: { remoteAddress: '127.0.0.1' },
      } as any),
      '203.0.113.10',
      'Outside Vercel, spoofed proxy headers must be ignored and IPv4-mapped IPv6 normalized'
    );

    process.env.VERCEL = '1';
    assert.equal(
      getClientIp({
        headers: {
          'x-vercel-forwarded-for': '198.51.100.42, 10.0.0.1',
          'x-forwarded-for': '192.0.2.99',
        },
        ip: '10.0.0.2',
        socket: { remoteAddress: '10.0.0.2' },
      } as any),
      '198.51.100.42',
      'On Vercel, authoritative x-vercel-forwarded-for must take precedence'
    );

    assert.equal(
      getClientIp({
        headers: {
          'x-vercel-forwarded-for': 'not-an-ip',
          'x-real-ip': '198.51.100.55',
        },
        ip: '10.0.0.2',
        socket: { remoteAddress: '10.0.0.2' },
      } as any),
      '198.51.100.55',
      'Invalid x-vercel-forwarded-for falls back to validated x-real-ip'
    );
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }
});

test('Password reset calls clear_login_lockout_for_user after success and clears IP + account-wide locks', async () => {
  const userId = '11111111-1111-4111-8111-111111111111';
  const tokenId = uuidv4();
  const pwdHash = await bcrypt.hash('OldPass#2026!', 10);
  const users = new Map<string, any>([
    [
      userId,
      {
        id: userId,
        email: 'locktest@mtslab.test',
        name: 'Lock Test',
        role: 'TECHNICIAN',
        password: pwdHash,
        supabaseUid: null,
        isActive: true,
        accountStatus: 'ACTIVE',
        twoFactorEnabled: false,
        tokenVersion: 1,
        deletedAt: null,
      },
    ],
  ]);
  const otps = new Map<string, any>([
    [
      tokenId,
      {
        id: tokenId,
        userId,
        email: 'locktest@mtslab.test',
        codeHash: 'reset-hash',
        purpose: 'PASSWORD_RESET_TOKEN',
        expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        isUsed: false,
      },
    ],
  ]);
  const loginIpAttempts = new Map<string, { failedAttempts: number; lockoutUntil: number | null }>([
    [`${userId}:127.0.0.1`, { failedAttempts: 10, lockoutUntil: Date.now() + 15 * 60 * 1000 }],
  ]);
  const loginAcctAttempts = new Map<string, { windowStart: number; failedAttempts: number; lockoutUntil: number | null }>([
    [userId, { windowStart: Date.now(), failedAttempts: 50, lockoutUntil: Date.now() + 5 * 60 * 1000 }],
  ]);

  const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
  const origRpc = (supabaseAdmin as any).rpc?.bind(supabaseAdmin);
  const rpcCalls: string[] = [];

  (supabaseAdmin as any).from = (table: string) => {
    const store =
      table === 'User'
        ? users
        : table === 'OTPVerification'
          ? otps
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
      is: (col: string, val: any) => {
        filters.push((r) => (val === null ? r[col] == null : r[col] === val));
        return chain;
      },
      update: (payload: any) => {
        updatePayload = payload;
        return chain;
      },
      delete: () => ({ eq: async () => ({ data: [], error: null }) }),
      insert: async (rows: any) => ({ data: Array.isArray(rows) ? rows : [rows], error: null }),
      limit: async () => {
        const rows = matchRows();
        return { data: rows, error: null };
      },
      maybeSingle: async () => {
        const rows = matchRows();
        return { data: rows[0] || null, error: null };
      },
      single: async () => {
        const rows = matchRows();
        return { data: rows[0] || null, error: rows[0] ? null : { code: 'PGRST116' } };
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

  const baseRpc = createMockRpc({ otps, loginIpAttempts, loginAcctAttempts });
  (supabaseAdmin as any).rpc = async (fnName: string, args: Record<string, any> = {}) => {
    rpcCalls.push(fnName);
    return baseRpc(fnName, args);
  };

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as any).port;

  try {
    resetRateLimitBuckets();
    const resetToken = jwt.sign(
      { userId, email: 'locktest@mtslab.test', tokenId, purpose: 'RESET_PASSWORD' },
      config.jwtSecret,
      { expiresIn: '10m' }
    );

    const res = await fetch(`http://127.0.0.1:${port}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        resetToken,
        email: 'locktest@mtslab.test',
        newPassword: 'NewStrongPassword#2026!',
      }),
    });

    assert.equal(res.status, 200);
    assert.ok(rpcCalls.includes('clear_login_lockout_for_user'), 'Password reset must call clear_login_lockout_for_user');
    assert.equal(loginIpAttempts.size, 0, 'Per-IP lockout must be cleared');
    assert.equal(loginAcctAttempts.size, 0, 'Account-wide lockout must be cleared');
  } finally {
    (supabaseAdmin as any).from = origFrom;
    (supabaseAdmin as any).rpc = origRpc;
    resetRateLimitBuckets();
    await new Promise<void>((resolve) => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      server.close(() => resolve());
    });
  }
});

test('Task 3 follow-up SQL migration & rollback satisfy lease-table RLS, advisory locking, and least-privilege rules', () => {
  const sql = fs.readFileSync(
    path.join(projectRoot, 'supabase/migrations/20261223_task3_lockout_reserve.sql'),
    'utf-8'
  );
  const rollback = fs.readFileSync(
    path.join(projectRoot, 'supabase/migrations/ROLLBACK_20261223_task3_lockout_reserve.sql'),
    'utf-8'
  );

  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public."LoginAttemptReservation"'));
  assert.ok(sql.includes('ALTER TABLE public."LoginAttemptReservation" ENABLE ROW LEVEL SECURITY;'));
  assert.ok(sql.includes('REVOKE ALL ON TABLE public."LoginAttemptReservation" FROM PUBLIC, anon, authenticated;'));
  assert.ok(sql.includes('GRANT ALL ON TABLE public."LoginAttemptReservation" TO service_role;'));
  assert.ok(sql.includes('pg_advisory_xact_lock'));
  assert.ok(sql.includes('"expiresAt" <= v_now'));

  const fnDefs = sql.match(/^SECURITY DEFINER$/gm) || [];
  const searchPaths = sql.match(/^SET search_path = public, pg_temp$/gm) || [];
  assert.equal(fnDefs.length, 3, 'Expected 3 SECURITY DEFINER functions');
  assert.equal(searchPaths.length, 3, 'Every SECURITY DEFINER function must set search_path = public, pg_temp');

  for (const sig of [
    'public.reserve_login_attempt(TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER)',
    'public.release_login_reservation(TEXT, TEXT)',
    'public.complete_login_failure(TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER)',
  ]) {
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC, anon, authenticated;`), `Revoke missing for ${sig}`);
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION ${sig} TO service_role;`), `Grant missing for ${sig}`);
    assert.ok(rollback.includes(`DROP FUNCTION IF EXISTS ${sig};`), `Rollback drop missing for ${sig}`);
  }
  assert.ok(rollback.includes('DROP TABLE IF EXISTS public."LoginAttemptReservation";'));
});

test('Reserve-before-bcrypt enforces exact sequential & parallel 10/IP and 50/account caps, allows 10th-attempt success, leaves counters untouched on success, and reclaims crashed leases', async () => {
  const userId = '22222222-2222-4222-8222-222222222222';
  const passwordPlain = 'BurstSafe#2026!';
  const passwordHash = await bcrypt.hash(passwordPlain, 4);

  const users = new Map<string, any>([
    [
      userId,
      {
        id: userId,
        email: 'burst@mtslab.test',
        name: 'Burst Test',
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
  seedApprovedDevice(approvedDevices, userId, 'dev-burst');

  const loginIpAttempts = new Map<string, { failedAttempts: number; lockoutUntil: number | null }>();
  const loginAcctAttempts = new Map<string, { windowStart: number; failedAttempts: number; lockoutUntil: number | null }>();
  const loginReservations = new Map<string, LoginReservation>();

  const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
  const origRpc = (supabaseAdmin as any).rpc?.bind(supabaseAdmin);
  const origCompare = bcrypt.compare;
  const prevVercel = process.env.VERCEL;
  process.env.VERCEL = '1';

  let bcryptCalls = 0;
  let artificialBcryptDelayMs = 0;
  (bcrypt as any).compare = async (data: string | Buffer, encrypted: string) => {
    bcryptCalls += 1;
    if (artificialBcryptDelayMs > 0) {
      await new Promise((r) => setTimeout(r, artificialBcryptDelayMs));
    }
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

  (supabaseAdmin as any).rpc = createMockRpc({
    otps: new Map(),
    loginIpAttempts,
    loginAcctAttempts,
    loginReservations,
  });

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  const postLogin = (ip: string, password: string) =>
    fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        'X-Requested-With': 'XMLHttpRequest',
        'x-device-identifier': 'dev-burst',
        'x-vercel-forwarded-for': ip,
      },
      body: JSON.stringify({
        email: 'burst@mtslab.test',
        password,
        deviceIdentifier: 'dev-burst',
      }),
    });

  const resetState = () => {
    resetRateLimitBuckets();
    loginIpAttempts.clear();
    loginAcctAttempts.clear();
    loginReservations.clear();
    bcryptCalls = 0;
    artificialBcryptDelayMs = 0;
  };

  try {
    // 1. Successful logins must not add to either counter or leave reservations behind
    resetState();
    for (let i = 0; i < 12; i++) {
      const res = await postLogin('198.51.100.1', passwordPlain);
      assert.equal(res.status, 200);
    }
    assert.equal(loginIpAttempts.size, 0, 'Successful logins must not create/increment per-IP counter');
    assert.equal(loginAcctAttempts.size, 0, 'Successful logins must not create/increment account-wide counter');
    assert.equal(loginReservations.size, 0, 'All reservations must be released after success');

    // 2. Sequential: 9 wrong attempts, then 10th CORRECT attempt MUST succeed without bumping account counter
    resetState();
    for (let i = 1; i <= 9; i++) {
      const res = await postLogin('198.51.100.2', 'Wrong#1');
      assert.equal(res.status, 401, `Attempt ${i} should return 401`);
    }
    assert.equal(bcryptCalls, 9);
    const tenthSuccess = await postLogin('198.51.100.2', passwordPlain);
    assert.equal(tenthSuccess.status, 200, 'Correct password on the 10th attempt must succeed');
    assert.equal(bcryptCalls, 10);
    assert.equal(loginIpAttempts.has(`${userId}:198.51.100.2`), false, 'Per-IP counter must be cleared on success');
    assert.equal(loginAcctAttempts.get(userId)?.failedAttempts, 9, '10th successful login must not add to account-wide counter');
    assert.equal(loginReservations.size, 0);

    // 3. Sequential: 10 wrong attempts lock IP; 11th attempt (even with correct password) is refused BEFORE bcrypt
    resetState();
    for (let i = 1; i <= 9; i++) {
      assert.equal((await postLogin('198.51.100.3', 'Wrong#2')).status, 401);
    }
    assert.equal((await postLogin('198.51.100.3', 'Wrong#2')).status, 429, '10th wrong attempt locks IP');
    assert.equal(bcryptCalls, 10);
    const eleventh = await postLogin('198.51.100.3', passwordPlain);
    assert.equal(eleventh.status, 429, '11th attempt must be refused');
    assert.equal(bcryptCalls, 10, '11th attempt must NOT call bcrypt.compare');

    // 4. Crashed request: expired reservation must NOT hold a slot; active reservation holds slot until expiry
    resetState();
    loginIpAttempts.set(`${userId}:198.51.100.4`, { failedAttempts: 9, lockoutUntil: null });
    loginReservations.set('crashed-stale-lease', {
      id: 'crashed-stale-lease',
      userId,
      ipAddress: '198.51.100.4',
      expiresAt: Date.now() - 1000,
      createdAt: Date.now() - 31_000,
    });
    const afterStaleLease = await postLogin('198.51.100.4', passwordPlain);
    assert.equal(afterStaleLease.status, 200, 'Expired reservation from crashed request must be reclaimed');
    assert.equal(loginReservations.size, 0);

    // Active (non-expired) reservation at 9 failures blocks the 11th slot without calling bcrypt
    loginIpAttempts.set(`${userId}:198.51.100.4`, { failedAttempts: 9, lockoutUntil: null });
    loginReservations.set('active-inflight-lease', {
      id: 'active-inflight-lease',
      userId,
      ipAddress: '198.51.100.4',
      expiresAt: Date.now() + 30_000,
      createdAt: Date.now(),
    });
    bcryptCalls = 0;
    const blockedByActiveLease = await postLogin('198.51.100.4', passwordPlain);
    assert.equal(blockedByActiveLease.status, 429, 'Active 10th in-flight slot must block 11th attempt');
    assert.equal(bcryptCalls, 0, 'Blocked burst request must NOT run bcrypt.compare');

    // 5. Parallel burst (same IP): 25 simultaneous wrong attempts -> ONLY 10 run bcrypt, 15 refused before bcrypt
    resetState();
    artificialBcryptDelayMs = 80;
    const burstSameIp = await Promise.all(
      Array.from({ length: 25 }, () => postLogin('198.51.100.10', 'WrongBurst#1'))
    );
    assert.equal(bcryptCalls, 10, 'Parallel burst from one IP must check at most 10 passwords');
    assert.equal(burstSameIp.filter((r) => r.status === 401).length, 9);
    assert.equal(burstSameIp.filter((r) => r.status === 429).length, 16);
    assert.equal(loginIpAttempts.get(`${userId}:198.51.100.10`)?.failedAttempts, 10);
    assert.equal(loginReservations.size, 0, 'No reservations leaked after parallel burst');

    // 6. Parallel burst (account-wide): 60 simultaneous wrong attempts across 12 IPs (5 each) -> ONLY 50 run bcrypt
    resetState();
    artificialBcryptDelayMs = 80;
    const burstMultiIp = await Promise.all(
      Array.from({ length: 60 }, (_, idx) => postLogin(`198.51.101.${1 + (idx % 12)}`, 'WrongMulti#1'))
    );
    assert.equal(bcryptCalls, 50, 'Parallel burst across multiple IPs must check at most 50 passwords');
    assert.equal(burstMultiIp.filter((r) => r.status === 401).length, 49);
    assert.equal(burstMultiIp.filter((r) => r.status === 429).length, 11);
    assert.equal(loginAcctAttempts.get(userId)?.failedAttempts, 50);
    assert.equal(loginReservations.size, 0, 'No reservations leaked after multi-IP burst');

    // 7. Parallel burst of 10 from 1 IP (9 wrong + 1 correct) -> all 10 checked, correct password succeeds!
    resetState();
    artificialBcryptDelayMs = 60;
    const burstWithCorrect = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        postLogin('198.51.100.20', idx === 9 ? passwordPlain : 'WrongOne#1')
      )
    );
    assert.equal(bcryptCalls, 10, 'All 10 attempts in the burst must be checked');
    assert.equal(burstWithCorrect.filter((r) => r.status === 200).length, 1, 'Correct password in 10-attempt burst must succeed');
    assert.equal(burstWithCorrect.filter((r) => r.status === 401).length, 9);
    assert.equal(loginAcctAttempts.get(userId)?.failedAttempts, 9, 'Successful login must not add to account-wide counter');
    assert.equal(loginReservations.size, 0);
  } finally {
    (bcrypt as any).compare = origCompare;
    (supabaseAdmin as any).from = origFrom;
    (supabaseAdmin as any).rpc = origRpc;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    resetRateLimitBuckets();
    await new Promise<void>((resolve) => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      server.close(() => resolve());
    });
  }
});
