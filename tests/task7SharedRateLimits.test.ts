import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createApp } from '../api/_server/app';
import { supabaseAdmin } from '../api/_server/config/supabase';
import {
  extractTrustedClientIp,
  resetRateLimitBuckets,
} from '../api/_server/utils/securityHelpers';
import {
  clearTrackingRateLimitsForTests,
  executePublicRepairTracking,
} from '../api/_server/services/publicTrackingService';
import trackServerlessHandler from '../api/track';

const projectRoot = process.cwd();

/**
 * Simulates PostgreSQL consume_shared_rate_limit with per-(bucket, key) async serialization
 * matching pg_advisory_xact_lock + FOR UPDATE so parallel bursts across multiple app instances
 * are strictly serialized.
 */
function createSharedPostgresRateLimitMock() {
  interface PgRow {
    hits: number[];
    lastMeta: string | null;
    lastMetaAtMs: number | null;
    expiresAtMs: number;
  }

  const rows = new Map<string, PgRow>();
  const keyLocks = new Map<string, Promise<void>>();
  let failWithError: any = null;
  let nowOverrideMs: number | null = null;

  const withKeyLock = async <T>(lockKey: string, fn: () => Promise<T>): Promise<T> => {
    const prev = keyLocks.get(lockKey) || Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prev.then(() => gate);
    keyLocks.set(lockKey, tail);
    await prev;
    try {
      return await fn();
    } finally {
      release();
      if (keyLocks.get(lockKey) === tail) {
        keyLocks.delete(lockKey);
      }
    }
  };

  const rpc = async (fnName: string, args: Record<string, any> = {}) => {
    if (fnName !== 'consume_shared_rate_limit') {
      return { data: null, error: { code: 'PGRST202', message: `Unknown mock RPC: ${fnName}` } };
    }
    if (failWithError) {
      return { data: null, error: failWithError };
    }

    const bucket = String(args.p_bucket || 'default').trim().slice(0, 120) || 'default';
    const key = String(args.p_key || 'anonymous').trim().slice(0, 256) || 'anonymous';
    const maxRequests = Math.max(1, Number(args.p_max_requests) || 1);
    const windowMs = Math.max(1000, Number(args.p_window_ms) || 60_000);
    const checkOnly = Boolean(args.p_check_only);
    const dupHash = args.p_dup_hash ? String(args.p_dup_hash).trim().slice(0, 128) : null;
    const dupWindowMs = Math.max(0, Number(args.p_dup_window_ms) || 0);
    const composite = `${bucket}::${key}`;

    return withKeyLock(composite, async () => {
      // Small yield to expose race bugs if callers aren't atomic
      await new Promise((r) => setTimeout(r, 2));

      const nowMs = nowOverrideMs ?? Date.now();
      for (const [k, r] of rows.entries()) {
        if (r.expiresAtMs <= nowMs) rows.delete(k);
      }

      const existing = rows.get(composite);
      const cutoff = nowMs - windowMs;
      const recent = existing ? existing.hits.filter((h) => h > cutoff) : [];

      if (
        dupHash &&
        dupWindowMs > 0 &&
        existing?.lastMeta === dupHash &&
        existing.lastMetaAtMs !== null &&
        nowMs - existing.lastMetaAtMs < dupWindowMs
      ) {
        const retry = Math.max(1, Math.ceil((existing.lastMetaAtMs + dupWindowMs - nowMs) / 1000));
        return {
          data: [{ allowed: false, retry_after_seconds: retry, remaining: Math.max(0, maxRequests - recent.length), is_duplicate: true }],
          error: null,
        };
      }

      if (recent.length >= maxRequests) {
        const oldest = recent[0] || nowMs;
        const retry = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
        if (existing) {
          existing.hits = recent;
        }
        return {
          data: [{ allowed: false, retry_after_seconds: retry, remaining: 0, is_duplicate: false }],
          error: null,
        };
      }

      if (checkOnly) {
        return {
          data: [{ allowed: true, retry_after_seconds: 0, remaining: Math.max(0, maxRequests - recent.length), is_duplicate: false }],
          error: null,
        };
      }

      recent.push(nowMs);
      rows.set(composite, {
        hits: recent,
        lastMeta: dupHash ?? existing?.lastMeta ?? null,
        lastMetaAtMs: dupHash ? nowMs : existing?.lastMetaAtMs ?? null,
        expiresAtMs: Math.max(existing?.expiresAtMs || 0, nowMs + Math.max(windowMs, dupWindowMs) + 60_000),
      });

      return {
        data: [{ allowed: true, retry_after_seconds: 0, remaining: Math.max(0, maxRequests - recent.length), is_duplicate: false }],
        error: null,
      };
    });
  };

  return {
    rpc,
    rows,
    setError: (err: any) => {
      failWithError = err;
    },
    setNow: (ms: number | null) => {
      nowOverrideMs = ms;
    },
    clear: () => rows.clear(),
  };
}

