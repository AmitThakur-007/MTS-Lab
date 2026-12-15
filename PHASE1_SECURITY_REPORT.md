# MTS Lab — Phase 1 Critical Security Remediation Report

- **Branch:** `security/phase1-critical` (branched from baseline `031aeba`)
- **Scope:** Phase 1 Critical & High Security Remediations (`VULN-001`, `VULN-002`, `VULN-003`, `VULN-004`, `VULN-006`) + Vercel Production Startup Diagnostic
- **Production Safety Compliance:** No live production SQL executed; no production environment variables modified; no deployment performed; zero secrets committed or exposed.

---

## 1. Executive Summary

| ID | Severity | Vulnerability | Status | Commit |
|---|---|---|---|---|
| **VULN-001** | CRITICAL | Password change and reset synchronization divergence | **Fixed & Verified** | `550a718` |
| **VULN-002** | HIGH | Inventory arbitrary-column mass update (`/api/inventory/rename-folder`) | **Fixed & Verified** | `1839416` |
| **VULN-003** | HIGH | Unrevocable access JWTs & missing cross-instance revocation | **Fixed & Verified** | `b7b02c5`, `f2d4a98` |
| **VULN-004** | HIGH | Stored XSS in Inventory Files & unsafe URL handling | **Fixed & Verified** | `9263455` |
| **VULN-006** | HIGH | Device ban enforcement bypass via header omission or spoofing | **Fixed & Verified** | `28c5cd8`, `f2d4a98` |

Supporting build and schema artifacts:
- `f2d4a98` — TypeScript union narrowing & rebuilt serverless bundle (`/api/index.js` + `/dist/`)
- `supabase/migrations/20261215_phase1_security_remediation.sql` — Schema migration for `User.tokenVersion` and `Session.isRevoked` / `Session.revokedAt` (ready for controlled deployment; **not** executed against live production)

---

## 2. Detailed Vulnerability Remediation

### VULN-001 — CRITICAL: Password Change and Reset Synchronization

- **Root Cause:**
  1. `PATCH /api/users/:id` silently called `supabaseAdmin.auth.admin.updateUserById(id, { password })` using local `User.id` instead of `User.supabaseUid` and discarded failures without rolling back.
  2. `POST /api/auth/login` and `POST /api/auth/password-change/request` fell back to `supabasePublic.auth.signInWithPassword` even when an authoritative `user.password` bcrypt hash existed in Postgres, allowing an outdated password in one store to authenticate.
  3. Password change confirmation stored plaintext `newPassword` in an in-memory map (`pendingPasswordChanges`) and swallowed Supabase Auth sync errors in empty `catch (_) {}` blocks across `password-change/confirm` and `reset-password`.
  4. Successful password updates did not increment `tokenVersion` to invalidate existing JWTs.
- **Files Modified:**
  - `api/_server/services/sessionSecurity.ts` (new)
  - `api/_server/routes/auth.ts`
  - `api/_server/routes/users.ts`
  - `tests/phase1Vuln001PasswordSync.test.ts` (new)
- **Exact Fixes Applied:**
  1. Selected `supabaseUid` consistently on user queries and kept `supabaseUid: null` on `POST /api/users` when Supabase Auth user creation fails (never falling back to `userId`).
  2. Removed the `signInWithPassword` fallback when `user.password` exists; `signInWithPassword` is only consulted for accounts without a local `user.password` hash that have a linked `supabaseUid`. Stopped silent user creation during login.
  3. Sealed temporary password-change confirmation payloads via AES-256-GCM (`sealShortLivedSecret` / `unsealShortLivedSecret`).
  4. On `PATCH /api/users/:id`, `POST /api/auth/password-change/confirm`, and `POST /api/auth/reset-password`, when `user.supabaseUid` is set, `await syncSupabaseUserPassword(user.supabaseUid, newPassword)` (`supabaseAdmin.auth.admin.updateUserById(user.supabaseUid, { password })`) is invoked after local DB hash update. On failure, the local DB hash (and OTP `isUsed: false` where applicable) is rolled back via `restoreUserPasswordAndTokenVersion`, an audit event (`PASSWORD_SYNC_FAILED`) is written, and HTTP `502` is returned.
  5. On success, `incrementUserTokenVersion` bumps `User.tokenVersion` and all `Session` rows for the user are deleted.
