import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { supabaseAdmin } from '../api/_server/config/supabase';
import { serverCache } from '../api/_server/services/serverCache';
import {
  createBannerCategory,
  createPromotionalBanner,
  deleteBannerCategory,
  deletePromotionalBanner,
  reorderPromotionalBanners,
  resetPromotionalBannersCacheForTest,
  updateBannerCategory,
  updatePromotionalBanner,
  updateSlideshowTimingSettings,
} from '../api/_server/services/promotionalBannersStorage';
import {
  createShopBanner,
  createShopCategory,
  createShopMediaRecord,
  createShopProduct,
  listShopMedia,
  publishShopBanner,
  reorderShopBanners,
  resetShopStorageCacheForTest,
  updateShopBanner,
  updateShopCategory,
  updateShopProduct,
} from '../api/_server/services/shopStorage';

async function withServerlessEnv<T>(fn: () => Promise<T>): Promise<T> {
  const keys = ['VERCEL', 'VERCEL_ENV', 'NODE_ENV'] as const;
  const prev: Record<string, string | undefined> = {};
  for (const k of keys) {
    prev[k] = process.env[k];
  }
  process.env.VERCEL = '1';
  process.env.VERCEL_ENV = 'production';
  process.env.NODE_ENV = 'production';
  try {
    return await fn();
  } finally {
    for (const k of keys) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
}

function createRegressionSupabaseStub(
  initialTables: Record<string, any[]>,
  options?: {
    missingTables?: string[];
    missingProductColumns?: boolean;
  }
) {
  const tables: Record<string, any[]> = {};
  for (const [k, v] of Object.entries(initialTables)) {
    tables[k] = v.map((r) => ({ ...r }));
  }
  const missingTables = new Set(options?.missingTables || []);
  const updateCalls: Array<{ table: string; patch: Record<string, any> }> = [];

  const from = (tableName: string) => {
    let op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
    let payload: any = null;
    let selectedCols = '*';
    const filters: Array<(row: any) => boolean> = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitCount: number | null = null;
    let singleMode: 'single' | 'maybeSingle' | null = null;

    const execute = async () => {
      if (missingTables.has(tableName)) {
        return {
          data: null,
          error: { code: 'PGRST205', message: `Could not find the table 'public.${tableName}' in the schema cache` },
        };
      }
      if (
        tableName === 'Product' &&
        options?.missingProductColumns &&
        (selectedCols.includes('slug') ||
          selectedCols.includes('galleryImagesJson') ||
          (payload && ('galleryImagesJson' in payload || 'seoJson' in payload)))
      ) {
        return {
          data: null,
          error: { code: '42703', message: 'column "galleryImagesJson" of relation "Product" does not exist' },
        };
      }

      if (!tables[tableName]) tables[tableName] = [];
      const rows = tables[tableName];

      if (op === 'insert') {
        const items = (Array.isArray(payload) ? payload : [payload]).map((r) => ({ ...r }));
        rows.push(...items);
        return { data: singleMode ? items[0] || null : items, error: null };
      }

      if (op === 'upsert') {
        const items = Array.isArray(payload) ? payload : [payload];
        const upserted: any[] = [];
        for (const item of items) {
          const idx = rows.findIndex((r) => r.id && r.id === item.id);
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...item };
            upserted.push(rows[idx]);
          } else {
            const copy = { ...item };
            rows.push(copy);
            upserted.push(copy);
          }
        }
        return { data: singleMode ? upserted[0] || null : upserted, error: null };
      }

      if (op === 'update') {
        updateCalls.push({ table: tableName, patch: { ...payload } });
        const matched = rows.filter((r) => filters.every((fn) => fn(r)));
        for (const r of matched) Object.assign(r, payload);
        return { data: singleMode ? matched[0] || null : matched, error: null };
      }

      if (op === 'delete') {
        const remaining: any[] = [];
        const deleted: any[] = [];
        for (const r of rows) {
          if (filters.every((fn) => fn(r))) deleted.push(r);
          else remaining.push(r);
        }
        tables[tableName] = remaining;
        return { data: deleted, error: null };
      }

      let matched = rows.filter((r) => filters.every((fn) => fn(r))).map((r) => ({ ...r }));
      if (orderCol) {
        const col = orderCol;
        matched.sort((a, b) => {
          const av = a[col];
          const bv = b[col];
          if (typeof av === 'number' && typeof bv === 'number') {
            return orderAsc ? av - bv : bv - av;
          }
          return orderAsc
            ? String(av ?? '').localeCompare(String(bv ?? ''))
            : String(bv ?? '').localeCompare(String(av ?? ''));
        });
      }
      if (limitCount !== null) matched = matched.slice(0, limitCount);
      if (singleMode === 'maybeSingle') return { data: matched[0] ?? null, error: null };
      if (singleMode === 'single') {
        return matched[0]
          ? { data: matched[0], error: null }
          : { data: null, error: { code: 'PGRST116', message: 'Not found' } };
      }
      return { data: matched, error: null };
    };

    const builder: any = {
      select: (cols = '*') => {
        selectedCols = cols;
        return builder;
      },
      insert: (data: any) => {
        op = 'insert';
        payload = data;
        return builder;
      },
      upsert: (data: any) => {
        op = 'upsert';
        payload = data;
        return builder;
      },
      update: (data: any) => {
        op = 'update';
        payload = data;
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
        const set = new Set(vals || []);
        filters.push((r) => set.has(r?.[col]));
        return builder;
      },
      is: (col: string, val: any) => {
        filters.push((r) => (val === null ? r?.[col] == null : r?.[col] === val));
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        if (!orderCol) {
          orderCol = col;
          orderAsc = opts?.ascending !== false;
        }
        return builder;
      },
      limit: (n: number) => {
        limitCount = n;
        return builder;
      },
      single: () => {
        singleMode = 'single';
        return execute();
      },
      maybeSingle: () => {
        singleMode = 'maybeSingle';
        return execute();
      },
      then: (resolve: any, reject: any) => execute().then(resolve, reject),
    };
    return builder;
  };

  return { from, tables, updateCalls };
}

