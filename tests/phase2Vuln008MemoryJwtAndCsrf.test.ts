import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { createApp } from '../api/_server/app';
import { supabaseAdmin } from '../api/_server/config/supabase';
import { resetRateLimitBuckets } from '../api/_server/utils/securityHelpers';
import { createMockRpc, seedApprovedDevice } from './helpers/phase1MockRpc';

const projectRoot = process.cwd();

function createTableQuery(rowsMap: Map<string, any>) {
  let filters: Array<(r: any) => boolean> = [];
  let updateData: any = null;
  let isDelete = false;
  let limitCount: number | null = null;

  const applyFilters = () =>
    Array.from(rowsMap.values()).filter((row) => filters.every((fn) => fn(row)));

  const execute = () => {
    let matched = applyFilters();
    if (limitCount !== null) matched = matched.slice(0, limitCount);
    if (isDelete) {
      const deleted = matched.map((r) => ({ ...r }));
      for (const r of matched) rowsMap.delete(r.id);
      return { data: deleted, error: null };
    }
    if (updateData) {
      const updated: any[] = [];
      for (const r of matched) {
        Object.assign(r, updateData);
        updated.push({ ...r });
      }
      return { data: updated, error: null };
    }
    return { data: matched.map((r) => ({ ...r })), error: null };
  };

  const chain: any = {
    select: () => chain,
    insert: (docs: any[]) => {
      const inserted: any[] = [];
      for (const doc of docs) {
        const row = { id: doc.id || uuidv4(), ...doc };
        rowsMap.set(row.id, row);
        inserted.push({ ...row });
      }
      return {
        select: () => ({
          single: async () => ({ data: inserted[0], error: null }),
          maybeSingle: async () => ({ data: inserted[0] || null, error: null }),
          then: (resolve: any, reject: any) => Promise.resolve({ data: inserted, error: null }).then(resolve, reject),
        }),
        then: (resolve: any, reject: any) => Promise.resolve({ data: inserted, error: null }).then(resolve, reject),
      };
    },
    eq: (col: string, val: any) => {
      filters.push((r) => r[col] === val);
      return chain;
    },
    neq: (col: string, val: any) => {
      filters.push((r) => r[col] !== val);
      return chain;
    },
    ilike: (col: string, val: any) => {
      const target = String(val).toLowerCase();
      filters.push((r) => typeof r[col] === 'string' && r[col].toLowerCase() === target);
      return chain;
    },
    is: (col: string, val: any) => {
      filters.push((r) => (val === null ? r[col] == null : r[col] === val));
      return chain;
    },
    gte: () => chain,
    gt: () => chain,
    in: (col: string, vals: any[]) => {
      filters.push((r) => vals.includes(r[col]));
      return chain;
    },
    or: (expr: string) => {
      const parts = expr.split(',').map((p) => p.trim());
      filters.push((r) =>
        parts.some((p) => {
          const eqMatch = /^(\w+)\.eq\.(.+)$/.exec(p);
          if (eqMatch) return String(r[eqMatch[1]] ?? '') === eqMatch[2];
          const ilikeMatch = /^(\w+)\.ilike\.(.+)$/.exec(p);
          if (ilikeMatch) return String(r[ilikeMatch[1]] ?? '').toLowerCase() === ilikeMatch[2].toLowerCase();
          return false;
        })
      );
      return chain;
    },
    order: () => chain,
    limit: (n: number) => {
      limitCount = n;
      return chain;
    },
    update: (payload: any) => {
      updateData = payload;
      return chain;
    },
    delete: () => {
      isDelete = true;
      return chain;
    },
    single: async () => {
      const res = execute();
      const first = res.data[0] || null;
      return { data: first, error: first ? null : { code: 'PGRST116' } };
    },
    maybeSingle: async () => {
      const res = execute();
      return { data: res.data[0] || null, error: null };
    },
    then: (resolve: any, reject: any) => Promise.resolve(execute()).then(resolve, reject),
  };

  return chain;
}

