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
      clientSupabaseSource.includes('.httpSend('),
      'src/lib/supabase.ts must use explicit channel.httpSend() when socket/channel is not joined'
    );
    assert.ok(
      clientSupabaseSource.includes('isConnected()') &&
        clientSupabaseSource.includes("channel.state === 'joined'"),
      'src/lib/supabase.ts must only call channel.send() when WebSocket is connected and channel is joined'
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

  await t.test('Client helpers: route to explicit httpSend() when not joined and preserve WebSocket send() when joined', async () => {
    const capturedWarnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      capturedWarnings.push(args.map((a) => String(a)).join(' '));
    };

    const originalWindow = (globalThis as any).window;
    (globalThis as any).window = undefined;

    try {
      const channel = supabase.channel('mts_app_db_changes');
      const httpCalls: Array<{ event: string; payload: unknown }> = [];
      const sendCalls: Array<unknown> = [];

      const origHttpSend = channel.httpSend.bind(channel);
      const origSend = channel.send.bind(channel);

      (channel as any).httpSend = async (event: string, payload: unknown) => {
        httpCalls.push({ event, payload });
        return { success: true };
      };
      (channel as any).send = async (args: unknown) => {
        sendCalls.push(args);
        return 'ok';
      };

      try {
        // 1. Disconnected / unjoined state -> must use httpSend() (not send())
        await syncRepairToSupabase({ id: 'rep-1', repairNumber: 'MTS-101', status: 'RECEIVED' });
        await deleteRepairFromSupabase('rep-1');
        await syncEntityToSupabase('Inventory', 'inv-1', { name: 'Screen' });
        await deleteEntityFromSupabase('Inventory', 'inv-1');

        assert.equal(sendCalls.length, 0, 'Must NOT call send() when channel is not joined');
        assert.deepEqual(
          httpCalls.map((c) => c.event),
          ['repair_sync', 'repair_delete', 'inventory_sync', 'inventory_delete']
        );

        // 2. Connected + joined state -> must intentionally use WebSocket send()
        const origIsConnected = supabase.realtime.isConnected.bind(supabase.realtime);
        (supabase.realtime as any).isConnected = () => true;
        const origStateDescriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(channel), 'state');
        Object.defineProperty(channel, 'state', { configurable: true, get: () => 'joined' });

        try {
          await syncRepairToSupabase({ id: 'rep-2', repairNumber: 'MTS-102', status: 'REPAIRED' });
          assert.equal(sendCalls.length, 1, 'Must intentionally call WebSocket send() when connected and joined');
          assert.equal(httpCalls.length, 4, 'Must not use httpSend() when WebSocket send() succeeds');
        } finally {
          (supabase.realtime as any).isConnected = origIsConnected;
          if (origStateDescriptor) {
            Object.defineProperty(channel, 'state', origStateDescriptor);
          } else {
            delete (channel as any).state;
          }
        }
      } finally {
        (channel as any).httpSend = origHttpSend;
        (channel as any).send = origSend;
        await supabase.removeChannel(channel).catch(() => {});
      }

      const hasDeprecationWarn = capturedWarnings.some((msg) =>
        msg.includes(DEPRECATION_WARNING_SUBSTRING)
      );
      assert.equal(hasDeprecationWarn, false, 'Client helpers must never emit REST fallback deprecation warning');
    } finally {
      (globalThis as any).window = originalWindow;
      console.warn = originalWarn;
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

