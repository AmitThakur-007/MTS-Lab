import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import http from 'http';
import jwt from 'jsonwebtoken';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import { createApp } from '../api/_server/app';
import { normalizeGalleryImages } from '../api/_server/services/shopStorage';
import { getRecentEvents } from '../api/_server/services/realtimeSync';
import { realtimeService } from '../src/services/realtime';
import { api } from '../src/services/api';

// Minimal valid 1x1 PNG, JPEG, and WEBP byte buffers for magic-byte & multer tests
const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);
const VALID_JPEG_BYTES = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0xff, 0xd9,
]);
const VALID_WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x14, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP', 'ascii'),
  Buffer.from('VP8 ', 'ascii'),
  Buffer.from([0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]),
]);

function createInMemorySupabaseStub(
  testAdminUser: Record<string, any>,
  testSession: Record<string, any>
) {
  const tables: Record<string, any[]> = {
    User: [testAdminUser],
    Session: [testSession],
    Product: [],
    ShopCategory: [],
    ShopMedia: [],
    ShopBanner: [],
    ShopEnquiry: [],
    ShopSettings: [],
    ShopRedirect: [],
    ApprovedDevice: testSession.deviceIdentifier
      ? [
          {
            id: '33333333-3333-4333-8333-333333333333',
            userId: testAdminUser.id,
            deviceIdentifier: testSession.deviceIdentifier,
            deviceName: 'Mock Shop Admin Workstation',
            deviceType: 'DESKTOP',
            status: 'APPROVED',
            lastUsedAt: new Date().toISOString(),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        ]
      : [],
    AuditLog: [],
  };

  function makeBuilder(tableName: string) {
    let op: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select';
    let payloadRows: any[] = [];
    let updatePatch: Record<string, any> = {};
    const filters: Array<(row: any) => boolean> = [];
    let limitCount: number | null = null;
    let isSingle = false;

    const execute = async () => {
      if (!tables[tableName]) tables[tableName] = [];
      const rows = tables[tableName];

      if (op === 'insert') {
        const inserted = payloadRows.map((r) => ({ ...r }));
        rows.push(...inserted);
        return { data: isSingle ? inserted[0] || null : inserted, error: null };
      }

      if (op === 'upsert') {
        const upserted: any[] = [];
        for (const r of payloadRows) {
          const idx = rows.findIndex((existing) => existing.id && existing.id === r.id);
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...r };
            upserted.push(rows[idx]);
          } else {
            const copy = { ...r };
            rows.push(copy);
            upserted.push(copy);
          }
        }
        return { data: isSingle ? upserted[0] || null : upserted, error: null };
      }

      if (op === 'update') {
        const matched = rows.filter((r) => filters.every((fn) => fn(r)));
        for (const r of matched) {
          Object.assign(r, updatePatch);
        }
        return { data: isSingle ? matched[0] || null : matched, error: null };
      }

      if (op === 'delete') {
        const remaining: any[] = [];
        const deleted: any[] = [];
        for (const r of rows) {
          if (filters.every((fn) => fn(r))) {
            deleted.push(r);
          } else {
            remaining.push(r);
          }
        }
        tables[tableName] = remaining;
        return { data: deleted, error: null };
      }

      let matched = rows.filter((r) => filters.every((fn) => fn(r)));
      if (limitCount !== null) matched = matched.slice(0, limitCount);
      return { data: isSingle ? matched[0] || null : matched, error: null };
    };

    const builder: any = {
      select: (_cols?: string) => builder,
      insert: (data: any) => {
        op = 'insert';
        payloadRows = Array.isArray(data) ? data : [data];
        return builder;
      },
      upsert: (data: any) => {
        op = 'upsert';
        payloadRows = Array.isArray(data) ? data : [data];
        return builder;
      },
      update: (patch: Record<string, any>) => {
        op = 'update';
        updatePatch = patch;
        return builder;
      },
      delete: () => {
        op = 'delete';
        return builder;
      },
      eq: (col: string, val: any) => {
        filters.push((r) => r?.[col] === val);
        return builder;
      },
      neq: (col: string, val: any) => {
        filters.push((r) => r?.[col] !== val);
        return builder;
      },
      in: (col: string, vals: any[]) => {
        const set = new Set(Array.isArray(vals) ? vals : []);
        filters.push((r) => set.has(r?.[col]));
        return builder;
      },
      gte: (col: string, val: any) => {
        filters.push((r) => r?.[col] >= val);
        return builder;
      },
      lte: (col: string, val: any) => {
        filters.push((r) => r?.[col] <= val);
        return builder;
      },
      is: (col: string, val: any) => {
        filters.push((r) => (val === null ? r?.[col] == null : r?.[col] === val));
        return builder;
      },
      or: (expr: string) => {
        const clauses = expr.split(',').map((s) => s.trim());
        filters.push((r) =>
          clauses.some((clause) => {
            const [col, cmp, ...rest] = clause.split('.');
            const val = rest.join('.');
            if (cmp === 'eq') return String(r?.[col] ?? '') === val;
            return false;
          })
        );
        return builder;
      },
      order: (_col: string, _opts?: any) => builder,
      limit: (n: number) => {
        limitCount = n;
        return builder;
      },
      maybeSingle: () => {
        isSingle = true;
        return execute();
      },
      single: () => {
        isSingle = true;
        return execute();
      },
      then: (resolve: any, reject: any) => execute().then(resolve, reject),
    };

    return builder;
  }

  return {
    tables,
    from: (tableName: string) => makeBuilder(tableName),
  };
}

