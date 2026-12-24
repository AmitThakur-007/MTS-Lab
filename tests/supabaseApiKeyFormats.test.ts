import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  decodeSupabaseJwtRole,
  findPrivilegedKeysInViteEnv,
  isValidSupabasePublicKey,
  isValidSupabaseServerKey,
  stripNewApiKeyBearerHeader,
} from '../api/_server/utils/supabaseKeys';
import { isDevPermissionFallbackError } from '../api/_server/utils/localSnapshot';
import { resolvePublicSupabaseConfig } from '../src/lib/supabase';

const projectRoot = process.cwd();

function makeFakeJwt(role: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: 'supabase',
      ref: 'faketestproject',
      role,
      iat: 1700000000,
      exp: 2100000000,
    })
  ).toString('base64url');
  return `${header}.${payload}.fake_signature_0123456789abcdef`;
}

// Shorter than 50 chars intentionally to verify we no longer depend on JWT length >= 50
const FAKE_SB_SECRET = 'sb_secret_FAKE_0123456789abcdef_TEST'; // 36 chars
const FAKE_SB_PUBLISHABLE = 'sb_publishable_FAKE_0123456789abcdef'; // 36 chars
const FAKE_LEGACY_SERVICE_JWT = makeFakeJwt('service_role');
const FAKE_LEGACY_ANON_JWT = makeFakeJwt('anon');

const PROD_BASE_ENV = {
  NODE_ENV: 'production',
  VERCEL: '1',
  JWT_SECRET: 'a_very_long_distinct_jwt_secret_for_prod_test_check_12345',
  REFRESH_SECRET: 'a_different_long_distinct_refresh_secret_for_prod_check_67890',
  SUPABASE_URL: 'https://fake-prod-project.supabase.co',
};

test('Supabase key validators accept new opaque keys and legacy JWTs with strict role & placeholder checks', () => {
  assert.ok(FAKE_SB_SECRET.length < 50);
  assert.ok(FAKE_SB_PUBLISHABLE.length < 50);

  // Server keys
  assert.equal(isValidSupabaseServerKey(FAKE_SB_SECRET), true);
  assert.equal(isValidSupabaseServerKey(FAKE_LEGACY_SERVICE_JWT), true);
  assert.equal(isValidSupabaseServerKey(FAKE_SB_PUBLISHABLE), false);
  assert.equal(isValidSupabaseServerKey(FAKE_LEGACY_ANON_JWT), false);
  assert.equal(isValidSupabaseServerKey('sb_secret_short'), false);
  assert.equal(isValidSupabaseServerKey('sb_secret_placeholder_0123456789abcdef'), false);
  assert.equal(isValidSupabaseServerKey('sb_secret_0123456789abcdef...'), false);
  assert.equal(isValidSupabaseServerKey('sb_secret_changeme_0123456789abcdef'), false);
  assert.equal(isValidSupabaseServerKey('x'.repeat(60)), false);
  assert.equal(isValidSupabaseServerKey(''), false);

  // Public keys
  assert.equal(isValidSupabasePublicKey(FAKE_SB_PUBLISHABLE), true);
  assert.equal(isValidSupabasePublicKey(FAKE_LEGACY_ANON_JWT), true);
  assert.equal(isValidSupabasePublicKey(FAKE_SB_SECRET), false);
  assert.equal(isValidSupabasePublicKey(FAKE_LEGACY_SERVICE_JWT), false);
  assert.equal(isValidSupabasePublicKey('sb_publishable_short'), false);
  assert.equal(isValidSupabasePublicKey('sb_publishable_placeholder_0123456789'), false);
  assert.equal(isValidSupabasePublicKey('sb_publishable_0123456789...'), false);
  assert.equal(isValidSupabasePublicKey('x'.repeat(60)), false);
  assert.equal(isValidSupabasePublicKey(''), false);

  // Never tries to JWT-decode opaque sb_ keys
  assert.equal(decodeSupabaseJwtRole(FAKE_SB_SECRET), null);
  assert.equal(decodeSupabaseJwtRole(FAKE_SB_PUBLISHABLE), null);
  assert.equal(decodeSupabaseJwtRole(FAKE_LEGACY_SERVICE_JWT), 'service_role');
  assert.equal(decodeSupabaseJwtRole(FAKE_LEGACY_ANON_JWT), 'anon');

  // VITE_* secret detection returns variable names only
  const offenders = findPrivilegedKeysInViteEnv({
    VITE_PUBLIC_OK: FAKE_SB_PUBLISHABLE,
    VITE_LEAK_NEW: FAKE_SB_SECRET,
    VITE_LEAK_LEGACY: FAKE_LEGACY_SERVICE_JWT,
    SUPABASE_SERVICE_ROLE_KEY: FAKE_SB_SECRET,
  });
  assert.deepEqual(offenders.sort(), ['VITE_LEAK_LEGACY', 'VITE_LEAK_NEW']);

  // Header sanitizer strips opaque sb_ keys from Authorization while preserving apikey and real JWT Bearer tokens
  const strippedSecret = stripNewApiKeyBearerHeader({
    headers: { apikey: FAKE_SB_SECRET, Authorization: `Bearer ${FAKE_SB_SECRET}` },
  });
  assert.equal(new Headers(strippedSecret.headers).get('apikey'), FAKE_SB_SECRET);
  assert.equal(new Headers(strippedSecret.headers).get('authorization'), null);

  const strippedPub = stripNewApiKeyBearerHeader({
    headers: { apikey: FAKE_SB_PUBLISHABLE, Authorization: `Bearer ${FAKE_SB_PUBLISHABLE}` },
  });
  assert.equal(new Headers(strippedPub.headers).get('apikey'), FAKE_SB_PUBLISHABLE);
  assert.equal(new Headers(strippedPub.headers).get('authorization'), null);

  const keptUserJwt = stripNewApiKeyBearerHeader({
    headers: { apikey: FAKE_SB_PUBLISHABLE, Authorization: `Bearer ${FAKE_LEGACY_ANON_JWT}` },
  });
  assert.equal(new Headers(keptUserJwt.headers).get('authorization'), `Bearer ${FAKE_LEGACY_ANON_JWT}`);
});

