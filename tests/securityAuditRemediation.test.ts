import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';
import { createApp } from '../api/_server/app';
import { config, supabaseAdmin } from '../api/_server/config/supabase';
import { createExcelBuffer, parseExcelBuffer } from '../api/_server/services/excelService';
import { broadcastServerChange, getRecentEventsForRole } from '../api/_server/services/realtimeSync';
import {
  sanitizePostgrestTerm,
  sanitizePostgrestLikeTerm,
  sanitizeSpreadsheetCell,
  escapeHtml,
  validateSafeUploadedBuffer,
  isValidUuid,
} from '../api/_server/utils/securityHelpers';
import { sanitizeCsvCell } from '../src/services/reportService';

import { invalidateAuthCache } from '../api/_server/middleware/auth';

const projectRoot = process.cwd();

const MOCK_USERS: Record<string, any> = {
  '11111111-1111-4111-8111-111111111111': {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'admin-sec@example.com',
    name: 'Test ADMIN',
    role: 'ADMIN',
    accountStatus: 'ACTIVE',
    isActive: true,
    emailVerified: true,
    twoFactorEnabled: false,
  },
  '22222222-2222-4222-8222-222222222222': {
    id: '22222222-2222-4222-8222-222222222222',
    email: 'tech-sec@example.com',
    name: 'Test TECHNICIAN',
    role: 'TECHNICIAN',
    accountStatus: 'ACTIVE',
    isActive: true,
    emailVerified: true,
    twoFactorEnabled: false,
  },
  '33333333-3333-4333-8333-333333333333': {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'customer-sec@example.com',
    name: 'Test CUSTOMER',
    role: 'CUSTOMER',
    accountStatus: 'ACTIVE',
    isActive: true,
    emailVerified: true,
    twoFactorEnabled: false,
  },
};

const TEST_SESSION_IDS: Record<string, string> = {
  '11111111-1111-4111-8111-111111111111': 'aaaa1111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222': 'bbbb2222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333': 'cccc3333-3333-4333-8333-333333333333',
};

function makeToken(role: string, id: string, extra: Record<string, any> = {}) {
  return jwt.sign(
    {
      id,
      email: `${role.toLowerCase()}-sec@example.com`,
      role,
      name: `Test ${role}`,
      sid: TEST_SESSION_IDS[id] || 'dddd4444-4444-4444-8444-444444444444',
      tv: 1,
      ...extra,
    },
    config.jwtSecret,
    { expiresIn: '10m' }
  );
}

