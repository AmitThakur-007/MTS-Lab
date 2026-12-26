import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import {
  HASHED_ASSET_CACHE_CONTROL,
  HTML_REVALIDATE_CACHE_CONTROL,
  createSpaFallbackHandler,
  createStaticDistMiddleware,
  isAssetsPath,
  missingAssetHandler,
} from '../api/_server/app.js';

const ROOT_DIR = process.cwd();
const DIST_DIR = path.join(ROOT_DIR, 'dist');

function vercelSourceToRegex(source: string): RegExp {
  // Translate Vercel path-to-regexp v6 named group syntax ":name(pattern)" to "(pattern)"
  // and match the full path from start to end.
  const translated = source.replace(/:[A-Za-z_][A-Za-z0-9_]*\(/g, '(');
  return new RegExp(`^${translated}$`);
}

function getHeaderValue(
  headers: Array<{ key: string; value: string }>,
  headerName: string
): string | undefined {
  return headers.find((h) => h.key.toLowerCase() === headerName.toLowerCase())?.value;
}

test('vercel.json catch-all rewrite excludes /assets/ and preserves page routes', () => {
  const vercelConfig = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'vercel.json'), 'utf8'));
  const rewrites: Array<{ source: string; destination: string }> = vercelConfig.rewrites;
  const catchAll = rewrites[rewrites.length - 1];

  assert.equal(catchAll.source, '/((?!assets/).*)');
  assert.equal(catchAll.destination, '/index.html');

  const rewriteRegex = vercelSourceToRegex(catchAll.source);

  // Page routes must still match the SPA fallback rewrite.
  for (const route of ['/', '/contact', '/about', '/track', '/services', '/dashboard', '/dashboard/repairs']) {
    assert.equal(rewriteRegex.test(route), true, `Expected rewrite to match ${route}`);
  }

  // Asset paths must NEVER rewrite to /index.html.
  for (const assetPath of [
    '/assets/index-DMpcs-JY.css',
    '/assets/index-Ab12Cd34.js',
    '/assets/does-not-exist.css',
    '/assets/does-not-exist.js',
    '/assets/images/hero.webp',
  ]) {
    assert.equal(rewriteRegex.test(assetPath), false, `Expected rewrite to exclude ${assetPath}`);
  }
});

test('vercel.json caches only hashed /assets/ files as immutable and revalidates HTML pages', () => {
  const vercelConfig = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'vercel.json'), 'utf8'));
  const headerRules: Array<{ source: string; headers: Array<{ key: string; value: string }> }> =
    vercelConfig.headers;

  const immutableRule = headerRules.find((r) =>
    getHeaderValue(r.headers, 'Cache-Control')?.includes('immutable')
  );
  assert.ok(immutableRule, 'Expected an immutable Cache-Control rule for hashed assets');
  assert.notEqual(
    immutableRule.source,
    '/assets/(.*)',
    'Must not apply immutable Cache-Control blindly to missing /assets/* files'
  );

  const immRegex = vercelSourceToRegex(immutableRule.source);
  assert.equal(immRegex.test('/assets/index-DMpcs-JY.css'), true);
  assert.equal(immRegex.test('/assets/index-Ab12Cd34.js'), true);
  assert.equal(immRegex.test('/assets/does-not-exist.css'), false);
  assert.equal(immRegex.test('/assets/does-not-exist.js'), false);
  assert.equal(immRegex.test('/assets/images/hero.webp'), false);

  const findRule = (source: string) => headerRules.find((r) => r.source === source);

  const mustRevalidateSources = [
    '/',
    '/index.html',
    '/services',
    '/about',
    '/contact',
    '/shop',
    '/shop/(.*)',
    '/terms',
    '/privacy',
    '/dashboard',
    '/dashboard/(.*)',
    '/login',
    '/forgot-password',
    '/reset-password',
    '/pending-approval',
    '/rejected-access',
  ];

  for (const source of mustRevalidateSources) {
    const rule = findRule(source);
    assert.ok(rule, `Expected header rule for ${source}`);
    const cc = getHeaderValue(rule.headers, 'Cache-Control') || '';
    assert.match(cc, /\bmax-age=0\b/, `Expected max-age=0 for ${source}, got "${cc}"`);
    assert.match(cc, /\bmust-revalidate\b/, `Expected must-revalidate for ${source}, got "${cc}"`);
  }

  // Existing s-maxage values must be preserved.
  assert.match(
    getHeaderValue(findRule('/services')!.headers, 'Cache-Control') || '',
    /\bs-maxage=600\b/
  );
  assert.match(
    getHeaderValue(findRule('/about')!.headers, 'Cache-Control') || '',
    /\bs-maxage=3600\b/
  );
  assert.match(
    getHeaderValue(findRule('/contact')!.headers, 'Cache-Control') || '',
    /\bs-maxage=3600\b/
  );

  // Dynamic SEO routes leave Cache-Control unset in vercel.json so seo.ts sets per-status/query values.
  assert.equal(getHeaderValue(findRule('/services/(.*)')!.headers, 'Cache-Control'), undefined);
  assert.equal(getHeaderValue(findRule('/track')!.headers, 'Cache-Control'), undefined);
});