test('localSnapshot isDevPermissionFallbackError disables fallback for valid sb_secret_ and legacy service_role JWT', () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevVercel = process.env.VERCEL;
  const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const rlsErr = { code: '42501', message: 'permission denied for table "ShopSettings"' };

  try {
    process.env.NODE_ENV = 'development';
    delete process.env.VERCEL;

    process.env.SUPABASE_SERVICE_ROLE_KEY = FAKE_SB_SECRET;
    assert.equal(isDevPermissionFallbackError(rlsErr), false, 'sb_secret_ (<50 chars) must disable dev RLS fallback');

    process.env.SUPABASE_SERVICE_ROLE_KEY = FAKE_LEGACY_SERVICE_JWT;
    assert.equal(isDevPermissionFallbackError(rlsErr), false, 'legacy service_role JWT must disable dev RLS fallback');

    process.env.SUPABASE_SERVICE_ROLE_KEY = FAKE_SB_PUBLISHABLE;
    assert.equal(isDevPermissionFallbackError(rlsErr), true, 'publishable key must not count as server key');

    process.env.SUPABASE_SERVICE_ROLE_KEY = FAKE_LEGACY_ANON_JWT;
    assert.equal(isDevPermissionFallbackError(rlsErr), true, 'legacy anon JWT must not count as server key');

    process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_placeholder_0123456789abcdef';
    assert.equal(isDevPermissionFallbackError(rlsErr), true, 'placeholder sb_secret_ must not count as server key');

    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    assert.equal(isDevPermissionFallbackError(rlsErr), true);
  } finally {
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevService === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
  }
});

test('Frontend resolvePublicSupabaseConfig accepts sb_publishable_ and rejects sb_secret_ and privileged JWTs', () => {
  const url = 'https://fake-public-project.supabase.co';

  const pubRes = resolvePublicSupabaseConfig({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: FAKE_SB_PUBLISHABLE });
  assert.equal(pubRes.supabaseAnonKey, FAKE_SB_PUBLISHABLE);

  const legacyRes = resolvePublicSupabaseConfig({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: FAKE_LEGACY_ANON_JWT });
  assert.equal(legacyRes.supabaseAnonKey, FAKE_LEGACY_ANON_JWT);

  assert.throws(
    () => resolvePublicSupabaseConfig({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: FAKE_SB_SECRET }),
    /privileged server keys must never be exposed in VITE_SUPABASE_ANON_KEY/i
  );
  assert.throws(
    () => resolvePublicSupabaseConfig({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: FAKE_LEGACY_SERVICE_JWT }),
    /privileged server keys must never be exposed in VITE_SUPABASE_ANON_KEY/i
  );
  assert.throws(
    () => resolvePublicSupabaseConfig({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: 'sb_publishable_short' }),
    /Missing public Supabase configuration/
  );
  assert.throws(
    () => resolvePublicSupabaseConfig({ VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: 'sb_publishable_placeholder_0123456789' }),
    /Missing public Supabase configuration/
  );
});

