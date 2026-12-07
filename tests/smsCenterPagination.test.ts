import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import jwt from 'jsonwebtoken';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DEFAULT_DASHBOARD_PAGE_SIZE, clampPage, paginateArray } from '../src/lib/pagination';
import { Pagination } from '../src/components/common/Pagination';
import { SmsCenterTableSkeleton } from '../src/components/common/SkeletonLoaders';
import { config, supabaseAdmin, supabasePublic } from '../api/_server/config/supabase';
import smsRouter from '../api/_server/routes/sms';
import {
  SmsNotificationRecord,
  __setSmsCacheRecordsForTest,
} from '../api/_server/services/smsStorage';

after(() => {
  setTimeout(() => process.exit(0), 100);
});

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

function stripHtmlText(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function getButtonTagByAriaLabel(html: string, ariaLabel: string): string | null {
  const regex = new RegExp(`<button[^>]*aria-label="${ariaLabel}"[^>]*>`, 'i');
  const match = html.match(regex);
  return match ? match[0] : null;
}

function isButtonDisabled(buttonTag: string | null): boolean {
  if (!buttonTag) return false;
  const withoutClasses = buttonTag.replace(/\sclass="[^"]*"/gi, '');
  return (
    /\sdisabled(?:=|>|\s|$)/i.test(withoutClasses) &&
    /aria-disabled="true"/i.test(withoutClasses)
  );
}

function buildNotificationRecords(count: number, opts?: { prefix?: string; pendingRatio?: number }): SmsNotificationRecord[] {
  const prefix = opts?.prefix || 'SMCPAG';
  const baseMs = new Date('2026-04-01T06:00:00.000Z').getTime();
  const records: SmsNotificationRecord[] = [];
  for (let i = 0; i < count; i++) {
    const ts = new Date(baseMs + (count - i) * 1000).toISOString();
    const isPending = opts?.pendingRatio ? i % opts.pendingRatio === 0 : false;
    const isFailed = !isPending && i % 5 === 0;
    const isWa = i % 3 === 0;
    const status = isPending
      ? i % 2 === 0
        ? 'OPENED'
        : 'PREPARED'
      : isFailed
      ? 'FAILED'
      : 'STAFF_CONFIRMED_SENT';

    records.push({
      id: `${prefix}-notif-${String(i).padStart(4, '0')}`,
      repairId: `${prefix}-rep-${String(i).padStart(4, '0')}`,
      repairNumber: `MTS-2026-${String(1000 + i)}`,
      customerId: `${prefix}-cust-${i}`,
      customerName: `${prefix} Customer ${String(i).padStart(3, '0')}`,
      customerPhoneRaw: `98410${String(10000 + i).slice(-5)}`,
      customerPhoneNormalized: `98410${String(10000 + i).slice(-5)}`,
      customerPhoneInternational: `+97798410${String(10000 + i).slice(-5)}`,
      deviceModel: i % 2 === 0 ? 'Apple iPhone 14 Pro' : 'Samsung Galaxy S23',
      messageType: isWa ? 'REPAIR_COMPLETED_WHATSAPP' : 'REPAIR_COMPLETED_SMS',
      messageContent: `Dear Customer, repair #MTS-2026-${1000 + i} update`,
      characterCount: 45,
      encodingType: 'GSM_7',
      segmentCount: 1,
      status,
      channel: isWa ? 'WHATSAPP' : i % 2 === 0 ? 'WINDOWS_PHONE_LINK' : 'SMS_PROTOCOL',
      senderStaffId: 'staff-1',
      senderStaffName: 'Reception Desk',
      senderStaffRole: 'RECEPTIONIST',
      initiatedAt: ts,
      openedAt: isPending ? ts : null,
      sentAt: status === 'STAFF_CONFIRMED_SENT' ? ts : null,
      confirmedAt: status === 'STAFF_CONFIRMED_SENT' ? ts : null,
      failedAt: isFailed ? ts : null,
      createdAt: ts,
      updatedAt: ts,
    });
  }
  return records;
}

interface MockRepairRow {
  id: string;
  repairNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  deviceBrand: string;
  deviceModel: string;
  problemDescription: string;
  status: string;
  priority: string;
  courierReceivedDate: string | null;
  isCourierIn: boolean;
  expectedCompletionDate: string | null;
  createdAt: string;
  updatedAt: string;
}

function createInMemorySupabaseStub(seed: {
  repairs: MockRepairRow[];
  repairLogs: Array<{ repairId: string; status: string; createdAt: string }>;
  notifications?: SmsNotificationRecord[];
}) {
  const adminUser = {
    id: 'user-admin-1',
    email: 'admin@mtslab.test',
    name: 'Admin Tester',
    role: 'ADMIN',
    accountStatus: 'ACTIVE',
    isActive: true,
    deletedAt: null,
  };

  class QueryBuilder {
    private table: string;
    private filters: Array<(row: any) => boolean> = [];
    private sorts: Array<{ col: string; ascending: boolean }> = [];
    private rangeBounds: [number, number] | null = null;
    private limitCount: number | null = null;

    constructor(table: string) {
      this.table = table;
    }

    select(_cols?: string) {
      return this;
    }

    update(_data?: any) {
      return this;
    }

    upsert(_data?: any) {
      return this;
    }

    insert(_data?: any) {
      return this;
    }

    eq(col: string, val: any) {
      this.filters.push((row) => row?.[col] === val);
      return this;
    }

    is(col: string, val: any) {
      this.filters.push((row) => (row?.[col] ?? null) === val);
      return this;
    }

    in(col: string, vals: any[]) {
      const set = new Set(vals);
      this.filters.push((row) => set.has(row?.[col]));
      return this;
    }

    gte(col: string, val: string) {
      const boundMs = new Date(val).getTime();
      this.filters.push((row) => row?.[col] && new Date(row[col]).getTime() >= boundMs);
      return this;
    }

    lt(col: string, val: string) {
      const boundMs = new Date(val).getTime();
      this.filters.push((row) => row?.[col] && new Date(row[col]).getTime() < boundMs);
      return this;
    }

    or(expr: string) {
      const clauses = expr.split(',').map((c) => c.trim()).filter(Boolean);
      this.filters.push((row) =>
        clauses.some((clause) => {
          const ilikeMatch = clause.match(/^([^.]+)\.ilike\.%(.*)%$/i);
          if (ilikeMatch) {
            const [, col, term] = ilikeMatch;
            return String(row?.[col] ?? '').toLowerCase().includes(term.toLowerCase());
          }
          const eqMatch = clause.match(/^([^.]+)\.eq\.(.+)$/i);
          if (eqMatch) {
            const [, col, val] = eqMatch;
            return String(row?.[col] ?? '') === val;
          }
          return false;
        })
      );
      return this;
    }

    order(col: string, opts?: { ascending?: boolean }) {
      this.sorts.push({ col, ascending: opts?.ascending !== false });
      return this;
    }

    range(from: number, to: number) {
      this.rangeBounds = [from, to];
      return this;
    }

    limit(n: number) {
      this.limitCount = n;
      return this;
    }

    private execute() {
      let rows: any[] = [];
      if (this.table === 'User') {
        rows = [adminUser];
      } else if (this.table === 'Repair') {
        rows = [...seed.repairs];
      } else if (this.table === 'RepairLog') {
        rows = [...seed.repairLogs];
      } else if (this.table === 'Notification') {
        rows = (seed.notifications || []).map((n) => ({
          id: n.id,
          userId: n.customerId,
          title: 'SMS Notification',
          message: n.messageContent,
          type: 'SMS_NOTIFICATION',
          isRead: true,
          metadata: JSON.stringify(n),
          createdAt: n.createdAt,
        }));
      } else {
        rows = [];
      }

      for (const f of this.filters) {
        rows = rows.filter(f);
      }

      if (this.sorts.length > 0) {
        rows.sort((a, b) => {
          for (const s of this.sorts) {
            const av = a?.[s.col] ?? '';
            const bv = b?.[s.col] ?? '';
            if (av === bv) continue;
            const cmp = av < bv ? -1 : 1;
            return s.ascending ? cmp : -cmp;
          }
          return 0;
        });
      }

      if (this.rangeBounds) {
        const [from, to] = this.rangeBounds;
        rows = rows.slice(from, to + 1);
      } else if (this.limitCount !== null) {
        rows = rows.slice(0, this.limitCount);
      }

      return { data: rows, error: null };
    }

    then<TResult1 = any, TResult2 = never>(
      onfulfilled?: ((value: { data: any[]; error: null }) => TResult1 | PromiseLike<TResult1>) | null,
      onrejected?: ((reason: any) => TResult2 | PromiseLike<TResult2>) | null
    ) {
      return Promise.resolve(this.execute()).then(onfulfilled, onrejected);
    }
  }

  return {
    from(table: string) {
      return new QueryBuilder(table);
    },
    adminUser,
  };
}

async function startSmsTestServer() {
  const app = express();
  app.use(express.json());
  app.use('/api/sms', smsRouter);

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const token = jwt.sign(
    { id: 'user-admin-1', email: 'admin@mtslab.test', role: 'ADMIN' },
    config.jwtSecret,
    { expiresIn: '1h' }
  );

  return {
    baseUrl,
    token,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

test('SMS Center 35-Records-Per-Page Pagination Suite (All 4 Tabs)', async (t) => {
  await t.test('1. Boundary record counts [0, 1, 34, 35, 36, 69, 70, 71, 105, 106, 260] enforce strict 35/page & clean Pagination UI', () => {
    assert.strictEqual(DEFAULT_DASHBOARD_PAGE_SIZE, 35);

    const counts = [0, 1, 34, 35, 36, 69, 70, 71, 105, 106, 260];
    for (const total of counts) {
      const items = Array.from({ length: total }, (_, idx) => ({ id: `sms-${idx + 1}` }));
      const expectedPages = total === 0 ? 0 : Math.ceil(total / 35);

      if (total === 0) {
        const emptyNav = renderToStaticMarkup(
          React.createElement(Pagination, {
            currentPage: 1,
            totalItems: 0,
            pageSize: DEFAULT_DASHBOARD_PAGE_SIZE,
            onPageChange: () => {},
            itemLabel: 'device',
            itemsLabel: 'devices',
          })
        );
        assert.strictEqual(emptyNav, '', '0 records must suppress pagination footer completely');
        continue;
      }

      const seen = new Set<string>();
      for (let page = 1; page <= expectedPages; page++) {
        const res = paginateArray(items, page, DEFAULT_DASHBOARD_PAGE_SIZE);
        const expectedLen = page < expectedPages ? 35 : total - (expectedPages - 1) * 35;
        assert.strictEqual(res.data.length, expectedLen, `total=${total}, page=${page} length mismatch`);
        assert.ok(res.data.length <= 35, `Page ${page} must never exceed 35 records`);
        for (const r of res.data) {
          assert.ok(!seen.has(r.id), `Duplicate id ${r.id} on page ${page}`);
          seen.add(r.id);
        }

        const html = renderToStaticMarkup(
          React.createElement(Pagination, {
            currentPage: page,
            totalItems: total,
            pageSize: DEFAULT_DASHBOARD_PAGE_SIZE,
            onPageChange: () => {},
            itemLabel: 'device',
            itemsLabel: 'devices',
          })
        );
        const text = stripHtmlText(html);
        const rangeStart = (page - 1) * 35 + 1;
        const rangeEnd = Math.min(page * 35, total);

        assert.ok(
          text.includes(`Showing ${rangeStart} – ${rangeEnd} of ${total}`),
          `Expected range "Showing ${rangeStart} – ${rangeEnd} of ${total}" in "${text}"`
        );
        assert.ok(
          text.includes(`Page ${page} of ${expectedPages}`),
          `Expected "Page ${page} of ${expectedPages}" in "${text}"`
        );

        const prevBtn = getButtonTagByAriaLabel(html, 'Go to previous page');
        const nextBtn = getButtonTagByAriaLabel(html, 'Go to next page');
        assert.ok(prevBtn, 'Previous button must always be rendered for non-empty pages');
        assert.ok(nextBtn, 'Next button must always be rendered for non-empty pages');
        assert.strictEqual(isButtonDisabled(prevBtn), page === 1, `Previous disabled mismatch for total=${total}, page=${page}`);
        assert.strictEqual(isButtonDisabled(nextBtn), page === expectedPages, `Next disabled mismatch for total=${total}, page=${page}`);
      }
      assert.strictEqual(seen.size, total);
    }
  });

  await t.test('2. Backend API endpoints for all 4 SMS Center tabs enforce 35/page, full pagination traversal, tie-breaking, filters & deletion clamping', async () => {
    // Prepare deterministic seed data:
    // - 110 Repaired records (including 20 with identical updatedAt timestamps to test tie-breaker + 5 DELIVERED excluded)
    // - 80 Received records (mix of walk-in and courier-in)
    // - 75 Pending Confirmation records + 35 Already Confirmed = 110 total notification records
    const baseTime = new Date('2026-04-01T10:00:00.000Z').getTime();
    const repairedSeed: MockRepairRow[] = [];
    const repairLogsSeed: Array<{ repairId: string; status: string; createdAt: string }> = [];

    for (let i = 0; i < 110; i++) {
      // Group first 20 under exact same timestamp to test deterministic id tie-breaker
      const ts = new Date(baseTime - (i < 20 ? 0 : i * 60_000)).toISOString();
      const id = `rep-${String(i).padStart(4, '0')}`;
      repairedSeed.push({
        id,
        repairNumber: `REP-2026-${String(1000 + i)}`,
        customerId: `cust-${i}`,
        customerName: i < 40 ? `Alpha Customer ${i}` : `Beta Customer ${i}`,
        customerPhone: `98410${String(20000 + i).slice(-5)}`,
        deviceBrand: i % 2 === 0 ? 'Apple' : 'Samsung',
        deviceModel: i % 2 === 0 ? 'iPhone 15 Pro' : 'Galaxy S24',
        problemDescription: 'Display replacement',
        status: i % 4 === 0 ? 'READY_FOR_PICKUP' : 'REPAIRED',
        priority: 'NORMAL',
        courierReceivedDate: null,
        isCourierIn: false,
        expectedCompletionDate: null,
        createdAt: ts,
        updatedAt: ts,
      });
      repairLogsSeed.push({ repairId: id, status: 'REPAIRED', createdAt: ts });
    }

    // Add 5 DELIVERED devices that must NEVER appear in Repaired Devices tab
    for (let i = 0; i < 5; i++) {
      repairedSeed.push({
        id: `deliv-${i}`,
        repairNumber: `DEL-2026-${i}`,
        customerId: `cust-del-${i}`,
        customerName: `Delivered ${i}`,
        customerPhone: `980100000${i}`,
        deviceBrand: 'Apple',
        deviceModel: 'iPhone 13',
        problemDescription: 'Battery',
        status: 'DELIVERED',
        priority: 'NORMAL',
        courierReceivedDate: null,
        isCourierIn: false,
        expectedCompletionDate: null,
        createdAt: new Date(baseTime - i * 1000).toISOString(),
        updatedAt: new Date(baseTime - i * 1000).toISOString(),
      });
    }

    // Add 80 standalone Received Devices in RECEIVED / IN_PROGRESS status (and ensure total ALL received is deterministic)
    const receivedSeed: MockRepairRow[] = [];
    for (let i = 0; i < 80; i++) {
      const ts = new Date(baseTime - i * 60_000).toISOString();
      const isCourier = i % 5 === 0;
      receivedSeed.push({
        id: `rec-${String(i).padStart(4, '0')}`,
        repairNumber: `RCV-2026-${String(2000 + i)}`,
        customerId: `rcust-${i}`,
        customerName: i < 12 ? `SearchHit User ${i}` : `Intake Client ${i}`,
        customerPhone: `98511${String(30000 + i).slice(-5)}`,
        deviceBrand: 'OnePlus',
        deviceModel: '12R',
        problemDescription: 'Charging IC',
        status: 'PENDING',
        priority: 'NORMAL',
        courierReceivedDate: isCourier ? ts : null,
        isCourierIn: isCourier,
        expectedCompletionDate: null,
        createdAt: isCourier ? new Date(baseTime - 900_000_000).toISOString() : ts,
        updatedAt: ts,
      });
    }

    // 75 pending confirmations + 35 confirmed/failed = 110 notifications
    const notifRecords = [
      ...buildNotificationRecords(75, { prefix: 'PEND', pendingRatio: 1 }),
      ...buildNotificationRecords(35, { prefix: 'DONE', pendingRatio: 0 }),
    ];

    const origAdminFrom = supabaseAdmin.from.bind(supabaseAdmin);
    const origGetUser = supabasePublic.auth.getUser.bind(supabasePublic.auth);
    const restoreCache = __setSmsCacheRecordsForTest(notifRecords);

    // Swap Repair pool seamlessly for Tab 1 vs Tab 2 runs while keeping User & RepairLog active
    let activeRepairs = [...repairedSeed];
    const stub = createInMemorySupabaseStub({
      repairs: activeRepairs,
      repairLogs: repairLogsSeed,
      notifications: notifRecords,
    });

    (supabasePublic.auth as any).getUser = async () => ({ data: { user: null }, error: new Error('use local jwt') });
    (supabaseAdmin as any).from = (table: string) => {
      if (table === 'Repair') {
        const dynamicStub = createInMemorySupabaseStub({
          repairs: activeRepairs,
          repairLogs: repairLogsSeed,
          notifications: notifRecords,
        });
        return dynamicStub.from(table);
      }
      return stub.from(table);
    };

    const { baseUrl, token, close } = await startSmsTestServer();
    const headers = { Authorization: `Bearer ${token}` };

    try {
      // --- TAB 1: REPAIRED DEVICES (110 repaired rows -> 4 pages: 35, 35, 35, 5) ---
      const seenRepaired = new Set<string>();
      for (let p = 1; p <= 4; p++) {
        const resp = await fetch(`${baseUrl}/api/sms/devices/repaired?preset=ALL&page=${p}&limit=100`, { headers });
        assert.strictEqual(resp.status, 200);
        const body: any = await resp.json();
        assert.strictEqual(body.success, true);
        assert.strictEqual(body.total, 110);
        assert.strictEqual(body.totalRecords, 110);
        assert.strictEqual(body.pageSize, 35, 'Backend must strictly cap Repaired Devices pageSize at 35');
        assert.strictEqual(body.totalPages, 4);
        assert.strictEqual(body.page, p);
        assert.strictEqual(body.items.length, p < 4 ? 35 : 5);
        for (const item of body.items) {
          assert.notStrictEqual(item.status, 'DELIVERED');
          assert.ok(!seenRepaired.has(item.id), `Duplicate repaired item ${item.id} across pages`);
          seenRepaired.add(item.id);
        }
      }
      assert.strictEqual(seenRepaired.size, 110, 'All 110 repaired records covered with 0 duplicates/omissions');

      // Repaired search + empty search -> 0 records => totalPages === 0
      const repSearchResp: any = await (await fetch(`${baseUrl}/api/sms/devices/repaired?preset=ALL&page=9&limit=35&search=Alpha`, { headers })).json();
      assert.strictEqual(repSearchResp.total, 40);
      assert.strictEqual(repSearchResp.totalPages, 2);
      assert.strictEqual(repSearchResp.page, 2, 'Out-of-range page must clamp to filtered totalPages');
      assert.strictEqual(repSearchResp.items.length, 5);

      const repEmptyResp: any = await (await fetch(`${baseUrl}/api/sms/devices/repaired?preset=ALL&page=1&limit=35&search=NO_MATCH_999`, { headers })).json();
      assert.strictEqual(repEmptyResp.total, 0);
      assert.strictEqual(repEmptyResp.totalPages, 0);
      assert.strictEqual(repEmptyResp.items.length, 0);

      // --- TAB 2: RECEIVED DEVICES (80 rows -> 3 pages: 35, 35, 10) ---
      activeRepairs = [...receivedSeed];
      const seenReceived = new Set<string>();
      for (let p = 1; p <= 3; p++) {
        const resp = await fetch(`${baseUrl}/api/sms/devices/received?preset=ALL&page=${p}&limit=100`, { headers });
        assert.strictEqual(resp.status, 200);
        const body: any = await resp.json();
        assert.strictEqual(body.total, 80);
        assert.strictEqual(body.pageSize, 35, 'Backend must strictly cap Received Devices pageSize at 35');
        assert.strictEqual(body.totalPages, 3);
        assert.strictEqual(body.page, p);
        assert.strictEqual(body.items.length, p < 3 ? 35 : 10);
        for (const item of body.items) {
          assert.ok(!seenReceived.has(item.id), `Duplicate received item ${item.id} across pages`);
          seenReceived.add(item.id);
        }
      }
      assert.strictEqual(seenReceived.size, 80);

      // Received empty date range -> total=0, totalPages=0
      const recEmptyResp: any = await (
        await fetch(`${baseUrl}/api/sms/devices/received?preset=CUSTOM&startDate=2020-01-01&endDate=2020-01-02&page=1&limit=35`, { headers })
      ).json();
      assert.strictEqual(recEmptyResp.total, 0);
      assert.strictEqual(recEmptyResp.totalPages, 0);
      assert.strictEqual(recEmptyResp.items.length, 0);

      // --- TAB 3: AWAITING CONFIRMATION (75 pending -> 3 pages: 35, 35, 5) ---
      const seenConfirm = new Set<string>();
      for (let p = 1; p <= 3; p++) {
        const resp = await fetch(`${baseUrl}/api/sms/pending-confirmations?page=${p}&limit=100`, { headers });
        assert.strictEqual(resp.status, 200);
        const body: any = await resp.json();
        assert.strictEqual(body.total, 75);
        assert.strictEqual(body.totalRecords, 75);
        assert.strictEqual(body.pageSize, 35, 'Pending confirmations must cap at 35/page');
        assert.strictEqual(body.totalPages, 3);
        assert.strictEqual(body.page, p);
        assert.strictEqual(body.items.length, p < 3 ? 35 : 5);
        for (const item of body.items) {
          assert.ok(item.status === 'OPENED' || item.status === 'PREPARED');
          assert.ok(!seenConfirm.has(item.id), `Duplicate pending confirmation ${item.id}`);
          seenConfirm.add(item.id);
        }
      }
      assert.strictEqual(seenConfirm.size, 75);

      // Simulate deleting/confirming 5 items on page 3 so total drops 75 -> 70 (2 pages)
      const reducedNotifs = [...notifRecords.slice(5)]; // removes 5 PEND items -> 70 pending remaining
      const restoreReduced = __setSmsCacheRecordsForTest(reducedNotifs);
      try {
        const clampedConfirmResp: any = await (
          await fetch(`${baseUrl}/api/sms/pending-confirmations?page=3&limit=35`, { headers })
        ).json();
        assert.strictEqual(clampedConfirmResp.total, 70);
        assert.strictEqual(clampedConfirmResp.totalPages, 2);
        assert.strictEqual(clampedConfirmResp.page, 2, 'Last-page shrinkage must clamp page=3 safely to page=2');
        assert.strictEqual(clampedConfirmResp.items.length, 35);
      } finally {
        restoreReduced();
      }

      // --- TAB 4: NOTIFICATION AUDIT HISTORY (110 records -> 4 pages: 35, 35, 35, 5 in centerMode) ---
      const seenHistory = new Set<string>();
      for (let p = 1; p <= 4; p++) {
        const resp = await fetch(`${baseUrl}/api/sms/notifications?centerMode=true&page=${p}&limit=35`, { headers });
        assert.strictEqual(resp.status, 200);
        const body: any = await resp.json();
        assert.strictEqual(body.total, 110);
        assert.strictEqual(body.pageSize, 35, 'centerMode with limit=35 must return 35 items even without explicit pageSize');
        assert.strictEqual(body.totalPages, 4);
        assert.strictEqual(body.page, p);
        assert.strictEqual(body.items.length, p < 4 ? 35 : 5);
        for (const item of body.items) {
          assert.ok(!seenHistory.has(item.id), `Duplicate history item ${item.id}`);
          seenHistory.add(item.id);
        }
      }
      assert.strictEqual(seenHistory.size, 110);

      // Oversized limit/pageSize in centerMode capped at 35
      const centerCapResp: any = await (
        await fetch(`${baseUrl}/api/sms/notifications?centerMode=true&page=1&pageSize=100`, { headers })
      ).json();
      assert.strictEqual(centerCapResp.pageSize, 35);
      assert.strictEqual(centerCapResp.items.length, 35);

      // Without centerMode (SmsReports mode), pageSize remains capped at 20
      const reportCapResp: any = await (
        await fetch(`${baseUrl}/api/sms/notifications?page=1&pageSize=35`, { headers })
      ).json();
      assert.strictEqual(reportCapResp.pageSize, 20, 'SmsReports default max pageSize=20 must stay untouched');
      assert.strictEqual(reportCapResp.items.length, 20);

      // Filter by status=FAILED clamps invalid page and recalculates totals
      const historyFilteredResp: any = await (
        await fetch(`${baseUrl}/api/sms/notifications?centerMode=true&status=FAILED&page=10&limit=35`, { headers })
      ).json();
      assert.strictEqual(historyFilteredResp.total, 7); // 35 DONE records with i % 5 === 0 -> 7 FAILED
      assert.strictEqual(historyFilteredResp.totalPages, 1);
      assert.strictEqual(historyFilteredResp.page, 1);
      assert.strictEqual(historyFilteredResp.items.length, 7);
    } finally {
      await close();
      restoreCache();
      (supabaseAdmin as any).from = origAdminFrom;
      (supabasePublic.auth as any).getUser = origGetUser;
    }
  });

  await t.test('3. SmsCenter.tsx and SmsCenterTableSkeleton wire 35/page pagination across all 4 tabs, filter/tab resets, and cache guards', () => {
    const smsSrc = readSrc('src/pages/dashboard/SmsCenter.tsx');
    const paginationSrc = readSrc('src/components/common/Pagination.tsx');

    // Exact 4 <Pagination /> usages (Repaired, Received, Confirmation, History) using 35/page
    const pageSizeMatches = smsSrc.match(/pageSize=\{DEFAULT_DASHBOARD_PAGE_SIZE\}/g) || [];
    assert.strictEqual(pageSizeMatches.length, 4, 'All 4 SMS Center tabs must wire pageSize={DEFAULT_DASHBOARD_PAGE_SIZE} (35)');

    // Never hide Previous/Next on single non-empty page in SMS Center
    assert.doesNotMatch(smsSrc, /hideNavigationOnSinglePage/, 'SMS Center must render Previous/Next disabled controls cleanly on single-page datasets');

    // Ensure Pagination.tsx adds explicit aria-disabled alongside disabled
    assert.match(paginationSrc, /aria-disabled=\{disabled \|\| isFirstPage \? true : undefined\}/);
    assert.match(paginationSrc, /aria-disabled=\{disabled \|\| isLastPage \? true : undefined\}/);

    // Tab switching resets target tab back to page 1
    assert.match(
      smsSrc,
      /onValueChange=\{\(val: any\) => \{[\s\S]*if \(val === 'REPAIRED'\) setRepairedPage\(1\);[\s\S]*else if \(val === 'RECEIVED'\) setReceivedPage\(1\);[\s\S]*else if \(val === 'CONFIRMATION'\) setConfirmPage\(1\);[\s\S]*else if \(val === 'HISTORY'\) setHistoryPage\(1\);/,
      'Tab switch must reset the active tab to page 1'
    );

    // Custom date bounds, search, presets, status/channel filters reset to page 1
    assert.match(smsSrc, /setRepairedCustomStart\(e\.target\.value\);\s*setRepairedPage\(1\);/);
    assert.match(smsSrc, /setRepairedCustomEnd\(e\.target\.value\);\s*setRepairedPage\(1\);/);
    assert.match(smsSrc, /setReceivedCustomStart\(e\.target\.value\);\s*setReceivedPage\(1\);/);
    assert.match(smsSrc, /setReceivedCustomEnd\(e\.target\.value\);\s*setReceivedPage\(1\);/);
    assert.match(smsSrc, /setHistorySearch\(e\.target\.value\);\s*setHistoryPage\(1\);/);
    assert.match(smsSrc, /setHistoryStatusFilter\(e\.target\.value\);\s*setHistoryPage\(1\);/);
    assert.match(smsSrc, /setHistoryChannelFilter\(e\.target\.value\);\s*setHistoryPage\(1\);/);

    // Stale-closure Filter / Apply Filter guard (avoids calling fetch with page !== 1)
    assert.match(smsSrc, /if \(repairedPage !== 1\) \{\s*setRepairedPage\(1\);\s*\} else \{\s*fetchRepairedDevices\(\);\s*\}/);
    assert.match(smsSrc, /if \(receivedPage !== 1\) \{\s*setReceivedPage\(1\);\s*\} else \{\s*fetchReceivedDevices\(\);\s*\}/);
    assert.match(smsSrc, /if \(historyPage !== 1\) \{\s*setHistoryPage\(1\);\s*\} else \{\s*fetchHistory\(\);\s*\}/);

    // Cache safety: page 2+ must never overwrite page-1 cache
    assert.strictEqual(
      (smsSrc.match(/if \(resolvedPage === 1\) \{\s*useDashboardCache\.getState\(\)\.setSmsCenter/g) || []).length,
      2,
      'Both Repaired and Received fetches must only cache page 1 records'
    );

    // No misleading Page X of Y when 0 records
    assert.match(smsSrc, /repairedTotal > 0 && \(\s*<div[^>]*>\s*Page \{repairedPage\} of \{repairedTotalPages\}/);
    assert.match(smsSrc, /receivedTotal > 0 && \(\s*<div[^>]*>\s*Page \{receivedPage\} of \{receivedTotalPages\}/);
    assert.match(smsSrc, /pendingConfirmationsTotal > 0 && \(\s*<div[^>]*>\s*Page \{confirmPage\} of \{confirmTotalPages\}/);
    assert.match(smsSrc, /historyTotal > 0 && \(\s*<span[^>]*>\s*Page \{historyPage\} of \{historyTotalPages\}/);

    // All 4 skeleton variants include stable pagination footer placeholders
    for (const variant of ['REPAIRED', 'RECEIVED', 'CONFIRMATION', 'HISTORY'] as const) {
      const skelHtml = renderToStaticMarkup(
        React.createElement(SmsCenterTableSkeleton, { variant, rows: 3 })
      );
      assert.ok(skelHtml.includes('role="status"'), `${variant} skeleton renders accessible status container`);
      assert.ok(skelHtml.includes('dark:border-slate-700/80'), `${variant} skeleton renders pagination bar placeholder`);
    }
  });
});
