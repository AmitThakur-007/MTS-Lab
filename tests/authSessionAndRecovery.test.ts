import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = process.cwd();

test('1. AuthStore tracks Zustand hydration and manages lastActivity timestamps', () => {
  const authStorePath = path.join(projectRoot, 'src/store/authStore.ts');
  assert.ok(fs.existsSync(authStorePath), 'authStore.ts must exist');

  const content = fs.readFileSync(authStorePath, 'utf-8');

  // Verify hasHydrated interface & state
  assert.ok(content.includes('hasHydrated: boolean;'), 'AuthState includes hasHydrated property');
  assert.ok(content.includes('setHasHydrated: (hasHydrated: boolean) => void;'), 'AuthState includes setHasHydrated action');
  assert.ok(content.includes('hasHydrated: false,'), 'Initial hasHydrated state is false');
  assert.ok(content.includes('onRehydrateStorage: () => (state) => {'), 'Configures onRehydrateStorage callback in persist middleware');
  assert.ok(content.includes('state?.setHasHydrated(true);'), 'Sets hasHydrated to true upon hydration completion');

  // Verify timestamp handling
  assert.ok(content.includes("localStorage.setItem('mts_last_activity', String(Date.now()))"), 'setAuth sets mts_last_activity timestamp');
  assert.ok(content.includes("localStorage.removeItem('mts_last_activity')"), 'logout clears mts_last_activity timestamp');
});

test('2. InactivityGuard resets stale or expired timestamps on session mount', () => {
  const inactivityGuardPath = path.join(projectRoot, 'src/components/InactivityGuard.tsx');
  assert.ok(fs.existsSync(inactivityGuardPath), 'InactivityGuard.tsx must exist');

  const content = fs.readFileSync(inactivityGuardPath, 'utf-8');

  // Must check if stored timestamp is missing or older than timeout
  assert.ok(
    content.includes('now - storedTs >= INACTIVITY_TIMEOUT_MS'),
    'InactivityGuard checks if stored timestamp is stale on mount'
  );
  assert.ok(
    content.includes('setLastActivity(now)'),
    'InactivityGuard resets timestamp to current time for active session'
  );
});

test('3. ProtectedRoute blocks premature redirection until store hydration finishes', () => {
  const appPath = path.join(projectRoot, 'src/App.tsx');
  const content = fs.readFileSync(appPath, 'utf-8');

  assert.ok(content.includes('hasHydrated'), 'ProtectedRoute reads hasHydrated from useAuthStore');
  assert.ok(
    content.includes('if (!hasHydrated)'),
    'ProtectedRoute checks !hasHydrated before checking token or user'
  );
  assert.ok(
    content.includes('Restoring secure session') || content.includes('Restoring session'),
    'Renders a clean session restoration loader while hydrating'
  );
  // Ensure token check happens AFTER hasHydrated
  const hydrationCheckIndex = content.indexOf('if (!hasHydrated)');
  const tokenCheckIndex = content.indexOf('if (!token || !user)');
  assert.ok(hydrationCheckIndex !== -1 && tokenCheckIndex !== -1, 'Both checks present');
  assert.ok(hydrationCheckIndex < tokenCheckIndex, 'Hydration check precedes token evaluation');
});

test('4. Backend /api/auth/forgot-password validates staff eligibility against Staff Management DB', () => {
  const routePath = path.join(projectRoot, 'api/_server/routes/auth.ts');
  const content = fs.readFileSync(routePath, 'utf-8');

  assert.ok(
    content.includes('This email is not registered.'),
    'Backend returns "This email is not registered." for unregistered/non-staff/inactive emails'
  );
  assert.ok(
    content.includes('A 6-digit recovery code has been sent to your email.'),
    'Backend returns updated recovery code sent message for active staff'
  );
  assert.ok(
    content.includes('AUTHORIZED_STAFF_ROLES'),
    'Backend validates user against AUTHORIZED_STAFF_ROLES'
  );
  assert.ok(
    content.includes('.is(\'deletedAt\', null)'),
    'Backend excludes soft-deleted accounts'
  );
});