test('Backend config/supabase.ts accepts new and legacy keys in production, rejects swapped/placeholder/VITE_ secrets', () => {
  const runCheck = (extraEnv: Record<string, string>) =>
    spawnSync(
      'npx',
      [
        'tsx',
        '-e',
        `import('./api/_server/config/supabase.ts')
          .then((m) => console.log(JSON.stringify({ ok: true, hasServiceRoleKey: m.config.hasServiceRoleKey })))
          .catch((e) => { console.error(e.message); process.exit(42); });`,
      ],
      {
        cwd: projectRoot,
        encoding: 'utf-8',
        env: { ...process.env, ...PROD_BASE_ENV, ...extraEnv },
      }
    );

  // Valid new keys
  const newKeysOk = runCheck({
    SUPABASE_SERVICE_ROLE_KEY: FAKE_SB_SECRET,
    SUPABASE_ANON_KEY: FAKE_SB_PUBLISHABLE,
  });
  assert.equal(newKeysOk.status, 0, newKeysOk.stderr);
  assert.deepEqual(JSON.parse(newKeysOk.stdout.trim().split('\n').pop() || '{}'), { ok: true, hasServiceRoleKey: true });

  // Valid legacy keys
  const legacyOk = runCheck({
    SUPABASE_SERVICE_ROLE_KEY: FAKE_LEGACY_SERVICE_JWT,
    SUPABASE_ANON_KEY: FAKE_LEGACY_ANON_JWT,
  });
  assert.equal(legacyOk.status, 0, legacyOk.stderr);
  assert.deepEqual(JSON.parse(legacyOk.stdout.trim().split('\n').pop() || '{}'), { ok: true, hasServiceRoleKey: true });

  // Reject publishable key as server key
  const pubAsServer = runCheck({
    SUPABASE_SERVICE_ROLE_KEY: FAKE_SB_PUBLISHABLE,
    SUPABASE_ANON_KEY: FAKE_SB_PUBLISHABLE,
  });
  assert.notEqual(pubAsServer.status, 0);
  assert.match(`${pubAsServer.stderr}\n${pubAsServer.stdout}`, /SUPABASE_SERVICE_ROLE_KEY/);

  // Reject placeholder sb_secret_ key
  const placeholderSecret = runCheck({
    SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_placeholder_0123456789abcdef',
    SUPABASE_ANON_KEY: FAKE_SB_PUBLISHABLE,
  });
  assert.notEqual(placeholderSecret.status, 0);
  assert.match(`${placeholderSecret.stderr}\n${placeholderSecret.stdout}`, /SUPABASE_SERVICE_ROLE_KEY/);

  // Reject secret key in SUPABASE_ANON_KEY
  const secretAsAnon = runCheck({
    SUPABASE_SERVICE_ROLE_KEY: FAKE_SB_SECRET,
    SUPABASE_ANON_KEY: FAKE_SB_SECRET,
  });
  assert.notEqual(secretAsAnon.status, 0);
  assert.match(`${secretAsAnon.stderr}\n${secretAsAnon.stdout}`, /SUPABASE_ANON_KEY/);

  // Reject secret key in ANY VITE_* variable without leaking value
  const leakInVite = runCheck({
    SUPABASE_SERVICE_ROLE_KEY: FAKE_SB_SECRET,
    SUPABASE_ANON_KEY: FAKE_SB_PUBLISHABLE,
    VITE_ACCIDENTAL_KEY: FAKE_SB_SECRET,
  });
  assert.notEqual(leakInVite.status, 0);
  const leakOut = `${leakInVite.stderr}\n${leakInVite.stdout}`;
  assert.match(leakOut, /VITE_ACCIDENTAL_KEY/);
  assert.equal(leakOut.includes(FAKE_SB_SECRET), false, 'Error output must never print the secret key value');
});