- **Tests & Results (`tests/phase1Vuln001PasswordSync.test.ts`):** **4/4 subtests passed**
  - Self-service password change syncs `supabaseUid`, rejects old password (`401`), accepts new password (`200`), and rolls back local hash on Supabase Auth error (`502`).
  - Admin reset (`PATCH /api/users/:id`) passes `target.supabaseUid` (never `target.id`), rolls back on failure (`502`), bumps `tokenVersion`, and rejects old password (`401`).
  - Recovery reset (`/api/auth/reset-password`) syncs `supabaseUid`, rolls back password and OTP on failure (`502`), and revokes sessions.
  - Local-only accounts without `supabaseUid` continue working cleanly across create, change, and reset.

---

### VULN-002 — HIGH: Inventory Arbitrary-Column Mass Update

- **Root Cause:**
  `POST /api/inventory/rename-folder` accepted `level` directly from `req.body` and computed a dynamic property update (`{ [level]: trimmedNew, updatedAt }`) plus `.ilike(level, trimmedOld)` without enforcing an explicit column allowlist, enabling mass updates of columns such as `status`, `currentStock`, or `purchasePrice`.
- **Files Modified:**
  - `api/_server/routes/inventory.ts`
  - `tests/phase1Vuln002InventoryRename.test.ts` (new)
- **Exact Fixes Applied:**
  1. Enforced strict allowlist `ALLOWED_RENAME_LEVELS = new Set(['brand', 'model', 'category'])`, returning HTTP `400` immediately for any other `level`.
  2. Added `parseValidatedFolderSegment` validating `oldName`, `newName`, `parentBrand`, and `parentModel` (non-empty strings `<= 120` chars, rejecting `%` and `*` wildcards). Required `parentBrand` for `model` and `category` renames.
  3. Replaced `{ [level]: ... }` with an explicit `switch (level)` statement where every branch hardcodes the updated column and `.ilike(...)` `WHERE` scope (`brand` for `brand`; `model` + `brand` for `model`; `category` + `brand` [+ optional `model`] for `category`).
  4. Added structured `INVENTORY_FOLDER_RENAMED` audit logging (`userId`, `userEmail`, `userName`, `userRole`, `ipAddress`, `userAgent`, `oldName`, `newName`, `parentBrand`, `parentModel`, `affected`).
  5. **Codebase Audit of Dynamic Column Updates:** Searched `api/_server/` for dynamic key computations (`\[.*\]:`). Confirmed `api/_server/routes/repairPrices.ts:797-799` already maps allowed fields using static `if` branches; no other dynamic database-column update vulnerabilities exist in `api/_server/`.
- **Tests & Results (`tests/phase1Vuln002InventoryRename.test.ts`):** **4/4 subtests passed**
  - Unauthorized role rejected (`403`).
  - `status`, `currentStock`, `purchasePrice`, and arbitrary column values return `400` and modify `0` rows.
  - Wildcards (`%`, `*`), missing `parentBrand`, and empty/oversized folder names return `400`.
  - Valid `brand`, `model`, and `category` renames update only scoped items and record `INVENTORY_FOLDER_RENAMED` audit entries.

---

### VULN-003 — HIGH: Unrevocable Access JWTs & Cross-Instance Revocation

