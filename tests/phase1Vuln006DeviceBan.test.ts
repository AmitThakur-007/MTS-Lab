import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { supabaseAdmin } from '../api/_server/config/supabase';
import { resetRateLimitBuckets } from '../api/_server/utils/securityHelpers';
import { createMockRpc, seedApprovedDevice } from './helpers/phase1MockRpc';
import { hashOtpCode } from '../api/_server/utils/otpHash';

interface DeviceTestState {
  users: Map<string, any>;
  sessions: Map<string, any>;
  approvedDevices: Map<string, any>;
  otps: Map<string, any>;
}

function createMockDb(state: DeviceTestState) {
  const tableMap: Record<string, Map<string, any>> = {
    User: state.users,
    Session: state.sessions,
    ApprovedDevice: state.approvedDevices,
    OTPVerification: state.otps,
    LoginActivity: new Map(),
    AuditLog: new Map(),
  };

  return (table: string) => {
    const store = tableMap[table] || new Map<string, any>();
    const filters: Array<(row: any) => boolean> = [];
    let updateData: any = null;
    let isDelete = false;
    let limitCount: number | null = null;

    const execute = () => {
      let matched = Array.from(store.values()).filter((row) => filters.every((fn) => fn(row)));
      if (limitCount !== null) matched = matched.slice(0, limitCount);

      if (isDelete) {
        const deleted = matched.map((r) => ({ ...r }));
        for (const r of matched) store.delete(r.id);
        return { data: deleted, error: null };
      }

      if (updateData) {
        const updated = matched.map((r) => {
          Object.assign(r, updateData);
          return { ...r };
        });
        return { data: updated, error: null };
      }

      const enriched = matched.map((r) => {
        const copy = { ...r };
        if (table === 'ApprovedDevice' && r.userId && state.users.has(r.userId)) {
          const u = state.users.get(r.userId);
          copy.user = { id: u.id, name: u.name, email: u.email, role: u.role };
        }
        return copy;
      });
      return { data: enriched, error: null };
    };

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
            return false;
          })
        );
        return chain;
      },
      gt: () => chain,
      gte: () => chain,
      order: () => chain,
      limit: (n: number) => {
        limitCount = n;
        return chain;
      },
      insert: (docs: any[]) => {
        const inserted = docs.map((d) => {
          const row = { id: d.id || uuidv4(), ...d };
          store.set(row.id, row);
          return { ...row };
        });
        return {
          data: inserted,
          error: null,
          select: () => ({ single: async () => ({ data: inserted[0], error: null }) }),
        };
      },
      update: (payload: any) => {
        updateData = payload;
        return chain;
      },
      delete: () => {
        isDelete = true;
        return chain;
      },
      maybeSingle: async () => ({ data: execute().data[0] || null, error: null }),
      single: async () => {
        const first = execute().data[0] || null;
        return { data: first, error: first ? null : { code: 'PGRST116' } };
      },
      then: (resolve: any, reject: any) => Promise.resolve(execute()).then(resolve, reject),
    };

    return chain;
  };
}

