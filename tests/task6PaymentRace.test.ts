import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import { roundFinancial } from '../src/lib/format';
import { resetRateLimitBuckets } from '../api/_server/utils/securityHelpers';

const projectRoot = process.cwd();

function seedApprovedDevice(
  approvedDevices: Map<string, any>,
  userId: string,
  deviceIdentifier: string
) {
  const id = uuidv4();
  const now = new Date().toISOString();
  approvedDevices.set(id, {
    id,
    userId,
    deviceIdentifier,
    deviceName: 'Mock Workstation',
    deviceType: 'DESKTOP',
    status: 'APPROVED',
    lastUsedAt: now,
    createdAt: now,
    updatedAt: now,
  });
}

function round2(n: number): number {
  return roundFinancial(n, 2);
}

function makeServer() {
  const app = createApp();
  const server = http.createServer(app);
  return new Promise<{ server: http.Server; baseUrl: string }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function reqJson(
  baseUrl: string,
  method: string,
  urlPath: string,
  token: string,
  body?: any,
  extraHeaders: Record<string, string> = {}
) {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...extraHeaders,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

test('Task 6 SQL migration & rollback satisfy locking, idempotency, and least-privilege rules', () => {
  const sql = fs.readFileSync(
    path.join(projectRoot, 'supabase/migrations/20261223_task6_payment_race.sql'),
    'utf-8'
  );
  const rollback = fs.readFileSync(
    path.join(projectRoot, 'supabase/migrations/ROLLBACK_20261223_task6_payment_race.sql'),
    'utf-8'
  );

  // Additive column & partial unique index (NULL allowed for legacy rows & old browser tabs)
  assert.match(sql, /ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;/);
  assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS "Payment_idempotencyKey_key"/);
  assert.match(sql, /WHERE "idempotencyKey" IS NOT NULL;/);
  assert.match(sql, /ALTER TABLE public\."Payment" ENABLE ROW LEVEL SECURITY;/);

  // All 5 SECURITY DEFINER functions set safe search_path & UTC timezone
  const fnDefs = sql.match(/^SECURITY DEFINER$/gm) || [];
  const searchPaths = sql.match(/^SET search_path = public, pg_temp$/gm) || [];
  const tzLines = sql.match(/^SET TimeZone = 'UTC'$/gm) || [];
  assert.equal(fnDefs.length, 5, 'Expected 5 SECURITY DEFINER functions');
  assert.equal(searchPaths.length, 5, 'Every SECURITY DEFINER function must set search_path = public, pg_temp');
  assert.equal(tzLines.length, 5, 'Every SECURITY DEFINER function must set TimeZone = UTC');

  const sigs = [
    'public.record_repair_payment(TEXT, TEXT, DOUBLE PRECISION, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ)',
    'public.record_repair_payment_adjustment(TEXT, TEXT, DOUBLE PRECISION, TEXT, TEXT, TEXT, TIMESTAMPTZ)',
    'public.create_repair_with_payment(JSONB, TEXT, TEXT, TEXT, BOOLEAN)',
    'public.update_repair_locked(TEXT, JSONB, BOOLEAN)',
    'public.delete_repairs_locked(TEXT[])',
  ];
  for (const sig of sigs) {
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC, anon, authenticated;`), `Revoke missing for ${sig}`);
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION ${sig} TO service_role;`), `Grant missing for ${sig}`);
    assert.ok(rollback.includes(`DROP FUNCTION IF EXISTS ${sig};`), `Rollback drop missing for ${sig}`);
  }

  // Row-level locks, unique_violation race handling, deterministic bulk lock ordering, dynamic pg_attribute safety
  assert.match(sql, /FROM public\."Repair"[\s\S]*?FOR UPDATE;/);
  assert.match(sql, /ORDER BY "id"\s+FOR UPDATE;/);
  assert.match(sql, /EXCEPTION WHEN unique_violation THEN/);
  assert.match(sql, /pg_attribute/);
  assert.match(sql, /WOULD_GO_NEGATIVE/);
  assert.match(sql, /v_allowed_insert_cols\s+CONSTANT\s+TEXT\[\]/);
  assert.match(sql, /v_allowed_update_cols\s+CONSTANT\s+TEXT\[\]/);
  assert.match(sql, /format\('%I', a\.attname\)/);
  assert.match(sql, /format\('UPDATE public\."Repair" SET %s WHERE "id" = \$2', v_set_clause\)\s+USING v_updated, p_repair_id;/);
  assert.match(sql, /v_next_paid := COALESCE\(v_existing\."totalPaid", v_existing\."advancePaid", 0\)::double precision;/);

  // Extract v_allowed_update_cols body and verify immutable/ledger-owned columns are excluded
  const updateAllowMatch = sql.match(/v_allowed_update_cols\s+CONSTANT\s+TEXT\[\]\s*:=\s*ARRAY\[([\s\S]*?)\];/);
  assert.ok(updateAllowMatch, 'v_allowed_update_cols allowlist array must exist');
  for (const forbidden of ['id', 'repairNumber', 'createdAt', 'createdById', 'totalPaid']) {
    assert.doesNotMatch(
      updateAllowMatch[1],
      new RegExp(`'${forbidden}'`),
      `update_repair_locked allowlist must exclude '${forbidden}'`
    );
  }

  // Extract record_repair_payment, record_repair_payment_adjustment and delete_repairs_locked bodies and confirm zero dynamic SQL EXECUTE
  const recordFnMatch = sql.match(/FUNCTION public\.record_repair_payment\([\s\S]*?AS \$\$([\s\S]*?)\$\$;/);
  assert.ok(recordFnMatch, 'record_repair_payment body must exist');
  assert.doesNotMatch(recordFnMatch[1], /\bEXECUTE\b/, 'record_repair_payment must not use dynamic EXECUTE');
  const adjFnMatch = sql.match(/FUNCTION public\.record_repair_payment_adjustment\([\s\S]*?AS \$\$([\s\S]*?)\$\$;/);
  assert.ok(adjFnMatch, 'record_repair_payment_adjustment body must exist');
  assert.doesNotMatch(adjFnMatch[1], /\bEXECUTE\b/, 'record_repair_payment_adjustment must not use dynamic EXECUTE');
  assert.doesNotMatch(adjFnMatch[1], /\b(UPDATE|DELETE FROM)\s+public\."Payment"/, 'adjustment RPC must be append-only on Payment');
  const lockIdx = adjFnMatch[1].indexOf('FOR UPDATE;');
  const recheckIdx = adjFnMatch[1].indexOf('WHERE "idempotencyKey" = v_idem_key', lockIdx);
  const negCheckIdx = adjFnMatch[1].indexOf('IF v_new_total_paid < 0 THEN');
  assert.ok(lockIdx > 0, 'record_repair_payment_adjustment must lock Repair row FOR UPDATE');
  assert.ok(recheckIdx > lockIdx, 'record_repair_payment_adjustment must re-check idempotencyKey after Repair FOR UPDATE lock');
  assert.ok(negCheckIdx > recheckIdx, 'record_repair_payment_adjustment must re-check idempotencyKey before below-zero check');
  const deleteFnMatch = sql.match(/FUNCTION public\.delete_repairs_locked[\s\S]*?AS \$\$([\s\S]*?)\$\$;/);
  assert.ok(deleteFnMatch, 'delete_repairs_locked body must exist');
  assert.doesNotMatch(deleteFnMatch[1], /\bEXECUTE\b/, 'delete_repairs_locked must not use dynamic EXECUTE');

  assert.match(rollback, /DROP INDEX IF EXISTS public\."Payment_idempotencyKey_key";/);
  assert.match(rollback, /ALTER TABLE public\."Payment" DROP COLUMN IF EXISTS "idempotencyKey";/);
});

test('Task 6 source wiring removes direct Payment mutations, routes UI through locked endpoints, and preserves revenue RBAC', () => {
  const revenueSrc = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/revenue.ts'), 'utf-8');
  const repairsSrc = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/repairs.ts'), 'utf-8');
  const couriersSrc = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/couriers.ts'), 'utf-8');
  const paymentSvcSrc = fs.readFileSync(path.join(projectRoot, 'api/_server/services/paymentService.ts'), 'utf-8');
  const modalSrc = fs.readFileSync(path.join(projectRoot, 'src/components/revenue/RecordPaymentModal.tsx'), 'utf-8');
  const drawerSrc = fs.readFileSync(path.join(projectRoot, 'src/components/repair/WorkorderDrawer.tsx'), 'utf-8');
  const detailSrc = fs.readFileSync(path.join(projectRoot, 'src/components/repair/RepairRecordDetail.tsx'), 'utf-8');
  const editModalSrc = fs.readFileSync(path.join(projectRoot, 'src/components/repair/EditRepairModal.tsx'), 'utf-8');
  const journalSrc = fs.readFileSync(path.join(projectRoot, 'src/components/revenue/FinancialTransactionsJournal.tsx'), 'utf-8');

  for (const [name, src] of [
    ['revenue.ts', revenueSrc],
    ['repairs.ts', repairsSrc],
    ['couriers.ts', couriersSrc],
    ['paymentService.ts', paymentSvcSrc],
  ] as const) {
    assert.doesNotMatch(
      src,
      /from\(['"]Payment['"]\)\.(insert|update|delete|upsert)/,
      `${name} must not perform unlocked direct Payment mutations`
    );
  }

  assert.match(paymentSvcSrc, /rpc\('record_repair_payment'/);
  assert.match(paymentSvcSrc, /rpc\('record_repair_payment_adjustment'/);
  assert.match(revenueSrc, /recordRepairPaymentAtomic/);
  assert.match(revenueSrc, /const REVENUE_ANALYTICS_ROLES = \['SUPER_ADMIN', 'ADMIN'\];/);
  assert.match(revenueSrc, /const REVENUE_VIEW_ROLES = \['SUPER_ADMIN', 'ADMIN'\];/);
  assert.match(revenueSrc, /PAYMENT_ADJUSTMENT/);
  assert.match(repairsSrc, /recordRepairPaymentAtomic/);
  assert.match(repairsSrc, /recordRepairPaymentAdjustmentAtomic/);
  assert.match(repairsSrc, /const REPAIR_COUNTER_PAYMENT_ROLES = \[.*'HEAD_TECHNICIAN'.*'LEAD_TECHNICIAN'.*\];/);
  assert.match(repairsSrc, /const REPAIR_PAYMENT_ADJUSTMENT_ROLES = \['SUPER_ADMIN', 'ADMIN'\];/);
  assert.match(repairsSrc, /rpc\('create_repair_with_payment'/);
  assert.match(repairsSrc, /rpc\('update_repair_locked'/);
  assert.match(repairsSrc, /rpc\('delete_repairs_locked'/);
  assert.match(couriersSrc, /rpc\('create_repair_with_payment'/);

  // RecordPaymentModal
  assert.match(modalSrc, /submitInFlightRef/);
  assert.match(modalSrc, /idempotencyKeyRef/);
  assert.match(modalSrc, /idempotencyKey:\s*idempotencyKeyRef\.current\.key/);

  // WorkorderDrawer must hide Record Payment from ACCOUNTANT
  const drawerPayRoleMatch = drawerSrc.match(/const canManagePayments = \[([\s\S]*?)\]\.includes/);
  assert.ok(drawerPayRoleMatch, 'WorkorderDrawer canManagePayments list must exist');
  assert.doesNotMatch(drawerPayRoleMatch[1], /'ACCOUNTANT'/, 'WorkorderDrawer must hide Record Payment from ACCOUNTANT');

  // FinancialTransactionsJournal must not prefix negative adjustments with '+'
  assert.match(journalSrc, /tx\.amount < 0 \? formatNPR\(tx\.amount\) : `\+\$\{formatNPR\(tx\.amount\)\}`/);
  assert.match(journalSrc, /PAYMENT_ADJUSTMENT/);

  // WorkorderDrawer & RepairRecordDetail must post to /repairs/:id/payments with idempotencyKey and NOT patch totalPaid
  for (const [name, src] of [
    ['WorkorderDrawer.tsx', drawerSrc],
    ['RepairRecordDetail.tsx', detailSrc],
  ] as const) {
    assert.match(src, /api\.post\(`\/repairs\/\$\{repair\.id\}\/payments`/, `${name} must call POST /repairs/:id/payments`);
    assert.match(src, /submitInFlightRef/, `${name} must guard against double submit`);
    assert.match(src, /idempotencyKeyRef/, `${name} must track idempotencyKey`);
    assert.match(src, /idempotencyKey:\s*idempotencyKeyRef\.current\.key/, `${name} must send idempotencyKey`);
    assert.doesNotMatch(src, /totalPaid:\s*newTotalPaid/, `${name} must not compute or PATCH totalPaid on client`);
  }

  // RepairRecordDetail must expose SUPER_ADMIN/ADMIN-only adjustment form with confirmation & idempotency key
  assert.match(detailSrc, /const canAdjustPayments = \['SUPER_ADMIN', 'ADMIN'\]\.includes\(normalizeRole\(user\?\.role\)\);/);
  assert.match(detailSrc, /api\.post\(`\/repairs\/\$\{repair\.id\}\/payments\/adjustment`/);
  assert.match(detailSrc, /adjustmentInFlightRef/);
  assert.match(detailSrc, /adjustmentIdempotencyKeyRef/);
  assert.match(detailSrc, /Confirm Payment Adjustment/);
  assert.match(detailSrc, /Reason \(Required\)/);
  assert.match(detailSrc, /Total paid cannot go below zero\./);

  // EditRepairModal must not send totalPaid in PATCH payload
  const editPayloadMatch = editModalSrc.match(/const payload:\s*any\s*=\s*\{([\s\S]*?)\};/);
  assert.ok(editPayloadMatch, 'EditRepairModal payload block must exist');
  assert.doesNotMatch(editPayloadMatch[1], /\btotalPaid\s*:/, 'EditRepairModal must not send totalPaid in PATCH payload');
});

test('Task 6 runtime: parallel payments, idempotent retry, conflicts, keyless legacy tabs, RBAC, fail-closed, and repair writers', async () => {
  resetRateLimitBuckets();
  const adminId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const recepId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const managerId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const leadTechId = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const headTechId = '77777777-7777-4777-8777-777777777777';
  const accountantId = '12121212-1212-4121-8121-121212121212';
  const techId = '34343434-3434-4343-8343-343434343434';
  const assistantId = '56565656-5656-4565-8565-565656565656';

  const adminSid = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  const recepSid = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const managerSid = '78787878-7878-4787-8787-787878787878';
  const leadTechSid = '90909090-9090-4909-8909-909090909090';
  const headTechSid = '88888888-8888-4888-8888-888888888888';
  const accountantSid = 'abababab-abab-4aba-8aba-abababababab';
  const techSid = 'cdcdcdcd-cdcd-4cdc-8cdc-cdcdcdcdcdcd';
  const assistantSid = 'efefefef-efef-4efe-8efe-efefefefefef';

  const repairId1 = '11111111-1111-4111-8111-111111111111';
  const repairId2 = '22222222-2222-4222-8222-222222222222';
  const repairCancelledId = '33333333-3333-4333-8333-333333333333';
  const futureIso = new Date(Date.now() + 60 * 60 * 1000).toISOString();

  const users = new Map<string, any>([
    [adminId, { id: adminId, email: 'admin@mtslab.test', name: 'Admin', role: 'ADMIN', isActive: true, accountStatus: 'ACTIVE', tokenVersion: 1, branchId: 'branch-1', deletedAt: null }],
    [recepId, { id: recepId, email: 'desk@mtslab.test', name: 'Desk', role: 'RECEPTIONIST', isActive: true, accountStatus: 'ACTIVE', tokenVersion: 1, branchId: 'branch-1', deletedAt: null }],
    [managerId, { id: managerId, email: 'mgr@mtslab.test', name: 'Manager', role: 'MANAGER', isActive: true, accountStatus: 'ACTIVE', tokenVersion: 1, branchId: 'branch-1', deletedAt: null }],
    [leadTechId, { id: leadTechId, email: 'lead@mtslab.test', name: 'Lead Tech', role: 'LEAD_TECHNICIAN', isActive: true, accountStatus: 'ACTIVE', tokenVersion: 1, branchId: 'branch-1', deletedAt: null }],
    [headTechId, { id: headTechId, email: 'head@mtslab.test', name: 'Head Tech', role: 'HEAD_TECHNICIAN', isActive: true, accountStatus: 'ACTIVE', tokenVersion: 1, branchId: 'branch-1', deletedAt: null }],
    [accountantId, { id: accountantId, email: 'acct@mtslab.test', name: 'Accountant', role: 'ACCOUNTANT', isActive: true, accountStatus: 'ACTIVE', tokenVersion: 1, branchId: 'branch-1', deletedAt: null }],
    [techId, { id: techId, email: 'tech@mtslab.test', name: 'Tech', role: 'TECHNICIAN', isActive: true, accountStatus: 'ACTIVE', tokenVersion: 1, branchId: 'branch-1', deletedAt: null }],
    [assistantId, { id: assistantId, email: 'asst@mtslab.test', name: 'Assistant', role: 'TECHNICAL_ASSISTANT', isActive: true, accountStatus: 'ACTIVE', tokenVersion: 1, branchId: 'branch-1', deletedAt: null }],
  ]);

  const sessions = new Map<string, any>([
    [adminSid, { id: adminSid, userId: adminId, deviceIdentifier: 'dev-admin', isRevoked: false, expiresAt: futureIso }],
    [recepSid, { id: recepSid, userId: recepId, deviceIdentifier: 'dev-recep', isRevoked: false, expiresAt: futureIso }],
    [managerSid, { id: managerSid, userId: managerId, deviceIdentifier: 'dev-mgr', isRevoked: false, expiresAt: futureIso }],
    [leadTechSid, { id: leadTechSid, userId: leadTechId, deviceIdentifier: 'dev-lead', isRevoked: false, expiresAt: futureIso }],
    [headTechSid, { id: headTechSid, userId: headTechId, deviceIdentifier: 'dev-head', isRevoked: false, expiresAt: futureIso }],
    [accountantSid, { id: accountantSid, userId: accountantId, deviceIdentifier: 'dev-acct', isRevoked: false, expiresAt: futureIso }],
    [techSid, { id: techSid, userId: techId, deviceIdentifier: 'dev-tech', isRevoked: false, expiresAt: futureIso }],
    [assistantSid, { id: assistantSid, userId: assistantId, deviceIdentifier: 'dev-asst', isRevoked: false, expiresAt: futureIso }],
  ]);

  const approvedDevices = new Map<string, any>();
  seedApprovedDevice(approvedDevices, adminId, 'dev-admin');
  seedApprovedDevice(approvedDevices, recepId, 'dev-recep');
  seedApprovedDevice(approvedDevices, managerId, 'dev-mgr');
  seedApprovedDevice(approvedDevices, leadTechId, 'dev-lead');
  seedApprovedDevice(approvedDevices, headTechId, 'dev-head');
  seedApprovedDevice(approvedDevices, accountantId, 'dev-acct');
  seedApprovedDevice(approvedDevices, techId, 'dev-tech');
  seedApprovedDevice(approvedDevices, assistantId, 'dev-asst');

  const repairs = new Map<string, any>([
    [repairId1, { id: repairId1, repairNumber: 'MTS-1001', customerName: 'Test Customer 1', estimatedCost: 2500, advancePaid: 0, totalPaid: 0, paymentStatus: 'UNPAID', status: 'RECEIVED', branchId: 'branch-1', technicianId: null, remarks: '' }],
    [repairId2, { id: repairId2, repairNumber: 'MTS-1002', customerName: 'Test Customer 2', estimatedCost: 3000, advancePaid: 0, totalPaid: 0, paymentStatus: 'UNPAID', status: 'RECEIVED', branchId: 'branch-1', technicianId: null, remarks: '' }],
    [repairCancelledId, { id: repairCancelledId, repairNumber: 'MTS-1003', customerName: 'Cancelled Customer', estimatedCost: 1500, advancePaid: 0, totalPaid: 0, paymentStatus: 'UNPAID', status: 'CANCELLED', branchId: 'branch-1', technicianId: null, remarks: '' }],
  ]);

  const payments = new Map<string, any>();
  const paymentsByIdem = new Map<string, any>();
  const rpcLog: Array<{ fn: string; args: any }> = [];
  let forceRpcError = false;
  let lockChain = Promise.resolve();

  const withRepairLock = async <T>(fn: () => Promise<T>): Promise<T> => {
    const prev = lockChain;
    let release!: () => void;
    lockChain = new Promise<void>((r) => {
      release = r;
    });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  };

  const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
  const origRpc = (supabaseAdmin as any).rpc?.bind(supabaseAdmin);

  (supabaseAdmin as any).from = (table: string) => {
    const store =
      table === 'User'
        ? users
        : table === 'Session'
          ? sessions
          : table === 'ApprovedDevice'
            ? approvedDevices
            : table === 'Repair'
              ? repairs
              : table === 'Payment'
                ? payments
                : new Map<string, any>();
    const filters: Array<(r: any) => boolean> = [];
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
      is: (col: string, val: any) => {
        filters.push((r) => (val === null ? r[col] === null || r[col] === undefined : r[col] === val));
        return chain;
      },
      or: () => chain,
      in: (col: string, vals: any[]) => {
        filters.push((r) => vals.includes(r[col]));
        return chain;
      },
      ilike: (col: string, val: string) => {
        const needle = String(val).replace(/%/g, '').toLowerCase();
        filters.push((r) => String(r[col] || '').toLowerCase().includes(needle));
        return chain;
      },
      order: () => chain,
      limit: () => chain,
      single: async () => {
        const row = matchRows()[0];
        return row ? { data: { ...row }, error: null } : { data: null, error: { message: 'Not found' } };
      },
      maybeSingle: async () => {
        const row = matchRows()[0];
        return { data: row ? { ...row } : null, error: null };
      },
      insert: (rows: any[]) => {
        const arr = Array.isArray(rows) ? rows : [rows];
        for (const row of arr) {
          const id = row.id || uuidv4();
          store.set(id, { ...row, id });
        }
        return {
          select: () => ({
            single: async () => ({ data: arr[0] ? { ...arr[0] } : null, error: null }),
          }),
          then: (resolve: any) => resolve({ data: arr, error: null }),
        };
      },
      update: (payload: any) => {
        for (const r of matchRows()) {
          Object.assign(r, payload);
        }
        return chain;
      },
      delete: () => {
        for (const r of matchRows()) {
          store.delete(r.id);
        }
        return chain;
      },
      then: (resolve: any) => resolve({ data: matchRows().map((r) => ({ ...r })), error: null }),
    };
    return chain;
  };

  (supabaseAdmin as any).rpc = async (fnName: string, args: any = {}) => {
    rpcLog.push({ fn: fnName, args });
    if (forceRpcError) {
      return { data: null, error: { message: 'simulated rpc failure' } };
    }

    if (fnName === 'record_repair_payment') {
      // Introduce micro-yield before lock to simulate real concurrent arrivals
      await new Promise((r) => setTimeout(r, 5));
      return withRepairLock(async () => {
        const idemKey = args.p_idempotency_key ? String(args.p_idempotency_key).trim() : null;
        const payAmount = round2(Number(args.p_amount));
        const method = String(args.p_method || 'CASH').trim().toUpperCase();
        const ref = args.p_reference ? String(args.p_reference).trim() : null;
        const type = String(args.p_type || 'SETTLEMENT').trim().toUpperCase();
        const nowMs = args.p_created_at ? Date.parse(args.p_created_at) : Date.now();

        if (idemKey && paymentsByIdem.has(idemKey)) {
          const existing = paymentsByIdem.get(idemKey);
          if (existing.repairId !== args.p_repair_id || round2(existing.amount) !== payAmount) {
            return {
              data: [{
                outcome: 'IDEMPOTENCY_CONFLICT',
                payment_id: existing.id,
                repair_id: null,
                repair_number: null,
                customer_name: null,
                amount: round2(existing.amount),
                method: existing.method,
                reference: existing.reference,
                previous_total_paid: null,
                new_total_paid: null,
                payment_status: null,
                created_at: existing.createdAt,
              }],
              error: null,
            };
          }
          const rep = repairs.get(existing.repairId);
          return {
            data: [{
              outcome: 'IDEMPOTENT_REPLAY',
              payment_id: existing.id,
              repair_id: existing.repairId,
              repair_number: rep.repairNumber,
              customer_name: rep.customerName,
              amount: round2(existing.amount),
              method: existing.method,
              reference: existing.reference,
              previous_total_paid: rep.totalPaid,
              new_total_paid: rep.totalPaid,
              payment_status: rep.paymentStatus,
              created_at: existing.createdAt,
            }],
            error: null,
          };
        }

        const rep = repairs.get(args.p_repair_id);
        if (!rep) {
          return { data: [{ outcome: 'NOT_FOUND' }], error: null };
        }

        if (!idemKey) {
          const dup = Array.from(payments.values()).some(
            (p) =>
              p.repairId === args.p_repair_id &&
              nowMs - Date.parse(p.createdAt) <= 10_000 &&
              round2(p.amount) === payAmount &&
              String(p.method || 'CASH').trim().toUpperCase() === method &&
              (!ref || String(p.reference || '').trim() === ref)
          );
          if (dup) {
            return { data: [{ outcome: 'DUPLICATE_10S' }], error: null };
          }
        }

        const prevPaid = Number(rep.totalPaid || 0);
        const estCost = Number(rep.estimatedCost || 0);
        const newTotalPaid = round2(prevPaid + payAmount);
        const newStatus = newTotalPaid >= estCost && estCost > 0 ? 'PAID' : newTotalPaid > 0 ? 'PARTIAL' : 'UNPAID';
        const payRow = {
          id: args.p_payment_id,
          repairId: args.p_repair_id,
          amount: payAmount,
          method,
          reference: ref,
          idempotencyKey: idemKey,
          createdAt: new Date(nowMs).toISOString(),
        };
        payments.set(payRow.id, payRow);
        if (idemKey) paymentsByIdem.set(idemKey, payRow);
        rep.totalPaid = newTotalPaid;
        rep.paymentStatus = newStatus;
        if (type === 'ADVANCE' && Number(rep.advancePaid || 0) === 0) {
          rep.advancePaid = payAmount;
        }
        return { data: [{
          outcome: 'RECORDED',
          payment_id: payRow.id,
          repair_id: rep.id,
          repair_number: rep.repairNumber,
          customer_name: rep.customerName,
          amount: payAmount,
          method,
          reference: ref,
          previous_total_paid: prevPaid,
          new_total_paid: newTotalPaid,
          payment_status: newStatus,
          created_at: payRow.createdAt,
        }], error: null };
      });
    }

    if (fnName === 'record_repair_payment_adjustment') {
      return withRepairLock(async () => {
        const idemKey = args.p_idempotency_key ? String(args.p_idempotency_key).trim() : null;
        const reason = args.p_reason ? String(args.p_reason).trim() : '';
        const adjAmount = round2(Number(args.p_amount));
        const method = String(args.p_method || 'OTHER').trim().toUpperCase();
        const nowMs = args.p_created_at ? Date.parse(args.p_created_at) : Date.now();
        if (!idemKey || !reason || !Number.isFinite(adjAmount) || adjAmount === 0) {
          return { data: [{ outcome: 'INVALID_INPUT' }], error: null };
        }
        const ref = `ADJ: ${reason}`.slice(0, 120);
        if (paymentsByIdem.has(idemKey)) {
          const existing = paymentsByIdem.get(idemKey);
          if (existing.repairId !== args.p_repair_id || round2(existing.amount) !== adjAmount) {
            return { data: [{ outcome: 'IDEMPOTENCY_CONFLICT', payment_id: existing.id, amount: round2(existing.amount) }], error: null };
          }
          const rep = repairs.get(existing.repairId);
          return {
            data: [{
              outcome: 'IDEMPOTENT_REPLAY',
              payment_id: existing.id,
              repair_id: existing.repairId,
              repair_number: rep.repairNumber,
              customer_name: rep.customerName,
              amount: round2(existing.amount),
              method: existing.method,
              reference: existing.reference,
              previous_total_paid: rep.totalPaid,
              new_total_paid: rep.totalPaid,
              payment_status: rep.paymentStatus,
              created_at: existing.createdAt,
            }],
            error: null,
          };
        }
        const rep = repairs.get(args.p_repair_id);
        if (!rep) return { data: [{ outcome: 'NOT_FOUND' }], error: null };
        const prevPaid = Number(rep.totalPaid || 0);
        const estCost = Number(rep.estimatedCost || 0);
        const newTotalPaid = round2(prevPaid + adjAmount);
        if (newTotalPaid < 0) {
          return {
            data: [{
              outcome: 'WOULD_GO_NEGATIVE',
              repair_id: rep.id,
              repair_number: rep.repairNumber,
              customer_name: rep.customerName,
              amount: adjAmount,
              method,
              reference: ref,
              previous_total_paid: prevPaid,
              new_total_paid: prevPaid,
              payment_status: rep.paymentStatus,
            }],
            error: null,
          };
        }
        const newStatus = newTotalPaid >= estCost && estCost > 0 ? 'PAID' : newTotalPaid > 0 ? 'PARTIAL' : 'UNPAID';
        const adjRow = {
          id: args.p_payment_id,
          repairId: args.p_repair_id,
          amount: adjAmount,
          method,
          reference: ref,
          idempotencyKey: idemKey,
          createdAt: new Date(nowMs).toISOString(),
        };
        payments.set(adjRow.id, adjRow);
        paymentsByIdem.set(idemKey, adjRow);
        rep.totalPaid = newTotalPaid;
        rep.paymentStatus = newStatus;
        return {
          data: [{
            outcome: 'RECORDED',
            payment_id: adjRow.id,
            repair_id: rep.id,
            repair_number: rep.repairNumber,
            customer_name: rep.customerName,
            amount: adjAmount,
            method,
            reference: ref,
            previous_total_paid: prevPaid,
            new_total_paid: newTotalPaid,
            payment_status: newStatus,
            created_at: adjRow.createdAt,
          }],
          error: null,
        };
      });
    }

    if (fnName === 'create_repair_with_payment') {
      return withRepairLock(async () => {
        const rep = { ...args.p_repair };
        const est = Math.max(0, Number(rep.estimatedCost || 0));
        const adv = Math.max(0, Number(rep.advancePaid || 0));
        rep.totalPaid = adv;
        rep.paymentStatus = adv > 0 && est > 0 && adv >= est ? 'PAID' : adv > 0 ? 'PARTIAL' : 'UNPAID';
        repairs.set(rep.id, rep);
        let paymentId: string | null = null;
        let paymentCreated = false;
        if (args.p_create_payment_row && adv > 0) {
          paymentId = args.p_payment_id || uuidv4();
          const payRow = {
            id: paymentId,
            repairId: rep.id,
            amount: round2(adv),
            method: args.p_payment_method || 'CASH',
            reference: args.p_payment_reference || 'Intake Advance Deposit',
            idempotencyKey: `intake:${rep.id}`,
            createdAt: new Date().toISOString(),
          };
          payments.set(paymentId!, payRow);
          paymentsByIdem.set(payRow.idempotencyKey, payRow);
          paymentCreated = true;
        }
        return { data: [{ repair: { ...rep }, payment_id: paymentId, payment_created: paymentCreated }], error: null };
      });
    }

    if (fnName === 'update_repair_locked') {
      return withRepairLock(async () => {
        const rep = repairs.get(args.p_repair_id);
        if (!rep) return { data: [], error: null };
        const patch = { ...(args.p_patch || {}) };
        delete patch.id;
        delete patch.repairNumber;
        delete patch.createdAt;
        delete patch.createdById;
        delete patch.totalPaid;
        Object.assign(rep, patch);
        if (args.p_recompute_payment_status) {
          const nextEst = Number(rep.estimatedCost || 0);
          const nextPaid = Number(rep.totalPaid ?? rep.advancePaid ?? 0);
          rep.paymentStatus = nextPaid <= 0 ? 'UNPAID' : nextEst > 0 && nextPaid >= nextEst ? 'PAID' : 'PARTIAL';
        }
        return { data: [{ repair: { ...rep } }], error: null };
      });
    }

    if (fnName === 'delete_repairs_locked') {
      return withRepairLock(async () => {
        const ids: string[] = Array.isArray(args.p_repair_ids) ? Array.from(new Set(args.p_repair_ids)).sort() : [];
        for (const id of ids) {
          repairs.delete(id);
          for (const [pid, p] of payments.entries()) {
            if (p.repairId === id) {
              if (p.idempotencyKey) paymentsByIdem.delete(p.idempotencyKey);
              payments.delete(pid);
            }
          }
        }
        return { data: [{ deleted_count: ids.length, deleted_ids: ids }], error: null };
      });
    }

    return { data: null, error: null };
  };

  const adminToken = jwt.sign({ id: adminId, email: 'admin@mtslab.test', role: 'ADMIN', sid: adminSid, tv: 1 }, config.jwtSecret);
  const recepToken = jwt.sign({ id: recepId, email: 'desk@mtslab.test', role: 'RECEPTIONIST', sid: recepSid, tv: 1 }, config.jwtSecret);
  const managerToken = jwt.sign({ id: managerId, email: 'mgr@mtslab.test', role: 'MANAGER', sid: managerSid, tv: 1 }, config.jwtSecret);
  const leadTechToken = jwt.sign({ id: leadTechId, email: 'lead@mtslab.test', role: 'LEAD_TECHNICIAN', sid: leadTechSid, tv: 1 }, config.jwtSecret);
  const headTechToken = jwt.sign({ id: headTechId, email: 'head@mtslab.test', role: 'HEAD_TECHNICIAN', sid: headTechSid, tv: 1 }, config.jwtSecret);
  const accountantToken = jwt.sign({ id: accountantId, email: 'acct@mtslab.test', role: 'ACCOUNTANT', sid: accountantSid, tv: 1 }, config.jwtSecret);
  const techToken = jwt.sign({ id: techId, email: 'tech@mtslab.test', role: 'TECHNICIAN', sid: techSid, tv: 1 }, config.jwtSecret);
  const assistantToken = jwt.sign({ id: assistantId, email: 'asst@mtslab.test', role: 'TECHNICAL_ASSISTANT', sid: assistantSid, tv: 1 }, config.jwtSecret);
  const adminHdr = { 'x-device-identifier': 'dev-admin' };
  const recepHdr = { 'x-device-identifier': 'dev-recep' };
  const managerHdr = { 'x-device-identifier': 'dev-mgr' };
  const leadTechHdr = { 'x-device-identifier': 'dev-lead' };
  const headTechHdr = { 'x-device-identifier': 'dev-head' };
  const accountantHdr = { 'x-device-identifier': 'dev-acct' };
  const techHdr = { 'x-device-identifier': 'dev-tech' };
  const assistantHdr = { 'x-device-identifier': 'dev-asst' };
  const { server, baseUrl } = await makeServer();

  try {
    // 1. RBAC preserved: RECEPTIONIST cannot call POST /api/revenue/payments
    const rbacDeny = await reqJson(baseUrl, 'POST', '/api/revenue/payments', recepToken, {
      repairId: repairId1,
      amount: 100,
      method: 'CASH',
    }, recepHdr);
    assert.equal(rbacDeny.status, 403);
    assert.notEqual(rbacDeny.data?.error, 'DeviceBlocked');

    // 2. Five parallel keyed payments of 500 -> totalPaid = 2500, PAID, 5 rows
    const parallelResults = await Promise.all(
      [1, 2, 3, 4, 5].map((i) =>
        reqJson(baseUrl, 'POST', '/api/revenue/payments', adminToken, {
          repairId: repairId1,
          amount: 500,
          method: 'CASH',
          type: 'PARTIAL',
          idempotencyKey: `parallel-key-${i}`,
        }, adminHdr)
      )
    );
    assert.ok(
      parallelResults.every((r) => r.status === 200 && r.data?.success === true),
      `Unexpected parallelResults: ${JSON.stringify(parallelResults)}`
    );
    assert.equal(repairs.get(repairId1).totalPaid, 2500);
    assert.equal(repairs.get(repairId1).paymentStatus, 'PAID');
    assert.equal(payments.size, 5);

    // 3. Idempotent retry returns original payment.id without double-charging
    const firstPaymentId = parallelResults[0].data.payment.id;
    const retryRes = await reqJson(baseUrl, 'POST', '/api/revenue/payments', adminToken, {
      repairId: repairId1,
      amount: 500,
      method: 'CASH',
      type: 'PARTIAL',
      idempotencyKey: 'parallel-key-1',
    }, adminHdr);
    assert.equal(retryRes.status, 200);
    assert.equal(retryRes.data.payment.id, firstPaymentId);
    assert.equal(repairs.get(repairId1).totalPaid, 2500);
    assert.equal(payments.size, 5);

    // 4. Reused key with different amount -> 409
    const diffAmount = await reqJson(baseUrl, 'POST', '/api/revenue/payments', adminToken, {
      repairId: repairId1,
      amount: 600,
      method: 'CASH',
      idempotencyKey: 'parallel-key-1',
    }, adminHdr);
    assert.equal(diffAmount.status, 409);
    assert.equal(repairs.get(repairId1).totalPaid, 2500);

    // 5. Reused key with different repair -> 409 (second repair untouched)
    const diffRepair = await reqJson(baseUrl, 'POST', '/api/revenue/payments', adminToken, {
      repairId: repairId2,
      amount: 500,
      method: 'CASH',
      idempotencyKey: 'parallel-key-1',
    }, adminHdr);
    assert.equal(diffRepair.status, 409);
    assert.equal(repairs.get(repairId2).totalPaid, 0);

    // 6. Header Idempotency-Key support
    const headerRes = await reqJson(
      baseUrl,
      'POST',
      '/api/revenue/payments',
      adminToken,
      { repairId: repairId2, amount: 400, method: 'ESEWA' },
      { ...adminHdr, 'Idempotency-Key': 'hdr-key-1' }
    );
    assert.equal(headerRes.status, 200);
    assert.equal(repairs.get(repairId2).totalPaid, 400);
    const headerRetry = await reqJson(
      baseUrl,
      'POST',
      '/api/revenue/payments',
      adminToken,
      { repairId: repairId2, amount: 400, method: 'ESEWA' },
      { ...adminHdr, 'Idempotency-Key': 'hdr-key-1' }
    );
    assert.equal(headerRetry.status, 200);
    assert.equal(headerRetry.data.payment.id, headerRes.data.payment.id);
    assert.equal(repairs.get(repairId2).totalPaid, 400);

    // 7. Old browser tab (no idempotencyKey) succeeds, then hits 10s duplicate guard on immediate resend
    const keyless1 = await reqJson(baseUrl, 'POST', '/api/revenue/payments', adminToken, {
      repairId: repairId2,
      amount: 250,
      method: 'CASH',
    }, adminHdr);
    assert.equal(keyless1.status, 200);
    assert.equal(repairs.get(repairId2).totalPaid, 650);
    const keyless2 = await reqJson(baseUrl, 'POST', '/api/revenue/payments', adminToken, {
      repairId: repairId2,
      amount: 250,
      method: 'CASH',
    }, adminHdr);
    assert.equal(keyless2.status, 409);
    assert.equal(repairs.get(repairId2).totalPaid, 650);

    // 8. Invalid idempotency key -> 400
    const badKeyType = await reqJson(baseUrl, 'POST', '/api/revenue/payments', adminToken, {
      repairId: repairId2,
      amount: 100,
      method: 'CASH',
      idempotencyKey: 12345,
    }, adminHdr);
    assert.equal(badKeyType.status, 400);
    const badKeyLen = await reqJson(baseUrl, 'POST', '/api/revenue/payments', adminToken, {
      repairId: repairId2,
      amount: 100,
      method: 'CASH',
      idempotencyKey: 'x'.repeat(129),
    }, adminHdr);
    assert.equal(badKeyLen.status, 400);

    // 9. RPC failure fails closed (503) without modifying repair totals
    forceRpcError = true;
    const rpcFail = await reqJson(baseUrl, 'POST', '/api/revenue/payments', adminToken, {
      repairId: repairId2,
      amount: 100,
      method: 'CASH',
      idempotencyKey: 'fail-closed-key',
    }, adminHdr);
    assert.equal(rpcFail.status, 503);
    assert.equal(repairs.get(repairId2).totalPaid, 650);
    forceRpcError = false;

    // 10. PATCH /api/repairs/:id routes through update_repair_locked and recomputes from locked row
    const patchCost = await reqJson(baseUrl, 'PATCH', `/api/repairs/${repairId2}`, adminToken, {
      estimatedCost: 650,
    }, adminHdr);
    assert.equal(patchCost.status, 200);
    assert.equal(repairs.get(repairId2).paymentStatus, 'PAID');
    const lastUpdateCall = [...rpcLog].reverse().find((c) => c.fn === 'update_repair_locked');
    assert.ok(lastUpdateCall);
    assert.equal(lastUpdateCall.args.p_recompute_payment_status, true);

    // Explicit override keeps p_recompute_payment_status = false
    const patchOverride = await reqJson(baseUrl, 'PATCH', `/api/repairs/${repairId2}`, adminToken, {
      estimatedCost: 1000,
      paymentStatus: 'UNPAID',
    }, adminHdr);
    assert.equal(patchOverride.status, 200);
    assert.equal(repairs.get(repairId2).paymentStatus, 'UNPAID');
    const lastOverrideCall = [...rpcLog].reverse().find((c) => c.fn === 'update_repair_locked');
    assert.ok(lastOverrideCall);
    assert.equal(lastOverrideCall.args.p_recompute_payment_status, false);

    // 10.5 POST /api/repairs/:id/payments — narrow counter role check, real Payment row, idempotency & remark append once
    for (const [roleName, token, hdr] of [
      ['ACCOUNTANT', accountantToken, accountantHdr],
      ['TECHNICIAN', techToken, techHdr],
      ['TECHNICAL_ASSISTANT', assistantToken, assistantHdr],
    ] as const) {
      const denied = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments`, token, {
        amount: 50,
        method: 'CASH',
      }, hdr);
      assert.equal(denied.status, 403, `${roleName} must be denied POST /api/repairs/:id/payments`);
      assert.notEqual(denied.data?.error, 'DeviceBlocked');
    }

    // No widening of /api/revenue/* for counter roles
    for (const [roleName, token, hdr] of [
      ['RECEPTIONIST', recepToken, recepHdr],
      ['MANAGER', managerToken, managerHdr],
      ['LEAD_TECHNICIAN', leadTechToken, leadTechHdr],
    ] as const) {
      const revDeny = await reqJson(baseUrl, 'POST', '/api/revenue/payments', token, {
        repairId: repairId2,
        amount: 50,
        method: 'CASH',
      }, hdr);
      assert.equal(revDeny.status, 403, `${roleName} must remain denied on POST /api/revenue/payments`);
      assert.notEqual(revDeny.data?.error, 'DeviceBlocked');

      const overviewDeny = await reqJson(baseUrl, 'GET', '/api/revenue/overview', token, undefined, hdr);
      assert.equal(overviewDeny.status, 403, `${roleName} must remain denied on GET /api/revenue/overview`);
      assert.notEqual(overviewDeny.data?.error, 'DeviceBlocked');
    }

    // LEAD_TECHNICIAN denied on CANCELLED repair
    const cancelledDeny = await reqJson(baseUrl, 'POST', `/api/repairs/${repairCancelledId}/payments`, leadTechToken, {
      amount: 100,
      method: 'CASH',
      idempotencyKey: 'lead-cancelled-key',
    }, leadTechHdr);
    assert.equal(cancelledDeny.status, 403);
    assert.notEqual(cancelledDeny.data?.error, 'DeviceBlocked');

    // Allowed counter roles (RECEPTIONIST, MANAGER, LEAD_TECHNICIAN) record real Payment rows & update repair
    const counterRecep = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments`, recepToken, {
      amount: 100,
      method: 'ESEWA',
      reference: 'eSewa 123',
      notes: 'eSewa 123',
      type: 'PARTIAL',
      idempotencyKey: 'counter-recep-1',
    }, recepHdr);
    assert.equal(counterRecep.status, 200);
    assert.equal(counterRecep.data?.success, true);
    assert.equal(counterRecep.data?.repair?.totalPaid, 750);
    assert.equal(repairs.get(repairId2).totalPaid, 750);
    const remarksAfterFirst = String(repairs.get(repairId2).remarks || '');
    assert.equal((remarksAfterFirst.match(/eSewa 123/g) || []).length, 1);

    // Replay returns same payment.id and does NOT duplicate remark line
    const counterReplay = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments`, recepToken, {
      amount: 100,
      method: 'ESEWA',
      reference: 'eSewa 123',
      notes: 'eSewa 123',
      type: 'PARTIAL',
      idempotencyKey: 'counter-recep-1',
    }, recepHdr);
    assert.equal(counterReplay.status, 200);
    assert.equal(counterReplay.data?.payment?.id, counterRecep.data?.payment?.id);
    assert.equal(repairs.get(repairId2).totalPaid, 750);
    assert.equal((String(repairs.get(repairId2).remarks || '').match(/eSewa 123/g) || []).length, 1);

    // Conflict with different amount on same key -> 409
    const counterConflict = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments`, managerToken, {
      amount: 200,
      method: 'CASH',
      idempotencyKey: 'counter-recep-1',
    }, managerHdr);
    assert.equal(counterConflict.status, 409);

    const counterMgr = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments`, managerToken, {
      amount: 50,
      method: 'CASH',
      idempotencyKey: 'counter-mgr-1',
    }, managerHdr);
    assert.equal(counterMgr.status, 200);
    assert.equal(repairs.get(repairId2).totalPaid, 800);

    const counterLead = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments`, leadTechToken, {
      amount: 50,
      method: 'CASH',
      idempotencyKey: 'counter-lead-1',
    }, leadTechHdr);
    assert.equal(counterLead.status, 200);
    assert.equal(repairs.get(repairId2).totalPaid, 850);

    // HEAD_TECHNICIAN behaves identically to LEAD_TECHNICIAN (allowed on active repair, denied on CANCELLED)
    const counterHead = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments`, headTechToken, {
      amount: 50,
      method: 'CASH',
      idempotencyKey: 'counter-head-1',
    }, headTechHdr);
    assert.equal(counterHead.status, 200);
    assert.equal(repairs.get(repairId2).totalPaid, 900);

    const headCancelledDeny = await reqJson(baseUrl, 'POST', `/api/repairs/${repairCancelledId}/payments`, headTechToken, {
      amount: 50,
      method: 'CASH',
      idempotencyKey: 'head-cancelled-key',
    }, headTechHdr);
    assert.equal(headCancelledDeny.status, 403);
    assert.notEqual(headCancelledDeny.data?.error, 'DeviceBlocked');

    // 10.6 PATCH /api/repairs/:id rejects changed totalPaid (409) and strips unchanged echoed totalPaid
    const patchChangedTotal = await reqJson(baseUrl, 'PATCH', `/api/repairs/${repairId2}`, adminToken, {
      totalPaid: 100,
      remarks: 'should not save',
    }, adminHdr);
    assert.equal(patchChangedTotal.status, 409);
    assert.equal(repairs.get(repairId2).totalPaid, 900);

    const patchBadTotal = await reqJson(baseUrl, 'PATCH', `/api/repairs/${repairId2}`, adminToken, {
      totalPaid: 'not-a-number',
    }, adminHdr);
    assert.equal(patchBadTotal.status, 409);
    assert.equal(repairs.get(repairId2).totalPaid, 900);

    const patchEchoSameTotal = await reqJson(baseUrl, 'PATCH', `/api/repairs/${repairId2}`, adminToken, {
      totalPaid: 900,
      customerName: 'Updated Customer 2',
    }, adminHdr);
    assert.equal(patchEchoSameTotal.status, 200);
    assert.equal(repairs.get(repairId2).customerName, 'Updated Customer 2');
    assert.equal(repairs.get(repairId2).totalPaid, 900);
    const echoCall = [...rpcLog].reverse().find((c) => c.fn === 'update_repair_locked');
    assert.ok(echoCall);
    assert.equal('totalPaid' in echoCall.args.p_patch, false, 'totalPaid must be stripped before calling update_repair_locked');

    // 10.7 POST /api/repairs/:id/payments/adjustment — SUPER_ADMIN/ADMIN only, required reason+key, append-only, >= 0
    for (const [roleName, token, hdr] of [
      ['MANAGER', managerToken, managerHdr],
      ['RECEPTIONIST', recepToken, recepHdr],
      ['HEAD_TECHNICIAN', headTechToken, headTechHdr],
      ['LEAD_TECHNICIAN', leadTechToken, leadTechHdr],
      ['ACCOUNTANT', accountantToken, accountantHdr],
      ['TECHNICIAN', techToken, techHdr],
      ['TECHNICAL_ASSISTANT', assistantToken, assistantHdr],
    ] as const) {
      const denyAdj = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments/adjustment`, token, {
        amount: -100,
        reason: 'Correction',
        idempotencyKey: `deny-${roleName}`,
      }, hdr);
      assert.equal(denyAdj.status, 403, `${roleName} must be denied payment adjustments`);
      assert.notEqual(denyAdj.data?.error, 'DeviceBlocked');
    }

    const adjNoReason = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments/adjustment`, adminToken, {
      amount: -100,
      reason: '   ',
      idempotencyKey: 'adj-no-reason',
    }, adminHdr);
    assert.equal(adjNoReason.status, 400);

    const adjNoKey = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments/adjustment`, adminToken, {
      amount: -100,
      reason: 'Overcharge refund',
    }, adminHdr);
    assert.equal(adjNoKey.status, 400);

    const adjZero = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments/adjustment`, adminToken, {
      amount: 0,
      reason: 'Zero test',
      idempotencyKey: 'adj-zero',
    }, adminHdr);
    assert.equal(adjZero.status, 400);

    const adjNegativeFloor = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments/adjustment`, adminToken, {
      amount: -9999,
      reason: 'Too large refund',
      idempotencyKey: 'adj-too-low',
    }, adminHdr);
    assert.equal(adjNegativeFloor.status, 409);
    assert.equal(repairs.get(repairId2).totalPaid, 900);

    const paymentCountBeforeAdj = payments.size;
    const adjOk = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments/adjustment`, adminToken, {
      amount: -200,
      method: 'CASH',
      reason: 'Entered twice at desk',
      idempotencyKey: 'adj-valid-1',
    }, adminHdr);
    assert.equal(adjOk.status, 200);
    assert.equal(adjOk.data?.success, true);
    assert.equal(repairs.get(repairId2).totalPaid, 700);
    assert.equal(repairs.get(repairId2).paymentStatus, 'PARTIAL');
    assert.equal(payments.size, paymentCountBeforeAdj + 1, 'Adjustment must append a new Payment row');
    assert.equal(adjOk.data?.adjustment?.amount, -200);

    // Replay returns original adjustment without subtracting twice
    const adjReplay = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments/adjustment`, adminToken, {
      amount: -200,
      method: 'CASH',
      reason: 'Entered twice at desk',
      idempotencyKey: 'adj-valid-1',
    }, adminHdr);
    assert.equal(adjReplay.status, 200);
    assert.equal(adjReplay.data?.adjustment?.id, adjOk.data?.adjustment?.id);
    assert.equal(repairs.get(repairId2).totalPaid, 700);
    assert.equal(payments.size, paymentCountBeforeAdj + 1);

    // Reused key with different amount -> 409
    const adjConflict = await reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments/adjustment`, adminToken, {
      amount: -150,
      reason: 'Different amount',
      idempotencyKey: 'adj-valid-1',
    }, adminHdr);
    assert.equal(adjConflict.status, 409);

    // Parallel duplicate of a valid negative adjustment that would drop below zero if applied twice
    // must replay cleanly (200/200) instead of failing with 409 WOULD_GO_NEGATIVE
    const paymentCountBeforeParallelAdj = payments.size;
    const [pAdj1, pAdj2] = await Promise.all([
      reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments/adjustment`, adminToken, {
        amount: -500,
        method: 'CASH',
        reason: 'Parallel refund retry',
        idempotencyKey: 'adj-parallel-floor-1',
      }, adminHdr),
      reqJson(baseUrl, 'POST', `/api/repairs/${repairId2}/payments/adjustment`, adminToken, {
        amount: -500,
        method: 'CASH',
        reason: 'Parallel refund retry',
        idempotencyKey: 'adj-parallel-floor-1',
      }, adminHdr),
    ]);
    assert.equal(pAdj1.status, 200);
    assert.equal(pAdj2.status, 200);
    assert.equal(pAdj1.data?.adjustment?.id, pAdj2.data?.adjustment?.id);
    assert.equal(repairs.get(repairId2).totalPaid, 200);
    assert.equal(payments.size, paymentCountBeforeParallelAdj + 1);

    // GET /api/revenue/transactions labels negative row as PAYMENT_ADJUSTMENT and preserves exact net total
    const txRes = await reqJson(baseUrl, 'GET', '/api/revenue/transactions', adminToken, undefined, adminHdr);
    assert.equal(txRes.status, 200);
    const adjTx = (txRes.data?.transactions || []).find((t: any) => t.id === adjOk.data?.adjustment?.id);
    assert.ok(adjTx, 'Adjustment row must appear in transaction journal');
    assert.equal(adjTx.type, 'PAYMENT_ADJUSTMENT');
    assert.equal(adjTx.amount, -200);

    // 11. DELETE /api/repairs/:id and POST /api/repairs/bulk-delete route through delete_repairs_locked
    const delRes = await reqJson(baseUrl, 'DELETE', `/api/repairs/${repairId2}`, adminToken, undefined, adminHdr);
    assert.equal(delRes.status, 200);
    assert.equal(repairs.has(repairId2), false);
    const bulkDelRes = await reqJson(baseUrl, 'POST', '/api/repairs/bulk-delete', adminToken, {
      ids: [repairId1],
    }, adminHdr);
    assert.equal(bulkDelRes.status, 200);
    assert.equal(repairs.has(repairId1), false);
    assert.equal(payments.size, 0);
    assert.equal(rpcLog.filter((c) => c.fn === 'delete_repairs_locked').length, 2);
  } finally {
    (supabaseAdmin as any).from = origFrom;
    if (origRpc) (supabaseAdmin as any).rpc = origRpc;
    server.close();
  }
});