test('Shop Product Image Upload Reset Fix — Realtime Isolation, Modal Draft Persistence, Media Library & Upload Lifecycle', async (t) => {
  const root = process.cwd();
  const dialogCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopProductFormDialog.tsx'), 'utf-8');
  const productsPageCode = fs.readFileSync(path.join(root, 'src/pages/dashboard/shop/ShopProductsPage.tsx'), 'utf-8');
  const overviewPageCode = fs.readFileSync(path.join(root, 'src/pages/dashboard/shop/ShopOverviewPage.tsx'), 'utf-8');
  const optimizerCode = fs.readFileSync(path.join(root, 'src/lib/shopImageOptimizer.ts'), 'utf-8');
  const realtimeCode = fs.readFileSync(path.join(root, 'src/services/realtime.ts'), 'utf-8');

  await t.test('1. RealtimeService isolates ShopMedia events from product/shopcategory catalog listeners', () => {
    const rt = realtimeService as any;
    const mediaAliases: string[] = rt.getEntityAliases('shopmedia');
    assert.ok(mediaAliases.includes('shopmedia'), 'shopmedia alias must notify Media Library listeners');
    assert.equal(mediaAliases.includes('product'), false, 'shopmedia must NOT emit product alias');
    assert.equal(mediaAliases.includes('products'), false, 'shopmedia must NOT emit products alias');
    assert.equal(mediaAliases.includes('shopproduct'), false, 'shopmedia must NOT emit shopproduct alias');
    assert.equal(mediaAliases.includes('shopcategory'), false, 'shopmedia must NOT emit shopcategory alias');

    let productPageRefreshCalls = 0;
    let mediaLibraryRefreshCalls = 0;
    const unsubProd = rt.subscribe('product', () => {
      productPageRefreshCalls += 1;
    });
    const unsubCat = rt.subscribe('shopcategory', () => {
      productPageRefreshCalls += 1;
    });
    const unsubMedia = rt.subscribe('shopmedia', () => {
      mediaLibraryRefreshCalls += 1;
    });

    const invalidatedPatterns: string[] = [];
    const origInvalidate = api.invalidate.bind(api);
    (api as any).invalidate = (pattern: string) => {
      invalidatedPatterns.push(pattern);
      return origInvalidate(pattern);
    };

    try {
      rt.handleIncomingEvent({
        entity: 'ShopMedia',
        action: 'CREATE',
        id: 'media-test-1',
        timestamp: Date.now(),
      });

      assert.equal(productPageRefreshCalls, 0, 'ShopMedia upload event must NOT trigger product/category catalog refresh');
      assert.equal(mediaLibraryRefreshCalls, 1, 'ShopMedia upload event must still notify Media Library listeners');
      assert.ok(invalidatedPatterns.includes('/shop/media'), 'ShopMedia event invalidates /shop/media cache');
      assert.equal(invalidatedPatterns.includes('/shop'), false, 'ShopMedia event must NOT wipe all /shop caches');
      assert.match(realtimeCode, /normalized === 'shopmedia'/);
    } finally {
      (api as any).invalidate = origInvalidate;
      unsubProd();
      unsubCat();
      unsubMedia();
    }
  });

  await t.test('2. Modal draft state is isolated per open session and immune to Live Sync / parent re-renders', () => {
    // Verify ShopProductFormDialog initializes draft per session key (not on categories/catalog reference changes)
    assert.match(dialogCode, /initializedSessionKeyRef/);
    assert.match(dialogCode, /const nextSessionKey = product\?\.id \? `edit:\$\{product\.id\}` : 'create'/);
    assert.match(dialogCode, /if \(initializedSessionKeyRef\.current === nextSessionKey\)/);
    assert.match(dialogCode, /setHasRemoteUpdateNotice\(true\)/);
    assert.match(dialogCode, /isOpenRef\.current = open/);

    // Verify Product Management & Overview keep latest product reference memoized without unmounting dialog
    assert.match(productsPageCode, /activeEditingProduct/);
    assert.match(overviewPageCode, /activeEditProduct/);

    // Verify upload UX states, duplicate prevention, failed retry list, and Media Library live refresh
    assert.match(optimizerCode, /onStageChange\?: \(stage: 'optimizing' \| 'uploading'\) => void/);
    assert.match(optimizerCode, /Storage provider did not confirm a valid image URL\./);
    assert.match(dialogCode, /inFlightFileKeysRef/);
    assert.match(dialogCode, /failedUploads/);
    assert.match(dialogCode, /retryFailedUpload/);
    assert.match(dialogCode, /mergeUploadedAssetIntoLibrary/);
    assert.match(dialogCode, /api\.get<\{ media: ShopMediaRecord\[\] \}>\('\/shop\/media\?limit=100', \{ forceFresh: true \}\)/);
    assert.doesNotMatch(dialogCode, /if \(libraryAssets\.length > 0\) return;/);
    assert.match(dialogCode, /\/shop\/media\/cleanup-unattached/);
  });

  await t.test('3. End-to-End API Integration Tests (Tests A–I): Upload, Persistent Storage, Live Sync, Multi-Image Reorder, Library Dedupe, Safe Cancel Cleanup & Validation', async () => {
    const shopCachePath = path.join(root, 'data/shop_foundation.json');
    const uploadsDir = path.join(root, 'uploads');
    const hadCacheBefore = fs.existsSync(shopCachePath);
    const cacheBackup = hadCacheBefore ? fs.readFileSync(shopCachePath, 'utf-8') : null;
    const uploadsBefore = new Set(fs.existsSync(uploadsDir) ? fs.readdirSync(uploadsDir) : []);

    const adminSessionId = '22222222-2222-4222-8222-222222222222';
    const adminUser = {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'test-shop-admin@mtslab.local',
      name: 'Test Shop Admin',
      role: 'ADMIN',
      accountStatus: 'ACTIVE',
      isActive: true,
      emailVerified: true,
      deletedAt: null,
      tokenVersion: 1,
    };
    const deviceIdentifier = 'dev-shop-admin';
    const adminSession = {
      id: adminSessionId,
      userId: adminUser.id,
      deviceIdentifier,
      isRevoked: false,
      revokedAt: null,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    };

    const originalFrom = supabaseAdmin.from.bind(supabaseAdmin);
    const originalChannel = supabaseAdmin.channel.bind(supabaseAdmin);
    const originalRemoveChannel = supabaseAdmin.removeChannel.bind(supabaseAdmin);
    const dbStub = createInMemorySupabaseStub(adminUser, adminSession);
    (supabaseAdmin as any).from = dbStub.from;
    (supabaseAdmin as any).channel = () => ({
      httpSend: async () => ({ status: 'ok' }),
    });
    (supabaseAdmin as any).removeChannel = async () => 'ok';

    const app = createApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const token = jwt.sign(
      {
        id: adminUser.id,
        email: adminUser.email,
        role: adminUser.role,
        sid: adminSessionId,
        tv: adminUser.tokenVersion,
      },
      config.jwtSecret,
      { expiresIn: '1h' }
    );
    const authHeaders = {
      Authorization: `Bearer ${token}`,
      'x-device-identifier': deviceIdentifier,
    };

    try {
      // --- Test I (Security & Validation): unauthenticated, wrong mime, and spoofed magic bytes ---
      {
        const form = new FormData();
        form.append('image', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'unauth.png');
        const unauthRes = await fetch(`${baseUrl}/api/shop/media/upload`, {
          method: 'POST',
          body: form,
        });
        assert.equal(unauthRes.status, 401);

        const spoofForm = new FormData();
        spoofForm.append('image', new Blob([Buffer.from('not-actually-a-png-file')], { type: 'image/png' }), 'spoof.png');
        const spoofRes = await fetch(`${baseUrl}/api/shop/media/upload`, {
          method: 'POST',
          headers: authHeaders,
          body: spoofForm,
        });
        assert.equal(spoofRes.status, 400);
        const spoofJson: any = await spoofRes.json();
        assert.match(spoofJson.error, /signature/i);

        const textForm = new FormData();
        textForm.append('image', new Blob([Buffer.from('hello world')], { type: 'text/plain' }), 'notes.txt');
        const textRes = await fetch(`${baseUrl}/api/shop/media/upload`, {
          method: 'POST',
          headers: authHeaders,
          body: textForm,
        });
        assert.equal(textRes.status, 400);
      }

      // --- Test A & E: Upload real PNG, verify storage + static serving + Media Library listing ---
      const uploadImage = async (
        bytes: Buffer,
        mime: string,
        filename: string,
        entityType: 'PRODUCT' | 'LIBRARY' = 'PRODUCT'
      ) => {
        const fd = new FormData();
        fd.append('image', new Blob([new Uint8Array(bytes)], { type: mime }), filename);
        fd.append('entityType', entityType);
        fd.append('altText', filename.replace(/\.[^.]+$/, ''));
        const res = await fetch(`${baseUrl}/api/shop/media/upload`, {
          method: 'POST',
          headers: authHeaders,
          body: fd,
        });
        assert.equal(res.status, 201, `Expected 201 uploading ${filename}`);
        const json: any = await res.json();
        assert.ok(json.media?.id && json.media?.url, 'Upload must return persisted ShopMedia id and url');
        return json.media;
      };

      const mediaPng = await uploadImage(VALID_PNG_BYTES, 'image/png', 'iphone-15-oled.png', 'PRODUCT');
      assert.match(mediaPng.url, /^\/uploads\/shop-.*\.png$/);
      assert.equal(mediaPng.entityId, null);

      const servedImgRes = await fetch(`${baseUrl}${mediaPng.url}`);
      assert.equal(servedImgRes.status, 200);
      const servedBuf = Buffer.from(await servedImgRes.arrayBuffer());
      assert.equal(Buffer.compare(servedBuf, VALID_PNG_BYTES), 0, 'Static /uploads route must serve exact persisted bytes');

      // Verify media appears immediately in Media Library API
      const mediaListRes1 = await fetch(`${baseUrl}/api/shop/media`, { headers: authHeaders });
      assert.equal(mediaListRes1.status, 200);
      const mediaListJson1: any = await mediaListRes1.json();
      assert.ok(mediaListJson1.media.some((m: any) => m.id === mediaPng.id), 'Uploaded image appears in Media Library immediately');

      // Verify realtime broadcast recorded ShopMedia event (which now does NOT alias to Product/ShopCategory)
      const recentAfterUpload = getRecentEvents(0);
      assert.ok(
        recentAfterUpload.some((ev) => ev.entity === 'shopmedia' && ev.id === mediaPng.id),
        'Server broadcast must record shopmedia CREATE event'
      );

      // --- Test B & F: Background Category creation + Create Product preserves uploaded image & links ShopMedia.entityId ---
      const catRes = await fetch(`${baseUrl}/api/shop/categories`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'OLED Displays', status: 'ACTIVE' }),
      });
      assert.equal(catRes.status, 201);
      const catJson: any = await catRes.json();

      const createProdRes = await fetch(`${baseUrl}/api/shop/products`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'iPhone 15 Pro Soft OLED Assembly',
          slug: 'iphone-15-pro-soft-oled-test',
          categoryId: catJson.category.id,
          category: catJson.category.name,
          status: 'DRAFT',
          imageUrl: mediaPng.url,
          galleryImages: [
            {
              id: 'img-draft-1',
              mediaId: mediaPng.id,
              url: mediaPng.url,
              altText: 'Front OLED view',
              sortOrder: 0,
              isMain: true,
            },
          ],
        }),
      });
      assert.equal(createProdRes.status, 201);
      const createdProdJson: any = await createProdRes.json();
      const productId = createdProdJson.product.id;

      // Verify product persists gallery image & ShopMedia gets attached to productId
      const fetchedProdRes = await fetch(`${baseUrl}/api/shop/products/${productId}`, { headers: authHeaders });
      assert.equal(fetchedProdRes.status, 200);
      const fetchedProdJson: any = await fetchedProdRes.json();
      assert.equal(fetchedProdJson.imageUrl, mediaPng.url);
      assert.equal(fetchedProdJson.galleryImages.length, 1);
      assert.equal(fetchedProdJson.galleryImages[0].mediaId, mediaPng.id);

      const mediaListAfterCreateRes = await fetch(`${baseUrl}/api/shop/media`, { headers: authHeaders });
      const mediaListAfterCreateJson: any = await mediaListAfterCreateRes.json();
      const attachedPng = mediaListAfterCreateJson.media.find((m: any) => m.id === mediaPng.id);
      assert.equal(attachedPng.entityId, productId, 'ShopMedia.entityId must attach to created product');
      assert.equal(attachedPng.usageCount, 1);

      // --- Test D & E: Multi-image upload (JPEG + WEBP), deduplication, reorder, set main, remove ---
      const mediaJpg = await uploadImage(VALID_JPEG_BYTES, 'image/jpeg', 'oled-back-flex.jpg', 'PRODUCT');
      const mediaWebp = await uploadImage(VALID_WEBP_BYTES, 'image/webp', 'oled-ic-chip.webp', 'PRODUCT');

      // Test deduplication in normalizeGalleryImages when selecting same asset twice from library
      const deduped = normalizeGalleryImages(
        [
          { mediaId: mediaPng.id, url: mediaPng.url, sortOrder: 0, isMain: true },
          { mediaId: mediaPng.id, url: mediaPng.url, sortOrder: 1, isMain: false },
          { mediaId: mediaJpg.id, url: mediaJpg.url, sortOrder: 2, isMain: false },
        ],
        null,
        'Dedupe test'
      );
      assert.equal(deduped.length, 2, 'Choosing same library asset twice must not create duplicate gallery entries');

      // Edit product: place WEBP first as new Main, keep JPG second, remove PNG
      const updateProdRes = await fetch(`${baseUrl}/api/shop/products/${productId}`, {
        method: 'PUT',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageUrl: mediaWebp.url,
          galleryImages: [
            { mediaId: mediaWebp.id, url: mediaWebp.url, altText: 'IC closeup', sortOrder: 0, isMain: true },
            { mediaId: mediaJpg.id, url: mediaJpg.url, altText: 'Back flex', sortOrder: 1, isMain: false },
          ],
        }),
      });
      assert.equal(updateProdRes.status, 200);
      const updatedProdJson: any = await updateProdRes.json();
      assert.equal(updatedProdJson.product.imageUrl, mediaWebp.url);
      assert.equal(updatedProdJson.product.galleryImages.length, 2);
      assert.equal(updatedProdJson.product.galleryImages[0].mediaId, mediaWebp.id);
      assert.equal(updatedProdJson.product.galleryImages[0].isMain, true);
      assert.equal(updatedProdJson.product.galleryImages[1].mediaId, mediaJpg.id);
      assert.equal(updatedProdJson.product.galleryImages[1].isMain, false);

      // --- Test G: Cancel cleanup deletes only unattached session product uploads and protects used & LIBRARY assets ---
      const tempCancelledUpload = await uploadImage(VALID_PNG_BYTES, 'image/png', 'cancelled-temp.png', 'PRODUCT');
      const libraryAsset = await uploadImage(VALID_PNG_BYTES, 'image/png', 'shared-library-asset.png', 'LIBRARY');

      const cleanupRes = await fetch(`${baseUrl}/api/shop/media/cleanup-unattached`, {
        method: 'POST',
        headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mediaIds: [tempCancelledUpload.id, mediaWebp.id, libraryAsset.id],
        }),
      });
      assert.equal(cleanupRes.status, 200);
      const cleanupJson: any = await cleanupRes.json();
      assert.deepEqual(cleanupJson.cleanedIds, [tempCancelledUpload.id], 'Only unattached cancelled PRODUCT upload should be deleted');
      assert.ok(cleanupJson.skippedIds.includes(mediaWebp.id), 'Asset attached to product must NOT be deleted');
      assert.ok(cleanupJson.skippedIds.includes(libraryAsset.id), 'Explicit LIBRARY asset must NOT be deleted');

      const tempFileOnDisk = path.join(uploadsDir, path.basename(tempCancelledUpload.url));
      assert.equal(fs.existsSync(tempFileOnDisk), false, 'Cleaned unattached file should be removed from uploads/');

      const libFileOnDisk = path.join(uploadsDir, path.basename(libraryAsset.url));
      assert.equal(fs.existsSync(libFileOnDisk), true, 'Protected LIBRARY file must remain on disk');
    } finally {
      (supabaseAdmin as any).from = originalFrom;
      (supabaseAdmin as any).channel = originalChannel;
      (supabaseAdmin as any).removeChannel = originalRemoveChannel;
      await new Promise<void>((resolve) => server.close(() => resolve()));

      // Clean up any files written to uploads/ and restore data/shop_foundation.json
      if (fs.existsSync(uploadsDir)) {
        for (const file of fs.readdirSync(uploadsDir)) {
          if (!uploadsBefore.has(file)) {
            try {
              fs.unlinkSync(path.join(uploadsDir, file));
            } catch (_) {}
          }
        }
      }

      if (hadCacheBefore && cacheBackup !== null) {
        fs.writeFileSync(shopCachePath, cacheBackup);
      } else if (fs.existsSync(shopCachePath)) {
        try {
          fs.unlinkSync(shopCachePath);
        } catch (_) {}
      }
    }
  });
});