test('VULN-008: authStore keeps access/refresh JWTs in memory only and never persists tokens to localStorage', async () => {
  const storeData = new Map<string, string>();
  const mockLocalStorage = {
    getItem: (k: string) => storeData.get(k) ?? null,
    setItem: (k: string, v: string) => {
      storeData.set(k, String(v));
    },
    removeItem: (k: string) => {
      storeData.delete(k);
    },
    clear: () => {
      storeData.clear();
    },
  };

  const origLocalStorage = (globalThis as any).localStorage;
  const origWindow = (globalThis as any).window;
  (globalThis as any).localStorage = mockLocalStorage;
  (globalThis as any).window = {
    localStorage: mockLocalStorage,
    dispatchEvent: () => true,
  };

  try {
    // Seed legacy token keys to verify scrubbing on logout / hydration
    mockLocalStorage.setItem('token', 'legacy-jwt');
    mockLocalStorage.setItem('auth_token', 'legacy-jwt-2');

    const { useAuthStore } = await import('../src/store/authStore');
    useAuthStore.getState().setAuth(
      { id: 'u-1', email: 'staff@mtslab.test', name: 'Staff', role: 'MANAGER' },
      'in-memory-access-jwt-123',
      'in-memory-refresh-jwt-456'
    );

    // Memory state holds token
    assert.equal(useAuthStore.getState().token, 'in-memory-access-jwt-123');
    assert.equal(useAuthStore.getState().user?.email, 'staff@mtslab.test');

    // Persisted localStorage MUST NOT contain token or refreshToken
    const persistedRaw = mockLocalStorage.getItem('mts-auth-storage');
    assert.ok(persistedRaw, 'Non-sensitive user metadata should be persisted');
    const persisted = JSON.parse(persistedRaw!);
    assert.equal(persisted.state.user?.email, 'staff@mtslab.test');
    assert.equal(persisted.state.token, undefined, 'Access JWT must NEVER be written to localStorage');
    assert.equal(persisted.state.refreshToken, undefined, 'Refresh JWT must NEVER be written to localStorage');

    // Logout clears legacy tokens as well
    useAuthStore.getState().logout();
    assert.equal(useAuthStore.getState().token, null);
    assert.equal(mockLocalStorage.getItem('token'), null);
    assert.equal(mockLocalStorage.getItem('auth_token'), null);
  } finally {
    (globalThis as any).localStorage = origLocalStorage;
    (globalThis as any).window = origWindow;
  }
});

test('VULN-008: Codebase audit confirms zero localStorage token reads in frontend and silent cookie restore in ProtectedRoute', () => {
  const authStoreSrc = fs.readFileSync(path.join(projectRoot, 'src/store/authStore.ts'), 'utf-8');
  const realtimeSrc = fs.readFileSync(path.join(projectRoot, 'src/services/realtime.ts'), 'utf-8');
  const managerDashSrc = fs.readFileSync(path.join(projectRoot, 'src/pages/dashboard/ManagerDashboard.tsx'), 'utf-8');
  const appSrc = fs.readFileSync(path.join(projectRoot, 'src/App.tsx'), 'utf-8');
  const apiSrc = fs.readFileSync(path.join(projectRoot, 'src/services/api.ts'), 'utf-8');

  // authStore partialize excludes token
  assert.ok(!/partialize:[\s\S]*token:\s*state\.token/.test(authStoreSrc), 'authStore must not partialize token');

  // realtime.ts and ManagerDashboard.tsx no longer read tokens from localStorage
  assert.ok(!realtimeSrc.includes("localStorage.getItem('mts-auth-storage')"));
  assert.ok(!realtimeSrc.includes("localStorage.getItem('token')"));
  assert.ok(!managerDashSrc.includes("localStorage.getItem('token')"));

  // ProtectedRoute restores in-memory access token via refreshAuthSession when user exists without token
  assert.ok(appSrc.includes('if (user && (!token || isJwtExpired(token)))'));
  assert.ok(apiSrc.includes("'X-Requested-With': 'XMLHttpRequest'"));
});