- **Root Cause:**
  1. Access JWTs had a 2-hour (`2h`) expiry, lacked a `sid` (Session ID) or `tv` (`tokenVersion`) claim, and `authenticate` skipped checking the database `Session` table.
  2. An in-memory `tokenAuthCache` in `api/_server/middleware/auth.ts` cached authenticated user state for 30 seconds per instance, causing revocations to fail across Vercel serverless instances.
  3. Plain logout did not preserve/isolate session revocation by `sid`, and `User`/`Session` lacked `tokenVersion` and explicit revocation columns (`isRevoked`, `revokedAt`).
- **Files Modified:**
  - `prisma/schema.prisma`
  - `supabase/migrations/20261215_phase1_security_remediation.sql` (new)
  - `api/_server/middleware/auth.ts`
  - `api/_server/routes/auth.ts`
  - `api/_server/routes/users.ts`
  - `src/services/api.ts`
  - `src/App.tsx`
  - `tests/securityAuditRemediation.test.ts` (test fixture updated with `sid`/`tv` claims and `Session` store)
  - `tests/phase1Vuln003JwtRevocation.test.ts` (new)
- **Exact Fixes Applied:**
  1. Added `tokenVersion Int @default(1)` to `User` and `isRevoked Boolean @default(false)`, `revokedAt DateTime?`, plus indexes (`userId`, `expiresAt`, `isRevoked`) to `Session` in `prisma/schema.prisma` and `supabase/migrations/20261215_phase1_security_remediation.sql`.
  2. Reduced access JWT and `token` cookie lifetime to **15 minutes** (`expiresIn: '15m'`, `maxAge: 15 * 60 * 1000`).
  3. Bound every issued access and refresh JWT to `{ id, email, role, sid: sessionId, tv: user.tokenVersion ?? 1 }`.
  4. Removed `tokenAuthCache` caching inside `authenticate`; every request now validates `sid`, `tokenVersion`, `accountStatus` (including `SUSPENDED`), and live database `Session` state (`userId` ownership, `!isRevoked && !revokedAt`, non-expiry), with graceful `42703` fallback if the SQL migration is pending during rollout.
  5. Updated `POST /api/auth/logout` to revoke **only** the current `sid` session; `POST /api/auth/logout-all`, password change/reset, role change, deactivation, and suspension bump `User.tokenVersion` and delete all user `Session` rows.
  6. Kept rotating HttpOnly refresh cookies (`POST /api/auth/refresh`) preserving `sid` via optimistic locking; added proactive client refresh in `src/services/api.ts` (within 30s of expiry) and `src/App.tsx` (60s before `exp`) so interactive sessions stay seamless with 15-minute access tokens.
- **Tests & Results (`tests/phase1Vuln003JwtRevocation.test.ts`):** **3/3 subtests passed**
  - Access JWT `exp - iat === 900s` (15m) with `sid` & `tv`; legacy/crafted tokens without `sid` rejected (`401`); refresh rotates `refreshToken` while keeping `sid`.
  - Plain logout invalidates only the logged-out session while a second active session stays valid (`200`); `logout-all` invalidates all sessions (`401`).
  - Password change, deactivation, suspension, and role change invalidate existing tokens immediately (`401`/`403`) across independent app instances backed by the same DB.

---

### VULN-004 — HIGH: Stored XSS in Inventory Files & Unsafe URL Handling

- **Root Cause:**
  1. `POST /api/inventory/files` persisted untrusted `url` values (e.g. `javascript:alert(1)`, `data:text/html,...`, `.svg`) directly into `InventoryItem.imageUrl` without scheme or extension validation, and `GET /api/inventory/files` returned raw `imageUrl` values unsanitized.
  2. `src/components/inventory/InventoryFilesManager.tsx` rendered `file.url` unsanitized inside `<a href>`, `<img src>`, and an unsandboxed `<iframe>`, matched `.svg` as an image preview format, accepted `.svg` in file selection, and used `rel="noreferrer"` without `noopener`.
  3. `PATCH /api/users/:id` (`profileImage`), `POST`/`PATCH /api/inventory` (`imageUrl`), `POST`/`PUT`/`PATCH /api/admin/slides`, and `src/store/authStore.ts` lacked consistent rejection/sanitization for unsafe URL schemes, control characters, backslashes, and SVG/HTML extensions.