function createMinimalSupabaseFromMock() {
  return (_table: string) => {
    const chain: any = {
      select: () => chain,
      insert: async () => ({ data: [], error: null }),
      update: () => chain,
      delete: () => chain,
      eq: () => chain,
      neq: () => chain,
      ilike: () => chain,
      is: () => chain,
      gte: () => chain,
      gt: () => chain,
      in: () => chain,
      or: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: async () => ({ data: null, error: null }),
      single: async () => ({ data: null, error: { code: 'PGRST116' } }),
      then: (resolve: any, reject: any) => Promise.resolve({ data: [], error: null }).then(resolve, reject),
    };
    return chain;
  };
}

test('Task 7 SQL migration & rollback enforce service_role-only RLS, advisory locks, and expired row cleanup', () => {
  const sql = fs.readFileSync(
    path.join(projectRoot, 'supabase/migrations/20261224_task7_shared_rate_limits.sql'),
    'utf-8'
  );
  const rollback = fs.readFileSync(
    path.join(projectRoot, 'supabase/migrations/ROLLBACK_20261224_task7_shared_rate_limits.sql'),
    'utf-8'
  );

  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public."SharedRateLimit"'));
  assert.ok(sql.includes('CREATE INDEX IF NOT EXISTS "SharedRateLimit_expiresAt_idx"'));
  assert.ok(sql.includes('ALTER TABLE public."SharedRateLimit" ENABLE ROW LEVEL SECURITY;'));
  assert.ok(sql.includes('REVOKE ALL ON TABLE public."SharedRateLimit" FROM PUBLIC, anon, authenticated;'));
  assert.ok(sql.includes('GRANT ALL ON TABLE public."SharedRateLimit" TO service_role;'));

  const secDefCount = (sql.match(/SECURITY DEFINER/g) || []).length;
  const searchPathCount = (sql.match(/SET search_path = public, pg_temp/g) || []).length;
  assert.equal(secDefCount, 2, 'Expected 2 SECURITY DEFINER functions');
  assert.equal(searchPathCount, 2, 'Every SECURITY DEFINER function must set search_path = public, pg_temp');
  assert.ok(sql.includes("pg_advisory_xact_lock(hashtextextended('shared_rate_limit:'"));

  for (const sig of [
    'public.consume_shared_rate_limit(TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, TEXT, INTEGER)',
    'public.cleanup_expired_shared_rate_limits(INTEGER)',
  ]) {
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC, anon, authenticated;`));
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION ${sig} TO service_role;`));
    assert.ok(rollback.includes(`DROP FUNCTION IF EXISTS ${sig};`));
  }
  assert.ok(rollback.includes('DROP TABLE IF EXISTS public."SharedRateLimit";'));
});