test('5. Frontend ForgotPassword page uses inclusive copy, shows errors under email input, and displays updated success text', () => {
  const forgotPath = path.join(projectRoot, 'src/pages/ForgotPassword.tsx');
  const content = fs.readFileSync(forgotPath, 'utf-8');

  assert.ok(
    content.includes('Email Address'),
    'Frontend uses inclusive Email Address label'
  );
  assert.ok(
    content.includes('A 6-digit recovery code has been sent to your email.'),
    'Frontend includes updated active-staff recovery code sent message'
  );
  assert.ok(
    content.includes('RECOVERY_CODE_SENT_MESSAGE'),
    'Frontend uses RECOVERY_CODE_SENT_MESSAGE constant'
  );
  assert.ok(
    content.includes('recovery-email-error'),
    'Frontend provides recovery-email-error accessibility ID'
  );

  // Verify BrandLogo integration and OTP countdowns
  assert.ok(content.includes('BrandLogo'), 'ForgotPassword imports and renders BrandLogo');
  assert.ok(content.includes('formatExpiryTime'), 'Has timer formatting helper for OTP expiration');
  assert.ok(content.includes('resendCooldown'), 'Has resend cooldown timer');
});

test('6. ResetPassword page validates token and enforces security policies', () => {
  const resetPath = path.join(projectRoot, 'src/pages/ResetPassword.tsx');
  const content = fs.readFileSync(resetPath, 'utf-8');

  assert.ok(content.includes('BrandLogo'), 'ResetPassword imports and renders BrandLogo');
  assert.ok(content.includes('resetToken = location.state?.resetToken'), 'Extracts resetToken from route location state');
  assert.ok(content.includes('newPassword.length >= 8'), 'Enforces 8-character minimum password length');
  assert.ok(content.includes('newPassword !== confirmPassword'), 'Validates password confirmation match');
  assert.ok(content.includes('/auth/reset-password'), 'Calls reset password API endpoint');
});

test('7. Multi-role dashboard access preservation in ProtectedRoute', () => {
  const appPath = path.join(projectRoot, 'src/App.tsx');
  const content = fs.readFileSync(appPath, 'utf-8');

  // Customer role is routed to /track
  assert.ok(
    content.includes("normalizeRole(user.role) === 'CUSTOMER'") || content.includes("if (user.role === 'CUSTOMER')"),
    'Customer role is redirected to public tracking'
  );
  assert.ok(
    content.includes('<Navigate to="/track" replace />'),
    'Redirects customers cleanly to /track'
  );

  // Other staff roles (SUPER_ADMIN, ADMIN, MANAGER, LEAD_TECHNICIAN, TECHNICIAN, TECHNICAL_ASSISTANT, RECEPTIONIST, INVENTORY_MANAGER, ACCOUNTANT)
  // are retained and not unexpectedly logged out
  assert.ok(
    content.includes('roles && !hasAnyRole(user.role, roles)') || content.includes('roles && !roles.includes(user.role)'),
    'Role validation separates authorization from authentication'
  );
});

test('8. Login and ForgotPassword use generic placeholders without staff-specific emails', () => {
  const loginPath = path.join(projectRoot, 'src/pages/Login.tsx');
  const forgotPath = path.join(projectRoot, 'src/pages/ForgotPassword.tsx');

  const loginContent = fs.readFileSync(loginPath, 'utf-8');
  const forgotContent = fs.readFileSync(forgotPath, 'utf-8');

  // Verify generic placeholders
  assert.ok(
    loginContent.includes('placeholder="Enter your work email or username"'),
    'Login email/username field has generic placeholder'
  );
  assert.ok(
    forgotContent.includes('placeholder="name@example.com"'),
    'ForgotPassword email field has generic placeholder'
  );

  // Verify complete elimination of hardcoded/staff-specific placeholders
  assert.ok(!loginContent.includes('technician@mtslab.com'), 'Login does not contain technician@mtslab.com');
  assert.ok(!loginContent.includes('staff@mtslab.com'), 'Login does not contain staff@mtslab.com');
  assert.ok(!forgotContent.includes('technician@mtslab.com'), 'ForgotPassword does not contain technician@mtslab.com');
  assert.ok(!forgotContent.includes('staff@mtslab.com'), 'ForgotPassword does not contain staff@mtslab.com');
});