- **Files Modified:**
  - `src/lib/urlValidation.ts` (new)
  - `api/_server/utils/securityHelpers.ts`
  - `api/_server/routes/inventory.ts`
  - `api/_server/routes/users.ts`
  - `api/_server/routes/slides.ts`
  - `api/_server/services/shopStorage.ts`
  - `src/types/promotionalBanner.ts`
  - `src/types/shop.ts`
  - `src/store/authStore.ts`
  - `src/components/inventory/InventoryFilesManager.tsx`
  - `tests/phase1Vuln004XssAndUrls.test.ts` (new)
- **Exact Fixes Applied:**
  1. Created shared validator `src/lib/urlValidation.ts` allowing only `https:`/`http:` URLs (without embedded credentials) and traversal-free `/uploads/`, `/assets/`, `/images/` paths while rejecting `javascript:`, `data:`, `vbscript:`, `file:`, `blob:`, ASCII control characters, backslashes, `//` protocol-relative URLs, and dangerous browser-executable extensions (`.svg`, `.svgz`, `.html`, `.htm`, `.xhtml`, `.xml`, `.js`, `.mjs`).
  2. Enforced HTTP `400` rejection on unsafe URLs in `POST /api/inventory/files`, `PATCH /api/inventory/files/:id`, `POST /api/inventory`, `PATCH /api/inventory/:id`, `POST /api/users`, `PATCH /api/users/:id`, `POST /api/admin/slides`, `PUT`/`PATCH /api/admin/slides/:id`, and shop storage helpers, plus response sanitization on `GET /api/inventory/files` and `GET /api/users`.
  3. Hardened `InventoryFilesManager.tsx` with `sanitizeSafeFilePreviewUrl`, removed `.svg` file acceptance & regex matching, blocked unsafe URL rendering/downloads, upgraded `rel="noreferrer"` to `rel="noopener noreferrer"`, and added `sandbox=""` + `referrerPolicy="no-referrer"` to preview `<iframe>`.
  4. Hardened `authStore.ts` (`setAuth`, `updateUser`, `onRehydrateStorage`) to strip unsafe `profileImage` URLs.
- **Tests & Results (`tests/phase1Vuln004XssAndUrls.test.ts`):** **4/4 subtests passed**
  - URL validators block all XSS schemes, control chars, traversal, backslashes, embedded credentials, and `.svg`/`.html` paths while permitting valid HTTPS & `/uploads/` paths.
  - `authStore` strips malicious `profileImage` URLs.
  - `InventoryFilesManager` verification confirms zero `.svg` matching, `rel="noopener noreferrer"`, `sandbox=""` iframe isolation, and `sanitizeSafeFilePreviewUrl` guarding all `<a>`/`<img>`/`<iframe>` sinks.
  - API routes return `400` on unsafe URLs with zero rows written, and strip legacy unsafe URLs on read.

---

### VULN-006 — HIGH: Device Ban Enforcement Bypass

- **Root Cause:**
  1. `authenticate` (`api/_server/middleware/auth.ts`) only checked `ApprovedDevice` when the client sent `x-device-identifier` (header, body, or query). Omitting or spoofing/rotating the header bypassed a `REVOKED` or `BLOCKED` device ban even though the server-side `Session` record stored `deviceIdentifier`.
  2. `POST /api/security/devices/:id/revoke`, `DELETE /api/security/devices/:id`, and `POST /api/security/access-requests/:id/reject` did not invalidate active `Session` records bound to the banned/deleted device.
  3. `POST /api/auth/2fa/verify` and `POST /api/auth/refresh` did not check `ApprovedDevice` status or verify session-to-device binding before issuing/rotating tokens.
