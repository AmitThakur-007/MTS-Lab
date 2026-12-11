import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import zlib from 'node:zlib';
import express from 'express';
import { createCompressionMiddleware } from '../api/_server/middleware/compression';
import {
  BoundedSwrCache,
  computeWeakEtag,
  sendJsonWithEtag,
  serverCache,
} from '../api/_server/services/serverCache';
import {
  ExternalTimeoutError,
  fetchWithResilience,
  retryIdempotent,
  withTimeout,
} from '../api/_server/services/resilientClient';
import {
  enqueueBackgroundJob,
  getBackgroundJobArtifactForActor,
  getBackgroundJobForActor,
  registerBackgroundJobHandler,
  resetBackgroundJobsForTesting,
  retryBackgroundJobForActor,
} from '../api/_server/services/backgroundJobs';
import {
  getPerformanceSummary,
  normalizeRouteTemplate,
  recordWebVital,
  telemetryMiddleware,
} from '../api/_server/services/telemetryService';
import { broadcastServerChange } from '../api/_server/services/realtimeSync';
import { executeOptimisticTransition } from '../src/hooks/useOptimisticAction';

async function withServer(
  app: express.Express,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    if (typeof (server as any).closeAllConnections === 'function') {
      (server as any).closeAllConnections();
    }
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function rawHttpGet(
  url: string,
  headers: Record<string, string> = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method: 'GET', headers: { Connection: 'close', ...headers } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
      res.on('end', () => {
        resolve({
          status: res.statusCode || 0,
          headers: res.headers,
          body: Buffer.concat(chunks),
        });
      });
    });
    req.on('error', reject);
    req.end();
  });
}

