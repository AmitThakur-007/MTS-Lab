import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import jwt from 'jsonwebtoken';

import {
  getLocalWebpSource,
  normalizeDeliveryImageUrl,
  optimizeImageUrl,
} from '../src/lib/imageOptimization';
import {
  isSafeHttpOrUploadUrl,
  sanitizeSafeMediaUrl,
} from '../src/lib/urlValidation';
import {
  extractPublicIdFromUrl,
  isValidCloudinaryUrl,
  normalizeCloudinaryUrl,
} from '../api/_server/services/cloudinaryService';
import {
  getLeadershipPhotoOverrides,
  LEADERSHIP_DEFAULT_PHOTOS,
  resetLeadershipPhotoCacheForTest,
  saveLeadershipPhotoOverride,
} from '../api/_server/services/leadershipPhotoStorage';
import {
  createSlide,
  getSlides,
  initializeSlidesStorage,
  SlidesStorageUnavailableError,
} from '../api/_server/services/slidesStorage';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import { createApp } from '../api/_server/app';
import { serverCache } from '../api/_server/services/serverCache';

async function withServerlessEnv<T>(
  overrides: Record<string, string | undefined>,
  fn: () => Promise<T>
): Promise<T> {
  const keys = [
    'VERCEL',
    'VERCEL_ENV',
    'VERCEL_URL',
    'AWS_LAMBDA_FUNCTION_NAME',
    'LAMBDA_TASK_ROOT',
    'NODE_ENV',
    'CLOUDINARY_CLOUD_NAME',
    'CLOUDINARY_API_KEY',
    'CLOUDINARY_API_SECRET',
    'CLOUDINARY_URL',
  ];
  const prev: Record<string, string | undefined> = {};
  for (const k of keys) {
    prev[k] = process.env[k];
    if (k in overrides) {
      const v = overrides[k];
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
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

function createSupabaseMock(initialTables: Record<string, any[]>, forceError?: { code: string; message: string }) {
  const tables: Record<string, any[]> = {};
  for (const [k, v] of Object.entries(initialTables)) {
    tables[k] = v.map((row) => ({ ...row }));
  }

  const from = (tableName: string) => {
    let op: 'select' | 'insert' | 'upsert' | 'update' | 'delete' = 'select';
    let payload: any = null;
    const filters: Array<(row: any) => boolean> = [];
    let orderCol: string | null = null;
    let orderAsc = true;
    let limitCount: number | null = null;
    let singleMode: 'single' | 'maybeSingle' | null = null;

    const execute = async () => {
      if (forceError) {
        return { data: null, error: { ...forceError } };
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
        const matched: any[] = [];
        for (let i = 0; i < rows.length; i++) {
          if (filters.every((fn) => fn(rows[i]))) {
            rows[i] = { ...rows[i], ...payload };
            matched.push({ ...rows[i] });
          }
        }
        return { data: singleMode ? matched[0] || null : matched, error: null };
      }

      let result = rows.filter((r) => filters.every((fn) => fn(r))).map((r) => ({ ...r }));
      if (orderCol) {
        const col = orderCol;
        result.sort((a, b) => {
          const av = a[col];
          const bv = b[col];
          if (av === bv) return 0;
          if (av == null) return 1;
          if (bv == null) return -1;
          const cmp = String(av).localeCompare(String(bv), undefined, { numeric: true });
          return orderAsc ? cmp : -cmp;
        });
      }
      if (typeof limitCount === 'number') {
        result = result.slice(0, limitCount);
      }
      if (singleMode === 'single') {
        return result[0]
          ? { data: result[0], error: null }
          : { data: null, error: { code: 'PGRST116', message: 'No rows found' } };
      }
      if (singleMode === 'maybeSingle') {
        return { data: result[0] || null, error: null };
      }
      return { data: result, error: null };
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
      eq: (col: string, val: any) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      neq: (col: string, val: any) => {
        filters.push((r) => r[col] !== val);
        return builder;
      },
      is: (col: string, val: any) => {
        filters.push((r) => (val === null ? r[col] == null : r[col] === val));
        return builder;
      },
      or: () => builder,
      order: (col: string, opts?: { ascending?: boolean }) => {
        orderCol = col;
        orderAsc = opts?.ascending !== false;
        return builder;
      },
      limit: (n: number) => {
        limitCount = n;
        return builder;
      },
      single: () => {
        singleMode = 'single';
        return builder;
      },
      maybeSingle: () => {
        singleMode = 'maybeSingle';
        return builder;
      },
      then: (resolve: any, reject: any) => execute().then(resolve, reject),
    };

    return builder;
  };

  return { from, tables };
}

test('1. Frontend imageOptimization normalizes HTTP Cloudinary URLs, injects transforms once, and maps local WebP assets', () => {
  assert.equal(
    normalizeDeliveryImageUrl('http://res.cloudinary.com/demo/image/upload/v123/mts_lab/sample.jpg'),
    'https://res.cloudinary.com/demo/image/upload/v123/mts_lab/sample.jpg'
  );

  assert.equal(
    optimizeImageUrl('http://RES.CLOUDINARY.COM/demo/image/upload/v1788/mts_lab/banner.png', {
      width: 1200,
    }),
    'https://RES.CLOUDINARY.COM/demo/image/upload/f_auto,q_auto:good,w_1200,c_limit/v1788/mts_lab/banner.png'
  );

  // Preserves existing transformations instead of double-injecting
  const alreadyTransformed =
    'https://res.cloudinary.com/demo/image/upload/c_fill,w_600,q_auto/v1788/mts_lab/product.jpg';
  assert.equal(optimizeImageUrl(alreadyTransformed, { width: 1200 }), alreadyTransformed);

  const aspectTransformed =
    'https://res.cloudinary.com/demo/image/upload/ar_16:9/v1788/mts_lab/banner.jpg';
  assert.equal(optimizeImageUrl(aspectTransformed, { width: 800 }), aspectTransformed);

  // Never alters data/blob/local URLs
  assert.equal(optimizeImageUrl('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.equal(optimizeImageUrl('/images/team/sabita-thakur.jpg', { width: 400 }), '/images/team/sabita-thakur.jpg');

  // Local WebP sibling mapping
  assert.equal(
    getLocalWebpSource('/images/team/sabita-thakur.jpg?v=123'),
    '/images/team/sabita-thakur.webp'
  );
  assert.equal(
    getLocalWebpSource('/assets/images/shop-hero-showcase.jpg'),
    '/assets/images/shop-hero-showcase.webp'
  );
  assert.equal(getLocalWebpSource('https://res.cloudinary.com/demo/image/upload/x.jpg'), undefined);
});

test('2. URL validation accepts Cloudinary & local assets while blocking dangerous schemes and traversal', () => {
  assert.equal(
    isSafeHttpOrUploadUrl('https://res.cloudinary.com/demo/image/upload/v1/mts_lab/test.webp'),
    true
  );
  assert.equal(isSafeHttpOrUploadUrl('/assets/images/display-replacement.jpg'), true);
  assert.equal(isSafeHttpOrUploadUrl('/images/team/amit-sharma.jpg?v=1'), true);
  assert.equal(sanitizeSafeMediaUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeSafeMediaUrl('/uploads/../../secret.png'), null);
  assert.equal(sanitizeSafeMediaUrl('https://res.cloudinary.com/demo/image/upload/evil.svg'), null);
});

test('3. Backend cloudinaryService normalizes HTTP URLs, extracts publicIds past transforms, and blocks lookalike hosts', () => {
  assert.equal(
    normalizeCloudinaryUrl('http://res.cloudinary.com/d0mavfi1/image/upload/v1/mts_lab/a.png'),
    'https://res.cloudinary.com/d0mavfi1/image/upload/v1/mts_lab/a.png'
  );

  assert.equal(
    extractPublicIdFromUrl(
      'https://RES.CLOUDINARY.COM/d0mavfi1/image/upload/f_auto,q_auto:good,w_1200/v1788/mts_lab/banners/hero.webp'
    ),
    'mts_lab/banners/hero'
  );

  const prevCloudName = process.env.CLOUDINARY_CLOUD_NAME;
  process.env.CLOUDINARY_CLOUD_NAME = 'd0mavfi1';
  try {
    assert.equal(
      isValidCloudinaryUrl('http://res.cloudinary.com/d0mavfi1/image/upload/v1/mts_lab/photo.jpg'),
      true
    );
    assert.equal(
      isValidCloudinaryUrl('https://evil-res.cloudinary.com/d0mavfi1/image/upload/v1/mts_lab/photo.jpg'),
      false
    );
    assert.equal(
      isValidCloudinaryUrl('https://res.cloudinary.com/othercloud/image/upload/v1/mts_lab/photo.jpg'),
      false
    );
  } finally {
    if (prevCloudName === undefined) delete process.env.CLOUDINARY_CLOUD_NAME;
    else process.env.CLOUDINARY_CLOUD_NAME = prevCloudName;
  }
});

test('4. Slides storage never writes local snapshots in Vercel serverless and surfaces 503 on DB write error', async () => {
  const originalFrom = supabaseAdmin.from;
  const mock = createSupabaseMock({}, { code: '57014', message: 'Supabase write timeout' });
  (supabaseAdmin as any).from = mock.from;

  const origMkdirSync = fs.mkdirSync;
  const origWriteFileSync = fs.writeFileSync;
  let fsWriteAttempts = 0;
  (fs as any).mkdirSync = (...args: any[]) => {
    if (String(args[0] || '').includes(`${path.sep}data`)) fsWriteAttempts++;
    return origMkdirSync.apply(fs, args as any);
  };
  (fs as any).writeFileSync = (...args: any[]) => {
    if (String(args[0] || '').includes('home_slides.json')) fsWriteAttempts++;
    return origWriteFileSync.apply(fs, args as any);
  };

  try {
    await withServerlessEnv({ VERCEL: '1', NODE_ENV: 'production' }, async () => {
      await initializeSlidesStorage();
      const slides = await getSlides(true);
      assert.ok(Array.isArray(slides) && slides.length > 0);

      await assert.rejects(
        () =>
          createSlide({
            title: 'Test Slide',
            description: 'Desc',
            imageUrl: 'https://res.cloudinary.com/demo/image/upload/v1/mts_lab/test.jpg',
          }),
        (err: any) => err instanceof SlidesStorageUnavailableError && err.status === 503
      );
      assert.equal(fsWriteAttempts, 0);
    });
  } finally {
    (supabaseAdmin as any).from = originalFrom;
    (fs as any).mkdirSync = origMkdirSync;
    (fs as any).writeFileSync = origWriteFileSync;
  }
});

test('5. Leadership photo overrides persist in UploadedDocument, expose GET /api/public/leadership-photos, and never hit EROFS on serverless', async () => {
  const originalFrom = supabaseAdmin.from;
  const adminId = '11111111-1111-4111-8111-111111111111';
  const sessionId = '22222222-2222-4222-8222-222222222222';
  const deviceIdentifier = 'dev-image-delivery-admin';
  const mock = createSupabaseMock({
    UploadedDocument: [],
    AuditLog: [],
    ApprovedDevice: [
      {
        id: '33333333-3333-4333-8333-333333333333',
        userId: adminId,
        deviceIdentifier,
        deviceName: 'Mock Admin Workstation',
        deviceType: 'DESKTOP',
        status: 'APPROVED',
        lastUsedAt: new Date().toISOString(),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ],
    Session: [
      {
        id: sessionId,
        userId: adminId,
        deviceIdentifier,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        isRevoked: false,
        revokedAt: null,
      },
    ],
    User: [
      {
        id: adminId,
        email: 'super@mtslab.test',
        name: 'Super Admin',
        role: 'SUPER_ADMIN',
        isActive: true,
        accountStatus: 'ACTIVE',
        deletedAt: null,
        tokenVersion: 1,
      },
    ],
  });
  (supabaseAdmin as any).from = mock.from;
  resetLeadershipPhotoCacheForTest();
  serverCache.invalidateNamespace('public-leadership-photos');

  try {
    await withServerlessEnv(
      {
        VERCEL: '1',
        NODE_ENV: 'production',
        CLOUDINARY_CLOUD_NAME: undefined,
        CLOUDINARY_API_KEY: undefined,
        CLOUDINARY_API_SECRET: undefined,
        CLOUDINARY_URL: undefined,
      },
      async () => {
        // Default state
        const initial = await getLeadershipPhotoOverrides();
        assert.deepEqual(initial.photos, LEADERSHIP_DEFAULT_PHOTOS);

        // Save persistent override (simulating Cloudinary upload result)
        await saveLeadershipPhotoOverride({
          canonicalKey: 'ceo',
          url: 'http://res.cloudinary.com/demo/image/upload/v100/mts_lab/leadership/ceo.jpg',
          publicId: 'mts_lab/leadership/ceo',
          storageProvider: 'CLOUDINARY',
          bytes: 4096,
          format: 'jpg',
          uploadedById: 'admin-1',
          uploadedByName: 'Super Admin',
        });

        // Clear memory cache so lookup proves DB persistence from UploadedDocument
        resetLeadershipPhotoCacheForTest();
        const reloaded = await getLeadershipPhotoOverrides();
        assert.equal(
          reloaded.photos.ceo,
          'https://res.cloudinary.com/demo/image/upload/v100/mts_lab/leadership/ceo.jpg'
        );
        assert.equal(reloaded.photos.founder, LEADERSHIP_DEFAULT_PHOTOS.founder);

        // Mount Express app to verify public GET endpoint, upload/documents filtering, and 503 when Cloudinary missing on Vercel
        const app = createApp();
        const server = http.createServer(app);
        await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
        const addr = server.address() as any;
        const baseUrl = `http://127.0.0.1:${addr.port}`;

        const token = jwt.sign(
          {
            id: adminId,
            email: 'super@mtslab.test',
            role: 'SUPER_ADMIN',
            sid: sessionId,
            tv: 1,
          },
          config.jwtSecret,
          { expiresIn: '15m' }
        );

        try {
          const publicRes = await fetch(`${baseUrl}/api/public/leadership-photos`);
          assert.equal(publicRes.status, 200);
          const publicJson: any = await publicRes.json();
          assert.equal(
            publicJson.photos.ceo,
            'https://res.cloudinary.com/demo/image/upload/v100/mts_lab/leadership/ceo.jpg'
          );

          // Documents listing should hide internal LEADERSHIP_PHOTO rows by default
          const docsRes = await fetch(`${baseUrl}/api/upload/documents`, {
            headers: {
              Authorization: `Bearer ${token}`,
              'x-device-identifier': deviceIdentifier,
            },
          });
          assert.equal(docsRes.status, 200);
          const docsJson: any = await docsRes.json();
          assert.equal((docsJson.documents || []).length, 0);

          // Team photo upload on Vercel without Cloudinary must return crisp 503 (never 500 EROFS)
          const png1x1 = Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
            'base64'
          );
          const form = new FormData();
          form.append('target', 'ceo');
          form.append('file', new Blob([png1x1], { type: 'image/png' }), 'ceo.png');

          const uploadRes = await fetch(`${baseUrl}/api/admin/team/update-photo`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'x-device-identifier': deviceIdentifier,
            },
            body: form,
          });
          assert.equal(uploadRes.status, 503);
          const uploadJson: any = await uploadRes.json();
          assert.match(String(uploadJson.error || ''), /Cloudinary/i);
        } finally {
          await new Promise<void>((resolve) => server.close(() => resolve()));
        }
      }
    );
  } finally {
    (supabaseAdmin as any).from = originalFrom;
    resetLeadershipPhotoCacheForTest();
    serverCache.invalidateNamespace('public-leadership-photos');
  }
});

test('6. Frontend components eliminate sr-only cached-image deadlock and wrap critical views in SafeImage/onError', () => {
  const root = process.cwd();
  const detailSrc = fs.readFileSync(path.join(root, 'src/pages/ShopProductDetailPage.tsx'), 'utf8');
  assert.match(detailSrc, /mainImgRef/);
  assert.match(detailSrc, /naturalWidth\s*>\s*0/);
  assert.equal(detailSrc.includes("imageLoaded ? 'opacity-100' : 'opacity-0 sr-only'"), false);
  assert.match(detailSrc, /SafeImage/);

  const promoSrc = fs.readFileSync(
    path.join(root, 'src/components/slideshow/PromotionalBannerSlideshow.tsx'),
    'utf8'
  );
  assert.match(promoSrc, /optimizeImageUrl/);
  assert.match(promoSrc, /getLocalWebpSource/);
  assert.match(promoSrc, /setImageFailed\(true\)/);

  const aboutSrc = fs.readFileSync(path.join(root, 'src/pages/About.tsx'), 'utf8');
  assert.match(aboutSrc, /\/api\/public\/leadership-photos/);
  assert.match(aboutSrc, /photoOverrides\[targetKey\]/);

  for (const rel of [
    'src/components/common/SafeImage.tsx',
    'src/components/ImageUpload.tsx',
    'src/pages/dashboard/Staff.tsx',
    'src/pages/dashboard/Settings.tsx',
    'src/pages/dashboard/Products.tsx',
    'src/components/inventory/InventoryFilesManager.tsx',
    'src/pages/dashboard/shop/ShopMediaLibraryPage.tsx',
  ]) {
    const content = fs.readFileSync(path.join(root, rel), 'utf8');
    assert.match(content, /SafeImage/, `${rel} should reference SafeImage`);
  }
});