- **Files Modified:**
  - `api/_server/services/sessionSecurity.ts`
  - `api/_server/middleware/auth.ts`
  - `api/_server/routes/auth.ts`
  - `api/_server/routes/security.ts`
  - `tests/phase1Vuln006DeviceBan.test.ts` (new)
- **Exact Fixes Applied:**
  1. Added `checkDeviceAuthorization` and `revokeSessionsForDevice` in `sessionSecurity.ts`.
  2. Updated `authenticate` to enforce device checks against both the server-side `sessionRow.deviceIdentifier` and any client-supplied `deviceIdentifier`. Mismatched headers or `REVOKED`/`BLOCKED` devices immediately delete the session row and return HTTP `403 DeviceBlocked`.
  3. Added device ban checks to `POST /api/auth/2fa/verify` and `POST /api/auth/refresh` (deleting banned/mismatched sessions and returning `403 DeviceBlocked`).
  4. Updated `POST /api/security/devices/:id/revoke`, `DELETE /api/security/devices/:id`, and `access-requests/:id/reject` to immediately delete bound `Session` records via `revokeSessionsForDevice`.
- **Tests & Results (`tests/phase1Vuln006DeviceBan.test.ts`):** **2/2 subtests passed**
  - Banned device fails with `403 DeviceBlocked` across matching banned header, **omitted header**, and **spoofed/rotated header**, as well as `/api/auth/refresh`, while another approved device for the same user continues working (`200`).
  - Admin device revoke/delete immediately invalidates active access & refresh tokens and blocks `POST /api/auth/2fa/verify` (`403 DeviceBlocked`).

---

## 3. Vercel Serverless Startup Investigation (`api/index.js` & `api/track.ts`)

- **Confirmed Findings:**
  1. `api/_server/config/supabase.ts` enforces fail-closed production validation (`NODE_ENV === 'production' || VERCEL === '1'`) requiring non-placeholder `JWT_SECRET` (>= 32 chars), `REFRESH_SECRET` (>= 32 chars and distinct from `JWT_SECRET`), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `SUPABASE_ANON_KEY`.
  2. Missing or weak `JWT_SECRET` / `REFRESH_SECRET` in Vercel Production throws `[FATAL SECURITY CONFIG] Production startup aborted` at cold start of `/api/index.js`, causing `FUNCTION_INVOCATION_FAILED` across Express routes while standalone `api/track.ts` remains independent (only needing `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`).
  3. All fail-closed security guards in `api/_server/config/supabase.ts` and `api/track.ts` were verified intact with zero hardcoded production fallback secrets, and `/api/index.js` was rebuilt cleanly via `npm run build`.
- **Required Vercel Production Environment Variables Setup:**
  Configure in **Vercel Dashboard -> Project Settings -> Environment Variables (Scope: Production)** before deploying:
  - `JWT_SECRET` — Cryptographically random `>= 64` char secret (e.g. `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`)
  - `REFRESH_SECRET` — Distinct `>= 64` char secret (MUST differ from `JWT_SECRET`)
  - `SUPABASE_URL` & `VITE_SUPABASE_URL` — Project Supabase URL (`https://<ref>.supabase.co`)
  - `SUPABASE_ANON_KEY` & `VITE_SUPABASE_ANON_KEY` — Project public anon key
  - `SUPABASE_SERVICE_ROLE_KEY` — Server-only Supabase service-role key (never prefix with `VITE_`)
  - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (or `CLOUDINARY_URL`) — Required for production uploads
  - `APP_URL` — Canonical site origin (`https://www.mobiletechnologystation.com.np`)
  - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` — Required for 2FA & password recovery emails

---

## 4. Database Schema Migration Instructions

No SQL was executed against the live production database. Before deploying Phase 1 code to production, inspect and apply `supabase/migrations/20261215_phase1_security_remediation.sql`:

```sql
ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "tokenVersion" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "Session"
  ADD COLUMN IF NOT EXISTS "isRevoked" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS "revokedAt" TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS "Session_userId_idx" ON "Session" ("userId");
