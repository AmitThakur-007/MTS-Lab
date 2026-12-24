import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import nodemailer from 'nodemailer';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { config, supabaseAdmin, supabasePublic } from '../api/_server/config/supabase';
import { invalidateAuthCache } from '../api/_server/middleware/auth';
import { resetRateLimitBuckets } from '../api/_server/utils/securityHelpers';
import { createMockRpc, seedApprovedDevice } from './helpers/phase1MockRpc';

interface MockDbState {
  users: Map<string, any>;
  sessions: Map<string, any>;
  otps: Map<string, any>;
  approvedDevices: Map<string, any>;
  supaPasswords: Map<string, string>;
  updateUserByIdCalls: Array<{ uid: string; attrs: any }>;
  failNextSupaUpdate: string | null;
  failCreateUser: boolean;
}

function createTableQuery(tableName: string, rowsMap: Map<string, any>) {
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
    if (limitCount !== null) {
      matched = matched.slice(0, limitCount);
    }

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
    insert: async (docs: any[]) => {
      const inserted: any[] = [];
      for (const doc of docs) {
        const row = { id: doc.id || uuidv4(), ...doc };
        rowsMap.set(row.id, row);
        inserted.push({ ...row });
      }
      return {
        data: inserted,
        error: null,
        select: () => ({
          single: async () => ({ data: inserted[0], error: null }),
        }),
      };
    },
    // Support `.insert([...]).select(...).single()` chaining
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

  // Fix insert so both `await from().insert([...])` AND `await from().insert([...]).select().single()` work
  chain.insert = (docs: any[]) => {
    const inserted: any[] = [];
    for (const doc of docs) {
      const row = { id: doc.id || uuidv4(), ...doc };
      rowsMap.set(row.id, row);
      inserted.push({ ...row });
    }
    const insertChain: any = {
      select: () => ({
        single: async () => ({ data: inserted[0], error: null }),
        maybeSingle: async () => ({ data: inserted[0] || null, error: null }),
        then: (resolve: any, reject: any) => Promise.resolve({ data: inserted, error: null }).then(resolve, reject),
      }),
      then: (resolve: any, reject: any) => Promise.resolve({ data: inserted, error: null }).then(resolve, reject),
    };
    return insertChain;
  };

  return chain;
}