async function withMockedAuthUsers(fn: () => Promise<void>) {
  invalidateAuthCache();
  const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
  const allUsers = Object.values(MOCK_USERS);

  (supabaseAdmin as any).from = (table: string) => {
    if (table === 'User') {
      let targetId = '';
      let targetEmail = '';
      const resolveUser = () => {
        if (targetId && MOCK_USERS[targetId]) return MOCK_USERS[targetId];
        if (targetEmail) return allUsers.find((u) => u.email.toLowerCase() === targetEmail) || null;
        return null;
      };
      const chain: any = {
        select: () => chain,
        eq: (col: string, val: any) => {
          if (col === 'id') targetId = String(val);
          if (col === 'email') targetEmail = String(val).toLowerCase().trim();
          return chain;
        },
        or: (expr: string) => {
          const match = /id\.eq\.([0-9a-f-]{36})/i.exec(String(expr));
          if (match) targetId = match[1];
          return chain;
        },
        is: () => chain,
        ilike: () => chain,
        in: () => chain,
        update: () => chain,
        limit: async () => {
          const found = resolveUser();
          return { data: found ? [found] : [], error: null };
        },
        single: async () => {
          const found = resolveUser();
          return { data: found, error: found ? null : { code: 'PGRST116' } };
        },
        maybeSingle: async () => {
          const found = resolveUser();
          return { data: found, error: null };
        },
      };
      return chain;
    }
    if (table === 'Session') {
      let targetSid = '';
      const chain: any = {
        select: () => chain,
        eq: (col: string, val: any) => {
          if (col === 'id') targetSid = String(val);
          return chain;
        },
        maybeSingle: async () => {
          const entry = Object.entries(TEST_SESSION_IDS).find(([, sid]) => sid === targetSid);
          if (!entry) return { data: null, error: null };
          return {
            data: {
              id: entry[1],
              userId: entry[0],
              deviceIdentifier: `mock-dev-${entry[0]}`,
              expiresAt: new Date(Date.now() + 3600_000).toISOString(),
              isRevoked: false,
              revokedAt: null,
            },
            error: null,
          };
        },
      };
      return chain;
    }
    if (table === 'ApprovedDevice') {
      let devUserId = '';
      let devId = '';
      const devChain: any = {
        select: () => devChain,
        eq: (col: string, val: any) => {
          if (col === 'userId') devUserId = String(val);
          if (col === 'deviceIdentifier') devId = String(val);
          return devChain;
        },
        is: () => devChain,
        update: () => devChain,
        limit: async () => ({ data: [], error: null }),
        maybeSingle: async () => ({
          data: devUserId && devId === `mock-dev-${devUserId}`
            ? { id: `dev-${devUserId}`, userId: devUserId, deviceIdentifier: devId, status: 'APPROVED' }
            : null,
          error: null,
        }),
      };
      return devChain;
    }
    if (table === 'AuditLog') {
      const auditChain: any = {
        insert: () => auditChain,
        select: () => auditChain,
        single: async () => ({ data: {}, error: null }),
        maybeSingle: async () => ({ data: {}, error: null }),
        limit: async () => ({ data: [], error: null }),
      };
      return auditChain;
    }
    return origFrom(table);
  };

  try {
    await fn();
  } finally {
    await new Promise((r) => setTimeout(r, 20));
    (supabaseAdmin as any).from = origFrom;
    invalidateAuthCache();
  }
}

