import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import { resetRateLimitBuckets } from '../api/_server/utils/securityHelpers';

function createTableQuery(rowsMap: Map<string, any>) {
  let filters: Array<(r: any) => boolean> = [];
  let updateData: any = null;
  let isDelete = false;
  let limitCount: number | null = null;

  const applyFilters = () =>
    Array.from(rowsMap.values()).filter((row) => filters.every((fn) => fn(row)));

  const execute = () => {
    let matched = applyFilters();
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
    order: () => chain,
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

async function withTestServer(fn: (baseUrl: string, tables: Record<string, Map<string, any>>) => Promise<void>) {
  resetRateLimitBuckets();
  const tables: Record<string, Map<string, any>> = {
    User: new Map(),
    AuthSession: new Map(),
    Session: new Map(),
    ApprovedDevice: new Map(),
    Attendance: new Map(),
    AttendanceAuditLog: new Map(),
    AuditLog: new Map(),
    Notification: new Map(),
    Repair: new Map(),
    SiteSetting: new Map(),
  };

  const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
  (supabaseAdmin as any).from = (tableName: string) => {
    if (!tables[tableName]) tables[tableName] = new Map();
    return createTableQuery(tables[tableName]);
  };

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    await fn(baseUrl, tables);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    (supabaseAdmin as any).from = origFrom;
  }
}

function seedUserWithToken(
  tables: Record<string, Map<string, any>>,
  opts: { id: string; email: string; name: string; role: string }
): string {
  const nowIso = new Date().toISOString();
  tables.User.set(opts.id, {
    id: opts.id,
    email: opts.email,
    name: opts.name,
    role: opts.role,
    isActive: true,
    accountStatus: 'APPROVED',
    emailVerified: true,
    twoFactorEnabled: false,
    tokenVersion: 1,
    deletedAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  const sessionId = uuidv4();
  const sessionRow = {
    id: sessionId,
    userId: opts.id,
    deviceIdentifier: null,
    isRevoked: false,
    revokedAt: null,
    expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    createdAt: nowIso,
  };
  tables.Session.set(sessionId, sessionRow);
  tables.AuthSession.set(sessionId, sessionRow);

  return jwt.sign(
    {
      id: opts.id,
      email: opts.email,
      role: opts.role,
      sid: sessionId,
      tv: 1,
    },
    config.jwtSecret,
    { expiresIn: '2h' }
  );
}

function seedPendingAttendance(
  tables: Record<string, Map<string, any>>,
  opts: { id: string; userId: string; date?: string; status?: string; requestStatus?: string }
) {
  const nowIso = new Date().toISOString();
  tables.Attendance.set(opts.id, {
    id: opts.id,
    userId: opts.userId,
    date: opts.date || '2026-12-16',
    status: opts.status || 'PENDING',
    checkInTime: '10:05:00',
    checkOutTime: null,
    markedById: opts.userId,
    markedByName: 'Staff User',
    markedByRole: 'TECHNICIAN',
    markedAt: nowIso,
    method: 'STAFF_SELF_CHECKIN',
    requestStatus: opts.requestStatus || 'PENDING',
    notes: 'Regularization request',
    isArchived: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  });
}

async function withMockedNptWindow(t: any, mode: 'INSIDE_WINDOW' | 'OUTSIDE_WINDOW', fn: () => Promise<void>) {
  // Asia/Kathmandu = UTC+05:45
  // 10:15:00 NPT == 04:30:00 UTC
  // 15:00:00 NPT == 09:15:00 UTC
  const fixedNow =
    mode === 'INSIDE_WINDOW'
      ? Date.UTC(2026, 11, 16, 4, 30, 0)
      : Date.UTC(2026, 11, 16, 9, 15, 0);

  t.mock.timers.enable({ apis: ['Date'], now: fixedNow });
  try {
    await fn();
  } finally {
    t.mock.timers.reset();
  }
}

test('VULN-010: Attendance approval enforces dual control, NPT window, status allowlist, and atomic transitions', async (t) => {
  await t.test('1. Prohibits self-approval and self-rejection (and bypass via /mark or PATCH) for all roles', async () => {
    await withTestServer(async (baseUrl, tables) => {
      const managerId = uuidv4();
      const adminId = uuidv4();
      const managerToken = seedUserWithToken(tables, {
        id: managerId,
        email: 'manager.self@mtslab.local',
        name: 'Manager Self',
        role: 'MANAGER',
      });
      const adminToken = seedUserWithToken(tables, {
        id: adminId,
        email: 'admin.self@mtslab.local',
        name: 'Admin Self',
        role: 'ADMIN',
      });

      const mgrPendingId = uuidv4();
      const admPendingId = uuidv4();
      seedPendingAttendance(tables, { id: mgrPendingId, userId: managerId, date: '2026-12-16' });
      seedPendingAttendance(tables, { id: admPendingId, userId: adminId, date: '2026-12-16' });

      await withMockedNptWindow(t, 'INSIDE_WINDOW', async () => {
        const mgrApproveSelf = await fetch(`${baseUrl}/api/attendance/pending-requests/${mgrPendingId}/approve`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${managerToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'PRESENT' }),
        });
        assert.equal(mgrApproveSelf.status, 403);
        assert.equal((await mgrApproveSelf.json()).code, 'SELF_APPROVAL_PROHIBITED');

        const mgrRejectSelf = await fetch(`${baseUrl}/api/attendance/pending-requests/${mgrPendingId}/reject`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${managerToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: 'Testing self-reject' }),
        });
        assert.equal(mgrRejectSelf.status, 403);
        assert.equal((await mgrRejectSelf.json()).code, 'SELF_REJECTION_PROHIBITED');
      });

      const adminApproveSelf = await fetch(`${baseUrl}/api/attendance/pending-requests/${admPendingId}/approve`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'PRESENT' }),
      });
      assert.equal(adminApproveSelf.status, 403);
      assert.equal((await adminApproveSelf.json()).code, 'SELF_APPROVAL_PROHIBITED');

      const adminBypassViaMark = await fetch(`${baseUrl}/api/attendance/mark`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: adminId, date: '2026-12-16', status: 'PRESENT' }),
      });
      assert.equal(adminBypassViaMark.status, 403);
      assert.equal((await adminBypassViaMark.json()).code, 'SELF_APPROVAL_PROHIBITED');

      const adminBypassViaPatch = await fetch(`${baseUrl}/api/attendance/${admPendingId}`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'PRESENT' }),
      });
      assert.equal(adminBypassViaPatch.status, 403);
      assert.equal((await adminBypassViaPatch.json()).code, 'SELF_APPROVAL_PROHIBITED');

      assert.equal(tables.Attendance.get(mgrPendingId).status, 'PENDING');
      assert.equal(tables.Attendance.get(admPendingId).status, 'PENDING');
    });
  });

  await t.test('2. Enforces 10:00-10:45 AM Asia/Kathmandu window for MANAGER while allowing ADMIN override', async () => {
    await withTestServer(async (baseUrl, tables) => {
      const managerId = uuidv4();
      const adminId = uuidv4();
      const techId = uuidv4();
      const managerToken = seedUserWithToken(tables, {
        id: managerId,
        email: 'mgr.window@mtslab.local',
        name: 'Floor Manager',
        role: 'MANAGER',
      });
      const adminToken = seedUserWithToken(tables, {
        id: adminId,
        email: 'admin.override@mtslab.local',
        name: 'Lab Admin',
        role: 'ADMIN',
      });
      seedUserWithToken(tables, {
        id: techId,
        email: 'tech.staff@mtslab.local',
        name: 'Tech Staff',
        role: 'TECHNICIAN',
      });

      const pendingForWindowTest = uuidv4();
      const pendingForAdminOverride = uuidv4();
      seedPendingAttendance(tables, { id: pendingForWindowTest, userId: techId, date: '2026-12-16' });
      seedPendingAttendance(tables, { id: pendingForAdminOverride, userId: techId, date: '2026-12-15' });

      // Outside NPT window -> MANAGER blocked on both approve and reject
      await withMockedNptWindow(t, 'OUTSIDE_WINDOW', async () => {
        const mgrOutsideApprove = await fetch(`${baseUrl}/api/attendance/pending-requests/${pendingForWindowTest}/approve`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${managerToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'PRESENT' }),
        });
        assert.equal(mgrOutsideApprove.status, 403);
        assert.equal((await mgrOutsideApprove.json()).code, 'OUTSIDE_ATTENDANCE_WINDOW');

        const mgrOutsideReject = await fetch(`${baseUrl}/api/attendance/pending-requests/${pendingForWindowTest}/reject`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${managerToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: 'Outside hours' }),
        });
        assert.equal(mgrOutsideReject.status, 403);
        assert.equal((await mgrOutsideReject.json()).code, 'OUTSIDE_ATTENDANCE_WINDOW');

        // ADMIN can approve anytime (24/7 override)
        const adminOverrideApprove = await fetch(`${baseUrl}/api/attendance/pending-requests/${pendingForAdminOverride}/approve`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'LATE', notes: 'Admin verified late arrival' }),
        });
        assert.equal(adminOverrideApprove.status, 200);
        const body = await adminOverrideApprove.json();
        assert.equal(body.record.status, 'LATE');
        assert.equal(body.record.requestStatus, 'ACCEPTED');
      });

      // Inside NPT window -> MANAGER succeeds for staff member
      await withMockedNptWindow(t, 'INSIDE_WINDOW', async () => {
        const mgrInsideApprove = await fetch(`${baseUrl}/api/attendance/pending-requests/${pendingForWindowTest}/approve`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${managerToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'PRESENT', notes: 'Approved within NPT window' }),
        });
        assert.equal(mgrInsideApprove.status, 200);
        const body = await mgrInsideApprove.json();
        assert.equal(body.record.status, 'PRESENT');
        assert.equal(body.record.requestStatus, 'ACCEPTED');
      });

      assert.ok(tables.AttendanceAuditLog.size >= 2, 'AttendanceAuditLog must record approval transitions');
    });
  });

  await t.test('3. Rejects invalid target statuses and non-PENDING re-approval/re-rejection', async () => {
    await withTestServer(async (baseUrl, tables) => {
      const superAdminId = uuidv4();
      const techId = uuidv4();
      const superToken = seedUserWithToken(tables, {
        id: superAdminId,
        email: 'super.status@mtslab.local',
        name: 'Super Admin',
        role: 'SUPER_ADMIN',
      });
      seedUserWithToken(tables, {
        id: techId,
        email: 'tech.status@mtslab.local',
        name: 'Tech Staff',
        role: 'TECHNICIAN',
      });

      const pendingId = uuidv4();
      seedPendingAttendance(tables, { id: pendingId, userId: techId, date: '2026-12-16' });

      for (const badStatus of ['PENDING', 'REJECTED', 'ADMIN_OVERRIDE', '']) {
        const res = await fetch(`${baseUrl}/api/attendance/pending-requests/${pendingId}/approve`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${superToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: badStatus }),
        });
        assert.equal(res.status, 400, `Status "${badStatus}" must be rejected with 400`);
        assert.equal((await res.json()).code, 'INVALID_ATTENDANCE_STATUS');
      }

      // Still PENDING, now reject cleanly
      const rejectRes = await fetch(`${baseUrl}/api/attendance/pending-requests/${pendingId}/reject`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${superToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'No shift scheduled' }),
      });
      assert.equal(rejectRes.status, 200);
      const rejectJson = await rejectRes.json();
      assert.equal(rejectJson.record.status, 'REJECTED');
      assert.equal(rejectJson.record.requestStatus, 'REJECTED');
      assert.equal(rejectJson.record.rejectionReason, 'No shift scheduled');

      // Already REJECTED -> re-approve and re-reject must both fail with 409 Conflict
      const reApprove = await fetch(`${baseUrl}/api/attendance/pending-requests/${pendingId}/approve`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${superToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'PRESENT' }),
      });
      assert.equal(reApprove.status, 409);
      assert.equal((await reApprove.json()).code, 'ATTENDANCE_ALREADY_PROCESSED');

      const reReject = await fetch(`${baseUrl}/api/attendance/pending-requests/${pendingId}/reject`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${superToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Duplicate reject' }),
      });
      assert.equal(reReject.status, 409);
      assert.equal((await reReject.json()).code, 'ATTENDANCE_ALREADY_PROCESSED');
    });
  });

  await t.test('4. Atomic conditional update prevents concurrent double-approval / race between approve and reject', async () => {
    await withTestServer(async (baseUrl, tables) => {
      const adminId = uuidv4();
      const superId = uuidv4();
      const techId = uuidv4();
      const adminToken = seedUserWithToken(tables, {
        id: adminId,
        email: 'admin.race@mtslab.local',
        name: 'Admin Race',
        role: 'ADMIN',
      });
      const superToken = seedUserWithToken(tables, {
        id: superId,
        email: 'super.race@mtslab.local',
        name: 'Super Race',
        role: 'SUPER_ADMIN',
      });
      seedUserWithToken(tables, {
        id: techId,
        email: 'tech.race@mtslab.local',
        name: 'Tech Race',
        role: 'TECHNICIAN',
      });

      const raceId = uuidv4();
      seedPendingAttendance(tables, { id: raceId, userId: techId, date: '2026-12-16' });

      const [resApprove, resReject] = await Promise.all([
        fetch(`${baseUrl}/api/attendance/pending-requests/${raceId}/approve`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${adminToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'HALF_DAY', notes: 'First concurrent winner' }),
        }),
        fetch(`${baseUrl}/api/attendance/pending-requests/${raceId}/reject`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${superToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ reason: 'Concurrent loser' }),
        }),
      ]);

      const statuses = [resApprove.status, resReject.status].sort((a, b) => a - b);
      assert.deepEqual(statuses, [200, 409], 'Exactly one concurrent action succeeds (200) and the other fails with 409');

      // Only one AttendanceAuditLog status-change transition must be created
      const transitionLogs = Array.from(tables.AttendanceAuditLog.values()).filter((l) => l.attendanceId === raceId);
      assert.equal(transitionLogs.length, 1);
    });
  });
});
