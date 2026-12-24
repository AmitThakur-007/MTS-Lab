import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import { resetRateLimitBuckets } from '../api/_server/utils/securityHelpers';
import { createMockRpc, seedApprovedDevice } from './helpers/phase1MockRpc';

function createTableQuery(rowsMap: Map<string, any>) {
  let filters: Array<(r: any) => boolean> = [];
  let updateData: any = null;
  let isDelete = false;
  let limitCount: number | null = null;
  let orderCol: string | null = null;
  let orderAsc = true;

  const applyFilters = () =>
    Array.from(rowsMap.values()).filter((row) => filters.every((fn) => fn(row)));

  const execute = () => {
    let matched = applyFilters();
    if (orderCol) {
      matched.sort((a, b) => {
        const av = a[orderCol!];
        const bv = b[orderCol!];
        if (av === bv) return 0;
        return orderAsc ? (av > bv ? 1 : -1) : av < bv ? 1 : -1;
      });
    }
    if (limitCount !== null) matched = matched.slice(0, limitCount);

    if (isDelete) {
      const deleted = matched.map((r) => ({ ...r }));
      for (const r of matched) rowsMap.delete(r.id);
      return { data: deleted, error: null };
    }
    if (updateData) {
      const updated: any[] = [];
      for (const r of matched) {
        Object.assign(r, updateData);
        updated.push({ ...r });
      }
      return { data: updated, error: null };
    }
    return { data: matched.map((r) => ({ ...r })), error: null };
  };

  const chain: any = {
    select: () => chain,
    insert: (docs: any[]) => {
      const inserted: any[] = [];
      for (const doc of docs) {
        const row = { id: doc.id || uuidv4(), ...doc };
        rowsMap.set(row.id, row);
        inserted.push({ ...row });
      }
      return {
        select: () => ({
          single: async () => ({ data: inserted[0], error: null }),
          maybeSingle: async () => ({ data: inserted[0] || null, error: null }),
          then: (resolve: any, reject: any) => Promise.resolve({ data: inserted, error: null }).then(resolve, reject),
        }),
        then: (resolve: any, reject: any) => Promise.resolve({ data: inserted, error: null }).then(resolve, reject),
      };
    },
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
    gte: () => chain,
    gt: () => chain,
    in: (col: string, vals: any[]) => {
      filters.push((r) => vals.includes(r[col]));
      return chain;
    },
    or: (expr: string) => {
      const parts = expr.split(',').map((p) => p.trim());
      filters.push((r) =>
        parts.some((p) => {
          const eqMatch = /^(\w+)\.eq\.(.+)$/.exec(p);
          if (eqMatch) return String(r[eqMatch[1]] ?? '') === eqMatch[2];
          const ilikeMatch = /^(\w+)\.ilike\.(.+)$/.exec(p);
          if (ilikeMatch) return String(r[ilikeMatch[1]] ?? '').toLowerCase() === ilikeMatch[2].toLowerCase();
          return false;
        })
      );
      return chain;
    },
    order: (col: string, opts?: { ascending?: boolean }) => {
      orderCol = col;
      orderAsc = opts?.ascending !== false;
      return chain;
    },
    limit: (n: number) => {
      limitCount = n;
      return chain;
    },
    update: (payload: any) => {
      updateData = payload;
      return chain;
    },
    delete: () => {
      isDelete = true;
      return chain;
    },
    single: async () => {
      const res = execute();
      const first = res.data[0] || null;
      return { data: first, error: first ? null : { code: 'PGRST116' } };
    },
    maybeSingle: async () => {
      const res = execute();
      return { data: res.data[0] || null, error: null };
    },
    then: (resolve: any, reject: any) => Promise.resolve(execute()).then(resolve, reject),
  };

  return chain;
}