test('Phase 2 Security Remediation — Comprehensive Verification Suite', async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    await t.test('VULN-01: /api/events/recent enforces auth and strips PII & password/OTP secrets from realtime payloads', async () => {
      const anonRes = await fetch(`${baseUrl}/api/events/recent`);
      assert.equal(anonRes.status, 401);

      const testId = `sec-evt-${Date.now()}`;
      broadcastServerChange('Repair', 'UPDATE', testId, {
        id: testId,
        repairNumber: 'MTS-9999-0001',
        status: 'READY',
        customerName: 'Sensitive Customer Name',
        customerPhone: '9800000000',
        customerEmail: 'private@customer.example',
        password: '$2b$10$secretHashValue',
        twoFactorSecret: '123456',
      });

      const customerEvents = getRecentEventsForRole(Date.now() - 10_000, 'CUSTOMER');
      assert.equal(
        customerEvents.some((e) => (e.data as any)?.id === testId),
        false,
        'CUSTOMER role must not receive Repair realtime broadcast details'
      );

      const staffEvents = getRecentEventsForRole(Date.now() - 10_000, 'ADMIN');
      const matched = staffEvents.find((e) => (e.data as any)?.id === testId);
      assert.ok(matched, 'ADMIN role receives sanitized operational notification');
      const serialized = JSON.stringify(matched);
      assert.ok(!serialized.includes('Sensitive Customer Name'));
      assert.ok(!serialized.includes('9800000000'));
      assert.ok(!serialized.includes('private@customer.example'));
      assert.ok(!serialized.includes('secretHashValue'));
      assert.ok(!serialized.includes('twoFactorSecret'));

      await withMockedAuthUsers(async () => {
        const adminToken = makeToken('ADMIN', '11111111-1111-4111-8111-111111111111');
        const staffRes = await fetch(`${baseUrl}/api/events/recent?since=${Date.now() - 10_000}`, {
          headers: { Authorization: `Bearer ${adminToken}`, 'x-device-identifier': 'mock-dev-11111111-1111-4111-8111-111111111111' },
        });
        assert.equal(staffRes.status, 200);
        const staffBody = (await staffRes.json()) as any;
        assert.equal(staffBody.success, true);
      });
    });

    await t.test('VULN-02: Zero hardcoded admin credentials or insecure fallback JWT secrets remain', () => {
      const filesToInspect = [
        'api/_server/config/supabase.ts',
        'api/track.ts',
        'api/_server/routes/users.ts',
        'tests/slideshowCmsAdvanced.test.ts',
      ];
      for (const rel of filesToInspect) {
        const src = fs.readFileSync(path.join(projectRoot, rel), 'utf-8');
        assert.ok(!src.includes('mts-lab-super-secret-jwt-key'), `${rel} must not contain fallback JWT secret`);
        assert.ok(!src.includes('Admin@123'), `${rel} must not contain hardcoded default password`);
      }

      const supabaseCfg = fs.readFileSync(path.join(projectRoot, 'api/_server/config/supabase.ts'), 'utf-8');
      assert.ok(
        supabaseCfg.includes("process.env.NODE_ENV === 'production'"),
        'supabase.ts must enforce fail-closed secret checks in production'
      );
    });

    await t.test('VULN-03 & VULN-04: Enforces RBAC across sensitive routes and blocks SUPER_ADMIN escalation', async () => {
      const customerToken = makeToken('CUSTOMER', '33333333-3333-4333-8333-333333333333');
      const techToken = makeToken('TECHNICIAN', '22222222-2222-4222-8222-222222222222');
      const adminToken = makeToken('ADMIN', '11111111-1111-4111-8111-111111111111');

      await withMockedAuthUsers(async () => {
        const customerBlockedEndpoints: Array<{ method: string; path: string }> = [
          { method: 'GET', path: '/api/users' },
          { method: 'GET', path: '/api/battery-warranties' },
          { method: 'GET', path: '/api/inventory' },
          { method: 'GET', path: '/api/repair-transfers/my-requests' },
          { method: 'GET', path: '/api/repair-transfers/all' },
          { method: 'GET', path: '/api/repair-damage' },
          { method: 'GET', path: '/api/attendance/roster' },
          { method: 'GET', path: '/api/jobs' },
          { method: 'POST', path: '/api/upload' },
        ];

        for (const endpoint of customerBlockedEndpoints) {
          const res = await fetch(`${baseUrl}${endpoint.path}`, {
            method: endpoint.method,
            headers: { Authorization: `Bearer ${customerToken}` },
          });
          assert.equal(res.status, 403, `CUSTOMER must receive 403 on ${endpoint.method} ${endpoint.path}`);
        }

        // TECHNICIAN cannot perform destructive bulk delete on inventory
        const techBulkDelete = await fetch(`${baseUrl}/api/inventory/bulk-delete`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${techToken}`,
            'x-device-identifier': 'mock-dev-22222222-2222-4222-8222-222222222222',
          },
          body: JSON.stringify({ ids: ['11111111-1111-4111-8111-111111111111'] }),
        });
        assert.equal(techBulkDelete.status, 403);

        // ADMIN cannot create a SUPER_ADMIN user
        const adminCreateSuper = await fetch(`${baseUrl}/api/users`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${adminToken}`,
            'x-device-identifier': 'mock-dev-11111111-1111-4111-8111-111111111111',
          },
          body: JSON.stringify({
            name: 'Attempted Escalation',
            email: 'escalate@example.com',
            password: 'StrongPassword#2026!',
            role: 'SUPER_ADMIN',
          }),
        });
        assert.equal(adminCreateSuper.status, 403);
      });
    });

    await t.test('VULN-05: Refresh token rejects unknown/revoked sessions and verifies SHA-256 session storage', async () => {
      const authRouteSrc = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
      assert.ok(authRouteSrc.includes("crypto.createHash('sha256')"), 'Refresh tokens must be SHA-256 hashed');
      assert.ok(authRouteSrc.includes('hashRefreshToken('), 'DB Session checks must hash refreshToken before lookup');

      const fakeRefreshJwt = jwt.sign(
        { id: '11111111-1111-4111-8111-111111111111', type: 'refresh' },
        config.jwtSecret,
        { expiresIn: '1h' }
      );

      // Stub supabaseAdmin.from('Session') to return no matching session
      const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
      (supabaseAdmin as any).from = (table: string) => {
        if (table === 'Session') {
          const chain: any = {
            select: () => chain,
            eq: () => chain,
            is: () => chain,
            gt: () => chain,
            order: () => chain,
            limit: async () => ({ data: [], error: null }),
            single: async () => ({ data: null, error: { code: 'PGRST116' } }),
            maybeSingle: async () => ({ data: null, error: null }),
          };
          return chain;
        }
        return origFrom(table);
      };

      try {
        const res = await fetch(`${baseUrl}/api/auth/refresh`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: `mts_refresh_token=${fakeRefreshJwt}`,
          },
          body: JSON.stringify({}),
        });
        assert.equal(res.status, 401, 'Refresh must fail when no matching active DB Session exists');
      } finally {
        (supabaseAdmin as any).from = origFrom;
      }
    });

    await t.test('VULN-07 / VULN-08 / VULN-09: CSPRNG OTP, 2FA lockout, rate limiting, and DB reset tokens', () => {
      const authRouteSrc = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
      assert.ok(authRouteSrc.includes('crypto.randomInt(100000, 1000000)'), 'Must generate OTPs via CSPRNG randomInt');
      assert.ok(!authRouteSrc.includes('Math.random() * 900000'), 'Must not use Math.random for OTP generation');
      const task2MigrationSrc = fs.readFileSync(
        path.join(projectRoot, 'supabase/migrations/20261222_task2_otp_atomic_hmac.sql'),
        'utf-8'
      );
      assert.ok(
        authRouteSrc.includes("rpc('verify_and_consume_otp'") && authRouteSrc.includes('p_max_attempts: 5'),
        'Must enforce 2FA verification 5-attempt limit via verify_and_consume_otp RPC'
      );
      assert.ok(
        task2MigrationSrc.includes('p_max_attempts INTEGER DEFAULT 5') && task2MigrationSrc.includes("'MAX_ATTEMPTS'"),
        'Migration SQL must enforce 5-attempt limit atomically in verify_and_consume_otp'
      );
      assert.ok(authRouteSrc.includes('2fa-resend'), 'Must enforce 2FA resend throttling');
      assert.ok(authRouteSrc.includes('checkRateLimit'), 'Must rate-limit auth endpoints');
      assert.ok(authRouteSrc.includes('hashRefreshToken(resetTokenId)'), 'Must persist reset tokens in DB');
    });

    await t.test('VULN-10: File upload magic-byte verification blocks SVG/HTML/spoofed files & allows valid binaries', () => {
      const svgResult = validateSafeUploadedBuffer(
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'),
        'image/svg+xml'
      );
      assert.equal(svgResult.valid, false);

      const spoofedPng = validateSafeUploadedBuffer(Buffer.from('<html><script>alert(1)</script></html>'), 'image/png');
      assert.equal(spoofedPng.valid, false);

      const validPng = validateSafeUploadedBuffer(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]),
        'image/png'
      );
      assert.equal(validPng.valid, true);
      if (validPng.valid) {
        assert.equal(validPng.mime, 'image/png');
      }

      const validPdf = validateSafeUploadedBuffer(Buffer.from('%PDF-1.7\n'), 'application/pdf');
      assert.equal(validPdf.valid, true);
    });

    await t.test('VULN-11: PostgREST filter sanitization neutralizes injected predicates & wildcards', () => {
      const injected = "foo,role.eq.SUPER_ADMIN,(id.neq.0)'\"\\";
      const sanitizedTerm = sanitizePostgrestTerm(injected);
      assert.ok(!sanitizedTerm.includes(','), 'Comma must be stripped from .or() term');
      assert.ok(!sanitizedTerm.includes('('), 'Parentheses must be stripped from .or() term');
      assert.ok(!sanitizedTerm.includes(')'), 'Parentheses must be stripped from .or() term');

      const likeSanitized = sanitizePostgrestLikeTerm('9841*% ,id.eq.1');
      assert.ok(!likeSanitized.includes('*') && !likeSanitized.includes('%') && !likeSanitized.includes(','));

      assert.equal(isValidUuid('11111111-1111-4111-8111-111111111111'), true);
      assert.equal(isValidUuid("11111111-1111-4111-8111-111111111111,id.neq.0"), false);

      assert.equal(escapeHtml('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
    });

    await t.test('VULN-12: Client storage excludes refreshToken and print views do not use document.write()', () => {
      const authStoreSrc = fs.readFileSync(path.join(projectRoot, 'src/store/authStore.ts'), 'utf-8');
      assert.ok(!authStoreSrc.includes('refreshToken: state.refreshToken'), 'refreshToken must not be persisted in localStorage');

      const serviceSlipSrc = fs.readFileSync(path.join(projectRoot, 'src/services/serviceSlipService.ts'), 'utf-8');
      assert.ok(!serviceSlipSrc.includes('document.write('), 'serviceSlipService must not use document.write');
      assert.ok(serviceSlipSrc.includes('noopener,noreferrer'), 'serviceSlipService must isolate popup opener');

      const bwPageSrc = fs.readFileSync(path.join(projectRoot, 'src/pages/dashboard/BatteryWarrantyManagement.tsx'), 'utf-8');
      assert.ok(!bwPageSrc.includes('document.write('), 'BatteryWarrantyManagement must not use document.write');
    });

    await t.test('VULN-13 & VULN-17: ExcelJS service neutralizes formulas, blocks macros, and xlsx package is removed', async () => {
      assert.equal(sanitizeSpreadsheetCell('=1+1'), "'=1+1");
      assert.equal(sanitizeSpreadsheetCell('  +CMD|calc'), "'  +CMD|calc");
      assert.equal(sanitizeSpreadsheetCell(1500), 1500);
      assert.equal(sanitizeCsvCell('  =HYPERLINK("http://evil")'), '"\'  =HYPERLINK(""http://evil"")"');

      const xlsxBuffer = await createExcelBuffer('Repairs', [
        { Customer: '=CMD|calc', Phone: '015364307', Cost: 4500 },
      ]);
      assert.equal(xlsxBuffer[0], 0x50);
      assert.equal(xlsxBuffer[1], 0x4b);

      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(xlsxBuffer as any);
      const ws = wb.worksheets[0];
      assert.equal(ws.getRow(2).getCell(1).value, "'=CMD|calc");
      assert.equal(ws.getRow(2).getCell(2).value, '015364307');
      assert.equal(ws.getRow(2).getCell(3).value, 4500);

      const parsed = await parseExcelBuffer(xlsxBuffer);
      assert.equal(parsed.length, 1);
      assert.equal(parsed[0].Phone, '015364307');

      // Macro-enabled payload detection
      const fakeMacroZip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('xl/vbaProject.bin')]);
      await assert.rejects(() => parseExcelBuffer(fakeMacroZip), /Macro-enabled workbooks are not permitted/i);

      // Verify xlsx dependency removed from package.json
      const pkg = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf-8'));
      assert.equal(pkg.dependencies?.xlsx, undefined, 'Vulnerable xlsx dependency must be removed');
    });

    await t.test('VULN-14 / VULN-15 / VULN-16: HTTP security headers & X-Powered-By suppression', async () => {
      const res = await fetch(`${baseUrl}/api/does-not-exist-sec-check`);
      assert.equal(res.status, 404);
      assert.equal(res.headers.get('x-powered-by'), null);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
      assert.equal(res.headers.get('x-xss-protection'), '0');
      assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.equal(res.headers.get('permissions-policy'), 'camera=(), microphone=(), geolocation=()');

      // Ensure migration SQL file exists and enables RLS
      const migrationPath = path.join(projectRoot, 'supabase/migrations/20261215_security_rls_hardening.sql');
      assert.ok(fs.existsSync(migrationPath), 'Supabase RLS hardening migration SQL must exist');
      const sql = fs.readFileSync(migrationPath, 'utf-8');
      assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'), 'Migration SQL must enable Row-Level Security');
    });
  } finally {
    await new Promise<void>((resolve) => {
      if (typeof server.closeAllConnections === 'function') {
        server.closeAllConnections();
      }
      server.close(() => resolve());
    });
  }
});