async function withMockedPasswordEnv(fn: (state: MockDbState, capturedOtps: string[]) => Promise<void>) {
  invalidateAuthCache();
  resetRateLimitBuckets();

  const state: MockDbState = {
    users: new Map(),
    sessions: new Map(),
    otps: new Map(),
    approvedDevices: new Map(),
    supaPasswords: new Map(),
    updateUserByIdCalls: [],
    failNextSupaUpdate: null,
    failCreateUser: false,
  };
  const capturedOtps: string[] = [];

  const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
  const origRpc = (supabaseAdmin as any).rpc?.bind(supabaseAdmin);
  const origUpdateUserById = supabaseAdmin.auth.admin.updateUserById.bind(supabaseAdmin.auth.admin);
  const origCreateUser = supabaseAdmin.auth.admin.createUser.bind(supabaseAdmin.auth.admin);
  const origSignIn = supabasePublic.auth.signInWithPassword.bind(supabasePublic.auth);
  const origCreateTransport = nodemailer.createTransport;
  const origEnv = {
    SMTP_HOST: process.env.SMTP_HOST,
    SMTP_USER: process.env.SMTP_USER,
    SMTP_PASS: process.env.SMTP_PASS,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
  };

  process.env.RESEND_API_KEY = '';
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_USER = `test-${Date.now()}-${Math.random().toString(36).slice(2)}@mtslab.local`;
  process.env.SMTP_PASS = `mock-smtp-pass-${Math.random()}`;

  (nodemailer as any).createTransport = () => ({
    sendMail: async (opts: any) => {
      const m = /(\d{6})/.exec(String(opts.html || opts.text || ''));
      if (m) capturedOtps.push(m[1]);
      return { messageId: `mock-${Date.now()}` };
    },
  });

  (supabaseAdmin as any).from = (table: string) => {
    if (table === 'User') return createTableQuery(table, state.users);
    if (table === 'Session') return createTableQuery(table, state.sessions);
    if (table === 'OTPVerification') return createTableQuery(table, state.otps);
    if (table === 'ApprovedDevice') return createTableQuery(table, state.approvedDevices);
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
  (supabaseAdmin as any).rpc = createMockRpc({ otps: state.otps });

  (supabaseAdmin.auth.admin as any).updateUserById = async (uid: string, attrs: any) => {
    state.updateUserByIdCalls.push({ uid, attrs });
    if (state.failNextSupaUpdate) {
      const msg = state.failNextSupaUpdate;
      state.failNextSupaUpdate = null;
      return { data: { user: null }, error: { message: msg } };
    }
    if (attrs?.password && state.supaPasswords.has(uid)) {
      state.supaPasswords.set(uid, attrs.password);
    }
    return { data: { user: { id: uid } }, error: null };
  };

  (supabaseAdmin.auth.admin as any).createUser = async (attrs: any) => {
    if (state.failCreateUser) {
      return { data: { user: null }, error: { message: 'Supabase Auth unavailable' } };
    }
    const uid = uuidv4();
    if (attrs?.password) state.supaPasswords.set(uid, attrs.password);
    return { data: { user: { id: uid, email: attrs.email } }, error: null };
  };

  // Simulate worst-case stale Supabase Auth credential store: returns success for whatever is in supaPasswords
  (supabasePublic.auth as any).signInWithPassword = async ({ email, password }: any) => {
    const user = Array.from(state.users.values()).find((u) => u.email === String(email).toLowerCase());
    if (user?.supabaseUid && state.supaPasswords.get(user.supabaseUid) === password) {
      return { data: { user: { id: user.supabaseUid, email: user.email } }, error: null };
    }
    return { data: { user: null }, error: { message: 'Invalid login credentials' } };
  };

  try {
    await fn(state, capturedOtps);
  } finally {
    (supabaseAdmin as any).from = origFrom;
    (supabaseAdmin as any).rpc = origRpc;
    (supabaseAdmin.auth.admin as any).updateUserById = origUpdateUserById;
    (supabaseAdmin.auth.admin as any).createUser = origCreateUser;
    (supabasePublic.auth as any).signInWithPassword = origSignIn;
    (nodemailer as any).createTransport = origCreateTransport;
    process.env.SMTP_HOST = origEnv.SMTP_HOST;
    process.env.SMTP_USER = origEnv.SMTP_USER;
    process.env.SMTP_PASS = origEnv.SMTP_PASS;
    process.env.RESEND_API_KEY = origEnv.RESEND_API_KEY;
    invalidateAuthCache();
    resetRateLimitBuckets();
  }
}

test('VULN-001: Password change and reset synchronization across local DB and Supabase Auth', async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    await t.test('Self-service password change syncs supabaseUid, blocks old password login, and handles Supabase rollback', async () => {
      await withMockedPasswordEnv(async (state, capturedOtps) => {
        const userId = '11111111-1111-4111-8111-111111111111';
        const supabaseUid = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
        const oldPwd = 'OldPass#2026!';
        const newPwd = 'NewPass#2026!';
        const hash = await bcrypt.hash(oldPwd, 10);

        state.users.set(userId, {
          id: userId,
          supabaseUid,
          email: 'staff1@mtslab.test',
          name: 'Staff One',
          role: 'TECHNICIAN',
          password: hash,
          accountStatus: 'ACTIVE',
          isActive: true,
          emailVerified: true,
          twoFactorEnabled: false,
          tokenVersion: 1,
          deletedAt: null,
        });
        state.supaPasswords.set(supabaseUid, oldPwd);
        seedApprovedDevice(state.approvedDevices, userId, 'dev-1');

        // Login with initial password
        const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'staff1@mtslab.test', password: oldPwd, deviceIdentifier: 'dev-1' }),
        });
        assert.equal(loginRes.status, 200);
        const loginBody = (await loginRes.json()) as any;
        const accessToken = loginBody.token;
        assert.equal(state.sessions.size, 1);

        // 1) Simulate Supabase failure on password-change/confirm -> must return 502 and rollback User.password
        const reqFailRes = await fetch(`${baseUrl}/api/auth/password-change/request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`, 'x-device-identifier': 'dev-1' },
          body: JSON.stringify({ currentPassword: oldPwd, newPassword: newPwd }),
        });
        assert.equal(reqFailRes.status, 200);
        const { pwdTicket: ticketFail } = (await reqFailRes.json()) as any;
        const codeFail = capturedOtps.pop()!;
        assert.ok(codeFail);

        state.failNextSupaUpdate = 'Auth provider error';
        const confirmFailRes = await fetch(`${baseUrl}/api/auth/password-change/confirm`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`, 'x-device-identifier': 'dev-1' },
          body: JSON.stringify({ pwdTicket: ticketFail, code: codeFail }),
        });
        assert.equal(confirmFailRes.status, 502, 'Supabase failure must NOT return false 200 success');
        assert.equal(
          await bcrypt.compare(oldPwd, state.users.get(userId).password),
          true,
          'Local User.password must roll back to previous hash when Supabase update fails'
        );

        // 2) Normal successful password change -> updates both local hash & supabaseUid, revokes sessions, bumps tokenVersion
        const reqOkRes = await fetch(`${baseUrl}/api/auth/password-change/request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`, 'x-device-identifier': 'dev-1' },
          body: JSON.stringify({ currentPassword: oldPwd, newPassword: newPwd }),
        });
        assert.equal(reqOkRes.status, 200);
        const { pwdTicket: ticketOk } = (await reqOkRes.json()) as any;
        const codeOk = capturedOtps.pop()!;

        const confirmOkRes = await fetch(`${baseUrl}/api/auth/password-change/confirm`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}`, 'x-device-identifier': 'dev-1' },
          body: JSON.stringify({ pwdTicket: ticketOk, code: codeOk }),
        });
        assert.equal(confirmOkRes.status, 200);

        const lastCall = state.updateUserByIdCalls[state.updateUserByIdCalls.length - 1];
        assert.equal(lastCall.uid, supabaseUid, 'Must call updateUserById with supabaseUid, NOT local User.id');
        assert.equal(lastCall.attrs.password, newPwd);
        assert.equal(state.supaPasswords.get(supabaseUid), newPwd);
        assert.equal(state.sessions.size, 0, 'Existing sessions must be revoked');
        assert.equal(state.users.get(userId).tokenVersion, 2, 'tokenVersion must increment');

        // Even if Supabase Auth were stale with oldPwd, login with oldPwd MUST return 401
        state.supaPasswords.set(supabaseUid, oldPwd);
        const oldLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'staff1@mtslab.test', password: oldPwd, deviceIdentifier: 'dev-1' }),
        });
        assert.equal(oldLoginRes.status, 401, 'Old password must return 401 even if Supabase fallback is stale');

        const newLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'staff1@mtslab.test', password: newPwd, deviceIdentifier: 'dev-1' }),
        });
        assert.equal(newLoginRes.status, 200, 'New password must log in cleanly');
      });
    });

    await t.test('Admin password reset (PATCH /api/users/:id) uses supabaseUid, rolls back on error, and blocks old password', async () => {
      await withMockedPasswordEnv(async (state) => {
        const adminId = '22222222-2222-4222-8222-222222222222';
        const targetId = '33333333-3333-4333-8333-333333333333';
        const targetSupaUid = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
        const oldPwd = 'TargetOld#2026!';
        const adminNewPwd = 'AdminSet#2026!';

        state.users.set(adminId, {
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
        state.users.set(targetId, {
          id: targetId,
          supabaseUid: targetSupaUid,
          email: 'tech2@mtslab.test',
          name: 'Tech Two',
          role: 'TECHNICIAN',
          password: await bcrypt.hash(oldPwd, 10),
          accountStatus: 'ACTIVE',
          isActive: true,
          twoFactorEnabled: false,
          tokenVersion: 1,
          deletedAt: null,
        });
        state.supaPasswords.set(targetSupaUid, oldPwd);
        seedApprovedDevice(state.approvedDevices, adminId, 'adm-dev');
        seedApprovedDevice(state.approvedDevices, targetId, 't-dev');

        const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'admin@mtslab.test', password: 'AdminPass#2026!', deviceIdentifier: 'adm-dev' }),
        });
        const { token: adminToken } = (await adminLogin.json()) as any;

        // 1) Simulate Supabase failure on admin reset
        state.failNextSupaUpdate = 'Supabase timeout';
        const failPatchRes = await fetch(`${baseUrl}/api/users/${targetId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`, 'x-device-identifier': 'adm-dev' },
          body: JSON.stringify({ password: adminNewPwd }),
        });
        assert.equal(failPatchRes.status, 502);
        assert.equal(
          await bcrypt.compare(oldPwd, state.users.get(targetId).password),
          true,
          'Target password must roll back when Supabase update fails'
        );

        // 2) Successful admin password reset
        const okPatchRes = await fetch(`${baseUrl}/api/users/${targetId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`, 'x-device-identifier': 'adm-dev' },
          body: JSON.stringify({ password: adminNewPwd }),
        });
        assert.equal(okPatchRes.status, 200);

        const lastCall = state.updateUserByIdCalls[state.updateUserByIdCalls.length - 1];
        assert.equal(lastCall.uid, targetSupaUid, 'Admin reset must pass target.supabaseUid, NOT target.id');
        assert.notEqual(lastCall.uid, targetId);
        assert.equal(state.users.get(targetId).tokenVersion, 2);

        const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'tech2@mtslab.test', password: oldPwd, deviceIdentifier: 't-dev' }),
        });
        assert.equal(oldLogin.status, 401);

        const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'tech2@mtslab.test', password: adminNewPwd, deviceIdentifier: 't-dev' }),
        });
        assert.equal(newLogin.status, 200);
      });
    });

    await t.test('Recovery password reset (/api/auth/reset-password) syncs supabaseUid and rolls back on failure', async () => {
      await withMockedPasswordEnv(async (state) => {
        const userId = '44444444-4444-4444-8444-444444444444';
        const supabaseUid = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
        const oldPwd = 'RecoverOld#2026!';
        const newPwd = 'RecoverNew#2026!';

        state.users.set(userId, {
          id: userId,
          supabaseUid,
          email: 'rec@mtslab.test',
          name: 'Recover User',
          role: 'MANAGER',
          password: await bcrypt.hash(oldPwd, 10),
          accountStatus: 'ACTIVE',
          isActive: true,
          twoFactorEnabled: false,
          tokenVersion: 1,
          deletedAt: null,
        });
        state.supaPasswords.set(supabaseUid, oldPwd);
        seedApprovedDevice(state.approvedDevices, userId, 'r-dev');

        const makeResetToken = () => {
          const tokenId = uuidv4();
          state.otps.set(tokenId, {
            id: tokenId,
            userId,
            email: 'rec@mtslab.test',
            purpose: 'PASSWORD_RESET_TOKEN',
            isUsed: false,
            expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
          });
          return jwt.sign({ userId, tokenId, purpose: 'RESET_PASSWORD' }, config.jwtSecret, { expiresIn: '10m' });
        };

        // Failure case
        state.failNextSupaUpdate = 'Supabase unreachable';
        const failRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ resetToken: makeResetToken(), newPassword: newPwd }),
        });
        assert.equal(failRes.status, 502);
        assert.equal(await bcrypt.compare(oldPwd, state.users.get(userId).password), true);

        // Success case
        const okRes = await fetch(`${baseUrl}/api/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ resetToken: makeResetToken(), newPassword: newPwd }),
        });
        assert.equal(okRes.status, 200);
        assert.equal(state.supaPasswords.get(supabaseUid), newPwd);
        assert.equal(state.users.get(userId).tokenVersion, 2);

        const oldLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'rec@mtslab.test', password: oldPwd, deviceIdentifier: 'r-dev' }),
        });
        assert.equal(oldLogin.status, 401);

        const newLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'rec@mtslab.test', password: newPwd, deviceIdentifier: 'r-dev' }),
        });
        assert.equal(newLogin.status, 200);
      });
    });

    await t.test('Local-only users without supabaseUid retain supported local-auth behavior across create, change, and reset', async () => {
      await withMockedPasswordEnv(async (state, capturedOtps) => {
        const adminId = '55555555-5555-4555-8555-555555555555';
        state.users.set(adminId, {
          id: adminId,
          email: 'super@mtslab.test',
          name: 'Super',
          role: 'SUPER_ADMIN',
          password: await bcrypt.hash('SuperPass#2026!', 10),
          accountStatus: 'ACTIVE',
          isActive: true,
          twoFactorEnabled: false,
          tokenVersion: 1,
          deletedAt: null,
        });
        seedApprovedDevice(state.approvedDevices, adminId, 's-dev');

        const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'super@mtslab.test', password: 'SuperPass#2026!', deviceIdentifier: 's-dev' }),
        });
        const { token: superToken } = (await adminLogin.json()) as any;

        // Create user while Supabase Auth createUser is unavailable -> must keep supabaseUid: null (not User.id)
        state.failCreateUser = true;
        const createRes = await fetch(`${baseUrl}/api/users`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}`, 'x-device-identifier': 's-dev' },
          body: JSON.stringify({
            name: 'Local Tech',
            email: 'local@mtslab.test',
            password: 'LocalInit#2026!',
            role: 'TECHNICIAN',
            twoFactorEnabled: false,
          }),
        });
        assert.equal(createRes.status, 201);
        const created = (await createRes.json()) as any;
        assert.equal(state.users.get(created.id).supabaseUid, null, 'Local user without Supabase Auth must have null supabaseUid');
        seedApprovedDevice(state.approvedDevices, created.id, 'l-dev');

        // Login works with local password
        const localLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'local@mtslab.test', password: 'LocalInit#2026!', deviceIdentifier: 'l-dev' }),
        });
        assert.equal(localLogin.status, 200);
        const { token: localToken } = (await localLogin.json()) as any;

        // Password change works without calling updateUserById
        const callsBefore = state.updateUserByIdCalls.length;
        const reqChange = await fetch(`${baseUrl}/api/auth/password-change/request`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localToken}`, 'x-device-identifier': 'l-dev' },
          body: JSON.stringify({ currentPassword: 'LocalInit#2026!', newPassword: 'LocalTwo#2026!' }),
        });
        assert.equal(reqChange.status, 200);
        const { pwdTicket } = (await reqChange.json()) as any;
        const confirmChange = await fetch(`${baseUrl}/api/auth/password-change/confirm`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localToken}`, 'x-device-identifier': 'l-dev' },
          body: JSON.stringify({ pwdTicket, code: capturedOtps.pop()! }),
        });
        assert.equal(confirmChange.status, 200);
        assert.equal(state.updateUserByIdCalls.length, callsBefore);

        // Admin reset works for local user without calling updateUserById
        const adminResetRes = await fetch(`${baseUrl}/api/users/${created.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${superToken}`, 'x-device-identifier': 's-dev' },
          body: JSON.stringify({ password: 'LocalThree#2026!' }),
        });
        assert.equal(adminResetRes.status, 200);
        assert.equal(state.updateUserByIdCalls.length, callsBefore);

        const oldLocalLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'local@mtslab.test', password: 'LocalTwo#2026!', deviceIdentifier: 'l-dev' }),
        });
        assert.equal(oldLocalLogin.status, 401);

        const newLocalLogin = await fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: 'local@mtslab.test', password: 'LocalThree#2026!', deviceIdentifier: 'l-dev' }),
        });
        assert.equal(newLocalLogin.status, 200);
      });
    });
  } finally {
    await new Promise<void>((resolve) => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      server.close(() => resolve());
    });
  }
});
