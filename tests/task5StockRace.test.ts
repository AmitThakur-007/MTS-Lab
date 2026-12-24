import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import { resetRateLimitBuckets } from '../api/_server/utils/securityHelpers';

const projectRoot = process.cwd();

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
    deviceName: 'Task 5 Mock Workstation',
    deviceType: 'DESKTOP',
    status: 'APPROVED',
    lastUsedAt: now,
    createdAt: now,
    updatedAt: now,
  });
}

function createHarness() {
  const users = new Map<string, any>();
  const sessions = new Map<string, any>();
  const approvedDevices = new Map<string, any>();
  const items = new Map<string, any>();
  const transactions: any[] = [];
  const auditLogs: any[] = [];
  const itemLocks = new Map<string, Promise<void>>();
  let globalRpcError: { code: string; message: string } | null = null;
  let injectedDelayMs = 0;

  async function withItemLock<T>(itemId: string, fn: () => Promise<T>): Promise<T> {
    const prev = itemLocks.get(itemId) || Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    itemLocks.set(itemId, prev.then(() => next));
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }

  function makeUser(role: string, name: string) {
    const id = uuidv4();
    const sid = uuidv4();
    const deviceId = `dev-${id}`;
    const email = `${role.toLowerCase()}-${id.slice(0, 6)}@mts.test`;
    const user = {
      id,
      name,
      email,
      role,
      accountStatus: 'ACTIVE',
      isActive: true,
      tokenVersion: 1,
      deletedAt: null,
      branchId: 'branch-1',
      passwordHash: 'hash',
    };
    users.set(id, user);
    sessions.set(sid, {
      id: sid,
      userId: id,
      deviceIdentifier: deviceId,
      isRevoked: false,
      expiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
    });
    seedApprovedDevice(approvedDevices, id, deviceId);
    const token = jwt.sign(
      { id, email, role, sid, tv: 1 },
      config.jwtSecret,
      { algorithm: 'HS256', expiresIn: '1h' }
    );
    return { user, token, deviceId };
  }

  function seedItem(overrides: Partial<any> = {}) {
    const id = overrides.id || uuidv4();
    const now = new Date().toISOString();
    const item = {
      id,
      name: overrides.name || 'iPhone 15 OLED Display',
      brand: overrides.brand ?? 'Apple',
      model: overrides.model ?? 'iPhone 15',
      sku: overrides.sku || `SKU-${id.slice(0, 8)}`,
      category: overrides.category || 'Displays',
      subcategory: null,
      compatibility: null,
      unit: 'Piece',
      currentStock: overrides.currentStock ?? 10,
      minStockLevel: 5,
      maxStockLevel: null,
      purchasePrice: 12000,
      sellingPrice: 18000,
      supplier: 'MTS Parts',
      storageLocation: 'Rack A1',
      description: 'Original display',
      notes: null,
      imageUrl: null,
      status: overrides.status || 'ACTIVE',
      createdById: null,
      idempotencyKey: null,
      createdAt: now,
      updatedAt: now,
    };
    items.set(id, item);
    return item;
  }

  function buildChain(table: string) {
    const filters: Array<(row: any) => boolean> = [];
    let pendingInsert: any[] | null = null;
    let pendingUpdate: Record<string, any> | null = null;
    let pendingDelete = false;
    let limitCount: number | null = null;

    const getSource = () => {
      if (table === 'User') return Array.from(users.values());
      if (table === 'Session') return Array.from(sessions.values());
      if (table === 'ApprovedDevice') return Array.from(approvedDevices.values());
      if (table === 'InventoryItem') return Array.from(items.values());
      if (table === 'InventoryTransaction') return [...transactions];
      if (table === 'AuditLog') return [...auditLogs];
      return [];
    };

    const runQuery = () => {
      if (table === 'AuditLog' && pendingInsert) {
        for (const row of pendingInsert) auditLogs.push({ ...row });
        return { data: pendingInsert, error: null };
      }
      if (table === 'InventoryItem' && pendingInsert) {
        const inserted: any[] = [];
        for (const row of pendingInsert) {
          const clone = { ...row };
          items.set(clone.id, clone);
          inserted.push(clone);
        }
        return { data: inserted, error: null };
      }
      if (table === 'InventoryTransaction' && (pendingInsert || pendingDelete)) {
        return {
          data: null,
          error: { code: '42501', message: 'Direct InventoryTransaction write forbidden in Task 5' },
        };
      }
      if (table === 'InventoryItem' && pendingUpdate && 'currentStock' in pendingUpdate) {
        return {
          data: null,
          error: { code: '42501', message: 'Direct currentStock update forbidden in Task 5' },
        };
      }
      if (table === 'InventoryItem' && pendingDelete) {
        return {
          data: null,
          error: { code: '42501', message: 'Direct InventoryItem delete forbidden in Task 5' },
        };
      }

      let rows = getSource().filter((r) => filters.every((f) => f(r)));
      if (pendingUpdate) {
        rows = rows.map((r) => {
          const updated = { ...r, ...pendingUpdate };
          if (table === 'ApprovedDevice') approvedDevices.set(updated.id, updated);
          if (table === 'InventoryItem') items.set(updated.id, updated);
          return updated;
        });
      }
      if (limitCount !== null) rows = rows.slice(0, limitCount);
      return { data: rows, error: null };
    };

    const chain: any = {
      select() { return chain; },
      insert(rows: any[]) { pendingInsert = rows; return chain; },
      update(obj: Record<string, any>) { pendingUpdate = obj; return chain; },
      delete() { pendingDelete = true; return chain; },
      eq(col: string, val: any) { filters.push((r) => r[col] === val); return chain; },
      ilike(col: string, val: string) {
        filters.push((r) => String(r[col] || '').toLowerCase() === String(val || '').toLowerCase());
        return chain;
      },
      is(col: string, val: any) { filters.push((r) => (r[col] ?? null) === val); return chain; },
      in(col: string, vals: any[]) { filters.push((r) => vals.includes(r[col])); return chain; },
      order() { return chain; },
      limit(n: number) { limitCount = n; return chain; },
      async single() {
        const res = runQuery();
        if (res.error) return res;
        const first = Array.isArray(res.data) ? res.data[0] : res.data;
        if (!first) return { data: null, error: { code: 'PGRST116', message: 'Not found' } };
        return { data: first, error: null };
      },
      async maybeSingle() {
        const res = runQuery();
        if (res.error) return res;
        const first = Array.isArray(res.data) ? res.data[0] : res.data;
        return { data: first || null, error: null };
      },
      then(resolve: any, reject: any) {
        return Promise.resolve(runQuery()).then(resolve, reject);
      },
    };
    return chain;
  }

  async function handleRpc(name: string, params: Record<string, any>) {
    if (globalRpcError) {
      return { data: null, error: globalRpcError };
    }

    if (name === 'record_inventory_stock_change') {
      const itemId = String(params.p_item_id || '');
      const txId = String(params.p_tx_id || '');
      const mode = String(params.p_mode || '').toUpperCase();
      const qty = Number(params.p_quantity);
      const idemKey = params.p_idempotency_key ? String(params.p_idempotency_key).trim() || null : null;

      if (!itemId || !txId || !['STOCK_IN', 'STOCK_OUT', 'STOCK_ADJUSTMENT'].includes(mode)) {
        return { data: [{ outcome: 'INVALID_INPUT' }], error: null };
      }
      if (!Number.isSafeInteger(qty) || (mode === 'STOCK_ADJUSTMENT' ? qty < 0 : qty <= 0)) {
        return { data: [{ outcome: 'INVALID_INPUT' }], error: null };
      }

      const checkIdem = () => {
        if (!idemKey) return null;
        const existing = transactions.find((t) => t.idempotencyKey === idemKey);
        if (!existing) return null;
        const matches =
          existing.itemId === itemId &&
          existing.type === mode &&
          (mode === 'STOCK_ADJUSTMENT' ? existing.newStock === qty : existing.quantity === qty);
        if (!matches) {
          return {
            outcome: 'IDEMPOTENCY_CONFLICT',
            item: null,
            transaction_id: existing.id,
            previous_stock: existing.previousStock,
            new_stock: existing.newStock,
          };
        }
        return {
          outcome: 'IDEMPOTENT_REPLAY',
          item: items.get(existing.itemId) || null,
          transaction_id: existing.id,
          previous_stock: existing.previousStock,
          new_stock: existing.newStock,
          delta: existing.newStock - existing.previousStock,
          tx_type: existing.type,
          created_at: existing.createdAt,
        };
      };

      const fast = checkIdem();
      if (fast) return { data: [fast], error: null };

      return withItemLock(itemId, async () => {
        if (injectedDelayMs > 0) {
          await new Promise((r) => setTimeout(r, injectedDelayMs));
        }

        const item = items.get(itemId);
        if (!item) return { data: [{ outcome: 'NOT_FOUND' }], error: null };

        const postLock = checkIdem();
        if (postLock) return { data: [postLock], error: null };

        const prevStock = Number(item.currentStock || 0);
        let newStock = prevStock;
        let txQty = qty;
        if (mode === 'STOCK_IN') {
          newStock = prevStock + qty;
        } else if (mode === 'STOCK_OUT') {
          if (prevStock < qty) {
            return {
              data: [{ outcome: 'INSUFFICIENT_STOCK', item: { ...item }, previous_stock: prevStock, new_stock: prevStock }],
              error: null,
            };
          }
          newStock = prevStock - qty;
        } else {
          newStock = qty;
          txQty = Math.abs(newStock - prevStock);
        }

        const now = params.p_created_at || new Date().toISOString();
        const tx = {
          id: txId,
          itemId,
          type: mode,
          quantity: txQty,
          previousStock: prevStock,
          newStock,
          reason: params.p_reason || null,
          repairNumber: params.p_repair_number || null,
          repairId: params.p_repair_id || null,
          notes: params.p_notes || null,
          performedById: params.p_performed_by_id || null,
          performedByName: params.p_performed_by_name || null,
          idempotencyKey: idemKey,
          createdAt: now,
        };
        transactions.push(tx);

        const updated = { ...item, currentStock: newStock, updatedAt: now };
        items.set(itemId, updated);

        return {
          data: [{
            outcome: 'APPLIED',
            item: { ...updated },
            transaction_id: txId,
            previous_stock: prevStock,
            new_stock: newStock,
            delta: newStock - prevStock,
            tx_type: mode,
            created_at: now,
          }],
          error: null,
        };
      });
    }

    if (name === 'create_inventory_item_with_stock') {
      const pItem = params.p_item || {};
      const idemKey = params.p_idempotency_key ? String(params.p_idempotency_key).trim() || null : null;
      const initialStock = Number(pItem.currentStock ?? 0);
      if (!pItem.id || !pItem.name || !Number.isSafeInteger(initialStock) || initialStock < 0) {
        return { data: [{ outcome: 'INVALID_INPUT', item: null, transaction_id: null }], error: null };
      }

      if (idemKey) {
        const existing = Array.from(items.values()).find((i) => i.idempotencyKey === idemKey);
        if (existing) {
          if (existing.name !== pItem.name || Number(existing.currentStock) !== initialStock) {
            return { data: [{ outcome: 'IDEMPOTENCY_CONFLICT', item: { ...existing }, transaction_id: null }], error: null };
          }
          return { data: [{ outcome: 'IDEMPOTENT_REPLAY', item: { ...existing }, transaction_id: null }], error: null };
        }
      }

      if (pItem.sku && Array.from(items.values()).some((i) => i.sku === pItem.sku)) {
        return { data: [{ outcome: 'DUPLICATE_SKU', item: null, transaction_id: null }], error: null };
      }

      const created = { ...pItem, currentStock: initialStock, idempotencyKey: idemKey };
      items.set(created.id, created);
      let txId: string | null = null;
      if (initialStock > 0) {
        txId = params.p_tx_id;
        transactions.push({
          id: txId,
          itemId: created.id,
          type: 'STOCK_IN',
          quantity: initialStock,
          previousStock: 0,
          newStock: initialStock,
          reason: 'Initial Stock Setup',
          performedById: params.p_performed_by_id || null,
          performedByName: params.p_performed_by_name || null,
          idempotencyKey: null,
          createdAt: created.createdAt,
        });
      }
      return { data: [{ outcome: 'CREATED', item: { ...created }, transaction_id: txId }], error: null };
    }

    if (name === 'update_inventory_item_locked') {
      const itemId = String(params.p_item_id || '');
      const updates = params.p_updates || {};
      const hasStockChange = Boolean(params.p_has_stock_change);
      const newStock = params.p_new_stock !== null && params.p_new_stock !== undefined ? Number(params.p_new_stock) : null;
      const idemKey = params.p_idempotency_key ? String(params.p_idempotency_key).trim() || null : null;

      if (hasStockChange && (newStock === null || !Number.isSafeInteger(newStock) || newStock < 0)) {
        return { data: [{ outcome: 'INVALID_INPUT' }], error: null };
      }

      return withItemLock(itemId, async () => {
        const existing = items.get(itemId);
        if (!existing) return { data: [{ outcome: 'NOT_FOUND' }], error: null };

        if (hasStockChange && idemKey) {
          const prevTx = transactions.find((t) => t.idempotencyKey === idemKey);
          if (prevTx) {
            if (prevTx.itemId !== itemId || prevTx.type !== 'STOCK_ADJUSTMENT' || prevTx.newStock !== newStock) {
              return { data: [{ outcome: 'IDEMPOTENCY_CONFLICT', item: { ...existing } }], error: null };
            }
            return { data: [{ outcome: 'IDEMPOTENT_REPLAY', item: { ...existing } }], error: null };
          }
        }

        const prevStock = Number(existing.currentStock || 0);
        const nextStock = hasStockChange ? newStock! : prevStock;
        let txId: string | null = null;
        if (hasStockChange && nextStock !== prevStock) {
          txId = params.p_tx_id;
          transactions.push({
            id: txId,
            itemId,
            type: 'STOCK_ADJUSTMENT',
            quantity: Math.abs(nextStock - prevStock),
            previousStock: prevStock,
            newStock: nextStock,
            reason: params.p_reason || 'Updated via Item Edit',
            performedById: params.p_performed_by_id || null,
            performedByName: params.p_performed_by_name || null,
            idempotencyKey: idemKey,
            createdAt: new Date().toISOString(),
          });
        }

        const updated = { ...existing, ...updates, currentStock: nextStock, updatedAt: new Date().toISOString() };
        items.set(itemId, updated);
        return {
          data: [{ outcome: 'APPLIED', item: { ...updated }, transaction_id: txId, previous_stock: prevStock, new_stock: nextStock }],
          error: null,
        };
      });
    }

    if (name === 'delete_inventory_items_locked') {
      const ids = Array.isArray(params.p_item_ids) ? [...new Set(params.p_item_ids.map(String))].sort() : [];
      const deleted: string[] = [];
      for (const id of ids) {
        if (items.has(id)) {
          items.delete(id);
          for (let i = transactions.length - 1; i >= 0; i -= 1) {
            if (transactions[i].itemId === id) transactions.splice(i, 1);
          }
          deleted.push(id);
        }
      }
      return { data: [{ deleted_count: deleted.length, deleted_ids: deleted }], error: null };
    }

    return { data: null, error: { code: 'PGRST202', message: `Unknown RPC ${name}` } };
  }

  return {
    users,
    approvedDevices,
    items,
    transactions,
    auditLogs,
    makeUser,
    seedItem,
    setGlobalRpcError(err: { code: string; message: string } | null) { globalRpcError = err; },
    setDelayMs(ms: number) { injectedDelayMs = ms; },
    installMocks() {
      const origFrom = (supabaseAdmin as any).from;
      const origRpc = (supabaseAdmin as any).rpc;
      (supabaseAdmin as any).from = (table: string) => buildChain(table);
      (supabaseAdmin as any).rpc = (name: string, params: Record<string, any>) => handleRpc(name, params || {});
      return () => {
        (supabaseAdmin as any).from = origFrom;
        (supabaseAdmin as any).rpc = origRpc;
      };
    },
  };
}

