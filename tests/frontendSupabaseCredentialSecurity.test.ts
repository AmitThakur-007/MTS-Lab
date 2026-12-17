import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import {
  resolvePublicSupabaseConfig,
  getSupabaseClient,
  supabase,
  sanitizeRepairForSupabase,
} from '../src/lib/supabase';
import { createApp } from '../api/_server/app';
import { useAuthStore } from '../src/store/authStore';

const projectRoot = process.cwd();

function makeJwtWithRole(role: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: 'supabase',
      ref: 'testprojectref',
      role,
      iat: 1700000000,
      exp: 2100000000,
    })
  ).toString('base64url');
  return `${header}.${payload}.test_signature_value_0123456789`;
}

function collectFilesRecursive(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectFilesRecursive(fullPath, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(fullPath);
    }
  }
  return results;
}

test('Frontend Supabase Credential Security & Backend Isolation', async (t) => {
  await t.test('1. Frontend client rejects missing/placeholder VITE_SUPABASE_URL & VITE_SUPABASE_ANON_KEY with clear error', () => {
    const validAnonJwt = makeJwtWithRole('anon');
    const validUrl = 'https://example-public.supabase.co';

    assert.throws(
      () =>
        resolvePublicSupabaseConfig({
          VITE_SUPABASE_URL: '',
          VITE_SUPABASE_ANON_KEY: validAnonJwt,
        }),
      /Missing public Supabase configuration\. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY\./
    );

    assert.throws(
      () =>
        resolvePublicSupabaseConfig({
          VITE_SUPABASE_URL: 'https://your-project.supabase.co',
          VITE_SUPABASE_ANON_KEY: validAnonJwt,
        }),
      /Missing public Supabase configuration\. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY\./
    );

    assert.throws(
      () =>
        resolvePublicSupabaseConfig({
          VITE_SUPABASE_URL: validUrl,
          VITE_SUPABASE_ANON_KEY: '',
        }),
      /Missing public Supabase configuration\. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY\./
    );

    assert.throws(
      () =>
        resolvePublicSupabaseConfig({
          VITE_SUPABASE_URL: validUrl,
          VITE_SUPABASE_ANON_KEY: 'placeholder-key...',
        }),
      /Missing public Supabase configuration\. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY\./
    );
  });

  await t.test('2. Frontend client NEVER falls back to SUPABASE_SERVICE_ROLE_KEY or server-only SUPABASE_ANON_KEY', () => {
    const prevEnv = {
      VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
      VITE_SUPABASE_ANON_KEY: process.env.VITE_SUPABASE_ANON_KEY,
      SUPABASE_URL: process.env.SUPABASE_URL,
      SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY,
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    };

    try {
      delete process.env.VITE_SUPABASE_URL;
      delete process.env.VITE_SUPABASE_ANON_KEY;
      process.env.SUPABASE_URL = 'https://server-only.supabase.co';
      process.env.SUPABASE_ANON_KEY = makeJwtWithRole('anon');
      process.env.SUPABASE_SERVICE_ROLE_KEY = makeJwtWithRole('service_role');

      assert.throws(
        () => resolvePublicSupabaseConfig(),
        /Missing public Supabase configuration\. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY\./
      );

      assert.throws(
        () => getSupabaseClient(),
        /Missing public Supabase configuration\. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY\./
      );

      // Even direct access on exported supabase proxy throws clear configuration error when public config is absent
      assert.throws(
        () => (supabase as any).channel('mts_app_db_changes'),
        /Missing public Supabase configuration\. Configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY\./
      );
    } finally {
      for (const [k, v] of Object.entries(prevEnv)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    }
  });

  await t.test('3. Frontend rejects a privileged service_role JWT even if placed into VITE_SUPABASE_ANON_KEY', () => {
    const serviceRoleJwt = makeJwtWithRole('service_role');
    assert.throws(
      () =>
        resolvePublicSupabaseConfig({
          VITE_SUPABASE_URL: 'https://public-project.supabase.co',
          VITE_SUPABASE_ANON_KEY: serviceRoleJwt,
        }),
      /privileged server keys must never be exposed in VITE_SUPABASE_ANON_KEY/i
    );
  });

  await t.test('4. Valid public VITE_SUPABASE_* configuration initializes singleton client cleanly', async () => {
    const prevUrl = process.env.VITE_SUPABASE_URL;
    const prevKey = process.env.VITE_SUPABASE_ANON_KEY;
    const publicAnonJwt = makeJwtWithRole('anon');
    const publicUrl = 'https://public-test-project.supabase.co';

    try {
      process.env.VITE_SUPABASE_URL = publicUrl;
      process.env.VITE_SUPABASE_ANON_KEY = publicAnonJwt;

      const resolved = resolvePublicSupabaseConfig();
      assert.equal(resolved.supabaseUrl, publicUrl);
      assert.equal(resolved.supabaseAnonKey, publicAnonJwt);

      const client1 = getSupabaseClient();
      const client2 = getSupabaseClient();
      assert.strictEqual(client1, client2, 'getSupabaseClient() must preserve singleton instance');
      assert.ok(typeof client1.channel === 'function');
      assert.ok(typeof supabase.channel === 'function');
      assert.strictEqual(supabase.realtime, client1.realtime, 'Proxy must expose singleton realtime instance');

      const sanitized = sanitizeRepairForSupabase({ id: 'rep-1', status: 'RECEIVED', customerPhone: '9800000000' });
      assert.deepEqual(Object.keys(sanitized || {}), ['id', 'status', 'priority', 'updatedAt', 'lastSyncTimestamp']);

      await client1.auth.stopAutoRefresh().catch(() => {});
      await client1.realtime.disconnect().catch(() => {});
    } finally {
      if (prevUrl === undefined) delete process.env.VITE_SUPABASE_URL;
      else process.env.VITE_SUPABASE_URL = prevUrl;
      if (prevKey === undefined) delete process.env.VITE_SUPABASE_ANON_KEY;
      else process.env.VITE_SUPABASE_ANON_KEY = prevKey;
    }
  });

  await t.test('5. Static audit: zero service_role, server-only SUPABASE_* env vars, or backend imports exist in src/', () => {
    const srcFiles = collectFilesRecursive(path.join(projectRoot, 'src'), ['.ts', '.tsx', '.js', '.jsx']);
    assert.ok(srcFiles.length > 0, 'Expected frontend files under src/');

    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf-8');
      const rel = path.relative(projectRoot, file);

      assert.ok(
        !content.includes('SUPABASE_SERVICE_ROLE_KEY'),
        `Frontend file ${rel} must never reference SUPABASE_SERVICE_ROLE_KEY`
      );
      assert.ok(
        !/(?<![A-Z0-9_])SUPABASE_ANON_KEY(?![A-Z0-9_])/.test(content),
        `Frontend file ${rel} must never reference server-only SUPABASE_ANON_KEY`
      );
      assert.ok(
        !/(?<![A-Z0-9_])SUPABASE_URL(?![A-Z0-9_])/.test(content),
        `Frontend file ${rel} must never reference server-only SUPABASE_URL`
      );
      assert.ok(
        !content.includes('api/_server') && !content.includes('../api/'),
        `Frontend file ${rel} must never import backend server modules`
      );
    }

    const supabaseClientSrc = fs.readFileSync(path.join(projectRoot, 'src/lib/supabase.ts'), 'utf-8');
    assert.ok(!supabaseClientSrc.includes('PRODUCTION_SUPABASE_URL'));
    assert.ok(!supabaseClientSrc.includes('PRODUCTION_SUPABASE_ANON_KEY'));
    assert.ok(!/eyJ[A-Za-z0-9_-]{10,}\./.test(supabaseClientSrc), 'src/lib/supabase.ts must not hardcode JWTs');
  });

  await t.test('6. Backend service-role isolation: production startup & /api/track fail closed without SUPABASE_SERVICE_ROLE_KEY', () => {
    const backendProdCheck = spawnSync(
      'npx',
      ['tsx', '-e', "import('./api/_server/config/supabase.ts').catch((e) => { console.error(e.message); process.exit(42); })"],
      {
        cwd: projectRoot,
        encoding: 'utf-8',
        env: {
          ...process.env,
          NODE_ENV: 'production',
          VERCEL: '1',
          JWT_SECRET: 'a_very_long_distinct_jwt_secret_for_prod_test_check_12345',
          REFRESH_SECRET: 'a_different_long_distinct_refresh_secret_for_prod_check_67890',
          SUPABASE_URL: 'https://server-prod.supabase.co',
          SUPABASE_ANON_KEY: makeJwtWithRole('anon'),
          SUPABASE_SERVICE_ROLE_KEY: '',
        },
      }
    );

    assert.notEqual(backendProdCheck.status, 0, 'Backend config must abort in production when SUPABASE_SERVICE_ROLE_KEY is missing');
    assert.match(
      `${backendProdCheck.stderr}\n${backendProdCheck.stdout}`,
      /SUPABASE_SERVICE_ROLE_KEY/,
      'Backend production failure must clearly identify SUPABASE_SERVICE_ROLE_KEY'
    );

    const trackProdCheck = spawnSync(
      'npx',
      [
        'tsx',
        '-e',
        `import handler from './api/track.ts';
         let code = 0; let body: any = null;
         const res: any = { status(c: number){ code = c; return this; }, setHeader(){ return this; }, json(b: any){ body = b; }, end(){} };
         handler({ method: 'GET', query: { repairNumber: 'MTS-100', phone: '9800000000' } }, res)
           .then(() => { console.log(JSON.stringify({ code, body })); });`,
      ],
      {
        cwd: projectRoot,
        encoding: 'utf-8',
        env: {
          ...process.env,
          NODE_ENV: 'production',
          VERCEL: '1',
          SUPABASE_URL: 'https://server-prod.supabase.co',
          SUPABASE_ANON_KEY: makeJwtWithRole('anon'),
          SUPABASE_SERVICE_ROLE_KEY: '',
        },
      }
    );

    assert.equal(trackProdCheck.status, 0, trackProdCheck.stderr);
    const parsed = JSON.parse(trackProdCheck.stdout.trim().split('\n').pop() || '{}');
    assert.equal(parsed.code, 503, '/api/track in production must return 503 when SUPABASE_SERVICE_ROLE_KEY is missing');
    assert.equal(parsed.body?.code, 'SERVICE_UNAVAILABLE');
  });

  await t.test('7. Customer auth persistence and privileged API route RBAC remain intact', async () => {
    const store = useAuthStore.getState();
    store.setAuth(
      { id: 'cust-1', email: 'customer@example.com', name: 'Test Customer', role: 'CUSTOMER' },
      'in-memory-access-token',
      'in-memory-refresh-token'
    );
    assert.equal(useAuthStore.getState().user?.role, 'CUSTOMER');
    assert.equal(useAuthStore.getState().token, 'in-memory-access-token');
    store.logout();
    assert.equal(useAuthStore.getState().user, null);
    assert.equal(useAuthStore.getState().token, null);

    const app = createApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    assert.ok(addr && typeof addr === 'object');
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      const unauthUsersRes = await fetch(`${baseUrl}/api/users`);
      assert.equal(unauthUsersRes.status, 401, 'Privileged /api/users route must reject unauthenticated callers');

      const unauthUploadRes = await fetch(`${baseUrl}/api/upload`, { method: 'POST' });
      assert.equal(unauthUploadRes.status, 401, 'Privileged /api/upload route must reject unauthenticated callers');

      const healthRes = await fetch(`${baseUrl}/api/health`);
      assert.ok([200, 503].includes(healthRes.status), 'Health endpoint responds normally');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  await t.test('8. Build security: Vite config & production dist/assets contain zero service-role or hardcoded Supabase credentials', () => {
    const viteCfg = fs.readFileSync(path.join(projectRoot, 'vite.config.ts'), 'utf-8');
    assert.ok(!viteCfg.includes('SUPABASE_SERVICE_ROLE_KEY'));
    assert.ok(!viteCfg.includes('envPrefix'), 'vite.config.ts must rely on Vite default VITE_ prefix only');

    const distAssetsDir = path.join(projectRoot, 'dist/assets');
    assert.ok(fs.existsSync(distAssetsDir), 'Production dist/assets must exist (run npm run build first)');

    const builtAssets = fs
      .readdirSync(distAssetsDir)
      .filter((f) => f.endsWith('.js') || f.endsWith('.css'));
    assert.ok(builtAssets.length > 0, 'Expected compiled assets in dist/assets');

    for (const file of builtAssets) {
      const content = fs.readFileSync(path.join(distAssetsDir, file), 'utf-8');
      assert.ok(
        !content.includes('SUPABASE_SERVICE_ROLE_KEY'),
        `Built asset ${file} must never contain SUPABASE_SERVICE_ROLE_KEY`
      );
      assert.ok(
        !/(?<![A-Z0-9_])SUPABASE_ANON_KEY(?![A-Z0-9_])/.test(content),
        `Built asset ${file} must never contain server-only SUPABASE_ANON_KEY`
      );
      assert.ok(
        !content.includes('service_role'),
        `Built asset ${file} must never contain service_role tokens or strings`
      );
      assert.ok(
        !content.includes('pirynpugkiurjobrqiqg'),
        `Built asset ${file} must not contain legacy hardcoded fallback project ref`
      );
      const jwtMatches = content.match(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g) || [];
      assert.equal(jwtMatches.length, 0, `Built asset ${file} must not embed hardcoded JWTs`);
    }
  });
});