async function withMockedAuthEnv(
  fn: (db: {
    users: Map<string, any>;
    sessions: Map<string, any>;
    otps: Map<string, any>;
    approvedDevices: Map<string, any>;
    capturedOtps: string[];
  }) => Promise<void>
) {
  resetRateLimitBuckets();
  const db = {
    users: new Map<string, any>(),
    sessions: new Map<string, any>(),
    otps: new Map<string, any>(),
    approvedDevices: new Map<string, any>(),
    capturedOtps: [] as string[],
  };

  const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
  const origRpc = (supabaseAdmin as any).rpc?.bind(supabaseAdmin);
  const origCreateTransport = nodemailer.createTransport;
  const origEnv = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
  };

  process.env.RESEND_API_KEY = '';
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_USER = `jwt-test-${Date.now()}-${Math.random().toString(36).slice(2)}@mtslab.local`;
  process.env.SMTP_PASS = `pass-${Math.random()}`;

  (nodemailer as any).createTransport = () => ({
    sendMail: async (opts: any) => {
      const m = /(\d{6})/.exec(String(opts.html || opts.text || ''));
      if (m) db.capturedOtps.push(m[1]);
      return { messageId: `mock-${Date.now()}` };
    },
  });

  (supabaseAdmin as any).from = (table: string) => {
    if (table === 'User') return createTableQuery(db.users);
    if (table === 'Session') return createTableQuery(db.sessions);
    if (table === 'OTPVerification') return createTableQuery(db.otps);
    if (table === 'ApprovedDevice') return createTableQuery(db.approvedDevices);
    if (table === 'AuditLog' || table === 'LoginActivity') {
      const noop: any = {
        insert: async () => ({ data: [], error: null }),
        select: () => noop,
        eq: () => noop,
        order: () => noop,
        limit: async () => ({ data: [], error: null }),
      };
      return noop;
    }
    return origFrom(table);
  };
  (supabaseAdmin as any).rpc = createMockRpc({ otps: db.otps });

  try {
    await fn(db);
  } finally {
    (supabaseAdmin as any).from = origFrom;
    (supabaseAdmin as any).rpc = origRpc;
    (nodemailer as any).createTransport = origCreateTransport;
    process.env.SMTP_HOST = origEnv.SMTP_HOST;
    process.env.SMTP_USER = origEnv.SMTP_USER;
    process.env.SMTP_PASS = origEnv.SMTP_PASS;
    process.env.RESEND_API_KEY = origEnv.RESEND_API_KEY;
    resetRateLimitBuckets();
  }
}

