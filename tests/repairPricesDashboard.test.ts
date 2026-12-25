import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import jwt from 'jsonwebtoken';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import { DEFAULT_DASHBOARD_PAGE_SIZE } from '../src/lib/pagination';

test('Services & Repair Prices Dashboard — Folder Deletion, API Hardening, RBAC & UI Audit Suite', async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const { data: adminUsers } = await supabaseAdmin
    .from('User')
    .select('id, email, role')
    .in('role', ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST'])
    .eq('isActive', true)
    .is('deletedAt', null)
    .limit(1);
  assert.ok(adminUsers && adminUsers.length > 0, 'Active ADMIN/SUPER_ADMIN/RECEPTIONIST user is required in DB for test');
  const adminUser = adminUsers[0];
  const adminToken = jwt.sign(
    { id: adminUser.id, email: adminUser.email, role: adminUser.role },
    config.jwtSecret,
    { expiresIn: '15m' }
  );

  const { data: techUsers } = await supabaseAdmin
    .from('User')
    .select('id, email, role')
    .eq('role', 'TECHNICIAN')
    .eq('isActive', true)
    .is('deletedAt', null)
    .limit(1);
  const techToken =
    techUsers && techUsers.length > 0
      ? jwt.sign({ id: techUsers[0].id, email: techUsers[0].email, role: techUsers[0].role }, config.jwtSecret, { expiresIn: '15m' })
      : null;

  const createdPriceIds: string[] = [];
  const testTag = `RP_TEST_${Date.now()}`;
  const brandA = `TestBrandA_${testTag}`;
  const brandB = `TestBrandB_${testTag}`;
  const renamedBrandB = `TestBrandB_Renamed_${testTag}`;
  const emptyBrand = `EmptyBrand_${testTag}`;

  try {
    // -----------------------------------------------------------------------
    // 1. RBAC & Auth Enforcement
    // -----------------------------------------------------------------------
    await t.test('Enforces authentication and strict RBAC on repair-prices endpoints', async () => {
      const unauthFolders = await fetch(`${baseUrl}/api/repair-prices/folders`);
      assert.equal(unauthFolders.status, 401);

      const unauthDeleteFolder = await fetch(`${baseUrl}/api/repair-prices/delete-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ brand: emptyBrand }),
      });
      assert.equal(unauthDeleteFolder.status, 401);

      if (techToken) {
        const techCreateFolder = await fetch(`${baseUrl}/api/repair-prices/folders`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${techToken}` },
          body: JSON.stringify({ name: emptyBrand, level: 'brand' }),
        });
        assert.equal(techCreateFolder.status, 403);

        const techDeleteFolder = await fetch(`${baseUrl}/api/repair-prices/delete-folder`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${techToken}` },
          body: JSON.stringify({ brand: emptyBrand }),
        });
        assert.equal(techDeleteFolder.status, 403);

        const techCreatePrice = await fetch(`${baseUrl}/api/repair-prices`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${techToken}` },
          body: JSON.stringify({ brand: brandA, model: 'M1', serviceName: 'LCD', price: 1000 }),
        });
        assert.equal(techCreatePrice.status, 403);
      }
    });

    // -----------------------------------------------------------------------
    // 2. Empty Custom Folder Create -> Duplicate 409 -> Permanent Deletion
    // -----------------------------------------------------------------------
    await t.test('Creates empty custom folder, prevents duplicates, and deletes permanently without resurrection', async () => {
      const createRes = await fetch(`${baseUrl}/api/repair-prices/folders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: emptyBrand, level: 'brand' }),
      });
      assert.equal(createRes.status, 201);
      const createdFolder = await createRes.json();
      assert.equal(createdFolder.brand, emptyBrand);

      // Duplicate check (case-insensitive)
      const dupRes = await fetch(`${baseUrl}/api/repair-prices/folders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: emptyBrand.toLowerCase(), level: 'brand' }),
      });
      assert.equal(dupRes.status, 409);

      // Verify present in GET /folders
      const listBeforeRes = await fetch(`${baseUrl}/api/repair-prices/folders`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(listBeforeRes.status, 200);
      const listBefore = (await listBeforeRes.json()) as any[];
      assert.ok(listBefore.some((f) => f.brand === emptyBrand), 'Created folder must appear in /folders');

      // Permanently delete the empty folder (case-insensitive match)
      const delRes = await fetch(`${baseUrl}/api/repair-prices/delete-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ brand: emptyBrand.toLowerCase() }),
      });
      assert.equal(delRes.status, 200);
      const delBody = await delRes.json();
      assert.equal(delBody.success, true);
      assert.equal(delBody.deletedCount, 0);

      // Verify GONE from GET /folders
      const listAfterRes = await fetch(`${baseUrl}/api/repair-prices/folders`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(listAfterRes.status, 200);
      const listAfter = (await listAfterRes.json()) as any[];
      assert.ok(!listAfter.some((f) => f.brand?.toLowerCase() === emptyBrand.toLowerCase()), 'Deleted empty folder must NOT resurrect');

      // Verify persisted disk store does not contain deleted folder
      const diskPath = path.join(process.cwd(), 'data', 'repair_price_folders.json');
      if (fs.existsSync(diskPath)) {
        const persisted = JSON.parse(fs.readFileSync(diskPath, 'utf-8')) as any[];
        assert.ok(!persisted.some((f) => f.brand?.toLowerCase() === emptyBrand.toLowerCase()), 'Deleted folder must be removed from persistent folder store');
      }
    });

    // -----------------------------------------------------------------------
    // 3. Nested Services Creation, Metadata (Laptop/Smart TV), Public Cache Filtering & Folder Cascade Deletion
    // -----------------------------------------------------------------------
    await t.test('Creates services with metadata, syncs public endpoint, and cascades folder deletion cleanly', async () => {
      const s1Res = await fetch(`${baseUrl}/api/repair-prices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          brand: brandA,
          model: 'ProBook 14',
          category: 'Display',
          serviceName: 'FHD Panel Replacement',
          price: 12500,
          originalPrice: 14500,
          rating: 4.9,
          ratingCount: 18,
          deviceType: 'Laptop',
          status: 'ACTIVE',
        }),
      });
      assert.equal(s1Res.status, 201);
      const s1 = await s1Res.json();
      createdPriceIds.push(s1.id);
      assert.equal(s1.deviceType, 'Laptop');
      assert.equal(s1.originalPrice, 14500);
      assert.equal(s1.rating, 4.9);

      const s2Res = await fetch(`${baseUrl}/api/repair-prices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          brand: brandA,
          model: 'OLED TV 55',
          category: 'Motherboard / IC',
          serviceName: 'Power Board IC Repair',
          price: 8500,
          deviceType: 'Smart TV',
          status: 'INACTIVE',
        }),
      });
      assert.equal(s2Res.status, 201);
      const s2 = await s2Res.json();
      createdPriceIds.push(s2.id);
      assert.equal(s2.deviceType, 'Smart TV');

      // Public endpoint only exposes ACTIVE item s1 and hides INACTIVE s2
      const pubRes = await fetch(`${baseUrl}/api/public/repair-prices?brand=${encodeURIComponent(brandA)}`);
      assert.equal(pubRes.status, 200);
      const pubRows = (await pubRes.json()) as any[];
      assert.ok(pubRows.some((r) => r.id === s1.id), 'Public endpoint should include active service');
      assert.ok(!pubRows.some((r) => r.id === s2.id), 'Public endpoint must hide inactive service');

      // Delete category folder inside brandA -> removes only s1, keeps brandA/s2
      const delCatRes = await fetch(`${baseUrl}/api/repair-prices/delete-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ brand: brandA, model: 'ProBook 14', category: 'Display' }),
      });
      assert.equal(delCatRes.status, 200);
      const delCatBody = await delCatRes.json();
      assert.equal(delCatBody.deletedCount, 1);

      // Delete whole brandA folder (case-insensitive) -> removes remaining s2 permanently
      const delBrandRes = await fetch(`${baseUrl}/api/repair-prices/delete-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ brand: brandA.toUpperCase() }),
      });
      assert.equal(delBrandRes.status, 200);
      const delBrandBody = await delBrandRes.json();
      assert.equal(delBrandBody.deletedCount, 1);

      // Verify neither GET /repair-prices nor GET /repair-prices/folders nor DB still has brandA
      const verifyPricesRes = await fetch(`${baseUrl}/api/repair-prices?brand=${encodeURIComponent(brandA)}`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(verifyPricesRes.status, 200);
      const verifyPrices = (await verifyPricesRes.json()) as any[];
      assert.equal(verifyPrices.length, 0);

      const verifyFoldersRes = await fetch(`${baseUrl}/api/repair-prices/folders`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const verifyFolders = (await verifyFoldersRes.json()) as any[];
      assert.ok(!verifyFolders.some((f) => f.brand?.toLowerCase() === brandA.toLowerCase()));
    });

    // -----------------------------------------------------------------------
    // 4. Rename Folder, Move Services, CRUD & Toggle Status
    // -----------------------------------------------------------------------
    await t.test('Supports rename-folder, move without nullifying NOT NULL fields, toggle-status, and bulk-delete', async () => {
      const pRes = await fetch(`${baseUrl}/api/repair-prices`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          brand: brandB,
          model: 'Galaxy Z',
          category: 'Battery',
          serviceName: 'Battery Replacement',
          price: 4500,
          status: 'ACTIVE',
        }),
      });
      assert.equal(pRes.status, 201);
      const created = await pRes.json();
      createdPriceIds.push(created.id);

      // Rename brand folder
      const renRes = await fetch(`${baseUrl}/api/repair-prices/rename-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ level: 'brand', oldValue: brandB, newValue: renamedBrandB }),
      });
      assert.equal(renRes.status, 200);
      const renBody = await renRes.json();
      assert.equal(renBody.updatedCount, 1);

      // Move service to a different brand without overriding model/category (must preserve existing model/category)
      const movedBrand = `Moved_${brandB}`;
      const moveRes = await fetch(`${baseUrl}/api/repair-prices/move`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          serviceIds: [created.id],
          destination: { brand: movedBrand, model: null, category: null },
        }),
      });
      assert.equal(moveRes.status, 200);

      // Toggle status
      const toggleRes = await fetch(`${baseUrl}/api/repair-prices/${created.id}/toggle-status`, {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(toggleRes.status, 200);
      const toggled = await toggleRes.json();
      assert.equal(toggled.status, 'INACTIVE');
      assert.equal(toggled.brand, movedBrand);
      assert.equal(toggled.model, 'Galaxy Z');

      // Delete movedBrand folder to clean up
      const cleanupFolderRes = await fetch(`${baseUrl}/api/repair-prices/delete-folder`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ brand: movedBrand }),
      });
      assert.equal(cleanupFolderRes.status, 200);
      const cleanupBody = await cleanupFolderRes.json();
      assert.equal(cleanupBody.deletedCount, 1);
    });

    // -----------------------------------------------------------------------
    // 5. DB Failure Error Propagation (Never return fake success on DB error)
    // -----------------------------------------------------------------------
    await t.test('Propagates database failures as HTTP 500 instead of returning fake 200 success', async () => {
      const originalFrom = supabaseAdmin.from.bind(supabaseAdmin);
      (supabaseAdmin as any).from = (table: string) => {
        if (table === 'RepairPrice') {
          return {
            select: () => Promise.resolve({ data: null, error: { message: 'Simulated DB failure' } }),
            insert: () => ({ select: () => ({ single: () => Promise.resolve({ data: null, error: { message: 'Simulated insert failure' } }) }) }),
            delete: () => ({ eq: () => ({ select: () => Promise.resolve({ data: null, error: { message: 'Simulated delete failure' } }) }) }),
          };
        }
        return originalFrom(table);
      };

      try {
        const failDeleteFolder = await fetch(`${baseUrl}/api/repair-prices/delete-folder`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ brand: 'AnyBrand' }),
        });
        assert.equal(failDeleteFolder.status, 500);

        const failCreate = await fetch(`${baseUrl}/api/repair-prices`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({ brand: 'AnyBrand', model: 'M1', serviceName: 'S1', price: 100 }),
        });
        assert.equal(failCreate.status, 500);

        const failDeleteItem = await fetch(`${baseUrl}/api/repair-prices/${uuidv4()}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.equal(failDeleteItem.status, 500);
      } finally {
        (supabaseAdmin as any).from = originalFrom;
      }
    });

    // -----------------------------------------------------------------------
    // 6. Frontend RepairPrices Dashboard & Skeleton Architecture Verification
    // -----------------------------------------------------------------------
    await t.test('Frontend RepairPrices dashboard enforces 35-item pagination, 1:1 skeleton, mobile cards, and no phantom brands', () => {
      assert.equal(DEFAULT_DASHBOARD_PAGE_SIZE, 35, 'Default dashboard pagination page size must be 35');

      const repairPricesSrc = fs.readFileSync(path.join(process.cwd(), 'src/pages/dashboard/RepairPrices.tsx'), 'utf-8');
      const skeletonSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/common/SkeletonLoaders.tsx'), 'utf-8');

      // No phantom hardcoded brand folders injected into allBrands/currentLevelFolders
      assert.ok(!repairPricesSrc.includes('DEFAULT_POPULAR_BRANDS.forEach'), 'Must not resurrect hardcoded brand folders into allBrands');
      assert.ok(repairPricesSrc.includes('BRAND_AUTOCOMPLETE_HINTS'), 'Autocomplete hints should remain separated from folder listings');

      // Uses 1:1 structural skeleton + cache invalidation + error retry
      assert.ok(repairPricesSrc.includes('<RepairPricesDashboardSkeleton'), 'Initial loading must render RepairPricesDashboardSkeleton');
      assert.ok(repairPricesSrc.includes('useServiceCache.getState().invalidate()'), 'Must invalidate public serviceCache on mutations');
      assert.ok(repairPricesSrc.includes('api.invalidate(\'/repair-prices\')'), 'Must invalidate API client cache on mutations');
      assert.ok(repairPricesSrc.includes('<ErrorState') && repairPricesSrc.includes('onRetry='), 'Must render ErrorState when catalog load fails');
      assert.ok(repairPricesSrc.includes('currentLevelDepth === 2 && currentLevelFolders.length === 0'), 'Must suppress false empty state at depth 2 when category folders exist');
      assert.ok(repairPricesSrc.includes('md:hidden divide-y'), 'Must render dedicated mobile service cards on < md viewports');
      assert.ok(repairPricesSrc.includes('opacity-100 sm:opacity-0 sm:group-hover:opacity-100'), 'Folder edit/delete actions must remain accessible on touch devices');
      assert.ok(repairPricesSrc.includes("'Laptop'") && repairPricesSrc.includes("'Smart TV'"), 'Device type options must support Laptop and Smart TV');

      // Skeleton loader matches 1:1 structure, accessibility & Dark/Light mode
      assert.ok(skeletonSrc.includes('export function RepairPricesDashboardSkeleton'), 'SkeletonLoaders must export RepairPricesDashboardSkeleton');
      assert.ok(skeletonSrc.includes('aria-label="Loading services and repair prices catalog"'), 'Skeleton must include accessible status role/label');
      assert.ok(skeletonSrc.includes('motion-reduce:animate-none'), 'Skeleton must respect reduced motion');
      assert.ok(skeletonSrc.includes('lg:grid-cols-5'), 'Skeleton stats strip must match 5-card grid');
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (createdPriceIds.length > 0) {
      await supabaseAdmin.from('RepairPrice').delete().in('id', createdPriceIds);
    }
    // Clean up test AuditLog entries created by this run
    await supabaseAdmin
      .from('AuditLog')
      .delete()
      .in('resource', ['RepairPrice'])
      .or(`details->>brand.eq.${emptyBrand},details->>brand.eq.${brandA},details->>brand.eq.${brandA.toUpperCase()},details->>brand.eq.${brandB},details->>newValue.eq.${renamedBrandB}`);
  }
});