test('Dashboard Image & Persistence Regression Suite', async (t) => {
  await t.test('1. Fail-closed 503 on missing CMS/Shop tables or columns in serverless production mode', async () => {
    const origFrom = supabaseAdmin.from;
    const origChannel = supabaseAdmin.channel;
    const origRemoveChannel = supabaseAdmin.removeChannel;
    (supabaseAdmin as any).channel = () => ({ httpSend: async () => ({ status: 'ok' }) });
    (supabaseAdmin as any).removeChannel = async () => 'ok';

    try {
      const stub = createRegressionSupabaseStub(
        {
          ShopCategory: [],
          ShopMedia: [],
          ShopBanner: [],
          ShopEnquiry: [],
          ShopSettings: [],
          ShopRedirect: [],
          AuditLog: [],
        },
        {
          missingTables: ['BannerCategory', 'PromotionalBanner', 'SlideshowSettings'],
          missingProductColumns: true,
        }
      );
      (supabaseAdmin as any).from = stub.from;

      await withServerlessEnv(async () => {
        resetPromotionalBannersCacheForTest();
        resetShopStorageCacheForTest();

        await assert.rejects(
          () => createBannerCategory({ name: 'Missing Table Cat' }),
          (err: any) => err?.status === 503
        );
        await assert.rejects(
          () => updateBannerCategory('bcat-1', { name: 'Updated' }),
          (err: any) => err?.status === 503
        );
        await assert.rejects(
          () => deleteBannerCategory('bcat-1'),
          (err: any) => err?.status === 503
        );
        await assert.rejects(
          () => updateSlideshowTimingSettings({ slideDurationSeconds: 8 }),
          (err: any) => err?.status === 503
        );
        await assert.rejects(
          () =>
            createPromotionalBanner({
              title: 'Will Fail Closed',
              desktopImageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/test.webp',
            }),
          (err: any) => err?.status === 503
        );
        await assert.rejects(
          () => updatePromotionalBanner('banner-1', { title: 'Updated' }),
          (err: any) => err?.status === 503
        );
        await assert.rejects(
          () => deletePromotionalBanner('banner-1'),
          (err: any) => err?.status === 503
        );

        // Product extended columns missing must also fail closed 503 instead of dropping galleryImages
        await assert.rejects(
          () =>
            createShopProduct({
              name: 'Gallery Product',
              imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/prod.webp',
            }),
          (err: any) => err?.status === 503
        );
        await assert.rejects(
          () =>
            updateShopProduct('prod-1', {
              imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/prod2.webp',
            }),
          (err: any) => err?.status === 503
        );
      });
    } finally {
      (supabaseAdmin as any).from = origFrom;
      (supabaseAdmin as any).channel = origChannel;
      (supabaseAdmin as any).removeChannel = origRemoveChannel;
      resetPromotionalBannersCacheForTest();
      resetShopStorageCacheForTest();
    }
  });

  await t.test('2. Promotional banners invalidate promo-banners serverCache namespace on create/update/reorder/delete', async () => {
    const origFrom = supabaseAdmin.from;
    const origChannel = supabaseAdmin.channel;
    const origRemoveChannel = supabaseAdmin.removeChannel;
    (supabaseAdmin as any).channel = () => ({ httpSend: async () => ({ status: 'ok' }) });
    (supabaseAdmin as any).removeChannel = async () => 'ok';

    const stub = createRegressionSupabaseStub({
      BannerCategory: [{ id: 'cat-promo', name: 'Hero Offers', slug: 'hero-offers', displayOrder: 1, isActive: true }],
      PromotionalBanner: [],
      SlideshowSettings: [{ id: 'default', autoplayEnabled: true, slideDurationSeconds: 5, transitionStyle: 'fade' }],
      ShopMedia: [],
      ShopBanner: [],
      HomeSlide: [],
      AuditLog: [],
    });
    (supabaseAdmin as any).from = stub.from;

    try {
      await withServerlessEnv(async () => {
        resetPromotionalBannersCacheForTest();

        const created = await createPromotionalBanner({
          title: 'Cache Invalidation Banner',
          desktopImageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/cache1.webp',
          categoryId: 'cat-promo',
          isPublished: true,
          isActive: true,
        });
        const second = await createPromotionalBanner({
          title: 'Cache Invalidation Banner 2',
          desktopImageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/cache2.webp',
          categoryId: 'cat-promo',
          isPublished: true,
          isActive: true,
        });

        serverCache.set('promo-banners:public', { stale: true }, { ttlMs: 60_000, namespace: 'promo-banners' });
        await updatePromotionalBanner(created.id, { title: 'Updated Banner Title' }, { id: 'admin-1' });
        const afterUpdate = await serverCache.getOrSet(
          'promo-banners:public',
          { ttlMs: 60_000, namespace: 'promo-banners' },
          async () => ({ fresh: true })
        );
        assert.equal(afterUpdate.status, 'MISS', 'updatePromotionalBanner must invalidate promo-banners cache');

        serverCache.set('promo-banners:public', { stale: true }, { ttlMs: 60_000, namespace: 'promo-banners' });
        await reorderPromotionalBanners([second.id, created.id], { id: 'admin-1' });
        const afterReorder = await serverCache.getOrSet(
          'promo-banners:public',
          { ttlMs: 60_000, namespace: 'promo-banners' },
          async () => ({ fresh: true })
        );
        assert.equal(afterReorder.status, 'MISS', 'reorderPromotionalBanners must invalidate promo-banners cache');

        serverCache.set('promo-banners:public', { stale: true }, { ttlMs: 60_000, namespace: 'promo-banners' });
        await deletePromotionalBanner(created.id, { id: 'admin-1' });
        const afterDelete = await serverCache.getOrSet(
          'promo-banners:public',
          { ttlMs: 60_000, namespace: 'promo-banners' },
          async () => ({ fresh: true })
        );
        assert.equal(afterDelete.status, 'MISS', 'deletePromotionalBanner must invalidate promo-banners cache');
      });
    } finally {
      (supabaseAdmin as any).from = origFrom;
      (supabaseAdmin as any).channel = origChannel;
      (supabaseAdmin as any).removeChannel = origRemoveChannel;
      resetPromotionalBannersCacheForTest();
    }
  });

  await t.test('3. Shop banners & categories attach ShopMedia.entityId, track tabletImageUrl usage, and reorderShopBanners persists publishedSnapshotJson', async () => {
    const origFrom = supabaseAdmin.from;
    const origChannel = supabaseAdmin.channel;
    const origRemoveChannel = supabaseAdmin.removeChannel;
    (supabaseAdmin as any).channel = () => ({ httpSend: async () => ({ status: 'ok' }) });
    (supabaseAdmin as any).removeChannel = async () => 'ok';

    const stub = createRegressionSupabaseStub({
      ShopCategory: [],
      Product: [],
      ShopMedia: [],
      ShopBanner: [],
      ShopEnquiry: [],
      ShopSettings: [],
      ShopRedirect: [],
      AuditLog: [],
    });
    (supabaseAdmin as any).from = stub.from;

    try {
      await withServerlessEnv(async () => {
        resetShopStorageCacheForTest();

        const catMedia = await createShopMediaRecord({
          entityType: 'CATEGORY',
          url: 'https://res.cloudinary.com/demo/image/upload/v1/cat-oled.webp',
          storageProvider: 'CLOUDINARY',
        });
        const bannerDesktop = await createShopMediaRecord({
          entityType: 'BANNER',
          url: 'https://res.cloudinary.com/demo/image/upload/v1/slot-desktop.webp',
          storageProvider: 'CLOUDINARY',
        });
        const bannerTablet = await createShopMediaRecord({
          entityType: 'BANNER',
          url: 'https://res.cloudinary.com/demo/image/upload/v1/slot-tablet.webp',
          storageProvider: 'CLOUDINARY',
        });

        const category = await createShopCategory({
          name: 'OLED Displays',
          imageUrl: catMedia.url,
        });
        const updatedCatMedia = await createShopMediaRecord({
          entityType: 'CATEGORY',
          url: 'https://res.cloudinary.com/demo/image/upload/v1/cat-oled-v2.webp',
          storageProvider: 'CLOUDINARY',
        });
        await updateShopCategory(category.id, { imageUrl: updatedCatMedia.url });

        const banner = await createShopBanner({
          title: 'Static Slot One',
          placement: 'SHOP_STATIC_1',
          desktopImageUrl: bannerDesktop.url,
          tabletImageUrl: bannerTablet.url,
          status: 'ACTIVE',
          publishState: 'PUBLISHED',
        });
        await publishShopBanner(banner.id);

        const bannerDesktop2 = await createShopMediaRecord({
          entityType: 'BANNER',
          url: 'https://res.cloudinary.com/demo/image/upload/v1/slot-desktop-2.webp',
          storageProvider: 'CLOUDINARY',
        });
        await updateShopBanner(banner.id, { desktopImageUrl: bannerDesktop2.url });
        await publishShopBanner(banner.id);

        const banner2 = await createShopBanner({
          title: 'Static Slot Two',
          placement: 'SHOP_STATIC_2',
          desktopImageUrl: bannerDesktop2.url,
          displayOrder: 2,
          status: 'ACTIVE',
          publishState: 'PUBLISHED',
        });
        await publishShopBanner(banner2.id);

        const mediaRows = await listShopMedia();
        const catMediaRow = mediaRows.find((m) => m.id === updatedCatMedia.id);
        const tabletMediaRow = mediaRows.find((m) => m.id === bannerTablet.id);
        const desktop2MediaRow = mediaRows.find((m) => m.id === bannerDesktop2.id);

        assert.equal(catMediaRow?.entityId, category.id, 'Category ShopMedia must link entityId');
        assert.equal(tabletMediaRow?.entityId, banner.id, 'Banner tablet ShopMedia must link entityId');
        assert.equal(tabletMediaRow?.usageCount, 1, 'listShopMedia must count tabletImageUrl references');
        assert.equal(desktop2MediaRow?.entityId, banner.id, 'Updated banner desktop ShopMedia must link entityId');

        stub.updateCalls.length = 0;
        await reorderShopBanners([banner2.id, banner.id], { id: 'admin-1' });
        const bannerOrderUpdate = stub.updateCalls.find((c) => c.table === 'ShopBanner');
        assert.ok(bannerOrderUpdate, 'reorderShopBanners must issue Supabase ShopBanner update');
        assert.ok(
          'publishedSnapshotJson' in bannerOrderUpdate.patch,
          'reorderShopBanners must persist updated displayOrder inside publishedSnapshotJson'
        );
      });
    } finally {
      (supabaseAdmin as any).from = origFrom;
      (supabaseAdmin as any).channel = origChannel;
      (supabaseAdmin as any).removeChannel = origRemoveChannel;
      resetShopStorageCacheForTest();
    }
  });

  await t.test('4. updateShopProduct replaces main gallery image when galleryImages is omitted and clears gallery when imageUrl is emptied', async () => {
    const origFrom = supabaseAdmin.from;
    const origChannel = supabaseAdmin.channel;
    const origRemoveChannel = supabaseAdmin.removeChannel;
    (supabaseAdmin as any).channel = () => ({ httpSend: async () => ({ status: 'ok' }) });
    (supabaseAdmin as any).removeChannel = async () => 'ok';

    const stub = createRegressionSupabaseStub({
      ShopCategory: [{ id: 'cat-1', name: 'Screens', slug: 'screens', displayOrder: 1, status: 'ACTIVE', isArchived: false }],
      Product: [],
      ShopMedia: [],
      ShopBanner: [],
      ShopEnquiry: [],
      ShopSettings: [],
      ShopRedirect: [],
      AuditLog: [],
    });
    (supabaseAdmin as any).from = stub.from;

    try {
      await withServerlessEnv(async () => {
        resetShopStorageCacheForTest();

        const created = await createShopProduct({
          name: 'Legacy Sync Test Product',
          categoryId: 'cat-1',
          category: 'Screens',
          status: 'PUBLISHED',
          imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/old-main.webp',
          galleryImages: [
            { url: 'https://res.cloudinary.com/demo/image/upload/v1/old-main.webp', isMain: true, sortOrder: 0 },
            { url: 'https://res.cloudinary.com/demo/image/upload/v1/extra.webp', isMain: false, sortOrder: 1 },
          ],
        });

        // Simulate legacy PUT /api/products/:id sending new imageUrl without galleryImages
        const replaced = await updateShopProduct(created.id, {
          imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/new-main.webp',
        });
        assert.equal(replaced.imageUrl, 'https://res.cloudinary.com/demo/image/upload/v1/new-main.webp');
        assert.equal(replaced.galleryImages[0]?.url, 'https://res.cloudinary.com/demo/image/upload/v1/new-main.webp');
        assert.equal(replaced.galleryImages[0]?.isMain, true);
        assert.ok(
          replaced.galleryImages.some((g) => g.url === 'https://res.cloudinary.com/demo/image/upload/v1/extra.webp'),
          'Secondary gallery images are retained when replacing main imageUrl'
        );

        // Clearing imageUrl without galleryImages removes stale gallery images cleanly
        const cleared = await updateShopProduct(created.id, { imageUrl: '' });
        assert.equal(cleared.imageUrl, null);
        assert.deepEqual(cleared.galleryImages, []);
      });
    } finally {
      (supabaseAdmin as any).from = origFrom;
      (supabaseAdmin as any).channel = origChannel;
      (supabaseAdmin as any).removeChannel = origRemoveChannel;
      resetShopStorageCacheForTest();
    }
  });

  await t.test('5. Frontend & route source guards enforce session locks, cache headers, and error state resets', () => {
    const root = process.cwd();
    const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf-8');

    const bannerUpload = read('src/lib/bannerImageUpload.ts');
    assert.match(bannerUpload, /x-device-identifier/);
    assert.doesNotMatch(bannerUpload, /'x-device-id'/);
    assert.match(bannerUpload, /refreshAuthSession/);

    const bannerEditor = read('src/components/slideshow/BannerEditorDialog.tsx');
    assert.match(bannerEditor, /initializedSessionKeyRef/);

    const shopBannerDialog = read('src/components/shop/ShopBannerFormDialog.tsx');
    assert.match(shopBannerDialog, /initializedSessionKeyRef/);

    const imageUpload = read('src/components/ImageUpload.tsx');
    assert.match(imageUpload, /fileInputRef\.current\.value\s*=\s*''/);

    const productsPage = read('src/pages/dashboard/Products.tsx');
    assert.match(productsPage, /initialNewProductState/);
    assert.match(productsPage, /galleryImages:/);

    const shopPage = read('src/pages/Shop.tsx');
    assert.match(shopPage, /\$\{product\.id\}:\$\{realImageUrl \|\| ''\}/);

    const shopBannersPage = read('src/pages/dashboard/shop/ShopBannersPage.tsx');
    assert.match(shopBannersPage, /useEffect\(\(\)\s*=>\s*\{\s*setFailed\(false\);\s*\},\s*\[src\]\)/);

    const productDetail = read('src/pages/ShopProductDetailPage.tsx');
    assert.match(productDetail, /setImageError\(false\);\s*\n\s*setImageLoaded\(false\);/);

    const heroFour = read('src/components/shop/ShopHeroFourBanner.tsx');
    assert.match(heroFour, /\$\{slide\.id\}:\$\{fallbackHeroUrl \|\| ''\}/);
    assert.match(heroFour, /\$\{currentSlide\.id\}:\$\{currentUrl \|\| ''\}/);

    const slidesCmsRoute = read('api/_server/routes/slidesCms.ts');
    const productsRoute = read('api/_server/routes/products.ts');
    assert.match(slidesCmsRoute, /cacheControl:\s*'public, max-age=0, must-revalidate'/);
    assert.match(productsRoute, /cacheControl:\s*'public, max-age=0, must-revalidate'/);
  });
});