test('VULN-003: Revocable 15m sid-bound access JWTs, tokenVersion, and cross-instance session invalidation', async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await t.test('Issues 15m JWT with sid & tv, rejects missing sid, and rotates refresh tokens while preserving sid', async () => {
      await withMockedAuthEnv(async (db) => {
        const userId = '11111111-1111-4111-8111-111111111111';
        db.users.set(userId, {
          id: userId,
          email: 'tech@mtslab.test',
          name: 'Tech',
          role: 'TECHNICIAN',
          password: await bcrypt.hash('TechPass#2026!', 10),
          accountStatus: 'ACTIVE',
          isActive: true,
          twoFactorEnabled: false,
          tokenVersion: 1,
          deletedAt: null,
        });
        seedApprovedDevice(db.approvedDevices, userId, 'dev-a');

        const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'tech@mtslab.test', password: 'TechPass#2026!', deviceIdentifier: 'dev-a' }),
        });
        assert.equal(loginRes.status, 200);
        const body = (await loginRes.json()) as any;
        const decoded = jwt.decode(body.token) as any;

        assert.ok(decoded.sid, 'Access JWT must include sid');
        assert.equal(decoded.tv, 1, 'Access JWT must include tv');
        assert.equal(decoded.exp - decoded.iat, 15 * 60, 'Access JWT lifetime must be 15 minutes');
        assert.ok(db.sessions.has(decoded.sid), 'Session row must exist with id matching sid');

        const setCookieHeader = loginRes.headers.get('set-cookie') || '';
        assert.ok(setCookieHeader.includes('Max-Age=900'), 'Access token cookie must use 15-minute Max-Age');

        // Forged JWT without sid must fail 401
        const noSidToken = jwt.sign(
          { id: userId, email: 'tech@mtslab.test', role: 'TECHNICIAN', tv: 1 },
          config.jwtSecret,
          { expiresIn: '15m' }
        );
        const noSidRes = await fetch(`${baseUrl}/api/auth/me`, {
          headers: { Authorization: `Bearer ${noSidToken}` },
        });
        assert.equal(noSidRes.status, 401);

        // Refresh rotation keeps sid and invalidates old refresh token
        const refreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-device-identifier': 'dev-a' },
          body: JSON.stringify({ refreshToken: body.refreshToken }),
        });
        assert.equal(refreshRes.status, 200);
        const refreshBody = (await refreshRes.json()) as any;
        const refreshedDecoded = jwt.decode(refreshBody.token) as any;
        assert.equal(refreshedDecoded.sid, decoded.sid);
        assert.equal(refreshedDecoded.exp - refreshedDecoded.iat, 15 * 60);

        const replayRefreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-device-identifier': 'dev-a' },
          body: JSON.stringify({ refreshToken: body.refreshToken }),
        });
        assert.equal(replayRefreshRes.status, 401);
      });
    });

    await t.test('Plain logout invalidates only the current session; logout-all invalidates all sessions', async () => {
      await withMockedAuthEnv(async (db) => {
        const userId = '22222222-2222-4222-8222-222222222222';
        db.users.set(userId, {
          id: userId,
          email: 'multi@mtslab.test',
          name: 'Multi Device User',
          role: 'RECEPTIONIST',
          password: await bcrypt.hash('MultiPass#2026!', 10),
          accountStatus: 'ACTIVE',
          isActive: true,
          twoFactorEnabled: false,
          tokenVersion: 1,
          deletedAt: null,
        });
        seedApprovedDevice(db.approvedDevices, userId, 'dev-1');
        seedApprovedDevice(db.approvedDevices, userId, 'dev-2');
        seedApprovedDevice(db.approvedDevices, userId, 'dev-3');

        const login1 = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'multi@mtslab.test', password: 'MultiPass#2026!', deviceIdentifier: 'dev-1' }),
        });
        const s1 = (await login1.json()) as any;

        const login2 = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'multi@mtslab.test', password: 'MultiPass#2026!', deviceIdentifier: 'dev-2' }),
        });
        const s2 = (await login2.json()) as any;

        // Logout session 1 -> session 1 token fails immediately (zero local-memory cache grace window), session 2 stays valid
        const logout1 = await fetch(`${baseUrl}/api/auth/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s1.token}`, 'x-device-identifier': 'dev-1' },
          body: JSON.stringify({ refreshToken: s1.refreshToken }),
        });
        assert.equal(logout1.status, 200);

        const me1 = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${s1.token}`, 'x-device-identifier': 'dev-1' } });
        assert.equal(me1.status, 401, 'Logged-out session access token must fail immediately');

        const me2 = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${s2.token}`, 'x-device-identifier': 'dev-2' } });
        assert.equal(me2.status, 200, 'Other device session must remain valid after single-session logout');

        // Login session 3 and call logout-all -> both s2 and s3 fail immediately
        const login3 = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'multi@mtslab.test', password: 'MultiPass#2026!', deviceIdentifier: 'dev-3' }),
        });
        const s3 = (await login3.json()) as any;

        const logoutAllRes = await fetch(`${baseUrl}/api/auth/logout-all`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${s3.token}`, 'x-device-identifier': 'dev-3' },
        });
        assert.equal(logoutAllRes.status, 200);
        assert.equal(db.users.get(userId).tokenVersion, 2);

        const me2AfterAll = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${s2.token}`, 'x-device-identifier': 'dev-2' } });
        const me3AfterAll = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${s3.token}`, 'x-device-identifier': 'dev-3' } });
        assert.equal(me2AfterAll.status, 401);
        assert.equal(me3AfterAll.status, 401);
      });
    });

    await t.test('Password change, deactivation, suspension, and role change invalidate old tokens and work across instances', async () => {
      await withMockedAuthEnv(async (db) => {
        const adminId = '33333333-3333-4333-8333-333333333333';
        const staffId = '44444444-4444-4444-8444-444444444444';

        db.users.set(adminId, {
          id: adminId,
          email: 'admin@mtslab.test',
          name: 'Admin',
          role: 'ADMIN',
          password: await bcrypt.hash('AdminPass#2026!', 10),
          accountStatus: 'ACTIVE',
          isActive: true,
          twoFactorEnabled: false,
          tokenVersion: 1,
          deletedAt: null,
        });
        db.users.set(staffId, {
          id: staffId,
          email: 'staff@mtslab.test',
          name: 'Staff',
          role: 'TECHNICIAN',
          password: await bcrypt.hash('StaffOne#2026!', 10),
          accountStatus: 'ACTIVE',
          isActive: true,
          twoFactorEnabled: false,
          tokenVersion: 1,
          deletedAt: null,
        });
        seedApprovedDevice(db.approvedDevices, adminId, 'adm');
        seedApprovedDevice(db.approvedDevices, staffId, 'stf');

        const adminLogin = (await (
          await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'admin@mtslab.test', password: 'AdminPass#2026!', deviceIdentifier: 'adm' }),
          })
        ).json()) as any;

        const loginStaff = async (pwd: string) =>
          (await (
            await fetch(`${baseUrl}/api/auth/login`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email: 'staff@mtslab.test', password: pwd, deviceIdentifier: 'stf' }),
            })
          ).json()) as any;

        // 1) Password change invalidates previous access token immediately
        const staff1 = await loginStaff('StaffOne#2026!');
        assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${staff1.token}`, 'x-device-identifier': 'stf' } })).status, 200);

        const reqPwd = await fetch(`${baseUrl}/api/auth/password-change/request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staff1.token}`, 'x-device-identifier': 'stf' },
          body: JSON.stringify({ currentPassword: 'StaffOne#2026!', newPassword: 'StaffTwo#2026!' }),
        });
        const { pwdTicket } = (await reqPwd.json()) as any;
        const confirmPwd = await fetch(`${baseUrl}/api/auth/password-change/confirm`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staff1.token}`, 'x-device-identifier': 'stf' },
          body: JSON.stringify({ pwdTicket, code: db.capturedOtps.pop()! }),
        });
        assert.equal(confirmPwd.status, 200);
        assert.equal(
          (await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${staff1.token}`, 'x-device-identifier': 'stf' } })).status,
          401,
          'Previous token must fail immediately after password change'
        );

        // 2) Role change invalidates previous tokens immediately
        const staff2 = await loginStaff('StaffTwo#2026!');
        assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${staff2.token}`, 'x-device-identifier': 'stf' } })).status, 200);

        const roleRes = await fetch(`${baseUrl}/api/users/${staffId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.token}`, 'x-device-identifier': 'adm' },
          body: JSON.stringify({ role: 'LEAD_TECHNICIAN' }),
        });
        assert.equal(roleRes.status, 200);
        assert.equal(
          (await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${staff2.token}`, 'x-device-identifier': 'stf' } })).status,
          401,
          'Old role token must be rejected immediately after role change'
        );

        // 3) Cross-instance simulation: direct DB Session deletion (without touching process memory) rejects token immediately
        const staff3 = await loginStaff('StaffTwo#2026!');
        assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${staff3.token}`, 'x-device-identifier': 'stf' } })).status, 200);
        const sid3 = (jwt.decode(staff3.token) as any).sid;
        db.sessions.delete(sid3);
        assert.equal(
          (await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${staff3.token}`, 'x-device-identifier': 'stf' } })).status,
          401,
          'Cross-instance DB revocation must reject access token immediately without local memory dependency'
        );

        // 4) Account suspension & deactivation reject tokens immediately
        const staff4 = await loginStaff('StaffTwo#2026!');
        const suspendRes = await fetch(`${baseUrl}/api/users/${staffId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.token}`, 'x-device-identifier': 'adm' },
          body: JSON.stringify({ accountStatus: 'SUSPENDED' }),
        });
        assert.equal(suspendRes.status, 200);
        const suspendedCheck = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${staff4.token}`, 'x-device-identifier': 'stf' } });
        assert.ok(suspendedCheck.status === 401 || suspendedCheck.status === 403);

        // Re-activate, login, then deactivate
        await fetch(`${baseUrl}/api/users/${staffId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.token}`, 'x-device-identifier': 'adm' },
          body: JSON.stringify({ accountStatus: 'ACTIVE', isActive: true }),
        });
        const staff5 = await loginStaff('StaffTwo#2026!');
        assert.equal((await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${staff5.token}`, 'x-device-identifier': 'stf' } })).status, 200);

        await fetch(`${baseUrl}/api/users/${staffId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminLogin.token}`, 'x-device-identifier': 'adm' },
          body: JSON.stringify({ isActive: false, accountStatus: 'DISABLED' }),
        });
        const deactivatedCheck = await fetch(`${baseUrl}/api/auth/me`, { headers: { Authorization: `Bearer ${staff5.token}`, 'x-device-identifier': 'stf' } });
        assert.ok(deactivatedCheck.status === 401 || deactivatedCheck.status === 403);
      });
    });

    await t.test('Non-production dev fallback handles Session RLS 42501 cleanly while production and non-RLS errors fail closed', async () => {
      await withMockedAuthEnv(async (db) => {
        const userId = '55555555-5555-4555-8555-555555555555';
        db.users.set(userId, {
          id: userId,
          email: 'devpreview@mtslab.test',
          name: 'Dev Preview User',
          role: 'ADMIN',
          password: await bcrypt.hash('DevPass#2026!', 10),
          accountStatus: 'ACTIVE',
          isActive: true,
          twoFactorEnabled: false,
          tokenVersion: 1,
          deletedAt: null,
        });
        seedApprovedDevice(db.approvedDevices, userId, 'dev-preview');

        const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
        const origNodeEnv = process.env.NODE_ENV;
        let injectedError: any = {
          code: '42501',
          message: 'new row violates row-level security policy for table "Session"',
        };

        (supabaseAdmin as any).from = (table: string) => {
          if (table === 'Session') {
            const chain: any = {
              select: () => chain,
              insert: async () => ({ data: null, error: injectedError }),
              update: () => chain,
              delete: () => chain,
              eq: () => chain,
              gte: () => chain,
              in: () => chain,
              order: () => chain,
              limit: () => chain,
              maybeSingle: async () => ({ data: null, error: null }),
              then: (resolve: any, reject: any) => Promise.resolve({ data: [], error: injectedError }).then(resolve, reject),
            };
            return chain;
          }
          return origFrom(table);
        };

        try {
          // 1) In non-production without service role key, RLS 42501 falls back cleanly across login -> me -> refresh -> sessions -> logout
          process.env.NODE_ENV = 'development';
          const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'devpreview@mtslab.test', password: 'DevPass#2026!', deviceIdentifier: 'dev-preview' }),
          });
          assert.equal(loginRes.status, 200);
          const loginBody = (await loginRes.json()) as any;
          assert.ok(loginBody.token && loginBody.refreshToken);

          const meRes = await fetch(`${baseUrl}/api/auth/me`, {
            headers: { Authorization: `Bearer ${loginBody.token}`, 'x-device-identifier': 'dev-preview' },
          });
          assert.equal(meRes.status, 200);

          const sessionsRes = await fetch(`${baseUrl}/api/auth/sessions`, {
            headers: { Authorization: `Bearer ${loginBody.token}`, 'x-device-identifier': 'dev-preview' },
          });
          assert.equal(sessionsRes.status, 200);
          const sessionsList = (await sessionsRes.json()) as any[];
          assert.equal(sessionsList.length, 1);

          const refreshRes = await fetch(`${baseUrl}/api/auth/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-device-identifier': 'dev-preview' },
            body: JSON.stringify({ refreshToken: loginBody.refreshToken }),
          });
          assert.equal(refreshRes.status, 200);
          const refreshBody = (await refreshRes.json()) as any;

          const replayRes = await fetch(`${baseUrl}/api/auth/refresh`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-device-identifier': 'dev-preview' },
            body: JSON.stringify({ refreshToken: loginBody.refreshToken }),
          });
          assert.equal(replayRes.status, 401);

          const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${refreshBody.token}` },
            body: JSON.stringify({ refreshToken: refreshBody.refreshToken }),
          });
          assert.equal(logoutRes.status, 200);

          const postLogoutMe = await fetch(`${baseUrl}/api/auth/me`, {
            headers: { Authorization: `Bearer ${refreshBody.token}`, 'x-device-identifier': 'dev-preview' },
          });
          assert.equal(postLogoutMe.status, 401);

          // 2) Negative: In production runtime, RLS 42501 MUST NOT fall back (login fails 500)
          process.env.NODE_ENV = 'production';
          const prodLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'devpreview@mtslab.test', password: 'DevPass#2026!', deviceIdentifier: 'dev-preview' }),
          });
          assert.equal(prodLoginRes.status, 500);

          // 3) Negative: Even in development, non-RLS DB errors (e.g. connection failure) MUST fail closed (500)
          process.env.NODE_ENV = 'development';
          injectedError = { code: '08006', message: 'connection failure' };
          const connFailRes = await fetch(`${baseUrl}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: 'devpreview@mtslab.test', password: 'DevPass#2026!', deviceIdentifier: 'dev-preview' }),
          });
          assert.equal(connFailRes.status, 500);
        } finally {
          process.env.NODE_ENV = origNodeEnv;
          (supabaseAdmin as any).from = origFrom;
        }
      });
    });
  } finally {
    await new Promise<void>((resolve) => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      server.close(() => resolve());
    });
  }
});