test('Compression middleware compresses >=1KB JSON with br/gzip, skips SSE/binaries/small payloads and Vercel double-compression', async () => {
  const largePayload = { items: Array.from({ length: 80 }, (_, i) => ({ id: i, text: 'MTS Lab Repair Service Entry' })) };

  // 1. Active under allowUnderVercelEnv
  const app = express();
  app.use(createCompressionMiddleware({ allowUnderVercelEnv: true }));
  app.get('/large', (_req, res) => res.json(largePayload));
  app.get('/small', (_req, res) => res.json({ ok: true }));
  app.get('/binary', (_req, res) => {
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.end(Buffer.alloc(2048, 0x50));
  });
  app.get('/api/events', (_req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.end('data: ping\n\n');
  });

  await withServer(app, async (baseUrl) => {
    const brRes = await rawHttpGet(`${baseUrl}/large`, { 'Accept-Encoding': 'br, gzip' });
    assert.equal(brRes.status, 200);
    assert.equal(brRes.headers['content-encoding'], 'br');
    const decodedBr = JSON.parse(zlib.brotliDecompressSync(brRes.body).toString('utf8'));
    assert.equal(decodedBr.items.length, 80);

    const gzipRes = await rawHttpGet(`${baseUrl}/large`, { 'Accept-Encoding': 'gzip' });
    assert.equal(gzipRes.headers['content-encoding'], 'gzip');
    const decodedGzip = JSON.parse(zlib.gunzipSync(gzipRes.body).toString('utf8'));
    assert.equal(decodedGzip.items.length, 80);

    const smallRes = await rawHttpGet(`${baseUrl}/small`, { 'Accept-Encoding': 'br, gzip' });
    assert.equal(smallRes.headers['content-encoding'], undefined);

    const binRes = await rawHttpGet(`${baseUrl}/binary`, { 'Accept-Encoding': 'br, gzip' });
    assert.equal(binRes.headers['content-encoding'], undefined);
    assert.equal(binRes.body.length, 2048);

    const sseRes = await rawHttpGet(`${baseUrl}/api/events`, { 'Accept-Encoding': 'br, gzip' });
    assert.equal(sseRes.headers['content-encoding'], undefined);
  });

  // 2. Automatically bypasses when process.env.VERCEL is set to avoid double compression
  const prevVercel = process.env.VERCEL;
  process.env.VERCEL = '1';
  try {
    const vercelApp = express();
    vercelApp.use(createCompressionMiddleware());
    vercelApp.get('/large', (_req, res) => res.json(largePayload));

    await withServer(vercelApp, async (baseUrl) => {
      const res = await rawHttpGet(`${baseUrl}/large`, { 'Accept-Encoding': 'br, gzip' });
      assert.equal(res.headers['content-encoding'], undefined);
    });
  } finally {
    if (prevVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = prevVercel;
  }
});

test('BoundedSwrCache deduplicates concurrent misses, serves 304 Not Modified on ETag match, and invalidates on broadcastServerChange', async () => {
  const cache = new BoundedSwrCache(50);
  let fetchCount = 0;

  // Concurrent requests share a single in-flight fetch
  const [a, b, c] = await Promise.all([
    cache.getOrSet('repair-prices:all', { namespace: 'repair-prices', ttlMs: 5000 }, async () => {
      fetchCount += 1;
      await new Promise((r) => setTimeout(r, 20));
      return [{ id: '1', price: 2500 }];
    }),
    cache.getOrSet('repair-prices:all', { namespace: 'repair-prices', ttlMs: 5000 }, async () => {
      fetchCount += 1;
      return [{ id: '1', price: 2500 }];
    }),
    cache.getOrSet('repair-prices:all', { namespace: 'repair-prices', ttlMs: 5000 }, async () => {
      fetchCount += 1;
      return [{ id: '1', price: 2500 }];
    }),
  ]);

  assert.equal(fetchCount, 1);
  assert.equal(a.status, 'MISS');
  assert.deepEqual(b.value, [{ id: '1', price: 2500 }]);
  assert.deepEqual(c.value, [{ id: '1', price: 2500 }]);

  // Hit returns cached value cleanly
  const hit = await cache.getOrSet('repair-prices:all', { namespace: 'repair-prices', ttlMs: 5000 }, async () => {
    fetchCount += 1;
    return [{ id: '2', price: 9999 }];
  });
  assert.equal(hit.status, 'HIT');
  assert.equal(fetchCount, 1);

  // Express ETag 304 check
  const app = express();
  app.get('/cached', (req, res) => {
    return sendJsonWithEtag(
      req,
      res,
      { price: 2500 },
      { cacheControl: 'public, max-age=15, s-maxage=60, stale-while-revalidate=300', cacheStatus: 'HIT' }
    );
  });

  await withServer(app, async (baseUrl) => {
    const first = await rawHttpGet(`${baseUrl}/cached`);
    assert.equal(first.status, 200);
    const etag = String(first.headers.etag || '');
    assert.ok(etag.startsWith('W/"'));
    assert.equal(first.headers['x-cache'], 'HIT');

    const second = await rawHttpGet(`${baseUrl}/cached`, { 'If-None-Match': etag });
    assert.equal(second.status, 304);
    assert.equal(second.body.length, 0);
  });

  // broadcastServerChange synchronously invalidates matching shared public cache namespace
  await serverCache.getOrSet('repair-prices:test-ns', { namespace: 'repair-prices', ttlMs: 60_000 }, async () => 'stale-val');
  await broadcastServerChange('RepairPrice', 'UPDATE', 'test-id');
  let recomputed = 0;
  const afterInvalidation = await serverCache.getOrSet(
    'repair-prices:test-ns',
    { namespace: 'repair-prices', ttlMs: 60_000 },
    async () => {
      recomputed += 1;
      return 'fresh-val';
    }
  );
  assert.equal(recomputed, 1);
  assert.equal(afterInvalidation.status, 'MISS');
  assert.equal(afterInvalidation.value, 'fresh-val');
  assert.equal(computeWeakEtag('abc'), computeWeakEtag('abc'));
});

test('Resilient external API helpers enforce timeouts, retry idempotent GETs, and NEVER retry non-idempotent POSTs', async () => {
  await assert.rejects(
    () => withTimeout(new Promise((resolve) => setTimeout(resolve, 250)), 25, 'SlowService'),
    ExternalTimeoutError
  );

  // Retry succeeds on transient error for idempotent helper
  let attemptsGet = 0;
  const okResult = await retryIdempotent(
    async () => {
      attemptsGet += 1;
      if (attemptsGet < 3) {
        const err: any = new Error('transient');
        err.status = 503;
        throw err;
      }
      return 'recovered';
    },
    { maxRetries: 2, baseDelayMs: 5, maxDelayMs: 20, label: 'IdempotentOp' }
  );
  assert.equal(okResult, 'recovered');
  assert.equal(attemptsGet, 3);

  // Mock external HTTP target to verify fetchWithResilience GET retry vs POST single-attempt
  let getHits = 0;
  let postHits = 0;
  const mockApi = express();
  mockApi.get('/flaky', (_req, res) => {
    getHits += 1;
    if (getHits < 2) return res.status(503).json({ error: 'temporary' });
    return res.json({ ok: true });
  });
  mockApi.post('/payment', (_req, res) => {
    postHits += 1;
    return res.status(503).json({ error: 'gateway busy' });
  });

  await withServer(mockApi, async (baseUrl) => {
    const getRes = await fetchWithResilience(`${baseUrl}/flaky`, {
      method: 'GET',
      timeoutMs: 1000,
      retries: 2,
      baseDelayMs: 5,
      idempotent: true,
    });
    assert.equal(getRes.status, 200);
    assert.equal(getHits, 2);

    const postRes = await fetchWithResilience(`${baseUrl}/payment`, {
      method: 'POST',
      timeoutMs: 1000,
      retries: 3,
      baseDelayMs: 5,
    });
    assert.equal(postRes.status, 503);
    assert.equal(postHits, 1, 'POST mutations must NEVER be blindly retried');
  });
});

test('Background job queue transitions QUEUED -> PROCESSING -> COMPLETED, deduplicates, enforces RBAC, and supports retry', async () => {
  resetBackgroundJobsForTesting();

  const staffActor = { id: 'user-1', name: 'Staff One', role: 'RECEPTIONIST' };
  const otherActor = { id: 'user-2', name: 'Other Staff', role: 'RECEPTIONIST' };
  const adminActor = { id: 'admin-1', name: 'Super Admin', role: 'SUPER_ADMIN' };

  let runCounter = 0;
  registerBackgroundJobHandler('REPAIR_PRICES_EXPORT', async () => {
    runCounter += 1;
    await new Promise((r) => setTimeout(r, 35));
    return {
      buffer: Buffer.from('PK\x03\x04dummy-xlsx-content'),
      filename: 'Test_Export.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      rowCount: 42,
    };
  });

  // Immediate enqueue returns QUEUED status + deduplicates identical active requests
  const first = enqueueBackgroundJob('REPAIR_PRICES_EXPORT', { scope: 'all', format: 'xlsx' }, staffActor);
  assert.equal(first.job.status, 'QUEUED');
  assert.equal(first.deduplicated, false);

  const duplicate = enqueueBackgroundJob('REPAIR_PRICES_EXPORT', { format: 'xlsx', scope: 'all' }, staffActor);
  assert.equal(duplicate.deduplicated, true);
  assert.equal(duplicate.job.id, first.job.id);

  // Wait for completion
  for (let i = 0; i < 30; i += 1) {
    const cur = getBackgroundJobForActor(first.job.id, staffActor);
    if (cur.status === 'OK' && cur.job.status === 'COMPLETED') break;
    await new Promise((r) => setTimeout(r, 20));
  }

  assert.equal(runCounter, 1);
  const completedView = getBackgroundJobForActor(first.job.id, staffActor);
  assert.equal(completedView.status, 'OK');
  if (completedView.status === 'OK') {
    assert.equal(completedView.job.status, 'COMPLETED');
    assert.equal(completedView.job.downloadAvailable, true);
    assert.equal(completedView.job.rowCount, 42);
  }

  // Ownership / RBAC check blocks unrelated user, allows owner and SUPER_ADMIN
  const forbiddenCheck = getBackgroundJobArtifactForActor(first.job.id, otherActor);
  assert.equal(forbiddenCheck.status, 'FORBIDDEN');

  const adminCheck = getBackgroundJobArtifactForActor(first.job.id, adminActor);
  assert.equal(adminCheck.status, 'OK');

  // Failure + Safe Retry workflow
  let shouldFail = true;
  registerBackgroundJobHandler('REPAIRS_EXPORT', async () => {
    if (shouldFail) {
      throw new Error('Upstream report timeout');
    }
    return {
      buffer: Buffer.from('PK\x03\x04retried-xlsx'),
      filename: 'Repairs_Retried.xlsx',
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      rowCount: 10,
    };
  });

  const failingJob = enqueueBackgroundJob('REPAIRS_EXPORT', { status: 'PENDING' }, staffActor, { maxAttempts: 1 });
  for (let i = 0; i < 30; i += 1) {
    const cur = getBackgroundJobForActor(failingJob.job.id, staffActor);
    if (cur.status === 'OK' && cur.job.status === 'FAILED') break;
    await new Promise((r) => setTimeout(r, 20));
  }

  const failedView = getBackgroundJobForActor(failingJob.job.id, staffActor);
  assert.equal(failedView.status, 'OK');
  if (failedView.status === 'OK') {
    assert.equal(failedView.job.status, 'FAILED');
    assert.match(failedView.job.error || '', /Upstream report timeout/);
  }

  // Flip handler to succeed and trigger retry
  shouldFail = false;
  const retried = retryBackgroundJobForActor(failingJob.job.id, staffActor);
  assert.equal(retried.status, 'OK');
  if (retried.status === 'OK') {
    assert.equal(retried.job.status, 'QUEUED');
  }

  for (let i = 0; i < 30; i += 1) {
    const cur = getBackgroundJobForActor(failingJob.job.id, staffActor);
    if (cur.status === 'OK' && cur.job.status === 'COMPLETED') break;
    await new Promise((r) => setTimeout(r, 20));
  }
  const retriedArtifact = getBackgroundJobArtifactForActor(failingJob.job.id, staffActor);
  assert.equal(retriedArtifact.status, 'OK');
  resetBackgroundJobsForTesting();
});

test('Telemetry emits x-request-id + Server-Timing, strips PII from routes, and aggregates RUM Web Vitals cleanly', async () => {
  assert.equal(
    normalizeRouteTemplate('/api/repairs/MTS-2026-0042?token=secret#hash'),
    '/api/repairs/:repairNumber'
  );
  assert.equal(
    normalizeRouteTemplate('/api/users/123e4567-e89b-12d3-a456-426614174000'),
    '/api/users/:id'
  );

  const app = express();
  app.use(telemetryMiddleware);
  app.get('/api/ping', (_req, res) => res.json({ ok: true }));

  await withServer(app, async (baseUrl) => {
    const res = await rawHttpGet(`${baseUrl}/api/ping`);
    assert.equal(res.status, 200);
    assert.ok(typeof res.headers['x-request-id'] === 'string' && res.headers['x-request-id'].length > 8);
    assert.ok(String(res.headers['server-timing'] || '').includes('total;dur='));
  });

  const accepted = recordWebVital({
    name: 'LCP',
    value: 1420,
    route: '/services/iphone-13?secret=1',
    deviceType: 'mobile',
    connectionType: '4g',
  });
  assert.ok(accepted && accepted.name === 'LCP');
  assert.equal(accepted.route, '/services/iphone-13');
  assert.equal(accepted.rating, 'good');

  const rejected = recordWebVital({
    name: 'INVALID_METRIC',
    value: 100,
    route: '/',
  });
  assert.equal(rejected, null);

  const summary = getPerformanceSummary();
  assert.ok(summary.summary.totalRequests >= 1);
  assert.ok(summary.webVitals.overall.LCP.count >= 1);
  assert.ok(summary.webVitals.byDevice.mobile.LCP.count >= 1);
});

test('Optimistic UI helper updates state immediately and rolls back cleanly on server rejection', async () => {
  let state = [
    { id: 'n1', isRead: false },
    { id: 'n2', isRead: false },
  ];
  const observedIntermediate: boolean[] = [];

  const failOutcome = await executeOptimisticTransition(
    {
      currentState: state,
      updateLocalState: (next) => {
        state = next;
        observedIntermediate.push(next[0].isRead);
      },
      optimisticTransform: (prev, id: string) =>
        prev.map((item) => (item.id === id ? { ...item, isRead: true } : item)),
      serverMutation: async () => {
        throw new Error('500 Internal Server Error');
      },
    },
    'n1'
  );

  assert.equal(failOutcome.success, false);
  assert.equal(failOutcome.rolledBack, true);
  // First transition marked isRead=true immediately, second transition rolled back to false
  assert.deepEqual(observedIntermediate, [true, false]);
  assert.equal(state[0].isRead, false);

  const successOutcome = await executeOptimisticTransition(
    {
      currentState: state,
      updateLocalState: (next) => {
        state = next;
      },
      optimisticTransform: (prev, id: string) =>
        prev.map((item) => (item.id === id ? { ...item, isRead: true } : item)),
      serverMutation: async () => ({ ok: true }),
    },
    'n2'
  );

  assert.equal(successOutcome.success, true);
  assert.equal(successOutcome.rolledBack, false);
  assert.equal(state[1].isRead, true);
});

test('Production bundle manualChunks avoids circular ESM chunk cycles and emits valid CSS/JS assets', async () => {
  const viteCfgMod = await import('../vite.config');
  const viteCfgFactory = viteCfgMod.default as unknown as () => any;
  const viteCfg = viteCfgFactory();
  const manualChunks = viteCfg.build.rollupOptions.output.manualChunks as (id: string) => string | undefined;

  assert.equal(manualChunks('/app/node_modules/react/index.js'), 'vendor-react');
  assert.equal(manualChunks('/app/node_modules/react-dom/client.js'), 'vendor-react');
  assert.equal(manualChunks('/app/node_modules/scheduler/index.js'), 'vendor-react');
  // Must NOT trap @base-ui/react or @floating-ui/react-dom inside vendor-react
  assert.equal(manualChunks('/app/node_modules/@base-ui/react/esm/index.js'), 'vendor-ui');
  assert.equal(manualChunks('/app/node_modules/@floating-ui/react-dom/dist/floating-ui.react-dom.mjs'), 'vendor-ui');
  assert.equal(manualChunks('/app/node_modules/next-themes/dist/index.mjs'), undefined);

  const distDir = path.resolve(process.cwd(), 'dist');
  const indexHtmlPath = path.join(distDir, 'index.html');
  if (fs.existsSync(indexHtmlPath)) {
    const html = fs.readFileSync(indexHtmlPath, 'utf8');
    const cssAssets = [...html.matchAll(/href="(\/assets\/[^"]+\.css)"/g)].map((m) => m[1]);
    const jsAssets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]);
    assert.ok(cssAssets.length >= 1, 'Expected built stylesheet link in dist/index.html');
    assert.ok(jsAssets.length >= 1, 'Expected built module scripts in dist/index.html');
    for (const rel of [...cssAssets, ...jsAssets]) {
      assert.ok(fs.existsSync(path.join(distDir, rel)), `Missing referenced asset: ${rel}`);
    }

    const assetsDir = path.join(distDir, 'assets');
    const jsFiles = fs.readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
    const graph: Record<string, string[]> = {};
    for (const f of jsFiles) {
      const content = fs.readFileSync(path.join(assetsDir, f), 'utf8');
      const deps = new Set<string>();
      for (const m of content.matchAll(/(?:import|from)\s*"(\.\/[^"]+\.js)"/g)) {
        deps.add(m[1].slice(2));
      }
      graph[f] = [...deps];
    }

    const reactChunk = jsFiles.find((f) => f.startsWith('vendor-react-'));
    assert.ok(reactChunk, 'Expected vendor-react chunk in dist/assets');
    assert.deepEqual(graph[reactChunk!], [], 'vendor-react must have zero outgoing chunk imports');

    const visited = new Set<string>();
    const stack = new Set<string>();
    const cycles: string[][] = [];
    const dfs = (node: string, trail: string[]) => {
      visited.add(node);
      stack.add(node);
      for (const nxt of graph[node] || []) {
        if (!visited.has(nxt)) dfs(nxt, [...trail, nxt]);
        else if (stack.has(nxt)) cycles.push([...trail.slice(trail.indexOf(nxt)), nxt]);
      }
      stack.delete(node);
    };
    for (const f of jsFiles) {
      if (!visited.has(f)) dfs(f, [f]);
    }
    assert.equal(cycles.length, 0, `Unexpected circular JS chunk cycles: ${JSON.stringify(cycles)}`);
  }
});
