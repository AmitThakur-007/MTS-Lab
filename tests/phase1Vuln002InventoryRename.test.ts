import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import { invalidateAuthCache } from '../api/_server/middleware/auth';

test('VULN-002: Inventory folder rename blocks arbitrary-column mass updates and scopes valid renames', async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const managerId = '11111111-1111-4111-8111-111111111111';
  const customerId = '22222222-2222-4222-8222-222222222222';
  const items: any[] = [
    { id: 'item-1', name: 'OLED Screen', brand: 'Apple', model: 'iPhone 15', category: 'Displays', status: 'ACTIVE', currentStock: 10, purchasePrice: 5000 },
    { id: 'item-2', name: 'OEM Battery', brand: 'Apple', model: 'iPhone 14', category: 'Batteries', status: 'ACTIVE', currentStock: 5, purchasePrice: 2000 },
    { id: 'item-3', name: 'Galaxy Screen', brand: 'Samsung', model: 'S24', category: 'Displays', status: 'ACTIVE', currentStock: 7, purchasePrice: 6000 },
  ];
  const auditLogs: any[] = [];
  let inventoryUpdateCalls = 0;

  const mockUsers: Record<string, any> = {
    [managerId]: {
      id: managerId,
      email: 'inv-mgr@mtslab.test',
      name: 'Inventory Manager',
      role: 'INVENTORY_MANAGER',
      accountStatus: 'ACTIVE',
      isActive: true,
      tokenVersion: 1,
    },
    [customerId]: {
      id: customerId,
      email: 'cust@mtslab.test',
      name: 'Customer',
      role: 'CUSTOMER',
      accountStatus: 'ACTIVE',
      isActive: true,
      tokenVersion: 1,
    },
  };

  const sessions = new Map<string, any>();
  const mgrSessionId = uuidv4();
  const custSessionId = uuidv4();
  sessions.set(mgrSessionId, { id: mgrSessionId, userId: managerId, deviceIdentifier: 'mgr-dev-001', expiresAt: new Date(Date.now() + 3600_000).toISOString(), isRevoked: false });
  sessions.set(custSessionId, { id: custSessionId, userId: customerId, deviceIdentifier: 'cust-dev-001', expiresAt: new Date(Date.now() + 3600_000).toISOString(), isRevoked: false });

  const mgrToken = jwt.sign({ id: managerId, email: 'inv-mgr@mtslab.test', role: 'INVENTORY_MANAGER', sid: mgrSessionId, tv: 1 }, config.jwtSecret, { expiresIn: '15m' });
  const custToken = jwt.sign({ id: customerId, email: 'cust@mtslab.test', role: 'CUSTOMER', sid: custSessionId, tv: 1 }, config.jwtSecret, { expiresIn: '15m' });

  const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
  (supabaseAdmin as any).from = (table: string) => {
    if (table === 'User') {
      let targetId = '';
      let targetEmail = '';
      const chain: any = {
        select: () => chain,
        eq: (col: string, val: any) => {
          if (col === 'id') targetId = String(val);
          if (col === 'email') targetEmail = String(val).toLowerCase();
          return chain;
        },
        is: () => chain,
        or: () => chain,
        update: () => chain,
        limit: async () => {
          const u = mockUsers[targetId] || Object.values(mockUsers).find((x) => x.email === targetEmail) || null;
          return { data: u ? [u] : [], error: null };
        },
        maybeSingle: async () => {
          const u = mockUsers[targetId] || Object.values(mockUsers).find((x) => x.email === targetEmail) || null;
          return { data: u, error: null };
        },
      };
      return chain;
    }
    if (table === 'Session') {
      let sid = '';
      const chain: any = {
        select: () => chain,
        eq: (col: string, val: any) => {
          if (col === 'id') sid = String(val);
          return chain;
        },
        maybeSingle: async () => ({ data: sessions.get(sid) || null, error: null }),
      };
      return chain;
    }
    if (table === 'ApprovedDevice') {
      let devUserId = '';
      let devIdentifier = '';
      const chain: any = {
        select: () => chain,
        eq: (col: string, val: any) => {
          if (col === 'userId') devUserId = String(val);
          if (col === 'deviceIdentifier') devIdentifier = String(val);
          return chain;
        },
        update: () => chain,
        maybeSingle: async () => ({
          data: devUserId === managerId && devIdentifier === 'mgr-dev-001'
            ? { id: 'mgr-dev-row', userId: managerId, deviceIdentifier: 'mgr-dev-001', status: 'APPROVED' }
            : null,
          error: null,
        }),
      };
      return chain;
    }
    if (table === 'AuditLog') {
      return {
        insert: async (docs: any[]) => {
          auditLogs.push(...docs);
          return { data: docs, error: null };
        },
      };
    }
    if (table === 'InventoryItem') {
      let updatePayload: any = null;
      const filters: Array<(row: any) => boolean> = [];
      const execute = () => {
        if (updatePayload) {
          inventoryUpdateCalls++;
          const matched = items.filter((row) => filters.every((fn) => fn(row)));
          for (const row of matched) Object.assign(row, updatePayload);
          return { data: matched.map((r) => ({ ...r })), error: null };
        }
        return { data: items.filter((row) => filters.every((fn) => fn(row))), error: null };
      };
      const chain: any = {
        update: (payload: any) => {
          updatePayload = payload;
          return chain;
        },
        ilike: (col: string, val: string) => {
          const target = String(val).toLowerCase();
          filters.push((row) => typeof row[col] === 'string' && row[col].toLowerCase() === target);
          return chain;
        },
        select: async () => execute(),
      };
      return chain;
    }
    return origFrom(table);
  };

  try {
    invalidateAuthCache();

    await t.test('Rejects unauthorized role with 403', async () => {
      const res = await fetch(`${baseUrl}/api/inventory/rename-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${custToken}` },
        body: JSON.stringify({ level: 'brand', oldName: 'Apple', newName: 'Apple Inc' }),
      });
      assert.equal(res.status, 403);
      assert.equal(inventoryUpdateCalls, 0);
    });

    await t.test('Rejects status, currentStock, purchasePrice, and arbitrary column names with 400 and updates 0 rows', async () => {
      const snapshot = JSON.stringify(items);
      const invalidLevels = ['status', 'currentStock', 'purchasePrice', 'unitCost', 'deletedAt', 'id', '__proto__', 'constructor'];
      for (const badLevel of invalidLevels) {
        const res = await fetch(`${baseUrl}/api/inventory/rename-folder`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrToken}`, 'x-device-identifier': 'mgr-dev-001' },
          body: JSON.stringify({ level: badLevel, oldName: 'Apple', newName: '0' }),
        });
        assert.equal(res.status, 400, `Level '${badLevel}' must be rejected with HTTP 400`);
      }
      assert.equal(inventoryUpdateCalls, 0, 'Invalid levels must not execute any database update query');
      assert.equal(JSON.stringify(items), snapshot, 'Zero inventory rows may be modified by rejected requests');
    });

    await t.test('Rejects invalid wildcards, missing parentBrand, and malformed names with 400', async () => {
      const badPayloads = [
        { level: 'brand', oldName: '%', newName: 'All' },
        { level: 'brand', oldName: '*', newName: 'All' },
        { level: 'brand', oldName: '   ', newName: 'Valid' },
        { level: 'model', oldName: 'iPhone 15', newName: 'iPhone 15 Pro' }, // missing parentBrand
        { level: 'category', oldName: 'Displays', newName: 'Screens' }, // missing parentBrand
        { level: 'brand', oldName: 'Apple', newName: 'x'.repeat(121) },
      ];
      for (const payload of badPayloads) {
        const res = await fetch(`${baseUrl}/api/inventory/rename-folder`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrToken}`, 'x-device-identifier': 'mgr-dev-001' },
          body: JSON.stringify(payload),
        });
        assert.equal(res.status, 400);
      }
      assert.equal(inventoryUpdateCalls, 0);
    });

    await t.test('Valid brand, model, and category renames update only scoped items and record audit logs', async () => {
      // Rename model under Apple
      const modelRes = await fetch(`${baseUrl}/api/inventory/rename-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrToken}`, 'x-device-identifier': 'mgr-dev-001' },
        body: JSON.stringify({ level: 'model', oldName: 'iPhone 15', newName: 'iPhone 15 Pro', parentBrand: 'Apple' }),
      });
      assert.equal(modelRes.status, 200);
      assert.equal(items[0].model, 'iPhone 15 Pro');
      assert.equal(items[1].model, 'iPhone 14');
      assert.equal(items[2].model, 'S24');

      // Rename category under Apple > iPhone 15 Pro (must NOT alter Samsung Displays)
      const catRes = await fetch(`${baseUrl}/api/inventory/rename-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrToken}`, 'x-device-identifier': 'mgr-dev-001' },
        body: JSON.stringify({ level: 'category', oldName: 'Displays', newName: 'OLED Displays', parentBrand: 'Apple', parentModel: 'iPhone 15 Pro' }),
      });
      assert.equal(catRes.status, 200);
      assert.equal(items[0].category, 'OLED Displays');
      assert.equal(items[2].category, 'Displays', 'Samsung Displays must remain untouched');

      // Rename brand Apple -> Apple Inc
      const brandRes = await fetch(`${baseUrl}/api/inventory/rename-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${mgrToken}`, 'x-device-identifier': 'mgr-dev-001' },
        body: JSON.stringify({ level: 'brand', oldName: 'Apple', newName: 'Apple Inc' }),
      });
      assert.equal(brandRes.status, 200);
      assert.equal(items[0].brand, 'Apple Inc');
      assert.equal(items[1].brand, 'Apple Inc');
      assert.equal(items[2].brand, 'Samsung');

      assert.equal(auditLogs.filter((l) => l.action === 'INVENTORY_FOLDER_RENAMED').length, 3);
    });
  } finally {
    (supabaseAdmin as any).from = origFrom;
    invalidateAuthCache();
    await new Promise<void>((resolve) => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      server.close(() => resolve());
    });
  }
});
