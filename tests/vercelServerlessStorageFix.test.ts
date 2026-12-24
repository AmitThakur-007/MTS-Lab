import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import { createApp } from '../api/_server/app';
import { serverCache } from '../api/_server/services/serverCache';
import {
  isLocalSnapshotEnabled,
  isMissingSchemaError,
  isServerlessRuntime,
  writeLocalSnapshotJson,
} from '../api/_server/utils/localSnapshot';
import { resetPromotionalBannersCacheForTest } from '../api/_server/services/promotionalBannersStorage';
import { resetShopStorageCacheForTest } from '../api/_server/services/shopStorage';
import { resetSystemThemeCacheForTest } from '../api/_server/services/systemThemeService';

type EnvKey =
  | 'VERCEL'
  | 'VERCEL_ENV'
  | 'VERCEL_URL'
  | 'AWS_LAMBDA_FUNCTION_NAME'
  | 'LAMBDA_TASK_ROOT'
  | 'NODE_ENV';

function withEnv<T>(overrides: Partial<Record<EnvKey, string | undefined>>, fn: () => T): T {
  const keys: EnvKey[] = [
    'VERCEL',
    'VERCEL_ENV',
    'VERCEL_URL',
    'AWS_LAMBDA_FUNCTION_NAME',
    'LAMBDA_TASK_ROOT',
    'NODE_ENV',
  ];
  const prev: Record<string, string | undefined> = {};
  for (const k of keys) {
    prev[k] = process.env[k];
    if (k in overrides) {
      const val = overrides[k];
      if (val === undefined) delete process.env[k];
      else process.env[k] = val;
    }
  }
  try {
    return fn();
  } finally {
    for (const k of keys) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
}

async function withEnvAsync<T>(
  overrides: Partial<Record<EnvKey, string | undefined>>,
  fn: () => Promise<T>
): Promise<T> {
  const keys: EnvKey[] = [
    'VERCEL',
    'VERCEL_ENV',
    'VERCEL_URL',
    'AWS_LAMBDA_FUNCTION_NAME',
    'LAMBDA_TASK_ROOT',
    'NODE_ENV',
  ];
  const prev: Record<string, string | undefined> = {};
  for (const k of keys) {
    prev[k] = process.env[k];
    if (k in overrides) {
      const val = overrides[k];
      if (val === undefined) delete process.env[k];
      else process.env[k] = val;
    }
  }
  try {
    return await fn();
  } finally {
    for (const k of keys) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
}

function createSupabaseMock(initialTables: Record<string, any[]>) {
  const tables: Record<string, any[]> = {};
  for (const [k, v] of Object.entries(initialTables)) {
    tables[k] = v.map((row) => ({ ...row }));
  }
  let forcedError: { code: string; message: string } | null = null;

  const from = (tableName: string) => {
    let op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
    let payload: any = null;
    const filters: Array<(row: any) => boolean> = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitCount: number | null = null;
    let singleMode: 'single' | 'maybeSingle' | null = null;
    let rangeBounds: [number, number] | null = null;

    const execute = async () => {
      if (forcedError) {
        return { data: null, error: { ...forcedError } };
      }
      if (!tables[tableName]) tables[tableName] = [];
      const rows = tables[tableName];

      if (op === 'insert') {
        const items = Array.isArray(payload) ? payload : [payload];
        for (const item of items) rows.push({ ...item });
        return { data: singleMode ? items[0] || null : items, error: null };
      }

      if (op === 'upsert') {
        const items = Array.isArray(payload) ? payload : [payload];
        for (const item of items) {
          const idx = rows.findIndex((r) => r.id && r.id === item.id);
          if (idx >= 0) rows[idx] = { ...rows[idx], ...item };
          else rows.push({ ...item });
        }
        return { data: singleMode ? items[0] || null : items, error: null };
      }

      if (op === 'update') {
        const matched = rows.filter((r) => filters.every((f) => f(r)));
        for (const r of matched) Object.assign(r, payload);
        return { data: singleMode ? matched[0] || null : matched, error: null };
      }

      if (op === 'delete') {
        const remaining: any[] = [];
        const deleted: any[] = [];
        for (const r of rows) {
          if (filters.every((f) => f(r))) deleted.push(r);
          else remaining.push(r);
        }
        tables[tableName] = remaining;
        return { data: deleted, error: null };
      }

      let matched = rows.filter((r) => filters.every((f) => f(r)));
      if (orderCol) {
        const col = orderCol;
        const asc = orderAsc;
        matched.sort((a, b) => {
          const av = a?.[col];
          const bv = b?.[col];
          if (typeof av === 'number' && typeof bv === 'number') {
            return asc ? av - bv : bv - av;
          }
          return asc
            ? String(av ?? '').localeCompare(String(bv ?? ''))
            : String(bv ?? '').localeCompare(String(av ?? ''));
        });
      }
      if (rangeBounds) {
        matched = matched.slice(rangeBounds[0], rangeBounds[1] + 1);
      } else if (limitCount !== null) {
        matched = matched.slice(0, limitCount);
      }

      if (singleMode === 'maybeSingle') {
        return { data: matched[0] ?? null, error: null };
      }
      if (singleMode === 'single') {
        if (!matched[0]) {
          return { data: null, error: { code: 'PGRST116', message: 'Row not found' } };
        }
        return { data: matched[0], error: null };
      }
      return { data: matched, error: null };
    };

    const builder: any = {
      select: () => builder,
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
      is: (col: string, val: any) => {
        filters.push((r) => (val === null ? r?.[col] == null : r?.[col] === val));
        return builder;
      },
      in: (col: string, vals: any[]) => {
        const set = new Set(Array.isArray(vals) ? vals : []);
        filters.push((r) => set.has(r?.[col]));
        return builder;
      },
      not: () => builder,
      order: (col: string, opts?: { ascending?: boolean }) => {
        if (!orderCol) {
          orderCol = col;
          orderAsc = opts?.ascending !== false;
        }
        return builder;
      },
      range: (fromIdx: number, toIdx: number) => {
        rangeBounds = [fromIdx, toIdx];
        return builder;
      },
      limit: (n: number) => {
        limitCount = n;
        return builder;
      },
      maybeSingle: () => {
        singleMode = 'maybeSingle';
        return execute();
      },
      single: () => {
        singleMode = 'single';
        return execute();
      },
      then: (resolve: any, reject: any) => execute().then(resolve, reject),
    };

    return builder;
  };

  return {
    tables,
    from,
    setForcedError: (err: { code: string; message: string } | null) => {
      forcedError = err;
    },
  };
}

function spyFilesystemWrites() {
  const calls: Array<{ op: string; target: string }> = [];
  const origMkdir = fs.mkdirSync;
  const origWrite = fs.writeFileSync;
  const origRename = fs.renameSync;

  (fs as any).mkdirSync = function (p: any, ...rest: any[]) {
    calls.push({ op: 'mkdirSync', target: String(p) });
    return origMkdir.apply(fs, [p, ...rest] as any);
  };
  (fs as any).writeFileSync = function (p: any, ...rest: any[]) {
    calls.push({ op: 'writeFileSync', target: String(p) });
    return origWrite.apply(fs, [p, ...rest] as any);
  };
  (fs as any).renameSync = function (oldP: any, newP: any) {
    calls.push({ op: 'renameSync', target: `${String(oldP)}->${String(newP)}` });
    return origRename.apply(fs, [oldP, newP]);
  };

  return {
    calls,
    restore: () => {
      (fs as any).mkdirSync = origMkdir;
      (fs as any).writeFileSync = origWrite;
      (fs as any).renameSync = origRename;
    },
  };
}

test('Environment guards distinguish local dev vs Vercel preview, Vercel production, Lambda, and generic production', () => {
  withEnv(
    {
      VERCEL: undefined,
      VERCEL_ENV: undefined,
      VERCEL_URL: undefined,
      AWS_LAMBDA_FUNCTION_NAME: undefined,
      LAMBDA_TASK_ROOT: undefined,
      NODE_ENV: 'development',
    },
    () => {
      assert.equal(isServerlessRuntime(), false);
      assert.equal(isLocalSnapshotEnabled(), true);
    }
  );

  withEnv({ VERCEL: '1', VERCEL_ENV: 'preview', NODE_ENV: 'development' }, () => {
    assert.equal(isServerlessRuntime(), true);
    assert.equal(isLocalSnapshotEnabled(), false);
  });

  withEnv({ VERCEL: '1', VERCEL_ENV: 'production', NODE_ENV: 'production' }, () => {
    assert.equal(isServerlessRuntime(), true);
    assert.equal(isLocalSnapshotEnabled(), false);
  });

  withEnv({ VERCEL: undefined, AWS_LAMBDA_FUNCTION_NAME: 'mts-fn', NODE_ENV: 'development' }, () => {
    assert.equal(isServerlessRuntime(), true);
    assert.equal(isLocalSnapshotEnabled(), false);
  });

  withEnv({ VERCEL: undefined, AWS_LAMBDA_FUNCTION_NAME: undefined, NODE_ENV: 'production' }, () => {
    assert.equal(isServerlessRuntime(), false);
    assert.equal(isLocalSnapshotEnabled(), false);
  });

  assert.equal(isMissingSchemaError({ code: 'PGRST205', message: 'Could not find the table' }), true);
  assert.equal(isMissingSchemaError({ code: '42P01', message: 'relation "Foo" does not exist' }), true);
  assert.equal(isMissingSchemaError({ code: '08006', message: 'connection timeout' }), false);
});

test('Vercel Preview & Production: promotional banners, shop config, and shop catalog load from Supabase with ZERO filesystem writes and propagate 503 on DB outages', async () => {
  const adminSessionId = '22222222-2222-4222-8222-222222222222';
  const adminUser = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin@mtslab.local',
    name: 'Test Super Admin',
    role: 'SUPER_ADMIN',
    accountStatus: 'ACTIVE',
    isActive: true,
    emailVerified: true,
    tokenVersion: 1,
    deletedAt: null,
  };

  const deviceIdentifier = 'dev-vercel-storage-admin';
  const createScenarioDbMock = () => createSupabaseMock({
    User: [adminUser],
    ApprovedDevice: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        userId: adminUser.id,
        deviceIdentifier,
        deviceName: 'Mock Vercel Admin Workstation',
        deviceType: 'DESKTOP',
        status: 'APPROVED',
        lastUsedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    Session: [
      {
        id: adminSessionId,
        userId: adminUser.id,
        deviceIdentifier,
        isRevoked: false,
        revokedAt: null,
        expiresAt: new Date(Date.now() + 3600_000).toISOString(),
      },
    ],
    BannerCategory: [
      { id: 'bcat-1', name: 'Festivals', slug: 'festivals', displayOrder: 1, isActive: true },
    ],
    PromotionalBanner: [
      {
        id: 'promo-2',
        title: 'Second Priority Active Banner',
        desktopImageUrl: 'https://res.cloudinary.com/demo/image/upload/promo2.webp',
        categoryId: 'bcat-1',
        categoryName: 'Festivals',
        displayOrder: 2,
        isPublished: true,
        isActive: true,
        status: 'ACTIVE',
        ctaUrl: '/services',
      },
      {
        id: 'promo-1',
        title: 'First Priority Active Banner',
        desktopImageUrl: 'https://res.cloudinary.com/demo/image/upload/promo1.webp',
        categoryId: 'bcat-1',
        categoryName: 'Festivals',
        displayOrder: 1,
        isPublished: true,
        isActive: true,
        status: 'ACTIVE',
        ctaUrl: '/shop',
      },
      {
        id: 'promo-draft',
        title: 'Hidden Draft Banner',
        desktopImageUrl: 'https://res.cloudinary.com/demo/image/upload/draft.webp',
        categoryId: 'bcat-1',
        categoryName: 'Festivals',
        displayOrder: 3,
        isPublished: false,
        isActive: true,
        status: 'DRAFT',
      },
    ],
    SlideshowSettings: [
      {
        id: 'default',
        autoplayEnabled: true,
        slideDurationSeconds: 6,
        transitionStyle: 'fade',
        pauseOnHover: true,
        showNavigationArrows: true,
        showDotsIndicator: true,
      },
    ],
    ShopCategory: [
      {
        id: 'scat-oled',
        name: 'OLED Displays',
        slug: 'oled-displays',
        displayOrder: 1,
        status: 'ACTIVE',
        isArchived: false,
      },
    ],
    Product: [
      {
        id: 'prod-1',
        name: 'iPhone 15 Pro Original OLED',
        slug: 'iphone-15-pro-original-oled',
        sku: 'MTS-OLED-15P',
        categoryId: 'scat-oled',
        category: 'OLED Displays',
        brand: 'Apple',
        model: 'iPhone 15 Pro',
        price: 28500,
        showPublicPrice: true,
        stockQuantity: 4,
        trackStock: true,
        availabilityStatus: 'IN_STOCK',
        status: 'PUBLISHED',
        isFeatured: true,
        imageUrl: 'https://res.cloudinary.com/demo/image/upload/oled15p.webp',
      },
      {
        id: 'prod-draft',
        name: 'Unpublished Draft Part',
        slug: 'unpublished-draft-part',
        sku: 'MTS-DRAFT-1',
        categoryId: 'scat-oled',
        category: 'OLED Displays',
        price: 5000,
        status: 'DRAFT',
      },
    ],
    ShopMedia: [],
    ShopBanner: [
      {
        id: 'sban-1',
        title: 'Shop OLED Showcase',
        desktopImageUrl: 'https://res.cloudinary.com/demo/image/upload/shop-hero.webp',
        placement: 'SHOP_HERO',
        displayOrder: 1,
        status: 'ACTIVE',
        publishState: 'PUBLISHED',
      },
    ],
    ShopEnquiry: [],
    ShopSettings: [
      {
        id: 'default',
        seoJson: {
          shopSeoTitle: 'Authoritative Supabase Shop Title | MTS Lab',
          metaDescription: 'Loaded directly from Supabase ShopSettings table.',
        },
        storeJson: {
          storefrontTitle: 'Supabase Authoritative Storefront',
          defaultProductsPerPage: 12,
        },
        whatsappJson: {
          whatsappNumber: '9779869276668',
          ctaButtonLabel: 'Enquire via Supabase Config',
        },
        homepageSectionsJson: [
          { key: 'HERO_BANNER', title: 'Storefront Hero Banner', enabled: true, displayOrder: 1 },
        ],
        robotsJson: {
          allowPublicShop: true,
          allowPublicServices: true,
        },
      },
    ],
    ShopRedirect: [],
    SystemThemeConfig: [],
    AuditLog: [],
  });

  const originalFrom = (supabaseAdmin as any).from;
  const originalChannel = (supabaseAdmin as any).channel;
  const originalRemoveChannel = (supabaseAdmin as any).removeChannel;
  const originalWarn = console.warn;

  const warnings: string[] = [];
  console.warn = (...args: any[]) => {
    warnings.push(args.map((a) => String(a)).join(' '));
  };

  (supabaseAdmin as any).channel = () => ({ httpSend: async () => ({ status: 'ok' }) });
  (supabaseAdmin as any).removeChannel = async () => 'ok';

  try {
    for (const scenario of [
      { name: 'Vercel Preview', env: { VERCEL: '1', VERCEL_ENV: 'preview', NODE_ENV: 'development' } },
      { name: 'Vercel Production', env: { VERCEL: '1', VERCEL_ENV: 'production', NODE_ENV: 'production' } },
    ]) {
      const dbMock = createScenarioDbMock();
      (supabaseAdmin as any).from = dbMock.from;
      await withEnvAsync(scenario.env, async () => {
        serverCache.clear();
        resetPromotionalBannersCacheForTest();
        resetShopStorageCacheForTest();
        resetSystemThemeCacheForTest();

        const fsSpy = spyFilesystemWrites();
      let server: http.Server | null = null;

      try {
        const app = createApp();
        server = http.createServer(app);
        await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
        const addr = server.address() as { port: number };
        const baseUrl = `http://127.0.0.1:${addr.port}`;

        // 1. Promotional Banners public GET
        const promoRes = await fetch(`${baseUrl}/api/public/promotional-banners`);
        assert.equal(promoRes.status, 200, `${scenario.name}: promo banners must return 200`);
        const promoJson: any = await promoRes.json();
        assert.equal(promoJson.banners.length, 2, 'Draft banner must be excluded');
        assert.deepEqual(
          promoJson.banners.map((b: any) => b.id),
          ['promo-1', 'promo-2'],
          'Banners must be sorted by displayOrder ascending'
        );
        assert.equal(promoJson.settings.slideDurationSeconds, 6);

        // 2. Shop Config public GET (must reflect Supabase ShopSettings, not hardcoded defaults)
        const configRes = await fetch(`${baseUrl}/api/public/shop/config`);
        assert.equal(configRes.status, 200, `${scenario.name}: shop config must return 200`);
        const configJson: any = await configRes.json();
        assert.equal(configJson.seo.shopSeoTitle, 'Authoritative Supabase Shop Title | MTS Lab');
        assert.equal(configJson.store.storefrontTitle, 'Supabase Authoritative Storefront');
        assert.equal(configJson.whatsapp.ctaButtonLabel, 'Enquire via Supabase Config');
        assert.ok(Array.isArray(configJson.homepageSections));

        // 3. Shop Catalog public GET (filters & excludes drafts)
        const catalogRes = await fetch(`${baseUrl}/api/public/shop/catalog?brand=Apple`);
        assert.equal(catalogRes.status, 200, `${scenario.name}: shop catalog must return 200`);
        const catalogJson: any = await catalogRes.json();
        assert.equal(catalogJson.products.length, 1);
        assert.equal(catalogJson.products[0].id, 'prod-1');
        assert.equal(catalogJson.categories.length, 1);
        assert.equal(catalogJson.banners.hero.length, 1);
        assert.equal(catalogJson.pagination.total, 1);

        // 4. Verify admin CMS write works via Supabase without touching local FS
        const token = jwt.sign(
          {
            id: adminUser.id,
            email: adminUser.email,
            role: adminUser.role,
            sid: adminSessionId,
            tv: 1,
          },
          config.jwtSecret,
          { expiresIn: '1h' }
        );
        const createPromoRes = await fetch(`${baseUrl}/api/admin/slides-cms/banners`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'x-device-identifier': deviceIdentifier,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            title: 'Third Banner From CMS',
            desktopImageUrl: 'https://res.cloudinary.com/demo/image/upload/promo3.webp',
            categoryId: 'bcat-1',
            isPublished: true,
            isActive: true,
          }),
        });
        assert.equal(createPromoRes.status, 201);
        serverCache.clear();
        const promoAfterCreate: any = await (await fetch(`${baseUrl}/api/public/promotional-banners`)).json();
        assert.equal(promoAfterCreate.banners.length, 3);

        // 5. DB failure propagation: must return 503 (never 200 empty/defaults)
        dbMock.setForcedError({ code: '08006', message: 'simulated PostgreSQL outage at /var/task' });
        serverCache.clear();
        resetPromotionalBannersCacheForTest();
        resetShopStorageCacheForTest();

        for (const ep of [
          '/api/public/promotional-banners',
          '/api/public/shop/config',
          '/api/public/shop/catalog',
        ]) {
          const errRes = await fetch(`${baseUrl}${ep}`);
          assert.equal(errRes.status, 503, `${scenario.name}: ${ep} must return 503 on DB error`);
          const errText = await errRes.text();
          assert.equal(errText.includes('/var/task'), false, 'Error payload must not leak internal paths');
          assert.equal(errText.includes('08006'), false, 'Error payload must not leak raw SQL error codes');
        }

        // 6. Recovery after transient DB outage (capability flags must not be poisoned)
        dbMock.setForcedError(null);
        serverCache.clear();
        const recoveredCatalogRes = await fetch(`${baseUrl}/api/public/shop/catalog`);
        assert.equal(recoveredCatalogRes.status, 200, `${scenario.name}: catalog must recover after DB outage`);
        const recoveredPromoRes = await fetch(`${baseUrl}/api/public/promotional-banners`);
        assert.equal(recoveredPromoRes.status, 200, `${scenario.name}: promo banners must recover after DB outage`);

        // Assert ZERO filesystem writes occurred anywhere in the project during serverless execution
        assert.deepEqual(
          fsSpy.calls,
          [],
          `${scenario.name} performed unexpected filesystem write(s): ${JSON.stringify(fsSpy.calls)}`
        );
      } finally {
        fsSpy.restore();
        if (server) {
          await new Promise<void>((resolve) => server!.close(() => resolve()));
        }
      }
      });
    }
  } finally {
    console.warn = originalWarn;
    (supabaseAdmin as any).from = originalFrom;
    (supabaseAdmin as any).channel = originalChannel;
    (supabaseAdmin as any).removeChannel = originalRemoveChannel;
  }

  const fsWarns = warnings.filter(
    (w) =>
      w.includes('ENOENT') ||
      w.includes('PROMO CMS LOCAL SAVE WARN') ||
      w.includes('SHOP STORAGE LOCAL SAVE WARN')
  );
  assert.deepEqual(fsWarns, [], `Expected zero ENOENT/local-save warnings, got: ${fsWarns.join(' | ')}`);
});

test('Local development snapshot helper writes cleanly in isolated temp dir and cleans up', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mts-snapshot-test-'));
  const targetFile = path.join(tempDir, 'nested', 'snapshot.json');
  try {
    withEnv(
      {
        VERCEL: undefined,
        VERCEL_ENV: undefined,
        AWS_LAMBDA_FUNCTION_NAME: undefined,
        NODE_ENV: 'development',
      },
      () => {
        const ok = writeLocalSnapshotJson(targetFile, { hello: 'local-dev' }, 'TEST_LOCAL');
        assert.equal(ok, true);
        assert.equal(fs.existsSync(targetFile), true);
        const parsed = JSON.parse(fs.readFileSync(targetFile, 'utf-8'));
        assert.equal(parsed.hello, 'local-dev');
      }
    );
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