test('Task 5 SQL migration, rollback, and read-only mismatch query satisfy security and locking requirements', () => {
  const migration = fs.readFileSync(
    path.join(projectRoot, 'supabase/migrations/20261224_task5_stock_race.sql'),
    'utf-8'
  );
  const rollback = fs.readFileSync(
    path.join(projectRoot, 'supabase/migrations/ROLLBACK_20261224_task5_stock_race.sql'),
    'utf-8'
  );
  const mismatch = fs.readFileSync(
    path.join(projectRoot, 'supabase/migrations/VERIFY_20261224_task5_stock_mismatch.sql'),
    'utf-8'
  );

  for (const fn of [
    'record_inventory_stock_change',
    'create_inventory_item_with_stock',
    'update_inventory_item_locked',
    'delete_inventory_items_locked',
  ]) {
    assert.ok(migration.includes(`CREATE OR REPLACE FUNCTION public.${fn}`), `Missing RPC ${fn}`);
    assert.ok(rollback.includes(`DROP FUNCTION IF EXISTS public.${fn}`), `Rollback missing drop for ${fn}`);
    assert.match(migration, new RegExp(`REVOKE ALL ON FUNCTION public\\.${fn}\\([^)]*\\) FROM PUBLIC, anon, authenticated;`));
    assert.match(migration, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}\\([^)]*\\) TO service_role;`));
  }

  assert.match(migration, /SECURITY DEFINER/);
  assert.match(migration, /SET search_path = public, pg_temp/);
  assert.match(migration, /ALTER TABLE public\."InventoryItem" ENABLE ROW LEVEL SECURITY;/);
  assert.match(migration, /ALTER TABLE public\."InventoryTransaction" ENABLE ROW LEVEL SECURITY;/);
  assert.match(migration, /"InventoryTransaction_idempotencyKey_key"/);
  assert.match(migration, /"InventoryItem_idempotencyKey_key"/);
  assert.match(migration, /CHECK \("currentStock" >= 0\) NOT VALID/);
  assert.match(migration, /FOR UPDATE/);
  assert.match(migration, /ORDER BY "id"\s+FOR UPDATE/);
  assert.match(migration, /Re-check idempotencyKey AFTER acquiring the InventoryItem row lock/);
  assert.match(migration, /EXCEPTION WHEN unique_violation THEN/);

  assert.doesNotMatch(rollback, /\bDELETE\s+FROM\b/i);
  assert.doesNotMatch(rollback, /\bDROP\s+TABLE\b/i);
  assert.doesNotMatch(rollback, /\bTRUNCATE\b/i);

  assert.doesNotMatch(mismatch, /\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|TRUNCATE|GRANT|REVOKE)\b/i);
  assert.match(mismatch, /ABS\(ot\."newStock" - ot\."previousStock"\) <> ot\."quantity"/);
  assert.match(mismatch, /LAG\(t\."newStock"\)/);
});

test('Task 5 backend and frontend source wiring removes unlocked stock mutations and protects against double submits', () => {
  const serverSrc = fs.readFileSync(
    path.join(projectRoot, 'api/_server/routes/inventory.ts'),
    'utf-8'
  );
  const uiSrc = fs.readFileSync(
    path.join(projectRoot, 'src/pages/dashboard/Inventory.tsx'),
    'utf-8'
  );

  assert.doesNotMatch(serverSrc, /\.from\('InventoryTransaction'\)\.insert\(/);
  assert.doesNotMatch(serverSrc, /\.from\('InventoryTransaction'\)\.delete\(/);
  assert.doesNotMatch(serverSrc, /\.from\('InventoryItem'\)\.update\(\{\s*currentStock:/);
  assert.match(serverSrc, /\.rpc\('record_inventory_stock_change'/);
  assert.match(serverSrc, /\.rpc\('create_inventory_item_with_stock'/);
  assert.match(serverSrc, /\.rpc\('update_inventory_item_locked'/);
  assert.match(serverSrc, /\.rpc\('delete_inventory_items_locked'/);

  assert.match(uiSrc, /stockActionInFlightRef/);
  assert.match(uiSrc, /stockInKeyRef/);
  assert.match(uiSrc, /stockOutKeyRef/);
  assert.match(uiSrc, /adjustStockKeyRef/);
  assert.match(uiSrc, /createItemKeyRef/);
  assert.match(uiSrc, /editItemKeyRef/);
  assert.match(uiSrc, /const stockChanged = String\(currentStock \?\? ''\)\.trim\(\) !== String\(selectedItem\.currentStock \?\? 0\)/);
});

test('Task 5 runtime concurrency, idempotency, atomic CRUD, RBAC, and fail-closed behavior', async () => {
  resetRateLimitBuckets();
  const harness = createHarness();
  const restore = harness.installMocks();
  const { server, baseUrl } = await makeServer();

  try {
    const admin = harness.makeUser('ADMIN', 'Admin User');
    const receptionist = harness.makeUser('RECEPTIONIST', 'Front Desk');
    const technician = harness.makeUser('TECHNICIAN', 'Tech One');
    const assistant = harness.makeUser('TECHNICAL_ASSISTANT', 'Assistant');

    const headers = (u: { deviceId: string }, extra: Record<string, string> = {}) => ({
      'x-device-identifier': u.deviceId,
      ...extra,
    });

    // 1. Parallel stock-out race: 10 requests x qty 3 on stock 10 -> 3 succeed, 7 fail, final stock 1
    const raceItem = harness.seedItem({ currentStock: 10 });
    harness.setDelayMs(10);
    const outResults = await Promise.all(
      Array.from({ length: 10 }, () =>
        reqJson(baseUrl, 'POST', `/api/inventory/${raceItem.id}/stock-out`, admin.token, { quantity: 3 }, headers(admin))
      )
    );
    harness.setDelayMs(0);

    const outSuccess = outResults.filter((r) => r.status === 200);
    const outFailed = outResults.filter((r) => r.status === 400);
    assert.equal(outSuccess.length, 3);
    assert.equal(outFailed.length, 7);
    assert.match(outFailed[0].data.error, /^Insufficient stock\. Current stock is only 1\.$/);
    assert.equal(harness.items.get(raceItem.id).currentStock, 1);
    assert.equal(harness.transactions.filter((t) => t.itemId === raceItem.id).length, 3);

    // 2. Parallel stock-in race: 8 requests x qty 5 on stock 1 -> final stock 41, contiguous chain
    const inResults = await Promise.all(
      Array.from({ length: 8 }, () =>
        reqJson(baseUrl, 'POST', `/api/inventory/${raceItem.id}/stock-in`, admin.token, { quantity: 5 }, headers(admin))
      )
    );
    assert.ok(inResults.every((r) => r.status === 200));
    assert.equal(harness.items.get(raceItem.id).currentStock, 41);

    const itemTx = harness.transactions.filter((t) => t.itemId === raceItem.id);
    assert.equal(itemTx.length, 11);
    for (let i = 1; i < itemTx.length; i += 1) {
      assert.equal(itemTx[i].previousStock, itemTx[i - 1].newStock, 'Stock ledger chain must be contiguous');
    }

    // 3. Idempotent retry on stock-in, stock-out, adjust-stock (no double apply, no double audit log)
    const auditBefore = harness.auditLogs.length;
    const retryIn1 = await reqJson(
      baseUrl, 'POST', `/api/inventory/${raceItem.id}/stock-in`, admin.token,
      { quantity: 4, idempotencyKey: 'idem-in-1' }, headers(admin)
    );
    const retryIn2 = await reqJson(
      baseUrl, 'POST', `/api/inventory/${raceItem.id}/stock-in`, admin.token,
      { quantity: 4, idempotencyKey: 'idem-in-1' }, headers(admin)
    );
    assert.equal(retryIn1.status, 200);
    assert.equal(retryIn2.status, 200);
    assert.equal(harness.items.get(raceItem.id).currentStock, 45);
    assert.equal(harness.transactions.filter((t) => t.idempotencyKey === 'idem-in-1').length, 1);
    assert.equal(harness.auditLogs.length, auditBefore + 1);

    // 4. Idempotency conflict: reusing key with different quantity or different mode -> 409
    const conflictQty = await reqJson(
      baseUrl, 'POST', `/api/inventory/${raceItem.id}/stock-in`, admin.token,
      { quantity: 9, idempotencyKey: 'idem-in-1' }, headers(admin)
    );
    assert.equal(conflictQty.status, 409);

    const conflictMode = await reqJson(
      baseUrl, 'POST', `/api/inventory/${raceItem.id}/stock-out`, admin.token,
      { quantity: 4, idempotencyKey: 'idem-in-1' }, headers(admin)
    );
    assert.equal(conflictMode.status, 409);

    // 5. Adjust stock rejects negative, records unsigned ABS delta
    const negAdjust = await reqJson(
      baseUrl, 'POST', `/api/inventory/${raceItem.id}/adjust-stock`, admin.token,
      { newStock: -1 }, headers(admin)
    );
    assert.equal(negAdjust.status, 400);

    const okAdjust = await reqJson(
      baseUrl, 'POST', `/api/inventory/${raceItem.id}/adjust-stock`, admin.token,
      { newStock: 30, reason: 'Physical count', idempotencyKey: 'idem-adj-1' }, headers(admin)
    );
    assert.equal(okAdjust.status, 200);
    assert.equal(okAdjust.data.newStock, 30);
    const adjTx = harness.transactions.find((t) => t.idempotencyKey === 'idem-adj-1');
    assert.equal(adjTx.quantity, 15);
    assert.equal(adjTx.previousStock, 45);
    assert.equal(adjTx.newStock, 30);

    const replayAdjust = await reqJson(
      baseUrl, 'POST', `/api/inventory/${raceItem.id}/adjust-stock`, admin.token,
      { newStock: 30, reason: 'Physical count', idempotencyKey: 'idem-adj-1' }, headers(admin)
    );
    assert.equal(replayAdjust.status, 200);
    assert.equal(harness.transactions.filter((t) => t.idempotencyKey === 'idem-adj-1').length, 1);

    // 6. Atomic item creation: negative rejected, initial stock creates ledger, idempotent retry (0 & >0)
    const negCreate = await reqJson(
      baseUrl, 'POST', '/api/inventory', admin.token,
      { name: 'Bad Item', currentStock: -5 }, headers(admin)
    );
    assert.equal(negCreate.status, 400);

    const create1 = await reqJson(
      baseUrl, 'POST', '/api/inventory', admin.token,
      { name: 'Battery Pack', brand: 'Samsung', sku: 'BAT-S24', currentStock: 7, idempotencyKey: 'idem-create-7' },
      headers(admin)
    );
    const create2 = await reqJson(
      baseUrl, 'POST', '/api/inventory', admin.token,
      { name: 'Battery Pack', brand: 'Samsung', sku: 'BAT-S24', currentStock: 7, idempotencyKey: 'idem-create-7' },
      headers(admin)
    );
    assert.equal(create1.status, 201);
    assert.equal(create2.status, 200);
    assert.equal(create1.data.id, create2.data.id);
    assert.equal(harness.transactions.filter((t) => t.itemId === create1.data.id).length, 1);

    const createZero1 = await reqJson(
      baseUrl, 'POST', '/api/inventory', admin.token,
      { name: 'Zero Stock Flex', brand: 'Samsung', sku: 'FLX-0', currentStock: 0, idempotencyKey: 'idem-create-0' },
      headers(admin)
    );
    const createZero2 = await reqJson(
      baseUrl, 'POST', '/api/inventory', admin.token,
      { name: 'Zero Stock Flex', brand: 'Samsung', sku: 'FLX-0', currentStock: 0, idempotencyKey: 'idem-create-0' },
      headers(admin)
    );
    assert.equal(createZero1.status, 201);
    assert.equal(createZero2.status, 200);
    assert.equal(createZero1.data.id, createZero2.data.id);
    assert.equal(harness.transactions.filter((t) => t.itemId === createZero1.data.id).length, 0);

    // 7. PATCH metadata edit does not overwrite stock; PATCH with currentStock writes ledger
    const patchMeta = await reqJson(
      baseUrl, 'PATCH', `/api/inventory/${create1.data.id}`, admin.token,
      { description: 'Updated desc' }, headers(admin)
    );
    assert.equal(patchMeta.status, 200);
    assert.equal(patchMeta.data.currentStock, 7);
    assert.equal(harness.transactions.filter((t) => t.itemId === create1.data.id).length, 1);

    const patchStock = await reqJson(
      baseUrl, 'PATCH', `/api/inventory/${create1.data.id}`, admin.token,
      { currentStock: 12, idempotencyKey: 'idem-patch-12' }, headers(admin)
    );
    assert.equal(patchStock.status, 200);
    assert.equal(patchStock.data.currentStock, 12);
    assert.equal(harness.transactions.filter((t) => t.idempotencyKey === 'idem-patch-12').length, 1);

    const patchNeg = await reqJson(
      baseUrl, 'PATCH', `/api/inventory/${create1.data.id}`, admin.token,
      { currentStock: -2 }, headers(admin)
    );
    assert.equal(patchNeg.status, 400);

    // 8. RBAC unchanged
    assert.equal((await reqJson(baseUrl, 'POST', `/api/inventory/${raceItem.id}/stock-in`, assistant.token, { quantity: 1 }, headers(assistant))).status, 403);
    assert.equal((await reqJson(baseUrl, 'POST', `/api/inventory/${raceItem.id}/stock-out`, assistant.token, { quantity: 1 }, headers(assistant))).status, 403);
    assert.equal((await reqJson(baseUrl, 'POST', `/api/inventory/${raceItem.id}/adjust-stock`, assistant.token, { newStock: 5 }, headers(assistant))).status, 403);
    assert.equal((await reqJson(baseUrl, 'POST', `/api/inventory/${raceItem.id}/stock-out`, receptionist.token, { quantity: 1 }, headers(receptionist))).status, 200);
    assert.equal((await reqJson(baseUrl, 'DELETE', `/api/inventory/${createZero1.data.id}?permanent=true`, technician.token, undefined, headers(technician))).status, 403);

    // 9. Fail closed (503) when RPC fails
    const stockBeforeFail = harness.items.get(raceItem.id).currentStock;
    harness.setGlobalRpcError({ code: 'PGRST202', message: 'function not found' });
    const failedOut = await reqJson(
      baseUrl, 'POST', `/api/inventory/${raceItem.id}/stock-out`, admin.token,
      { quantity: 1 }, headers(admin)
    );
    assert.equal(failedOut.status, 503);
    assert.equal(harness.items.get(raceItem.id).currentStock, stockBeforeFail);
    harness.setGlobalRpcError(null);

    // 10. Permanent deletes go through locked RPC
    const permDel = await reqJson(
      baseUrl, 'DELETE', `/api/inventory/${createZero1.data.id}?permanent=true`, admin.token, undefined, headers(admin)
    );
    assert.equal(permDel.status, 200);
    assert.equal(harness.items.has(createZero1.data.id), false);

    const bulkDel = await reqJson(
      baseUrl, 'POST', '/api/inventory/bulk-delete', admin.token, { ids: [create1.data.id] }, headers(admin)
    );
    assert.equal(bulkDel.status, 200);
    assert.equal(harness.items.has(create1.data.id), false);
    assert.equal(harness.transactions.filter((t) => t.itemId === create1.data.id).length, 0);
  } finally {
    restore();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