test('src/main.tsx handles vite:preloadError once using a sessionStorage guard', () => {
  const mainSource = fs.readFileSync(path.join(ROOT_DIR, 'src/main.tsx'), 'utf8');
  assert.match(mainSource, /addEventListener\(\s*['"]vite:preloadError['"]/);
  assert.match(mainSource, /sessionStorage\.getItem\(/);
  assert.match(mainSource, /sessionStorage\.setItem\(/);
  assert.match(mainSource, /event\.preventDefault\(\)/);
  assert.match(mainSource, /window\.location\.reload\(\)/);
});

test('server.ts, api/_server/dev.ts, and api/_server/routes/seo.ts guard missing assets and 404 caching', () => {
  const serverSource = fs.readFileSync(path.join(ROOT_DIR, 'server.ts'), 'utf8');
  const devSource = fs.readFileSync(path.join(ROOT_DIR, 'api/_server/dev.ts'), 'utf8');
  const seoSource = fs.readFileSync(path.join(ROOT_DIR, 'api/_server/routes/seo.ts'), 'utf8');

  assert.match(serverSource, /createStaticDistMiddleware\(distPath\)/);
  assert.match(serverSource, /app\.use\(missingAssetHandler\)/);
  assert.match(serverSource, /createSpaFallbackHandler\(distPath\)/);

  assert.match(devSource, /createStaticDistMiddleware\(distPath\)/);
  assert.match(devSource, /app\.use\(missingAssetHandler\)/);
  assert.match(devSource, /createSpaFallbackHandler\(distPath\)/);

  assert.match(seoSource, /statusCode === 404[\s\S]*Cache-Control['"],\s*['"]no-store['"]/);

  assert.equal(isAssetsPath('/assets'), true);
  assert.equal(isAssetsPath('/assets/index-DMpcs-JY.css'), true);
  assert.equal(isAssetsPath('/assets/does-not-exist.js'), true);
  assert.equal(isAssetsPath('/assets-other/foo'), false);
  assert.equal(isAssetsPath('/contact'), false);
});

test('production static + fallback middleware returns 404 no-store for missing assets and proper headers for CSS/HTML', async () => {
  const assetsDir = path.join(DIST_DIR, 'assets');
  assert.ok(fs.existsSync(path.join(DIST_DIR, 'index.html')), 'dist/index.html must exist (run npm run build first)');
  const cssFile = fs.readdirSync(assetsDir).find((f) => /^index-.*\.css$/.test(f));
  assert.ok(cssFile, 'Expected a hashed index-*.css file in dist/assets');

  const app = express();
  app.use(createStaticDistMiddleware(DIST_DIR));
  app.use(missingAssetHandler);
  app.get('*', createSpaFallbackHandler(DIST_DIR));

  const server = app.listen(0, '127.0.0.1');
  try {
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const { port } = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${port}`;

    // 1. Existing hashed CSS asset -> 200, text/css, immutable
    const cssRes = await fetch(`${baseUrl}/assets/${cssFile}`);
    assert.equal(cssRes.status, 200);
    assert.match(cssRes.headers.get('content-type') || '', /^text\/css\b/i);
    assert.equal(cssRes.headers.get('cache-control'), HASHED_ASSET_CACHE_CONTROL);

    // 2. Missing assets (plain and hashed-looking) -> 404, never HTML, no-store (never immutable)
    for (const missingPath of [
      '/assets/does-not-exist.css',
      '/assets/does-not-exist.js',
      '/assets/does-not-exist-Ab12Cd34.css',
    ]) {
      const missingRes = await fetch(`${baseUrl}${missingPath}`);
      const body = await missingRes.text();
      assert.equal(missingRes.status, 404, `Expected 404 for ${missingPath}`);
      assert.doesNotMatch(missingRes.headers.get('content-type') || '', /text\/html/i);
      assert.equal(missingRes.headers.get('cache-control'), 'no-store');
      assert.doesNotMatch(missingRes.headers.get('cache-control') || '', /immutable/i);
      assert.doesNotMatch(body, /<!doctype html/i);
    }

    // 3. HTML routes -> 200, text/html, max-age=0, must-revalidate
    for (const pagePath of ['/', '/contact', '/dashboard']) {
      const pageRes = await fetch(`${baseUrl}${pagePath}`);
      assert.equal(pageRes.status, 200, `Expected 200 for ${pagePath}`);
      assert.match(pageRes.headers.get('content-type') || '', /text\/html/i);
      assert.equal(pageRes.headers.get('cache-control'), HTML_REVALIDATE_CACHE_CONTROL);
    }
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
});
