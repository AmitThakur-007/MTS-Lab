import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import {
  isSafeHttpOrUploadUrl,
  sanitizeSafeCtaUrl,
  sanitizeSafeFilePreviewUrl,
  sanitizeSafeMediaUrl,
} from '../src/lib/urlValidation';
import {
  isValidBannerImageUrl,
  sanitizeBannerCtaUrl,
} from '../src/types/promotionalBanner';
import { sanitizeShopCtaUrl } from '../src/types/shop';
import { useAuthStore } from '../src/store/authStore';

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const TECH_ID = '22222222-2222-4222-8222-222222222222';
const ADMIN_SID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function makeAuthToken(userId: string, role: string, sid = ADMIN_SID, tv = 1): string {
  return jwt.sign({ id: userId, role, sid, tv }, config.jwtSecret, { expiresIn: '15m' });
}

test('VULN-004: Stored XSS prevention and strict URL validation across API and frontend stores', async (t) => {
  await t.test('URL validators block XSS schemes, control chars, traversal, backslashes, and SVG/HTML payloads', () => {
    const unsafeUrls = [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(document.cookie)',
      '  \tjavascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'data:image/svg+xml,<svg onload=alert(1)>',
      'vbscript:msgbox(1)',
      'file:///etc/passwd',
      'blob:https://mtslab.test/1234',
      '//evil.example/payload.png',
      '/uploads/../../etc/passwd',
      '/uploads/sub\\..\\evil.png',
      'https://cdn.example.com/icon.svg',
      'https://cdn.example.com/icon.svg?cache=1#x',
      '/uploads/diagram.html',
      'https://cdn.example.com/file.png\u0000.jpg',
      'https://user:pass@cdn.example.com/file.png',
    ];

    for (const bad of unsafeUrls) {
      assert.equal(isSafeHttpOrUploadUrl(bad), false, `isSafeHttpOrUploadUrl must reject ${bad}`);
      assert.equal(sanitizeSafeMediaUrl(bad), null, `sanitizeSafeMediaUrl must reject ${bad}`);
      assert.equal(sanitizeSafeFilePreviewUrl(bad), null, `sanitizeSafeFilePreviewUrl must reject ${bad}`);
      assert.equal(isValidBannerImageUrl(bad), false, `isValidBannerImageUrl must reject ${bad}`);
    }

    const safeMediaUrls = [
      'https://res.cloudinary.com/mts/image/upload/v1/manual.pdf',
      'https://cdn.example.com/docs/schematic.png',
      '/uploads/service-guide.pdf',
      '/assets/images/display-replacement.jpg',
      '/images/team/amit-sharma.webp',
    ];
    for (const good of safeMediaUrls) {
      assert.equal(isSafeHttpOrUploadUrl(good), true, `isSafeHttpOrUploadUrl must allow ${good}`);
      assert.equal(sanitizeSafeMediaUrl(good), good);
      assert.equal(sanitizeSafeFilePreviewUrl(good), good);
      assert.equal(isValidBannerImageUrl(good), true);
    }

    assert.equal(sanitizeSafeCtaUrl('/shop/iphone-15'), '/shop/iphone-15');
    assert.equal(sanitizeSafeCtaUrl('https://mtslab.test/services'), 'https://mtslab.test/services');
    assert.equal(sanitizeSafeCtaUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeSafeCtaUrl('//evil.example/redirect'), null);
    assert.equal(sanitizeBannerCtaUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeShopCtaUrl('data:text/html,<script>alert(1)</script>'), null);
  });

  await t.test('authStore sanitizes profileImage on setAuth and updateUser', () => {
    const store = useAuthStore.getState();
    store.logout();

    store.setAuth(
      {
        id: TECH_ID,
        email: 'tech@mtslab.test',
        name: 'Tech',
        role: 'TECHNICIAN',
        profileImage: 'javascript:alert(1)',
      },
      'tok'
    );
    assert.equal(useAuthStore.getState().user?.profileImage, undefined);

    store.updateUser({ profileImage: 'https://cdn.example.com/avatar.svg' });
    assert.equal(useAuthStore.getState().user?.profileImage, undefined);

    store.updateUser({ profileImage: '/uploads/avatar-valid.png' });
    assert.equal(useAuthStore.getState().user?.profileImage, '/uploads/avatar-valid.png');

    store.logout();
  });

  await t.test('InventoryFilesManager removes SVG matching, enforces rel=noopener noreferrer, and sandboxes iframe', () => {
    const fileContent = fs.readFileSync(
      path.join(process.cwd(), 'src', 'components', 'inventory', 'InventoryFilesManager.tsx'),
      'utf8'
    );
    assert.equal(fileContent.includes('sanitizeSafeFilePreviewUrl'), true);
    assert.equal(/\bsvg\b/i.test(fileContent), false, 'SVG must not be accepted or matched as an image');
    assert.equal(fileContent.includes('rel="noreferrer"'), false, 'rel="noreferrer" must be upgraded to rel="noopener noreferrer"');
    assert.equal(fileContent.includes('rel="noopener noreferrer"'), true);
    assert.equal(fileContent.includes('sandbox=""'), true, 'iframe preview must use restrictive sandbox=""');
  });

  await t.test('Backend routes reject unsafe URLs with 400 and sanitize legacy records on read', async () => {
    const inventoryRows = new Map<string, any>([
      [
        'legacy-xss-file',
        {
          id: 'legacy-xss-file',
          name: 'Legacy Malicious Doc',
          brand: 'Apple',
          model: 'iPhone 15',
          category: 'Technical Documentation',
          imageUrl: 'javascript:alert(document.cookie)',
          notes: JSON.stringify({ fileType: 'application/pdf', fileSize: 1024 }),
          status: 'INVENTORY_FILE',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    ]);

    const userRows = new Map<string, any>([
      [
        ADMIN_ID,
        {
          id: ADMIN_ID,
          email: 'admin@mtslab.test',
          name: 'Admin User',
          role: 'ADMIN',
          accountStatus: 'ACTIVE',
          isActive: true,
          tokenVersion: 1,
          profileImage: 'javascript:alert(1)',
          deletedAt: null,
        },
      ],
    ]);

    const sessionRows = new Map<string, any>([
      [
        ADMIN_SID,
        {
          id: ADMIN_SID,
          userId: ADMIN_ID,
          deviceIdentifier: 'admin-dev-001',
          isRevoked: false,
          revokedAt: null,
          expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        },
      ],
    ]);

    const approvedDeviceRows = new Map<string, any>([
      [
        'admin-dev-row',
        {
          id: 'admin-dev-row',
          userId: ADMIN_ID,
          deviceIdentifier: 'admin-dev-001',
          status: 'APPROVED',
        },
      ],
    ]);

    const tableMap: Record<string, Map<string, any>> = {
      User: userRows,
      Session: sessionRows,
      ApprovedDevice: approvedDeviceRows,
      InventoryItem: inventoryRows,
      AuditLog: new Map(),
    };

    const originalFrom = supabaseAdmin.from;
    (supabaseAdmin as any).from = (table: string) => {
      const store = tableMap[table] || new Map<string, any>();
      const filters: Array<(row: any) => boolean> = [];
      let updatePayload: any = null;
      const exec = () => {
        const matched = Array.from(store.values()).filter((r) => filters.every((f) => f(r)));
        if (updatePayload) {
          for (const row of matched) Object.assign(row, updatePayload);
        }
        return { data: matched.map((r) => ({ ...r })), error: null };
      };
      const chain: any = {
        select: () => chain,
        eq: (c: string, v: any) => { filters.push((r) => r[c] === v); return chain; },
        neq: (c: string, v: any) => { filters.push((r) => r[c] !== v); return chain; },
        ilike: (c: string, v: any) => {
          const target = String(v).toLowerCase();
          filters.push((r) => typeof r[c] === 'string' && r[c].toLowerCase() === target);
          return chain;
        },
        is: (c: string, v: any) => { filters.push((r) => (v === null ? r[c] == null : r[c] === v)); return chain; },
        in: (c: string, vals: any[]) => { filters.push((r) => vals.includes(r[c])); return chain; },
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
        gt: () => chain,
        gte: () => chain,
        order: () => chain,
        limit: () => chain,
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
        update: (p: any) => { updatePayload = p; return chain; },
        maybeSingle: async () => ({ data: exec().data[0] || null, error: null }),
        single: async () => {
          const first = exec().data[0] || null;
          return { data: first, error: first ? null : { code: 'PGRST116' } };
        },
        then: (resolve: any, reject: any) => Promise.resolve(exec()).then(resolve, reject),
      };
      return chain;
    };

    const app = createApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const port = (server.address() as any).port;
    const baseUrl = `http://127.0.0.1:${port}`;
    const adminToken = makeAuthToken(ADMIN_ID, 'ADMIN');

    try {
      // 1. POST /api/inventory/files rejects unsafe URLs with 400
      for (const badUrl of [
        'javascript:alert(1)',
        'data:text/html,<script>alert(1)</script>',
        'https://cdn.example.com/evil.svg',
      ]) {
        const badRes = await fetch(`${baseUrl}/api/inventory/files`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`, 'x-device-identifier': 'admin-dev-001' },
          body: JSON.stringify({ name: 'Bad File', url: badUrl, brand: 'Apple' }),
        });
        assert.equal(badRes.status, 400, `POST /api/inventory/files must reject ${badUrl}`);
      }
      assert.equal(inventoryRows.size, 1, 'No malicious inventory file rows may be inserted');

      // 2. Valid file upload metadata succeeds
      const okFileRes = await fetch(`${baseUrl}/api/inventory/files`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`, 'x-device-identifier': 'admin-dev-001' },
        body: JSON.stringify({
          name: 'iPhone Schematic',
          url: '/uploads/schematic.pdf',
          brand: 'Apple',
        }),
      });
      assert.equal(okFileRes.status, 201);

      // 3. GET /api/inventory/files strips legacy unsafe URL to null
      const listFilesRes = await fetch(`${baseUrl}/api/inventory/files`, {
        headers: { Authorization: `Bearer ${adminToken}`, 'x-device-identifier': 'admin-dev-001' },
      });
      assert.equal(listFilesRes.status, 200);
      const filesList = (await listFilesRes.json()) as any[];
      const legacyRow = filesList.find((f) => f.id === 'legacy-xss-file');
      assert.equal(legacyRow.url, null, 'Legacy unsafe file URL must be stripped on read');

      // 4. POST /api/inventory and PATCH /api/users/:id reject unsafe imageUrl / profileImage
      const badInvRes = await fetch(`${baseUrl}/api/inventory`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`, 'x-device-identifier': 'admin-dev-001' },
        body: JSON.stringify({ name: 'OLED Screen', imageUrl: 'javascript:alert(1)' }),
      });
      assert.equal(badInvRes.status, 400);

      const badUserImgRes = await fetch(`${baseUrl}/api/users/${ADMIN_ID}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`, 'x-device-identifier': 'admin-dev-001' },
        body: JSON.stringify({ profileImage: 'data:text/html,<script>alert(1)</script>' }),
      });
      assert.equal(badUserImgRes.status, 400);

      // 5. GET /api/users strips legacy unsafe profileImage
      const listUsersRes = await fetch(`${baseUrl}/api/users`, {
        headers: { Authorization: `Bearer ${adminToken}`, 'x-device-identifier': 'admin-dev-001' },
      });
      assert.equal(listUsersRes.status, 200);
      const usersList = (await listUsersRes.json()) as any[];
      assert.equal(usersList[0].profileImage, null);

      // 6. POST /api/admin/slides rejects unsafe imageUrl and buttonLink
      const badSlideRes = await fetch(`${baseUrl}/api/admin/slides`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}`, 'x-device-identifier': 'admin-dev-001' },
        body: JSON.stringify({
          title: 'Promo',
          imageUrl: '/uploads/valid.jpg',
          buttonLink: 'javascript:alert(1)',
        }),
      });
      assert.equal(badSlideRes.status, 400);
    } finally {
      (supabaseAdmin as any).from = originalFrom;
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