test('VULN-008: Scoped HttpOnly cookies and CSRF Origin/Referer/Header protections enforce cookie-auth security', async () => {
  resetRateLimitBuckets();
  const users = new Map<string, any>();
  const sessions = new Map<string, any>();
  const approvedDevices = new Map<string, any>();

  const userId = '66666666-6666-4666-8666-666666666666';
  users.set(userId, {
    id: userId,
    email: 'csrf-test@mtslab.test',
    name: 'CSRF Test User',
    role: 'ADMIN',
    password: bcrypt.hashSync('CsrfPass#2026!', 10),
    accountStatus: 'ACTIVE',
    isActive: true,
    twoFactorEnabled: false,
    tokenVersion: 1,
    deletedAt: null,
  });

  seedApprovedDevice(approvedDevices, userId, 'csrf-dev');

  const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
  const origRpc = (supabaseAdmin as any).rpc?.bind(supabaseAdmin);
  const mockRpc = createMockRpc({ otps: new Map() });
  (supabaseAdmin as any).rpc = mockRpc;
  (supabaseAdmin as any).from = (table: string) => {
    if (table === 'User') return createTableQuery(users);
    if (table === 'Session') return createTableQuery(sessions);
    if (table === 'ApprovedDevice') return createTableQuery(approvedDevices);
    const noop: any = {
      insert: async () => ({ data: [], error: null }),
      select: () => noop,
      eq: () => noop,
      order: () => noop,
      limit: async () => ({ data: [], error: null }),
    };
    return noop;
  };

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as any;
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    // 1. Login sets scoped HttpOnly SameSite=Lax cookies
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        'X-Requested-With': 'XMLHttpRequest',
        'x-device-identifier': 'csrf-dev',
      },
      body: JSON.stringify({ email: 'csrf-test@mtslab.test', password: 'CsrfPass#2026!', deviceIdentifier: 'csrf-dev' }),
    });
    assert.equal(loginRes.status, 200);

    const setCookies = typeof loginRes.headers.getSetCookie === 'function'
      ? loginRes.headers.getSetCookie()
      : [loginRes.headers.get('set-cookie') || ''];
    const joinedCookies = setCookies.join('\n');
    assert.ok(joinedCookies.includes('token=') && joinedCookies.includes('Path=/api;'));
    assert.ok(joinedCookies.includes('refreshToken=') && joinedCookies.includes('Path=/api/auth;'));
    assert.ok(joinedCookies.includes('HttpOnly') && joinedCookies.includes('SameSite=Lax'));

    const refreshCookiePair = setCookies
      .map((c) => c.split(';')[0])
      .find((c) => c.startsWith('refreshToken='))!;
    assert.ok(refreshCookiePair, 'refreshToken cookie must be issued');

    // 2. Cross-origin POST /api/auth/refresh using cookie MUST be rejected with 403 CsrfForbidden
    const crossOriginRefresh = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: refreshCookiePair,
        Origin: 'https://evil-attacker.example',
        'x-device-identifier': 'csrf-dev',
      },
      body: JSON.stringify({}),
    });
    assert.equal(crossOriginRefresh.status, 403);
    const crossOriginBody = (await crossOriginRefresh.json()) as any;
    assert.equal(crossOriginBody.error, 'CsrfForbidden');

    // 3. Sec-Fetch-Site: cross-site MUST be rejected with 403
    const secFetchBlocked = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: refreshCookiePair,
        'Sec-Fetch-Site': 'cross-site',
        'x-device-identifier': 'csrf-dev',
      },
      body: JSON.stringify({}),
    });
    assert.equal(secFetchBlocked.status, 403);

    // 4. Bare cookie-authenticated POST without Origin/Referer/X-Requested-With MUST be rejected with 403
    const bareCookieRefresh = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: refreshCookiePair,
        'x-device-identifier': 'csrf-dev',
      },
      body: JSON.stringify({}),
    });
    assert.equal(bareCookieRefresh.status, 403);

    // 5. Same-origin cookie refresh with X-Requested-With succeeds (200) and rotates cookie
    const validCookieRefresh = await fetch(`${baseUrl}/api/auth/refresh`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Cookie: refreshCookiePair,
        Origin: baseUrl,
        'X-Requested-With': 'XMLHttpRequest',
        'x-device-identifier': 'csrf-dev',
      },
      body: JSON.stringify({}),
    });
    assert.equal(validCookieRefresh.status, 200);
    const refreshedJson = (await validCookieRefresh.json()) as any;
    assert.ok(refreshedJson.token, 'Silent cookie refresh must return fresh in-memory access JWT');
  } finally {
    (supabaseAdmin as any).from = origFrom;
    if (origRpc) (supabaseAdmin as any).rpc = origRpc;
    resetRateLimitBuckets();
    await new Promise<void>((resolve) => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      server.close(() => resolve());
    });
  }
});