test('Task 7 source audit: rate limiters migrated away from local Maps & api/track.ts has zero relative imports', () => {
  const publicSrc = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/public.ts'), 'utf-8');
  const shopSrc = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/shop.ts'), 'utf-8');
  const authSrc = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const trackSrc = fs.readFileSync(path.join(projectRoot, 'api/track.ts'), 'utf-8');

  assert.ok(!publicSrc.includes('inquiryRateMap'), 'public.ts must not keep in-memory inquiryRateMap');
  assert.ok(!publicSrc.includes('vitalsRateMap'), 'public.ts must not keep in-memory vitalsRateMap');
  assert.ok(!shopSrc.includes('enquiryTrackBuckets'), 'shop.ts must not keep in-memory enquiryTrackBuckets');
  assert.ok(publicSrc.includes('extractTrustedClientIp'));
  assert.ok(shopSrc.includes('extractTrustedClientIp'));
  assert.ok(authSrc.includes('extractTrustedClientIp'));
  assert.ok(trackSrc.includes("rpc('consume_shared_rate_limit'"));
  assert.doesNotMatch(trackSrc, /from\s+['"]\.\.?\//, 'api/track.ts must have zero relative imports');
});

test('Task 7 client IP extraction ignores spoofed X-Forwarded-For / X-Real-IP headers outside Vercel and validates Vercel headers', async () => {
  const prevVercel = process.env.VERCEL;
  const prevTrustProxy = process.env.TRUST_PROXY;

  try {
    delete process.env.VERCEL;
    delete process.env.TRUST_PROXY;

    // Even when Express trust-proxy populates req.ip from x-forwarded-for, extractTrustedClientIp uses socket IP
    assert.equal(
      extractTrustedClientIp({
        headers: {
          'x-forwarded-for': '198.51.100.77, 10.0.0.1',
          'x-real-ip': '198.51.100.88',
          'x-vercel-forwarded-for': '198.51.100.99',
        },
        ip: '198.51.100.77',
        socket: { remoteAddress: '::ffff:127.0.0.1' },
      }),
      '127.0.0.1'
    );

    // Invalid / injected garbage headers fail safely to 'unknown' when no socket IP exists
    assert.equal(
      extractTrustedClientIp({
        headers: {
          'x-vercel-forwarded-for': 'not-an-ip;drop table',
          'x-forwarded-for': '9.9.9.9',
        },
      }),
      'unknown'
    );

    // On Vercel (VERCEL=1), only validated x-vercel-forwarded-for or x-real-ip are trusted
    process.env.VERCEL = '1';
    assert.equal(
      extractTrustedClientIp({
        headers: {
          'x-vercel-forwarded-for': '203.0.113.44, 10.0.0.1',
          'x-forwarded-for': '1.1.1.1',
        },
        socket: { remoteAddress: '10.0.0.2' },
      }),
      '203.0.113.44'
    );

    // api/track.ts standalone handler also ignores x-forwarded-for spoofing outside Vercel
    delete process.env.VERCEL;
    const pgMock = createSharedPostgresRateLimitMock();
    const calls: any[] = [];
    const resMock = () => {
      const headers: Record<string, string> = {};
      return {
        statusCode: 200,
        headers,
        body: null as any,
        setHeader(k: string, v: string) {
          headers[k] = v;
          return this;
        },
        status(code: number) {
          this.statusCode = code;
          return this;
        },
        json(payload: any) {
          this.body = payload;
          calls.push({ statusCode: this.statusCode, headers: { ...headers }, body: payload });
        },
        end() {},
      };
    };

    const prevRpc = (supabaseAdmin as any).rpc;
    const prevFrom = supabaseAdmin.from;
    try {
      // Directly invoke executePublicRepairTracking with conflicting x-forwarded-for headers -> same real socket IP
      clearTrackingRateLimitsForTests();
      const trackingMockSupa = {
        rpc: pgMock.rpc,
        from: createMinimalSupabaseFromMock(),
      } as any;
      for (let i = 0; i < 25; i++) {
        const out = await executePublicRepairTracking({
          method: 'GET',
          query: { repairNumber: `MTS-2026-100${i}`, phone: '9841234567' },
          headers: { 'x-forwarded-for': `198.51.100.${i + 1}`, 'x-real-ip': `203.0.113.${i + 1}` },
          clientIp: '192.0.2.50',
          supabase: trackingMockSupa,
        });
        assert.equal(out.statusCode, 404);
      }
      const blocked = await executePublicRepairTracking({
        method: 'GET',
        query: { repairNumber: 'MTS-2026-9999', phone: '9841234567' },
        headers: { 'x-forwarded-for': '198.51.100.250' },
        clientIp: '192.0.2.50',
        supabase: trackingMockSupa,
      });
      assert.equal(blocked.statusCode, 429);
      assert.ok(Number(blocked.headers?.['Retry-After']) >= 1);

      // Verify api/track.ts serverless handler ignores spoofed X-Forwarded-For when VERCEL is unset
      // Intercept Supabase HTTP requests via globalThis.fetch so offline DNS retries do not stall the 60s window
      const origFetch = globalThis.fetch;
      let trackSupabaseMode: 'pg' | 'rpc_down' = 'pg';
      try {
        globalThis.fetch = (async (input: any, init?: any) => {
          const url = String(typeof input === 'string' ? input : input?.url || '');
          if (url.includes('.supabase.co/')) {
            if (url.includes('/rest/v1/rpc/consume_shared_rate_limit')) {
              if (trackSupabaseMode === 'rpc_down') {
                return new Response(JSON.stringify({ code: '08006', message: 'connection failure' }), {
                  status: 500,
                  headers: { 'Content-Type': 'application/json' },
                });
              }
              const args = init?.body ? JSON.parse(String(init.body)) : {};
              const rpcRes = await pgMock.rpc('consume_shared_rate_limit', args);
              return new Response(JSON.stringify(rpcRes.data), {
                status: 200,
                headers: { 'Content-Type': 'application/json' },
              });
            }
            return new Response(JSON.stringify([]), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          return origFetch(input, init);
        }) as typeof fetch;

        pgMock.clear();
        for (let i = 0; i < 25; i++) {
          await trackServerlessHandler(
            {
              method: 'GET',
              query: { repairNumber: `MTS-2026-7${i.toString().padStart(3, '0')}`, phone: '9841234567' },
              headers: { 'x-forwarded-for': `198.51.101.${i + 1}`, 'x-real-ip': `203.0.113.${i + 1}` },
              socket: { remoteAddress: '192.0.2.77' },
            } as any,
            resMock() as any
          );
        }
        await trackServerlessHandler(
          {
            method: 'GET',
            query: { repairNumber: 'MTS-2026-7999', phone: '9841234567' },
            headers: { 'x-forwarded-for': '198.51.101.254' },
            socket: { remoteAddress: '192.0.2.77' },
          } as any,
          resMock() as any
        );
        const lastTrackCall = calls[calls.length - 1];
        assert.equal(lastTrackCall.statusCode, 429, 'Spoofed x-forwarded-for must not bypass api/track.ts shared rate limit');
        assert.ok(Number(lastTrackCall.headers['Retry-After']) >= 1);

        // Also verify api/track.ts falls back cleanly to bounded per-instance caps if PG RPC returns 500
        trackSupabaseMode = 'rpc_down';
        calls.length = 0;
        for (let i = 0; i < 25; i++) {
          await trackServerlessHandler(
            {
              method: 'GET',
              query: { repairNumber: `MTS-2026-8${i.toString().padStart(3, '0')}`, phone: '9841234567' },
              headers: {},
              socket: { remoteAddress: '192.0.2.88' },
            } as any,
            resMock() as any
          );
        }
        assert.ok(calls.every((c) => c.statusCode === 404), 'Public track stays operational during PG store outage');
        await trackServerlessHandler(
          {
            method: 'GET',
            query: { repairNumber: 'MTS-2026-8999', phone: '9841234567' },
            headers: {},
            socket: { remoteAddress: '192.0.2.88' },
          } as any,
          resMock() as any
        );
        const fallbackOver = calls[calls.length - 1];
        assert.equal(fallbackOver.statusCode, 429, 'Degraded fallback still bounds burst traffic on api/track.ts');
      } finally {
        globalThis.fetch = origFetch;
      }
    } finally {
      (supabaseAdmin as any).rpc = prevRpc;
      (supabaseAdmin as any).from = prevFrom;
    }
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevTrustProxy === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = prevTrustProxy;
  }
});

test('Task 7 shared PG store enforces exact parallel limits across multiple instances (auth, contact, vitals, enquiries, tracking)', async () => {
  const pgMock = createSharedPostgresRateLimitMock();
  const origRpc = (supabaseAdmin as any).rpc;
  const origFrom = supabaseAdmin.from;
  const prevVercel = process.env.VERCEL;
  const prevTrustProxy = process.env.TRUST_PROXY;

  (supabaseAdmin as any).rpc = pgMock.rpc;
  (supabaseAdmin as any).from = createMinimalSupabaseFromMock();

  const appA = createApp();
  const appB = createApp();
  const serverA = http.createServer(appA);
  const serverB = http.createServer(appB);
  await Promise.all([
    new Promise<void>((r) => serverA.listen(0, '127.0.0.1', r)),
    new Promise<void>((r) => serverB.listen(0, '127.0.0.1', r)),
  ]);
  const urlA = `http://127.0.0.1:${(serverA.address() as any).port}`;
  const urlB = `http://127.0.0.1:${(serverB.address() as any).port}`;

  try {
    delete process.env.VERCEL;
    delete process.env.TRUST_PROXY;
    resetRateLimitBuckets();
    pgMock.clear();

    // 1. Parallel burst across Instance A & Instance B for POST /api/auth/login (30 / 15m IP cap)
    // Also send rotating spoofed X-Forwarded-For headers — must still share single 127.0.0.1 bucket!
    const loginBurst = await Promise.all(
      Array.from({ length: 40 }, (_, i) => {
        const baseUrl = i % 2 === 0 ? urlA : urlB;
        return fetch(`${baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: baseUrl,
            'X-Requested-With': 'XMLHttpRequest',
            'X-Forwarded-For': `198.51.100.${i + 1}`,
          },
          body: JSON.stringify({}),
        });
      })
    );
    const login400 = loginBurst.filter((r) => r.status === 400);
    const login429 = loginBurst.filter((r) => r.status === 429);
    assert.equal(login400.length, 30, 'Exactly 30 requests across Instance A + B allowed before IP cap');
    assert.equal(login429.length, 10, 'Remaining 10 parallel requests blocked with 429');
    for (const r of login429) {
      assert.ok(Number(r.headers.get('retry-after')) >= 1, '429 login response must include Retry-After');
    }

    // 2. Parallel burst on OTP verification route (POST /api/auth/verify-otp, 20 / 15m IP cap)
    pgMock.clear();
    const otpBurst = await Promise.all(
      Array.from({ length: 26 }, (_, i) => {
        const baseUrl = i % 2 === 0 ? urlA : urlB;
        return fetch(`${baseUrl}/api/auth/verify-otp`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: baseUrl,
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({}),
        });
      })
    );
    assert.equal(otpBurst.filter((r) => r.status === 400).length, 20);
    const otp429 = otpBurst.filter((r) => r.status === 429);
    assert.equal(otp429.length, 6);
    assert.ok(Number(otp429[0].headers.get('retry-after')) >= 1);

    // 3. Shared /api/auth/resend-verification (10 / 15m + Retry-After header)
    pgMock.clear();
    const resendBurst = await Promise.all(
      Array.from({ length: 14 }, (_, i) => {
        const baseUrl = i % 2 === 0 ? urlA : urlB;
        return fetch(`${baseUrl}/api/auth/resend-verification`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({}),
        });
      })
    );
    assert.equal(resendBurst.filter((r) => r.status === 200).length, 10);
    const resend429 = resendBurst.filter((r) => r.status === 429);
    assert.equal(resend429.length, 4);
    assert.ok(Number(resend429[0].headers.get('retry-after')) >= 1);

    // 4. Shared /api/public/vitals (60 / 60s across parallel bursts on Instance A + B)
    pgMock.clear();
    const vitalsBurst = await Promise.all(
      Array.from({ length: 70 }, (_, i) => {
        const baseUrl = i % 2 === 0 ? urlA : urlB;
        return fetch(`${baseUrl}/api/public/vitals`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({ name: 'LCP', value: 1200 }),
        });
      })
    );
    assert.equal(vitalsBurst.filter((r) => r.status === 202).length, 60);
    const vitals429 = vitalsBurst.filter((r) => r.status === 429);
    assert.equal(vitals429.length, 10);
    assert.ok(Number(vitals429[0].headers.get('retry-after')) >= 1);

    // 5. Shared /api/public/shop/enquiries/track (40 / 10m across parallel bursts on Instance A + B)
    pgMock.clear();
    const enquiryBurst = await Promise.all(
      Array.from({ length: 48 }, (_, i) => {
        const baseUrl = i % 2 === 0 ? urlA : urlB;
        return fetch(`${baseUrl}/api/public/shop/enquiries/track`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({
            productId: 'prod-1',
            productTitle: 'Battery Pack',
            source: 'PRODUCT_PAGE',
          }),
        });
      })
    );
    assert.equal(enquiryBurst.filter((r) => r.status === 201).length, 40);
    const enq429 = enquiryBurst.filter((r) => r.status === 429);
    assert.equal(enq429.length, 8);
    assert.ok(Number(enq429[0].headers.get('retry-after')) >= 1);

    // 6. Shared /api/public/contact: 60s duplicate suppression + 5 / 10m cap across instances
    pgMock.clear();
    const prevResendKey = process.env.RESEND_API_KEY;
    const origFetchInBurst = globalThis.fetch;
    process.env.RESEND_API_KEY = 're_test_offline_stub';
    globalThis.fetch = (async (input: any, init?: any) => {
      const url = String(typeof input === 'string' ? input : input?.url || '');
      if (url.includes('api.resend.com')) {
        return new Response(JSON.stringify({ id: 'email_stub_1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return origFetchInBurst(input, init);
    }) as typeof fetch;

    try {
      const sendContact = (baseUrl: string, msg: string) =>
        fetch(`${baseUrl}/api/public/contact`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Requested-With': 'XMLHttpRequest' },
          body: JSON.stringify({
            name: 'Test Customer',
            phone: '9841234567',
            subject: 'Screen Repair',
            message: msg,
          }),
        });

      const firstContact = await sendContact(urlA, 'Initial inquiry message about screen.');
      assert.equal(firstContact.status, 200);
      const dupContact = await sendContact(urlB, 'Initial inquiry message about screen.');
      assert.equal(dupContact.status, 200);
      const dupJson = (await dupContact.json()) as any;
      assert.match(dupJson.message, /already been received/i);

      for (let i = 2; i <= 5; i++) {
        const r = await sendContact(i % 2 === 0 ? urlA : urlB, `Unique inquiry message number ${i} here.`);
        assert.equal(r.status, 200);
      }
      const overContact = await sendContact(urlB, 'Sixth distinct inquiry message should throttle.');
      assert.equal(overContact.status, 429);
      assert.ok(Number(overContact.headers.get('retry-after')) >= 1);
    } finally {
      globalThis.fetch = origFetchInBurst;
      if (prevResendKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevResendKey;
    }

    // 7. Shared /api/public/track: parallel 30 requests -> 25 allowed (404), 5 rate-limited (429)
    //    AND pair-failure block (10 failures on same repairNumber from IP -> 11th blocked with 429)
    pgMock.clear();
    const trackBurst = await Promise.all(
      Array.from({ length: 30 }, (_, i) => {
        const baseUrl = i % 2 === 0 ? urlA : urlB;
        return fetch(`${baseUrl}/api/public/track?repairNumber=MTS-2026-99${i}&phone=9841234567`);
      })
    );
    assert.equal(trackBurst.filter((r) => r.status === 404).length, 25);
    const track429 = trackBurst.filter((r) => r.status === 429);
    assert.equal(track429.length, 5);
    assert.ok(Number(track429[0].headers.get('retry-after')) >= 1);

    // Pair-failure cap with VERCEL=1 using distinct IPs on fresh bucket to prove pair cap independent of IP 25/min cap
    pgMock.clear();
    process.env.VERCEL = '1';
    for (let i = 0; i < 10; i++) {
      const r = await fetch(`${i % 2 === 0 ? urlA : urlB}/api/public/track?repairNumber=MTS-2026-PAIR&phone=9841234567`, {
        headers: { 'x-vercel-forwarded-for': '203.0.113.88' },
      });
      assert.equal(r.status, 404);
    }
    const pairBlocked = await fetch(`${urlB}/api/public/track?repairNumber=MTS-2026-PAIR&phone=9841234567`, {
      headers: { 'x-vercel-forwarded-for': '203.0.113.88' },
    });
    assert.equal(pairBlocked.status, 429);
    assert.ok(Number(pairBlocked.headers.get('retry-after')) >= 1);
  } finally {
    (supabaseAdmin as any).rpc = origRpc;
    (supabaseAdmin as any).from = origFrom;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    if (prevTrustProxy === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = prevTrustProxy;
    resetRateLimitBuckets();
    await Promise.all([
      new Promise<void>((r) => {
        if (typeof serverA.closeAllConnections === 'function') serverA.closeAllConnections();
        serverA.close(() => r());
      }),
      new Promise<void>((r) => {
        if (typeof serverB.closeAllConnections === 'function') serverB.closeAllConnections();
        serverB.close(() => r());
      }),
    ]);
  }
});

test('Task 7 outage behavior: login & code checks fail closed (503, never unlimited); public routes stay operational with bounded fallback', async () => {
  const pgMock = createSharedPostgresRateLimitMock();
  pgMock.setError({ code: '08006', message: 'connection failure' });

  const origRpc = (supabaseAdmin as any).rpc;
  const origFrom = supabaseAdmin.from;
  const origConsoleError = console.error;
  const origConsoleWarn = console.warn;
  const prevVercel = process.env.VERCEL;

  (supabaseAdmin as any).rpc = pgMock.rpc;
  (supabaseAdmin as any).from = createMinimalSupabaseFromMock();
  console.error = () => {};
  console.warn = () => {};

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  try {
    resetRateLimitBuckets();

    // 1. Auth / code-check endpoints MUST fail closed 503 with Retry-After (never become unlimited!)
    const strictEndpoints: Array<{ path: string; body: Record<string, any> }> = [
      { path: '/api/auth/login', body: { email: 'a@b.com', password: 'x', deviceIdentifier: 'd1' } },
      { path: '/api/auth/2fa/verify', body: { mfaTicket: '11111111-1111-4111-8111-111111111111', code: '123456' } },
      { path: '/api/auth/2fa/resend', body: { mfaTicket: '11111111-1111-4111-8111-111111111111' } },
      { path: '/api/auth/device-approval/verify', body: { deviceApprovalTicket: '11111111-1111-4111-8111-111111111111', code: '123456' } },
      { path: '/api/auth/device-approval/resend', body: { deviceApprovalTicket: '11111111-1111-4111-8111-111111111111' } },
      { path: '/api/auth/forgot-password', body: { email: 'staff@mtslab.test' } },
      { path: '/api/auth/verify-otp', body: { code: '123456', email: 'staff@mtslab.test' } },
      { path: '/api/auth/reset-password', body: { resetToken: 'tok', newPassword: 'Password#123' } },
      { path: '/api/auth/verify-email-status', body: { email: 'staff@mtslab.test' } },
      { path: '/api/auth/resend-verification', body: {} },
    ];

    for (const ep of strictEndpoints) {
      const res = await fetch(`${baseUrl}${ep.path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify(ep.body),
      });
      assert.equal(res.status, 503, `${ep.path} must fail closed 503 when shared rate limit store is down`);
      assert.ok(Number(res.headers.get('retry-after')) >= 1, `${ep.path} must include Retry-After on 503`);
    }

    // Even under missing-RPC (PGRST202) in Vercel/serverless, login & code checks fail closed 503
    process.env.VERCEL = '1';
    pgMock.setError({ code: 'PGRST202', message: 'function not found' });
    const vercelLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ email: 'a@b.com', password: 'x', deviceIdentifier: 'd1' }),
    });
    assert.equal(vercelLogin.status, 503);
    delete process.env.VERCEL;

    // 2. Public pages & public write/telemetry endpoints MUST NOT fail globally on rate-limit store outage;
    //    they continue operating with bounded per-instance caps!
    pgMock.setError({ code: '08006', message: 'connection failure' });
    const slidesRes = await fetch(`${baseUrl}/api/public/slides`);
    assert.equal(slidesRes.status, 200, 'Public slides page must remain operational');

    const themeRes = await fetch(`${baseUrl}/api/public/system-theme`);
    assert.equal(themeRes.status, 200, 'Public system theme must remain operational');

    // /api/public/vitals degrades cleanly to bounded in-memory (allows up to 60, blocks 61st with 429)
    for (let i = 0; i < 60; i++) {
      const r = await fetch(`${baseUrl}/api/public/vitals`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ name: 'CLS', value: 0.01 }),
      });
      assert.equal(r.status, 202);
    }
    const overVitals = await fetch(`${baseUrl}/api/public/vitals`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ name: 'CLS', value: 0.01 }),
    });
    assert.equal(overVitals.status, 429, 'Degraded fallback must still bound public burst traffic');

    // /api/public/shop/enquiries/track continues working cleanly up to 40, blocks 41st with 429
    for (let i = 0; i < 40; i++) {
      const r = await fetch(`${baseUrl}/api/public/shop/enquiries/track`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ productId: 'p1', productTitle: 'Cable', source: 'SHOP' }),
      });
      assert.equal(r.status, 201);
    }
    const overEnq = await fetch(`${baseUrl}/api/public/shop/enquiries/track`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ productId: 'p1', productTitle: 'Cable', source: 'SHOP' }),
    });
    assert.equal(overEnq.status, 429);
  } finally {
    console.error = origConsoleError;
    console.warn = origConsoleWarn;
    (supabaseAdmin as any).rpc = origRpc;
    (supabaseAdmin as any).from = origFrom;
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
    resetRateLimitBuckets();
    await new Promise<void>((r) => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      server.close(() => r());
    });
  }
});
