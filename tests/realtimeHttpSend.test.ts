import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import { broadcastServerChange, getRecentEvents } from '../api/_server/services/realtimeSync';
import {
  supabase,
  syncRepairToSupabase,
  deleteRepairFromSupabase,
  syncEntityToSupabase,
  deleteEntityFromSupabase,
} from '../src/lib/supabase';

const projectRoot = process.cwd();
const DEPRECATION_WARNING_SUBSTRING = 'automatically falling back to REST API';

test('Supabase Realtime httpSend Migration & Route Verification', async (t) => {
  await t.test('Codebase Audit: Supabase Realtime broadcast usage eliminates implicit REST fallback', () => {
    const realtimeSyncSource = fs.readFileSync(
      path.join(projectRoot, 'api/_server/services/realtimeSync.ts'),
      'utf-8'
    );
    assert.ok(
      realtimeSyncSource.includes('.httpSend('),
      'realtimeSync.ts must use explicit channel.httpSend() for serverless REST delivery'
    );
    assert.ok(
      !realtimeSyncSource.includes('.send('),
      'realtimeSync.ts must not call channel.send() which triggers REST fallback warning in serverless'
    );
    assert.ok(
      !realtimeSyncSource.includes('.subscribe('),
      'realtimeSync.ts must not maintain WebSocket .subscribe() connections inside serverless routes'
    );
    assert.ok(
      realtimeSyncSource.includes('removeChannel('),
      'realtimeSync.ts must clean up channels via supabaseAdmin.removeChannel()'
    );

    const clientSupabaseSource = fs.readFileSync(
      path.join(projectRoot, 'src/lib/supabase.ts'),
      'utf-8'
    );
    assert.ok(
      !clientSupabaseSource.includes('channel.httpSend(') &&
        !clientSupabaseSource.includes('channel.send('),
      'src/lib/supabase.ts must be receive-only and must never call channel.send() or channel.httpSend()'
    );
    assert.ok(
      clientSupabaseSource.includes("new CustomEvent('mts-realtime-update'"),
      'src/lib/supabase.ts must continue dispatching local same-tab mts-realtime-update events'
    );

    const realtimeListenerSource = fs.readFileSync(
      path.join(projectRoot, 'src/services/realtime.ts'),
      'utf-8'
    );
    assert.ok(
      realtimeListenerSource.includes("supabase.channel('mts_app_db_changes'") &&
        realtimeListenerSource.includes("event: 'db_event'"),
      'Client RealtimeService must remain subscribed to mts_app_db_changes and db_event'
    );
    assert.ok(
      realtimeListenerSource.includes('broadcast: { self: false }'),
      'Client RealtimeService must configure receive-only self: false'
    );
    const privateTrueCount = (realtimeListenerSource.match(/private:\s*true/g) || []).length;
    assert.ok(
      privateTrueCount >= 2,
      `Client RealtimeService must set private: true on both mts_app_db_changes and authorized channels (found ${privateTrueCount})`
    );
    assert.ok(
      realtimeSyncSource.includes('private: true'),
      'realtimeSync.ts must set private: true on server broadcasts so httpSend appends ?private=true'
    );

    // Verify Task 9 RLS migration & rollback cover all 3 Realtime channels with receive-only browser access
    const migrationSql = fs.readFileSync(
      path.join(projectRoot, 'supabase/migrations/20261225_task9_realtime_receive_only.sql'),
      'utf-8'
    );
    const rollbackSql = fs.readFileSync(
      path.join(projectRoot, 'supabase/migrations/ROLLBACK_20261225_task9_realtime_receive_only.sql'),
      'utf-8'
    );
    assert.ok(migrationSql.includes('ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;'));
    for (const pattern of [
      "mts_app_db_changes",
      "^mts_staff_[0-9a-f]{24}$",
      "^mts_admin_[0-9a-f]{24}$",
    ]) {
      assert.ok(migrationSql.includes(pattern), `Migration SQL must cover topic pattern ${pattern}`);
    }
    const insertPolicies = migrationSql.match(/FOR INSERT[\s\S]*?;/g) || [];
    assert.equal(insertPolicies.length, 3, 'Expected 3 INSERT policies (one per channel pattern)');
    for (const pol of insertPolicies) {
      assert.ok(/TO\s+service_role\b/.test(pol), 'INSERT policy must be restricted to service_role only');
      assert.ok(!/\banon\b|\bauthenticated\b/.test(pol), 'INSERT policy must never allow anon or authenticated');
    }
    assert.ok(!/FOR\s+(?:UPDATE|DELETE|ALL)\b/i.test(migrationSql), 'Migration must not grant UPDATE/DELETE/ALL policies');
    const createdPolicies = Array.from(migrationSql.matchAll(/CREATE POLICY "([^"]+)"/g)).map((m) => m[1]);
    assert.equal(createdPolicies.length, 6, 'Expected 6 policies (SELECT + INSERT for each of 3 channels)');
    for (const name of createdPolicies) {
      assert.ok(
        rollbackSql.includes(`DROP POLICY IF EXISTS "${name}" ON realtime.messages;`),
        `Rollback SQL must drop policy "${name}"`
      );
    }
  });

  await t.test('Private channel wiring: broadcastServerChange passes private: true and real httpSend appends ?private=true', async () => {
    const { getAuthorizedChannelName } = await import('../api/_server/services/realtimeSync');
    const publicTopic = getAuthorizedChannelName('public');
    const staffTopic = getAuthorizedChannelName('staff');
    const adminTopic = getAuthorizedChannelName('admin');

    // Verify generated topics match the exact SQL RLS predicates
    assert.equal(publicTopic, 'mts_app_db_changes');
    assert.match(staffTopic, /^mts_staff_[0-9a-f]{24}$/);
    assert.match(adminTopic, /^mts_admin_[0-9a-f]{24}$/);
    assert.doesNotMatch('mts_other_0123456789abcdef01234567', /^mts_(?:staff|admin)_[0-9a-f]{24}$/);

    // Verify broadcastServerChange forwards config.private = true to supabaseAdmin.channel()
    const origChannel = supabaseAdmin.channel.bind(supabaseAdmin);
    const origRemove = supabaseAdmin.removeChannel.bind(supabaseAdmin);
    const observedCalls: Array<{ topic: string; opts: any }> = [];
    (supabaseAdmin as any).channel = (topic: string, opts?: any) => {
      observedCalls.push({ topic, opts });
      return {
        httpSend: async () => ({ success: true }),
      };
    };
    (supabaseAdmin as any).removeChannel = async () => 'ok';
    try {
      await broadcastServerChange('RepairPrice', 'UPDATE', 'p-1', { id: 'p-1' });
      await broadcastServerChange('Repair', 'UPDATE', 'r-1', { id: 'r-1' });
      await broadcastServerChange('AuditLog', 'CREATE', 'a-1', { id: 'a-1' });
    } finally {
      (supabaseAdmin as any).channel = origChannel;
      (supabaseAdmin as any).removeChannel = origRemove;
    }

    assert.equal(observedCalls.length, 3);
    assert.equal(observedCalls[0].topic, publicTopic);
    assert.equal(observedCalls[1].topic, staffTopic);
    assert.equal(observedCalls[2].topic, adminTopic);
    for (const call of observedCalls) {
      assert.equal(call.opts?.config?.private, true, `Expected private: true for ${call.topic}`);
      assert.equal(call.opts?.config?.broadcast?.self, false, `Expected self: false for ${call.topic}`);
    }

    // Verify the real @supabase/realtime-js RealtimeChannel.httpSend() appends ?private=true
    const origFetch = globalThis.fetch;
    const requestedUrls: string[] = [];
    globalThis.fetch = (async (input: any) => {
      requestedUrls.push(String(input instanceof URL ? input.toString() : input?.url || input));
      return new Response('', { status: 202 });
    }) as typeof fetch;
    try {
      const ch = supabaseAdmin.channel('mts_app_db_changes', {
        config: { private: true, broadcast: { self: false } },
      });
      const res = await ch.httpSend('db_event', { entity: 'repairprice', action: 'UPDATE', id: 'p-1', timestamp: Date.now() });
      assert.deepEqual(res, { success: true });
      await supabaseAdmin.removeChannel(ch);
    } finally {
      globalThis.fetch = origFetch;
    }
    assert.equal(requestedUrls.length, 1);
    const parsedUrl = new URL(requestedUrls[0]);
    assert.equal(parsedUrl.searchParams.get('private'), 'true', `Expected ?private=true on ${requestedUrls[0]}`);
  });

  await t.test('Serverless broadcastServerChange: uses explicit httpSend(), cleans up channel, and never throws on failure', async () => {
    const capturedWarnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      capturedWarnings.push(args.map((a) => String(a)).join(' '));
    };

    try {
      const entityId = `rt_live_${Date.now()}`;
      await broadcastServerChange('Attendance', 'UPDATE', entityId, {
        id: entityId,
        status: 'PRESENT',
      });

      const recent = getRecentEvents(Date.now() - 5000);
      const matched = recent.find((e) => e.id === entityId && e.entity === 'attendance');
      assert.ok(matched, 'Recent events buffer must retain exact entity and id');
      assert.equal(matched?.action, 'UPDATE');
      assert.equal(supabaseAdmin.getChannels().length, 0, 'Channel must be cleaned up after httpSend()');

      // Verify failure resilience without corrupting callers
      const originalChannelFn = supabaseAdmin.channel.bind(supabaseAdmin);
      const originalRemoveFn = supabaseAdmin.removeChannel.bind(supabaseAdmin);
      let removeCalled = false;

      (supabaseAdmin as any).channel = () => ({
        httpSend: async () => {
          throw new Error('Simulated transient network failure');
        },
      });
      (supabaseAdmin as any).removeChannel = async () => {
        removeCalled = true;
        return 'ok';
      };

      try {
        await broadcastServerChange('Repair', 'DELETE', 'sim-fail-id');
        assert.equal(removeCalled, true, 'removeChannel must still execute in finally on httpSend error');
      } finally {
        (supabaseAdmin as any).channel = originalChannelFn;
        (supabaseAdmin as any).removeChannel = originalRemoveFn;
      }

      const hasDeprecationWarn = capturedWarnings.some((msg) =>
        msg.includes(DEPRECATION_WARNING_SUBSTRING)
      );
      assert.equal(
        hasDeprecationWarn,
        false,
        `Must never emit deprecation warning, got: ${capturedWarnings.join(' | ')}`
      );
    } finally {
      console.warn = originalWarn;
    }
  });

  await t.test('Client helpers: are receive-only (never call channel.send or httpSend) and still dispatch local mts-realtime-update events', async () => {
    const dispatchedEvents: Array<{ entity: string; action: string; id: string }> = [];
    const originalWindow = (globalThis as any).window;
    (globalThis as any).window = {
      dispatchEvent: (ev: any) => {
        dispatchedEvents.push({
          entity: ev?.detail?.entity,
          action: ev?.detail?.action,
          id: ev?.detail?.id,
        });
        return true;
      },
    };

    try {
      await syncRepairToSupabase({ id: 'rep-1', repairNumber: 'MTS-101', status: 'RECEIVED' });
      await deleteRepairFromSupabase('rep-1');
      await syncEntityToSupabase('Inventory', 'inv-1', { name: 'Screen' });
      await deleteEntityFromSupabase('Inventory', 'inv-1');

      assert.deepEqual(dispatchedEvents, [
        { entity: 'repair', action: 'UPDATE', id: 'rep-1' },
        { entity: 'repair', action: 'DELETE', id: 'rep-1' },
        { entity: 'inventory', action: 'UPDATE', id: 'inv-1' },
        { entity: 'inventory', action: 'DELETE', id: 'inv-1' },
      ]);
    } finally {
      (globalThis as any).window = originalWindow;
    }
  });

  await t.test('syncMissedEvents(): sends x-device-identifier with Bearer token on /api/events/recent and omits headers on public-recent', async () => {
    const { realtimeService } = await import('../src/services/realtime');
    const { useAuthStore } = await import('../src/store/authStore');

    const origWindow = (globalThis as any).window;
    const origLocalStorage = (globalThis as any).localStorage;
    const origFetch = globalThis.fetch;
    const origToken = useAuthStore.getState().token;

    const testDeviceId = 'device-test-uuid-0123456789abcdef';
    const testToken = 'test-access-token-abc';
    const storageMap = new Map<string, string>([['mts_device_id_v2', testDeviceId]]);
    const fakeStorage = {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => { storageMap.set(k, v); },
      removeItem: (k: string) => { storageMap.delete(k); },
    };

    const recordedCalls: Array<{ url: string; headers: Headers; credentials?: RequestCredentials }> = [];
    const receivedEvents: any[] = [];
    const unsub = realtimeService.subscribe('repair', (ev) => receivedEvents.push(ev));

    (globalThis as any).window = { dispatchEvent: () => true };
    (globalThis as any).localStorage = fakeStorage;
    globalThis.fetch = (async (input: any, init?: RequestInit) => {
      const url = String(input instanceof URL ? input.toString() : input?.url || input);
      recordedCalls.push({
        url,
        headers: new Headers(init?.headers),
        credentials: init?.credentials,
      });
      return new Response(
        JSON.stringify({
          success: true,
          events: [
            { entity: 'repair', action: 'UPDATE', id: 'rep-sync-1', timestamp: Date.now() },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as typeof fetch;

    try {
      // 1. Authenticated -> /api/events/recent must include Authorization and x-device-identifier
      useAuthStore.setState({ token: testToken });
      await (realtimeService as any).syncMissedEvents();

      assert.equal(recordedCalls.length, 1);
      assert.match(recordedCalls[0].url, /^\/api\/events\/recent\?since=\d+$/);
      assert.equal(recordedCalls[0].headers.get('authorization'), `Bearer ${testToken}`);
      assert.equal(recordedCalls[0].headers.get('x-device-identifier'), testDeviceId);
      assert.equal(recordedCalls[0].credentials, 'include');
      assert.equal(receivedEvents.length, 1);
      assert.equal(receivedEvents[0].id, 'rep-sync-1');

      // 2. Unauthenticated -> /api/events/public-recent must omit Authorization and x-device-identifier
      useAuthStore.setState({ token: null });
      await (realtimeService as any).syncMissedEvents();

      assert.equal(recordedCalls.length, 2);
      assert.match(recordedCalls[1].url, /^\/api\/events\/public-recent\?since=\d+$/);
      assert.equal(recordedCalls[1].headers.get('authorization'), null);
      assert.equal(recordedCalls[1].headers.get('x-device-identifier'), null);
      assert.equal(recordedCalls[1].credentials, 'include');
    } finally {
      unsub();
      useAuthStore.setState({ token: origToken });
      globalThis.fetch = origFetch;
      (globalThis as any).localStorage = origLocalStorage;
      (globalThis as any).window = origWindow;
    }
  });

  await t.test('API Routes /api/attendance/mark & /api/repairs/bulk-delete execute cleanly without deprecation warnings', async () => {
    const capturedWarnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      capturedWarnings.push(args.map((a) => String(a)).join(' '));
    };

    const app = createApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const createdAttendanceIds: string[] = [];
    const createdRepairIds: string[] = [];

    try {
      // Verify unauthenticated protection remains intact
      const unauthAttRes = await fetch(`${baseUrl}/api/attendance/mark`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'PRESENT' }),
      });
      assert.equal(unauthAttRes.status, 401);

      const unauthBulkRes = await fetch(`${baseUrl}/api/repairs/bulk-delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: ['non-existent'] }),
      });
      assert.equal(unauthBulkRes.status, 401);

      // Fetch an active ADMIN or SUPER_ADMIN user for end-to-end route execution
      const { data: admins } = await supabaseAdmin
        .from('User')
        .select('id, email, name, role')
        .in('role', ['SUPER_ADMIN', 'ADMIN'])
        .is('deletedAt', null)
        .limit(1);

      if (admins && admins.length > 0) {
        const admin = admins[0];
        const token = jwt.sign(
          { id: admin.id, email: admin.email, role: admin.role },
          config.jwtSecret,
          { expiresIn: '5m' }
        );

        // 1. Live /api/attendance/mark test on isolated far-future date
        const testDate = '2098-11-29';
        const attRes = await fetch(`${baseUrl}/api/attendance/mark`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            userId: admin.id,
            date: testDate,
            status: 'PRESENT',
            notes: 'Realtime httpSend automated verification',
          }),
        });
        const attJson = (await attRes.json()) as any;
        assert.equal(attRes.status, 200, `Attendance mark failed: ${JSON.stringify(attJson)}`);
        assert.equal(attJson.success, true);
        assert.ok(attJson.record?.id);
        createdAttendanceIds.push(attJson.record.id);

        // 2. Live /api/repairs/bulk-delete validation + deletion test
        const badBulkRes = await fetch(`${baseUrl}/api/repairs/bulk-delete`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ ids: [] }),
        });
        assert.equal(badBulkRes.status, 400);

        const { data: anyCustomers } = await supabaseAdmin
          .from('Customer')
          .select('id, name, phone')
          .is('deletedAt', null)
          .limit(1);

        if (anyCustomers && anyCustomers.length > 0) {
          const cust = anyCustomers[0];
          const tempRepairId = uuidv4();
          const nowIso = new Date().toISOString();
          const { error: insertErr } = await supabaseAdmin.from('Repair').insert([
            {
              id: tempRepairId,
              repairNumber: `TEST-RT-${Date.now()}`,
              customerId: cust.id,
              customerName: cust.name,
              customerPhone: cust.phone,
              deviceBrand: 'Apple',
              deviceModel: 'iPhone Test',
              problemDescription: 'Automated bulk-delete Realtime verification',
              status: 'RECEIVED',
              createdAt: nowIso,
              updatedAt: nowIso,
            },
          ]);
          assert.ifError(insertErr);
          createdRepairIds.push(tempRepairId);

          const bulkDelRes = await fetch(`${baseUrl}/api/repairs/bulk-delete`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ ids: [tempRepairId] }),
          });
          const bulkDelJson = (await bulkDelRes.json()) as any;
          assert.equal(bulkDelRes.status, 200, `Bulk delete failed: ${JSON.stringify(bulkDelJson)}`);
          assert.equal(bulkDelJson.success, true);

          const { data: checkDeleted } = await supabaseAdmin
            .from('Repair')
            .select('id')
            .eq('id', tempRepairId)
            .maybeSingle();
          assert.equal(checkDeleted, null, 'Deleted repair must no longer exist in DB');
        }
      }

      assert.equal(supabaseAdmin.getChannels().length, 0, 'No server channels leaked after route requests');
      const hasDeprecationWarn = capturedWarnings.some((msg) =>
        msg.includes(DEPRECATION_WARNING_SUBSTRING)
      );
      assert.equal(
        hasDeprecationWarn,
        false,
        `API routes must not emit deprecation warning, got: ${capturedWarnings.join(' | ')}`
      );
    } finally {
      for (const id of createdAttendanceIds) {
        await supabaseAdmin.from('AttendanceAuditLog').delete().eq('attendanceId', id);
        await supabaseAdmin.from('Attendance').delete().eq('id', id);
        await supabaseAdmin.from('AuditLog').delete().eq('resourceId', id);
      }
      for (const id of createdRepairIds) {
        await supabaseAdmin.from('Repair').delete().eq('id', id);
      }
      await new Promise<void>((resolve) => {
        if (typeof server.closeAllConnections === 'function') {
          server.closeAllConnections();
        }
        server.close(() => resolve());
      });
      console.warn = originalWarn;
    }
  });

  t.after(async () => {
    await supabase.auth.stopAutoRefresh().catch(() => {});
    await supabaseAdmin.auth.stopAutoRefresh().catch(() => {});
    await supabase.realtime.disconnect().catch(() => {});
    await supabaseAdmin.realtime.disconnect().catch(() => {});
  });
});