test('9. Authentication cards integrate with global Theme Controller and eliminate hardcoded dark overlays', () => {
  const loginPath = path.join(projectRoot, 'src/pages/Login.tsx');
  const forgotPath = path.join(projectRoot, 'src/pages/ForgotPassword.tsx');

  const loginContent = fs.readFileSync(loginPath, 'utf-8');
  const forgotContent = fs.readFileSync(forgotPath, 'utf-8');

  // Verify useAppTheme integration
  assert.ok(loginContent.includes('useAppTheme'), 'Login imports useAppTheme');
  assert.ok(forgotContent.includes('useAppTheme'), 'ForgotPassword imports useAppTheme');

  // Verify semantic theme tokens on main page and cards
  assert.ok(loginContent.includes('bg-background'), 'Login uses bg-background');
  assert.ok(loginContent.includes('text-foreground'), 'Login uses text-foreground');
  assert.ok(loginContent.includes('bg-card'), 'Login card uses bg-card');
  assert.ok(loginContent.includes('text-card-foreground'), 'Login card uses text-card-foreground');
  assert.ok(loginContent.includes('border-border'), 'Login uses border-border');

  assert.ok(forgotContent.includes('bg-[var(--bg)]') && !forgotContent.includes('dark:'), 'ForgotPassword supports semantic page surfaces across Light/Dark/Night/Festival themes');
  assert.ok(forgotContent.includes('text-[var(--ink)]'), 'ForgotPassword uses semantic foreground ink text');
  assert.ok(forgotContent.includes('bg-[var(--surface)]'), 'ForgotPassword card supports semantic card surfaces');
  assert.ok(forgotContent.includes('border-[var(--line)]'), 'ForgotPassword uses semantic border tokens');

  // Verify transparent/seamless card footers without dark overlay bands
  assert.ok(
    loginContent.includes('CardFooter className="border-t-0 px-6 sm:px-8 pb-8 pt-4 flex flex-col gap-3 bg-transparent"'),
    'Login CardFooter has border-t-0 and bg-transparent with no horizontal color band'
  );
  assert.ok(
    forgotContent.includes('CardFooter className="px-5 sm:px-8 pt-3 pb-7 sm:pb-8 flex flex-col gap-3 bg-transparent"'),
    'ForgotPassword CardFooter has bg-transparent with no horizontal color band'
  );
});

test('10. Expired session tokens are refreshed or redirected cleanly without noisy OVERVIEW FETCH ERROR logs', () => {
  const apiPath = path.join(projectRoot, 'src/services/api.ts');
  const appPath = path.join(projectRoot, 'src/App.tsx');
  const overviewPath = path.join(projectRoot, 'src/pages/dashboard/Overview.tsx');
  const loginPath = path.join(projectRoot, 'src/pages/Login.tsx');

  const apiContent = fs.readFileSync(apiPath, 'utf-8');
  const appContent = fs.readFileSync(appPath, 'utf-8');
  const overviewContent = fs.readFileSync(overviewPath, 'utf-8');
  const loginContent = fs.readFileSync(loginPath, 'utf-8');

  assert.ok(apiContent.includes('export function isJwtExpired'), 'api.ts exports isJwtExpired helper');
  assert.ok(apiContent.includes('export async function refreshAuthSession'), 'api.ts exports refreshAuthSession helper');
  assert.ok(apiContent.includes('errObj.isSessionExpired = true'), 'api.ts tags session-expired 401 errors');

  assert.ok(appContent.includes('isJwtExpired(token)'), 'ProtectedRoute checks JWT expiry before rendering dashboard');
  assert.ok(appContent.includes('refreshAuthSession()'), 'ProtectedRoute refreshes expired access tokens before mounting children');

  assert.ok(overviewContent.includes('isSessionExpiredError(err)'), 'Overview uses isSessionExpiredError(err) to skip console.error when session expires');
  assert.ok(overviewContent.includes("from '@/lib/loadError'"), 'Overview imports isSessionExpiredError from @/lib/loadError');
  assert.ok(loginContent.includes("reason === 'expired'"), 'Login displays clear Session Expired banner for expired sessions');
});