test('/api/track accepts sb_secret_ via apikey header only (no Bearer) and rejects invalid/placeholder/publishable server keys', () => {
  const runTrack = (extraEnv: Record<string, string>) =>
    spawnSync(
      'npx',
      [
        'tsx',
        '-e',
        `const seen: Array<{ apikey: string | null; auth: string | null }> = [];
         globalThis.fetch = (async (_url: any, init: any) => {
           const h = new Headers(init?.headers || {});
           seen.push({ apikey: h.get('apikey'), auth: h.get('authorization') });
           return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
         }) as any;
         import('./api/track.ts').then(async ({ default: handler }) => {
           let code = 0; let body: any = null;
           const res: any = { status(c: number){ code = c; return this; }, setHeader(){ return this; }, json(b: any){ body = b; }, end(){} };
           await handler({ method: 'GET', query: { repairNumber: 'MTS-999', phone: '9800000000' } }, res);
           console.log(JSON.stringify({ code, bodyCode: body?.code, seen }));
         });`,
      ],
      {
        cwd: projectRoot,
        encoding: 'utf-8',
        env: { ...process.env, NODE_ENV: 'production', VERCEL: '1', SUPABASE_URL: 'https://fake-prod-project.supabase.co', ...extraEnv },
      }
    );

  // Valid sb_secret_ key initializes cleanly and SDK sends apikey only (NOT Authorization: Bearer sb_secret_...)
  const okTrack = runTrack({
    SUPABASE_SERVICE_ROLE_KEY: FAKE_SB_SECRET,
    SUPABASE_ANON_KEY: FAKE_SB_PUBLISHABLE,
  });
  assert.equal(okTrack.status, 0, okTrack.stderr);
  const okParsed = JSON.parse(okTrack.stdout.trim().split('\n').pop() || '{}');
  assert.equal(okParsed.code, 404);
  assert.equal(okParsed.bodyCode, 'REPAIR_NOT_FOUND');
  assert.ok(okParsed.seen.length >= 2, `Expected at least 2 Supabase requests, got ${okParsed.seen.length}`);
  for (const call of okParsed.seen) {
    assert.equal(call.apikey, FAKE_SB_SECRET);
    assert.equal(call.auth, null, 'sb_secret_ must NEVER be sent as Authorization: Bearer');
  }

  // Legacy service_role JWT also works
  const legacyTrack = runTrack({
    SUPABASE_SERVICE_ROLE_KEY: FAKE_LEGACY_SERVICE_JWT,
    SUPABASE_ANON_KEY: FAKE_LEGACY_ANON_JWT,
  });
  assert.equal(legacyTrack.status, 0, legacyTrack.stderr);
  const legacyParsed = JSON.parse(legacyTrack.stdout.trim().split('\n').pop() || '{}');
  assert.equal(legacyParsed.code, 404);
  assert.equal(legacyParsed.seen[0].apikey, FAKE_LEGACY_SERVICE_JWT);

  // Invalid server keys fail closed with 503
  for (const badKey of [FAKE_SB_PUBLISHABLE, FAKE_LEGACY_ANON_JWT, 'sb_secret_placeholder_0123456789abcdef', 'sb_secret_short']) {
    const badRes = runTrack({ SUPABASE_SERVICE_ROLE_KEY: badKey, SUPABASE_ANON_KEY: FAKE_SB_PUBLISHABLE });
    assert.equal(badRes.status, 0, badRes.stderr);
    const badParsed = JSON.parse(badRes.stdout.trim().split('\n').pop() || '{}');
    assert.equal(badParsed.code, 503, `Bad server key must fail closed with 503`);
    assert.equal(badParsed.bodyCode, 'SERVICE_UNAVAILABLE');
  }
});

test('Vite build rejects a privileged sb_secret_ key in any VITE_* environment variable', () => {
  const buildCheck = spawnSync('npx', ['vite', 'build'], {
    cwd: projectRoot,
    encoding: 'utf-8',
    env: {
      ...process.env,
      VITE_ACCIDENTAL_SERVER_KEY: FAKE_SB_SECRET,
    },
  });
  assert.notEqual(buildCheck.status, 0, 'vite build must abort if any VITE_* var contains sb_secret_');
  const out = `${buildCheck.stderr}\n${buildCheck.stdout}`;
  assert.match(out, /VITE_ACCIDENTAL_SERVER_KEY/);
  assert.equal(out.includes(FAKE_SB_SECRET), false, 'Vite build error must never print the secret key value');
});
