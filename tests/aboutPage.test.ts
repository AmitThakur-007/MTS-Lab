import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import superAdminRoutes from '../api/_server/routes/superAdmin';
import { csrfProtectionMiddleware } from '../api/_server/utils/securityHelpers';
import { hasAnyRole } from '../src/lib/roles';

const ROOT_DIR = process.cwd();

function createSupabaseAuthMock(users: any[], sessions: any[], approvedDevices: any[]) {
  const tables: Record<string, any[]> = {
    User: users.map((u) => ({ ...u })),
    Session: sessions.map((s) => ({ ...s })),
    ApprovedDevice: approvedDevices.map((d) => ({ ...d })),
    AuditLog: [],
  };

  const from = (tableName: string) => {
    let op: 'select' | 'insert' | 'update' = 'select';
    let payload: any = null;
    const filters: Array<(row: any) => boolean> = [];
    let limitCount: number | null = null;
    let singleMode: 'single' | 'maybeSingle' | null = null;

    const execute = async () => {
      if (!tables[tableName]) tables[tableName] = [];
      const rows = tables[tableName];

      if (op === 'insert') {
        const items = Array.isArray(payload) ? payload : [payload];
        for (const item of items) rows.push({ ...item });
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
      order: () => builder,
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

  return { from };
}

test('1. POST /api/admin/team/update-photo returns 401 when logged out, 403 for non-admin roles, and allows SUPER_ADMIN and ADMIN', async () => {
  const roleFixtures = [
    { role: 'SUPER_ADMIN', id: '10000000-0000-4000-8000-000000000001', email: 'super@mtslab.test' },
    { role: 'ADMIN', id: '10000000-0000-4000-8000-000000000002', email: 'admin@mtslab.test' },
    { role: 'MANAGER', id: '10000000-0000-4000-8000-000000000003', email: 'manager@mtslab.test' },
    { role: 'LEAD_TECHNICIAN', id: '10000000-0000-4000-8000-000000000004', email: 'leadtech@mtslab.test' },
    { role: 'HEAD_TECHNICIAN', id: '10000000-0000-4000-8000-000000000005', email: 'headtech@mtslab.test' },
    { role: 'TECHNICIAN', id: '10000000-0000-4000-8000-000000000006', email: 'tech@mtslab.test' },
    { role: 'TECHNICAL_ASSISTANT', id: '10000000-0000-4000-8000-000000000007', email: 'assist@mtslab.test' },
    { role: 'RECEPTIONIST', id: '10000000-0000-4000-8000-000000000008', email: 'reception@mtslab.test' },
    { role: 'ACCOUNTANT', id: '10000000-0000-4000-8000-000000000009', email: 'accountant@mtslab.test' },
    { role: 'INVENTORY_MANAGER', id: '10000000-0000-4000-8000-000000000010', email: 'inventory@mtslab.test' },
    { role: 'CUSTOMER', id: '10000000-0000-4000-8000-000000000011', email: 'customer@mtslab.test' },
    { role: 'USER', id: '10000000-0000-4000-8000-000000000012', email: 'user@mtslab.test' },
  ];

  const deviceIdentifier = 'about-rbac-test-device';
  const users = roleFixtures.map((u) => ({
    id: u.id,
    email: u.email,
    name: u.role,
    role: u.role,
    isActive: true,
    accountStatus: 'ACTIVE',
    deletedAt: null,
    tokenVersion: 1,
  }));
  const sessions = roleFixtures.map((u, idx) => ({
    id: `20000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
    userId: u.id,
    deviceIdentifier,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    isRevoked: false,
    revokedAt: null,
  }));
  const approvedDevices = roleFixtures.map((u, idx) => ({
    id: `30000000-0000-4000-8000-${String(idx + 1).padStart(12, '0')}`,
    userId: u.id,
    deviceIdentifier,
    deviceName: `${u.role} Device`,
    deviceType: 'DESKTOP',
    status: 'APPROVED',
    lastUsedAt: new Date().toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }));

  const originalFrom = supabaseAdmin.from;
  (supabaseAdmin as any).from = createSupabaseAuthMock(users, sessions, approvedDevices).from;

  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api', csrfProtectionMiddleware);
  app.use('/api/admin', superAdminRoutes);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as any;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Logged-out request must receive 401
    const unauthRes = await fetch(`${baseUrl}/api/admin/team/update-photo`, {
      method: 'POST',
      headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: 'ceo' }),
    });
    assert.equal(unauthRes.status, 401, 'Logged-out request must return 401');

    // 2. Non-admin roles must receive 403; SUPER_ADMIN and ADMIN must pass RBAC (not 401/403)
    for (let idx = 0; idx < roleFixtures.length; idx++) {
      const fixture = roleFixtures[idx];
      const session = sessions[idx];
      const token = jwt.sign(
        {
          id: fixture.id,
          email: fixture.email,
          role: fixture.role,
          sid: session.id,
          tv: 1,
        },
        config.jwtSecret,
        { expiresIn: '15m' }
      );

      const res = await fetch(`${baseUrl}/api/admin/team/update-photo`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'x-device-identifier': deviceIdentifier,
          Origin: baseUrl,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ target: 'invalid-target-for-rbac-probe' }),
      });

      if (fixture.role === 'SUPER_ADMIN' || fixture.role === 'ADMIN') {
        assert.equal(
          res.status,
          400,
          `Expected ${fixture.role} to pass auth+RBAC and reach target validation (400), got ${res.status}`
        );
      } else {
        assert.equal(
          res.status,
          403,
          `Expected non-admin role ${fixture.role} to get 403 Forbidden, got ${res.status}`
        );
      }
    }
  } finally {
    (supabaseAdmin as any).from = originalFrom;
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('2. About.tsx gates upload/change photo buttons and file input strictly to SUPER_ADMIN and ADMIN', () => {
  const aboutSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/About.tsx'), 'utf8');
  const superAdminSrc = fs.readFileSync(
    path.join(ROOT_DIR, 'api/_server/routes/superAdmin.ts'),
    'utf8'
  );

  // Server route retains authenticate + authorize(['SUPER_ADMIN', 'ADMIN'])
  assert.match(
    superAdminSrc,
    /router\.post\(\s*\[\s*'\/team\/update-photo'\s*,\s*'\/update-photo'\s*\][\s\S]*?authenticate,\s*authorize\(\[\s*'SUPER_ADMIN'\s*,\s*'ADMIN'\s*\]\)/
  );

  // Client computes canEditPhotos strictly via hasAnyRole(['SUPER_ADMIN', 'ADMIN'])
  assert.match(
    aboutSrc,
    /const canEditPhotos = Boolean\(user && hasAnyRole\(user\.role, \['SUPER_ADMIN', 'ADMIN'\]\)\);/
  );

  // Verify all upload buttons, change buttons, and file input are gated by canEditPhotos
  assert.match(aboutSrc, /\{canEditPhotos && \([\s\S]*?id=\{`upload-photo-\$\{targetKey\}`\}/);
  assert.match(aboutSrc, /\{canEditPhotos && \([\s\S]*?id=\{`change-photo-\$\{targetKey\}`\}/);
  assert.match(aboutSrc, /\{canEditPhotos && \([\s\S]*?<input[\s\S]*?type="file"/);

  // Verify role logic rejects null visitor and all non-admin roles
  assert.equal(hasAnyRole(null, ['SUPER_ADMIN', 'ADMIN']), false);
  for (const role of [
    'MANAGER',
    'LEAD_TECHNICIAN',
    'HEAD_TECHNICIAN',
    'TECHNICIAN',
    'TECHNICAL_ASSISTANT',
    'RECEPTIONIST',
    'ACCOUNTANT',
    'INVENTORY_MANAGER',
    'CUSTOMER',
    'USER',
  ]) {
    assert.equal(hasAnyRole(role, ['SUPER_ADMIN', 'ADMIN']), false);
  }
  assert.equal(hasAnyRole('SUPER_ADMIN', ['SUPER_ADMIN', 'ADMIN']), true);
  assert.equal(hasAnyRole('ADMIN', ['SUPER_ADMIN', 'ADMIN']), true);
});

test('3. About.tsx renders equal-height 4:5 leadership cards with full messages and OpenStreetMap embed & buttons', () => {
  const aboutSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/About.tsx'), 'utf8');

  // Leadership grid: 1 col phones, 2 col tablets, 3 col desktop
  assert.match(aboutSrc, /grid-cols-1 md:grid-cols-2 lg:grid-cols-3/);
  assert.match(aboutSrc, /aspect-\[4\/5\]/);
  assert.match(aboutSrc, /hover:-translate-y-1/);
  assert.match(aboutSrc, /lg:grid-rows-subgrid/);
  assert.equal(aboutSrc.includes('lg:min-h-[8rem]'), false);
  assert.equal(aboutSrc.includes('text-justify'), false);
  assert.match(aboutSrc, /<Quote className="w-5 h-5 text-\[var\(--info\)\] mb-2\.5 block" aria-hidden="true" \/>/);
  assert.equal(aboutSrc.includes('absolute -top-1 -left-1'), false);

  // Exact full leadership messages preserved
  for (const snippet of [
    'Sabita Thakur',
    'Chief Executive Officer (CEO)',
    'Thank you for trusting MTS Lab. We look forward to serving you with professionalism, responsibility, and dedication.',
    'Manish Thakur',
    'Our commitment is to continue improving, learning, and providing better technical solutions to our customers.',
    'Amit Thakur',
    'Technical Head | Computer Engineer',
    'Our goal is not simply to repair a device, but to provide a reliable technical solution that our customers can trust.',
  ]) {
    assert.ok(aboutSrc.includes(snippet), `Expected About.tsx to preserve "${snippet}"`);
  }

  // Kathmandu Central Laboratory map, address, lazy iframe, and external action buttons
  assert.ok(aboutSrc.includes('Kathmandu Central Laboratory'));
  assert.ok(
    aboutSrc.includes("New Road, Pako (Opposite side of People's Plaza back gate), Kathmandu, Nepal")
  );
  assert.ok(
    aboutSrc.includes(
      'https://www.openstreetmap.org/export/embed.html?bbox=85.3056%2C27.6995%2C85.3136%2C27.7045&layer=mapnik&marker=27.7020321%2C85.3096027'
    )
  );
  assert.ok(
    aboutSrc.includes(
      'https://www.openstreetmap.org/?mlat=27.7020321&mlon=85.3096027#map=19/27.7020321/85.3096027'
    )
  );
  assert.ok(aboutSrc.includes('https://maps.app.goo.gl/baP5yg6qgcgBT7neA'));
  assert.ok(aboutSrc.includes('Open in OpenStreetMap'));
  assert.ok(aboutSrc.includes('Get Directions'));
  assert.match(aboutSrc, /<iframe[\s\S]*?loading="lazy"/);
  assert.match(aboutSrc, /<iframe[\s\S]*?title="Kathmandu Central Laboratory/);
  assert.equal(aboutSrc.includes('h-[380px] sm:h-[420px]'), false);
});

test('4. About.tsx uses theme tokens, safe areas, 44px tap targets, reduced motion, and WhatsApp footer clearance', () => {
  const aboutSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/pages/About.tsx'), 'utf8');

  for (const token of [
    'var(--brand)',
    'var(--brand-soft)',
    'var(--ok)',
    'var(--ok-soft)',
    'var(--warn)',
    'var(--warn-soft)',
    'var(--info)',
    'var(--info-soft)',
  ]) {
    assert.ok(aboutSrc.includes(token), `Expected About.tsx to use ${token}`);
  }

  assert.match(aboutSrc, /useReducedMotion/);
  assert.match(aboutSrc, /motion-reduce:/);
  assert.match(aboutSrc, /env\(safe-area-inset-left\)/);
  assert.match(aboutSrc, /env\(safe-area-inset-right\)/);
  assert.match(aboutSrc, /env\(safe-area-inset-top/);
  assert.match(aboutSrc, /env\(safe-area-inset-bottom/);
  assert.match(aboutSrc, /min-h-\[44px\]/);
  assert.match(aboutSrc, /overflow-x-clip/);
  assert.match(aboutSrc, /<Footer className="pb-\[calc\(5\.5rem\+env\(safe-area-inset-bottom,0px\)\)\]/);
});