test('11. Expired session behavior matches before: 401/expired logs out and suppresses OVERVIEW FETCH ERROR; non-401 logs normally', async () => {
  const originalWindowDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalLocalStorageDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const originalCustomEventDesc = Object.getOwnPropertyDescriptor(globalThis, 'CustomEvent');
  const originalFetch = globalThis.fetch;

  const store = new Map<string, string>();
  const memoryStorage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => {
      store.clear();
    },
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    removeItem: (key: string) => {
      store.delete(key);
    },
    setItem: (key: string, value: string) => {
      store.set(String(key), String(value));
    },
  };

  class MinimalCustomEvent<T = unknown> extends Event {
    detail: T | undefined;
    constructor(type: string, init?: CustomEventInit<T>) {
      super(type, init);
      this.detail = init?.detail;
    }
  }

  const fakeWindow = {
    localStorage: memoryStorage,
    location: { href: 'http://localhost:3000/dashboard' },
    dispatchEvent: () => true,
  };

  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    writable: true,
    value: memoryStorage,
  });
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    writable: true,
    value: fakeWindow,
  });
  Object.defineProperty(globalThis, 'CustomEvent', {
    configurable: true,
    writable: true,
    value: MinimalCustomEvent,
  });

  const toBase64Url = (obj: object) =>
    Buffer.from(JSON.stringify(obj))
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  const makeJwt = (expOffsetSec: number) =>
    `${toBase64Url({ alg: 'HS256', typ: 'JWT' })}.${toBase64Url({
      sub: 'user-1',
      exp: Math.floor(Date.now() / 1000) + expOffsetSec,
    })}.sig`;

  const jsonResponse = (body: object, status: number) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  const testUser = { id: 'user-1', email: 'staff@example.com', name: 'Staff User', role: 'ADMIN' };

  const { api, registerInactivityExpiredHandler } = await import('../src/services/api');
  const { useAuthStore } = await import('../src/store/authStore');
  const { isSessionExpiredError, toLoadErrorState } = await import('../src/lib/loadError');

  const handleOverviewCatch = (err: any, loggedErrors: any[]) => {
    if (isSessionExpiredError(err) || !useAuthStore.getState().token) {
      return null;
    }
    loggedErrors.push(err);
    return toLoadErrorState(err);
  };

  try {
    // Case A: Active-looking JWT, server returns 401 and /auth/refresh returns 401
    {
      const calledUrls: string[] = [];
      const loggedErrors: any[] = [];
      api.clearCache();
      useAuthStore.getState().setAuth(testUser, makeJwt(3600), 'refresh-1');
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        calledUrls.push(url);
        if (url.includes('/auth/refresh')) return jsonResponse({ error: 'RefreshExpired' }, 401);
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }) as typeof fetch;

      let caught: any = null;
      try {
        await api.get('/dashboard/overview', { forceFresh: true });
      } catch (err) {
        caught = err;
      }

      assert.ok(caught, 'Case A rejects');
      assert.equal(caught.status, 401);
      assert.equal(caught.isSessionExpired, true);
      assert.equal(isSessionExpiredError(caught), true);
      assert.equal(isSessionExpiredError(caught), Boolean(caught?.isSessionExpired));
      assert.equal(useAuthStore.getState().token, null, 'Case A clears token on logout');
      assert.equal(useAuthStore.getState().user, null, 'Case A clears user on logout');
      assert.ok(calledUrls.some((u) => u.includes('/dashboard/overview')));
      assert.ok(calledUrls.some((u) => u.includes('/auth/refresh')));
      assert.equal(handleOverviewCatch(caught, loggedErrors), null);
      assert.equal(loggedErrors.length, 0, 'Case A suppresses OVERVIEW FETCH ERROR');
    }

    // Case B: Pre-expired JWT, /auth/refresh returns 401
    {
      const calledUrls: string[] = [];
      const loggedErrors: any[] = [];
      api.clearCache();
      useAuthStore.getState().setAuth(testUser, makeJwt(-120), 'refresh-2');
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        calledUrls.push(url);
        if (url.includes('/auth/refresh')) return jsonResponse({ error: 'RefreshExpired' }, 401);
        return jsonResponse({ error: 'Should not be called' }, 500);
      }) as typeof fetch;

      let caught: any = null;
      try {
        await api.get('/dashboard/overview', { forceFresh: true });
      } catch (err) {
        caught = err;
      }

      assert.ok(caught, 'Case B rejects');
      assert.equal(caught.status, 401);
      assert.equal(caught.isSessionExpired, true);
      assert.equal(isSessionExpiredError(caught), true);
      assert.equal(isSessionExpiredError(caught), Boolean(caught?.isSessionExpired));
      assert.equal(useAuthStore.getState().token, null, 'Case B clears token on logout');
      assert.equal(useAuthStore.getState().user, null, 'Case B clears user on logout');
      assert.deepEqual(calledUrls, ['/api/auth/refresh'], 'Case B refreshes before calling overview');
      assert.equal(handleOverviewCatch(caught, loggedErrors), null);
      assert.equal(loggedErrors.length, 0, 'Case B suppresses OVERVIEW FETCH ERROR');
    }

    // Case C: InactivityExpired 401 while deferred inactivity handler keeps token temporarily
    {
      const calledUrls: string[] = [];
      const loggedErrors: any[] = [];
      let inactivityTriggered = 0;
      api.clearCache();
      registerInactivityExpiredHandler(() => {
        inactivityTriggered += 1;
      });
      useAuthStore.getState().setAuth(testUser, makeJwt(3600), 'refresh-3');
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        calledUrls.push(url);
        return jsonResponse({ error: 'InactivityExpired', message: 'Session expired due to inactivity.' }, 401);
      }) as typeof fetch;

      let caught: any = null;
      try {
        await api.get('/dashboard/overview', { forceFresh: true });
      } catch (err) {
        caught = err;
      }

      assert.ok(caught, 'Case C rejects');
      assert.equal(inactivityTriggered, 1, 'Case C fires inactivity handler');
      assert.deepEqual(calledUrls, ['/api/dashboard/overview'], 'Case C skips /auth/refresh');
      assert.equal(caught.status, 401);
      assert.equal(caught.isSessionExpired, undefined, 'Case C error omits isSessionExpired flag');
      assert.ok(useAuthStore.getState().token, 'Case C keeps token while warning handler defers logout');
      assert.equal(isSessionExpiredError(caught), true, 'isSessionExpiredError catches 401 InactivityExpired cleanly');
      assert.equal(handleOverviewCatch(caught, loggedErrors), null);
      assert.equal(loggedErrors.length, 0, 'Case C suppresses noisy OVERVIEW FETCH ERROR');
    }

    // Case D: Non-401 server error (500) preserves session and logs normally
    {
      const loggedErrors: any[] = [];
      api.clearCache();
      registerInactivityExpiredHandler(() => {});
      useAuthStore.getState().setAuth(testUser, makeJwt(3600), 'refresh-4');
      globalThis.fetch = (async () => jsonResponse({ message: 'Internal Server Error' }, 500)) as typeof fetch;

      let caught: any = null;
      try {
        await api.get('/dashboard/overview', { forceFresh: true });
      } catch (err) {
        caught = err;
      }

      assert.ok(caught, 'Case D rejects');
      assert.equal(caught.status, 500);
      assert.equal(Boolean(caught?.isSessionExpired), false);
      assert.equal(isSessionExpiredError(caught), false);
      assert.ok(useAuthStore.getState().token, 'Case D preserves session token on 500');
      const loadErr = handleOverviewCatch(caught, loggedErrors);
      assert.equal(loggedErrors.length, 1, 'Case D still logs OVERVIEW FETCH ERROR');
      assert.deepEqual(loadErr, { message: 'Please try again.', forbidden: false });
    }
  } finally {
    registerInactivityExpiredHandler(() => {});
    api.clearCache();
    useAuthStore.getState().logout();
    globalThis.fetch = originalFetch;

    if (originalWindowDesc) {
      Object.defineProperty(globalThis, 'window', originalWindowDesc);
    } else {
      delete (globalThis as any).window;
    }
    if (originalLocalStorageDesc) {
      Object.defineProperty(globalThis, 'localStorage', originalLocalStorageDesc);
    } else {
      delete (globalThis as any).localStorage;
    }
    if (originalCustomEventDesc) {
      Object.defineProperty(globalThis, 'CustomEvent', originalCustomEventDesc);
    } else {
      delete (globalThis as any).CustomEvent;
    }
  }
});