test('VULN-006: Device ban enforcement cannot be bypassed via header omission or spoofing', async (t) => {
  resetRateLimitBuckets();
  const state: DeviceTestState = {
    users: new Map(),
    sessions: new Map(),
    approvedDevices: new Map(),
    otps: new Map(),
  };

  const originalFrom = supabaseAdmin.from;
  const originalRpc = (supabaseAdmin as any).rpc;
  (supabaseAdmin as any).from = createMockDb(state);
  (supabaseAdmin as any).rpc = createMockRpc({ otps: state.otps });

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, resolve));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const adminId = '11111111-1111-4111-8111-111111111111';
    const techId = '22222222-2222-4222-8222-222222222222';
    const pwdHash = await bcrypt.hash('Pass#2026!', 10);

    state.users.set(adminId, {
      id: adminId,
      email: 'admin@mtslab.test',
      name: 'Admin User',
      role: 'ADMIN',
      password: pwdHash,
      accountStatus: 'ACTIVE',
      isActive: true,
      twoFactorEnabled: false,
      tokenVersion: 1,
      deletedAt: null,
    });
    state.users.set(techId, {
      id: techId,
      email: 'tech@mtslab.test',
      name: 'Tech User',
      role: 'TECHNICIAN',
      password: pwdHash,
      accountStatus: 'ACTIVE',
      isActive: true,
      twoFactorEnabled: false,
      tokenVersion: 1,
      deletedAt: null,
    });
    seedApprovedDevice(state.approvedDevices, adminId, 'admin-dev-001');
    seedApprovedDevice(state.approvedDevices, techId, 'device-ban-target-001');
    seedApprovedDevice(state.approvedDevices, techId, 'device-safe-002');
    seedApprovedDevice(state.approvedDevices, techId, 'device-revoke-003');

    await t.test('Blocked device fails with 403 even when x-device-identifier header is omitted or spoofed', async () => {
      // Log in from device-1 (creates APPROVED device + session bound to device-1)
      const login1 = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'tech@mtslab.test',
          password: 'Pass#2026!',
          deviceIdentifier: 'device-ban-target-001',
        }),
      });
      assert.equal(login1.status, 200);
      const body1 = (await login1.json()) as any;

      // Also log in from a second approved device (device-2)
      const login2 = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'tech@mtslab.test',
          password: 'Pass#2026!',
          deviceIdentifier: 'device-safe-002',
        }),
      });
      assert.equal(login2.status, 200);
      const body2 = (await login2.json()) as any;

      // Mark device-1 as BLOCKED directly in ApprovedDevice (simulating pre-existing session before cleanup)
      const dev1Entry = Array.from(state.approvedDevices.values()).find(
        (d) => d.userId === techId && d.deviceIdentifier === 'device-ban-target-001'
      );
      assert.ok(dev1Entry);
      dev1Entry.status = 'BLOCKED';

      // 1) Matching banned header -> 403 DeviceBlocked
      // Re-seed session check cleanly across 3 bypass vectors using a helper session clone
      const originalSess = Array.from(state.sessions.values()).find(
        (s) => s.deviceIdentifier === 'device-ban-target-001'
      );
      assert.ok(originalSess);
      const sessSnapshot = { ...originalSess };

      const resWithBannedHeader = await fetch(`${baseUrl}/api/auth/me`, {
        headers: {
          Authorization: `Bearer ${body1.token}`,
          'x-device-identifier': 'device-ban-target-001',
        },
      });
      assert.equal(resWithBannedHeader.status, 403);
      assert.equal(((await resWithBannedHeader.json()) as any).error, 'DeviceBlocked');

      // 2) Omitted header bypass attempt -> 403 DeviceBlocked (session.deviceIdentifier is still checked!)
      state.sessions.set(sessSnapshot.id, { ...sessSnapshot });
      const resOmittedHeader = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${body1.token}` },
      });
      assert.equal(resOmittedHeader.status, 403);
      assert.equal(((await resOmittedHeader.json()) as any).error, 'DeviceBlocked');

      // 3) Rotated/spoofed header bypass attempt -> 403 DeviceBlocked
      state.sessions.set(sessSnapshot.id, { ...sessSnapshot });
      const resSpoofedHeader = await fetch(`${baseUrl}/api/auth/me`, {
        headers: {
          Authorization: `Bearer ${body1.token}`,
          'x-device-identifier': 'spoofed-new-device-999',
        },
      });
      assert.equal(resSpoofedHeader.status, 403);
      assert.equal(((await resSpoofedHeader.json()) as any).error, 'DeviceBlocked');

      // 4) Refresh endpoint also blocks banned device without header
      state.sessions.set(sessSnapshot.id, { ...sessSnapshot });
      const refreshBlocked = await fetch(`${baseUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: body1.refreshToken }),
      });
      assert.equal(refreshBlocked.status, 403);
      assert.equal(((await refreshBlocked.json()) as any).error, 'DeviceBlocked');

      // 5) Approved second device continues working cleanly
      const okRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: {
          Authorization: `Bearer ${body2.token}`,
          'x-device-identifier': 'device-safe-002',
        },
      });
      assert.equal(okRes.status, 200);
    });

    await t.test('Admin device revoke & delete immediately terminate active sessions and block 2FA verify', async () => {
      const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'admin@mtslab.test',
          password: 'Pass#2026!',
          deviceIdentifier: 'admin-dev-001',
        }),
      });
      assert.equal(adminLogin.status, 200);
      const { token: adminToken } = (await adminLogin.json()) as any;

      const techLogin = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'tech@mtslab.test',
          password: 'Pass#2026!',
          deviceIdentifier: 'device-revoke-003',
        }),
      });
      assert.equal(techLogin.status, 200);
      const { token: techToken, refreshToken: techRefresh } = (await techLogin.json()) as any;

      const dev3 = Array.from(state.approvedDevices.values()).find(
        (d) => d.userId === techId && d.deviceIdentifier === 'device-revoke-003'
      );
      assert.ok(dev3);

      // Admin revokes device-3
      const revokeRes = await fetch(`${baseUrl}/api/security/devices/${dev3.id}/revoke`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
          'x-device-identifier': 'admin-dev-001',
        },
        body: JSON.stringify({ reason: 'Lost hardware' }),
      });
      assert.equal(revokeRes.status, 200);

      // Active access and refresh tokens for device-3 are immediately rejected
      const meAfterRevoke = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Authorization: `Bearer ${techToken}` },
      });
      assert.equal(meAfterRevoke.status, 401);

      const refreshAfterRevoke = await fetch(`${baseUrl}/api/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: techRefresh }),
      });
      assert.equal(refreshAfterRevoke.status, 401);

      // Blocked device cannot verify 2FA OTP to mint new tokens
      const ticketId = uuidv4();
      const otpCode = '654321';
      state.otps.set(ticketId, {
        id: ticketId,
        userId: techId,
        email: 'tech@mtslab.test',
        codeHash: hashOtpCode(otpCode, 'LOGIN_2FA'),
        purpose: 'LOGIN_2FA',
        expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        isUsed: false,
        attempts: 0,
      });

      const verifyRes = await fetch(`${baseUrl}/api/auth/2fa/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mfaTicket: ticketId,
          code: otpCode,
          deviceIdentifier: 'device-revoke-003',
        }),
      });
      assert.equal(verifyRes.status, 403);
      assert.equal(((await verifyRes.json()) as any).error, 'DeviceBlocked');

      // Admin deletes device-safe-002 -> its active sessions are terminated
      const dev2 = Array.from(state.approvedDevices.values()).find(
        (d) => d.userId === techId && d.deviceIdentifier === 'device-safe-002'
      );
      assert.ok(dev2);
      const delRes = await fetch(`${baseUrl}/api/security/devices/${dev2.id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'x-device-identifier': 'admin-dev-001',
        },
      });
      assert.equal(delRes.status, 200);
      const remainingDev2Sessions = Array.from(state.sessions.values()).filter(
        (s) => s.userId === techId && s.deviceIdentifier === 'device-safe-002'
      );
      assert.equal(remainingDev2Sessions.length, 0);
    });
  } finally {
    (supabaseAdmin as any).from = originalFrom;
    (supabaseAdmin as any).rpc = originalRpc;
    await new Promise<void>((resolve) => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      server.close(() => resolve());
    });
  }
});