CREATE INDEX IF NOT EXISTS "Session_expiresAt_idx" ON "Session" ("expiresAt");
CREATE INDEX IF NOT EXISTS "Session_isRevoked_idx" ON "Session" ("isRevoked");
```

Note: `prisma/schema.prisma` is synced with these fields. Backward-compatible `42703` fallback guards remain in `api/_server/middleware/auth.ts`, `api/_server/routes/auth.ts`, and `api/_server/services/sessionSecurity.ts` during rollout, but running the migration ensures full `tokenVersion` and `isRevoked` enforcement immediately.

---

## 5. Verification Matrix

| Check / Suite | Outcome | Notes |
|---|---|---|
| `npm run build` (`vite build` + `esbuild` -> `api/index.js`) | **PASS** | Rebuilt `/dist/` and `/api/index.js`; confirmed zero legacy fallback secrets in `api/index.js`. |
| `npm run lint` (`tsc --noEmit`) | **PASS** | Zero TypeScript errors across client and API server. |
| `tests/phase1Vuln001PasswordSync.test.ts` | **PASS (4/4)** | Post-final-edit run verified. |
| `tests/phase1Vuln002InventoryRename.test.ts` | **PASS (4/4)** | Post-final-edit run verified. |
| `tests/phase1Vuln003JwtRevocation.test.ts` | **PASS (3/3)** | Post-final-edit run verified. |
| `tests/phase1Vuln004XssAndUrls.test.ts` | **PASS (4/4)** | Post-final-edit run verified. |
| `tests/phase1Vuln006DeviceBan.test.ts` | **PASS (2/2)** | Post-final-edit run verified. |
| Core regression suites (`forgotPasswordRecovery`, `authSessionAndRecovery`, `dashboardNavigationAndRbac`, `trackRepairRootCauseFix`) | **PASS (48/48)** | Executed before final 9-line TS union narrowing fix; all auth/session/RBAC/tracking regressions green. |
| `tests/securityAuditRemediation.test.ts` | **9/10 PASS** | Subtests 1–9 passed; pre-existing subtest 10 checks for `supabase/migrations/20261215_security_rls_hardening.sql` (Phase 2 RLS hardening deliverable absent in baseline repo). |
| `tests/storage-fix.test.ts` | **Env-Skipped / Partial** | Pre-existing live-Supabase write tests fail with RLS `42501` in sandbox because `.env` has no `SUPABASE_SERVICE_ROLE_KEY`. |

---

## 6. Remaining Risks & Manual Pre-Deployment Actions

1. **Manual Actions Before Deploying Phase 1:**
   - Apply `supabase/migrations/20261215_phase1_security_remediation.sql` to staging/production Supabase during your maintenance window.
   - Verify all Vercel Production environment variables listed in Section 3 are saved under the `Production` scope.
   - Review PR/diff on `security/phase1-critical` before merging into your deployment branch.
2. **Remaining Risks / Phase 2 Scope (Awaiting Approval):**
   - Supabase RLS policy audit & migration (`20261215_security_rls_hardening.sql`) for direct PostgREST access.
   - Additional hardening outside Phase 1 scope (e.g., global CSP header tuning, rate-limiter persistence beyond in-memory per-instance buckets, and further low/medium findings) intentionally deferred to Phase 2 upon approval.

---

## 7. Rollback Instructions

To revert Phase 1 code changes cleanly without touching production data:
1. Checkout the baseline commit or revert the Phase 1 commits on a hotfix branch:
   ```bash
   git checkout security/phase1-critical
   git revert --no-commit 031aeba..HEAD
   ```
   Or redeploy the prior production release commit `031aeba`.
2. Database schema columns (`User.tokenVersion`, `Session.isRevoked`, `Session.revokedAt`) are strictly additive with safe defaults (`DEFAULT 1`, `DEFAULT FALSE`, `NULL`), so no destructive database rollback is required if application code is rolled back.
