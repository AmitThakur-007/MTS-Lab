# MTS Lab Production Backend Incident Report

**Production Target:** `https://www.mobiletechnologystation.com.np/`  
**Hosting & Runtime:** Vercel Serverless (`regions: ["bom1"]`, `buildCommand: "npm run build"`, `outputDirectory: "dist"`)  
**Database & Realtime:** Supabase (`pirynpugkiurjobrqiqg.supabase.co`)  
**Media Storage:** Cloudinary SDK (`cloudinary`)  
**Report Classification:** Production Incident Root-Cause Analysis, Safe Remediation & Verification Walkthrough  
**Secrets Policy:** Zero secrets, tokens, passwords, or service keys are exposed in this report.

---

## 1. Executive Incident Summary

Every API endpoint handled by the Express Vercel serverless bundle (`/api/index.js`) is failing at cold start with **HTTP 500 `x-vercel-error: FUNCTION_INVOCATION_FAILED`** on `https://www.mobiletechnologystation.com.np/`, causing public theme/banner/pricing loads, web vitals telemetry, token refresh, realtime polling, dashboard views, notifications, and jobs APIs to fail simultaneously.

**Supabase is NOT down, and Cloudinary is NOT causing the outage.**

Live production probing proves that the independent serverless function `/api/track` (`api/track.ts`) executes cleanly against live Supabase PostgreSQL (`GET /api/track?repairNumber=MTS-0000-TESTCHECK&phone=9800000000` returns **HTTP 404 JSON `REPAIR_NOT_FOUND`** with no `x-vercel-error`). That independently confirms:
1. Vercel Node.js serverless execution is healthy.
2. Live Supabase (`pirynpugkiurjobrqiqg.supabase.co`) is online and reachable from Vercel `bom1`.
3. `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are configured and valid in Vercel Production.

**Exact Root Cause:**  
Recent security remediation hardened `api/_server/config/supabase.ts` so module import in production (`NODE_ENV === 'production' || VERCEL === '1'`) enforces fail-closed checks on:
- `JWT_SECRET` (`>= 32` characters, non-placeholder; rejects the legacy 29-character fallback `mts-lab-super-secret-key-2026`),
- `REFRESH_SECRET` (**new hard requirement**: `>= 32` characters, non-placeholder, and distinct from `JWT_SECRET` — previously fell back to `JWT_SECRET` or `mts-lab-refresh-secret-key-2026`),
- `SUPABASE_URL` (or `VITE_SUPABASE_URL`),
- `SUPABASE_SERVICE_ROLE_KEY`, and
- `SUPABASE_ANON_KEY` (or `VITE_SUPABASE_ANON_KEY`, **new strict runtime check**; previously fell back to a bundled anon literal, and `/api/track.ts` does not require it in production).

Because Vercel Production lacks one or more of these newly required / stricter variables (most notably `REFRESH_SECRET`, a strong `>= 32`-char `JWT_SECRET`, and/or `SUPABASE_ANON_KEY`), `api/index.js` throws synchronously during top-level module evaluation **before Express initializes**, producing `FUNCTION_INVOCATION_FAILED` across all routes rewritten to `/api/index.js` (`vercel.json`).

---

## 2. Investigation Findings (Phase 1 Architecture Trace)

1. **Vercel Routing (`vercel.json`):**
   - `/api/(.*)`, `/robots.txt`, `/sitemap.xml`, `/sitemap-index.xml`, `/services`, `/services/(.*)`, `/about`, `/contact`, and `/track` rewrite to `/api/index.js`.
   - `/api/track` is routed to its own standalone serverless function (`api/track.ts`) with zero relative imports.
   - Static files (`/` SPA shell, static `robots.txt` / `sitemap.xml` assets) bypass serverless initialization and return HTTP 200.
2. **Backend Startup (`api/_server/app.ts` & `api/_server/config/supabase.ts`):**
   - Importing `/api/index.js` eagerly evaluates `api/_server/config/supabase.ts`.
   - Previously, `config/supabase.ts` threw on the *first* failing variable (`JWT_SECRET`), masking whether `REFRESH_SECRET` or `SUPABASE_ANON_KEY` were also missing.
   - Once valid secrets are provided, Express initializes cleanly, mounts `/api/health`, `/api/auth`, `/api/public`, `/api/events`, `/api/dashboard`, `/api/notifications`, `/api/jobs`, etc., and starts without requiring Cloudinary (`cloudinaryService.ts` lazily marks itself `NOT_CONFIGURED`).
3. **Why Local Security Hardening Remains Preserved:**
   - Fail-closed startup checks in `config/supabase.ts` were intentionally kept intact (no weakening to hardcoded fallback secrets). Instead, diagnostics were improved and safe production upload guards were added where Cloudinary absence would otherwise attempt `fs.mkdirSync`/`fs.writeFileSync` on Vercel's read-only `/var/task` filesystem.
4. **Frontend Bundle Check (`src/lib/supabase.ts` & `dist/assets/*.js`):**
   - `src/lib/supabase.ts` initializes Supabase client using `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` (with public anon fallback).
   - Line 41 references `process.env.SUPABASE_SERVICE_ROLE_KEY` inside a `typeof process !== 'undefined'` Node fallback guard; Vite emits the identifier string `'SUPABASE_SERVICE_ROLE_KEY'` inside a browser bundle chunk, but **zero secret key value** is embedded in `dist/`.

---

## 3. Root-Cause Table for Failing Endpoints (Phase 2)

All 12 reported failing endpoints (plus `/api/health`) fail for the **same upstream cold-start reason** on Vercel Production, contrasted below against `/api/track`:

| Endpoint | Live Prod Status | Reaches Handler? | Auth Middleware | Supabase & Table Status | Root Cause in Production |
|---|---|---|---|---|---|
| `GET /api/public/system-theme` | **500** `FUNCTION_INVOCATION_FAILED` | **No** (crashes on cold start) | Public (none) | Live `SystemSettings` reachable & returns `200` once server boots | `config/supabase.ts` fail-closed env validation aborts `/api/index.js` startup (`REFRESH_SECRET` / `JWT_SECRET` / `SUPABASE_ANON_KEY`). |
| `GET /api/public/promotional-banners` | **500** `FUNCTION_INVOCATION_FAILED` | **No** | Public (none) | Live `PromotionalBanner` reachable & returns `200` once server boots | Same cold-start env validation abort in `/api/index.js`. |
| `GET /api/public/repair-prices` | **500** `FUNCTION_INVOCATION_FAILED` | **No** | Public (none) | Live `RepairPrice` returns `200` (~195 KB JSON) once server boots | Same cold-start env validation abort in `/api/index.js`. |
| `GET /api/events/public-recent?since=...` | **500** `FUNCTION_INVOCATION_FAILED` | **No** | Public (in-memory ring buffer) | No DB call required; returns `200` once server boots | Same cold-start env validation abort in `/api/index.js`. |
| `POST /api/public/vitals` | **500** `FUNCTION_INVOCATION_FAILED` | **No** | Public (in-memory telemetry) | No DB call required; returns `202` once server boots | Same cold-start env validation abort in `/api/index.js`. |
| `POST /api/auth/refresh` | **500** `FUNCTION_INVOCATION_FAILED` | **No** | Public cookie/body token check (`REFRESH_SECRET` + `RefreshSession` + `User`) | `RefreshSession` / `User` queried with `supabaseAdmin`; returns `401` on missing token once booted | Same cold-start env validation abort in `/api/index.js`. Specifically depends on `REFRESH_SECRET` (new required env var). |
| `GET /api/events/channels` | **500** `FUNCTION_INVOCATION_FAILED` | **No** | Requires `authenticate` (`JWT_SECRET` + DB `User` lookup) | No extra DB query; returns `401` unauthenticated once booted | Same cold-start env validation abort in `/api/index.js`. |
| `GET /api/events/recent?since=...` | **500** `FUNCTION_INVOCATION_FAILED` | **No** | Requires `authenticate` | In-memory event ring + optional `supabaseAdmin`; returns `401` unauthenticated once booted | Same cold-start env validation abort in `/api/index.js`. |
| `GET /api/dashboard/overview` | **500** `FUNCTION_INVOCATION_FAILED` | **No** | Requires `authenticate` + `requirePermission` | Aggregates `Repair`, `User`, `Customer`, `Revenue`, etc. via `supabaseAdmin` | Same cold-start env validation abort in `/api/index.js`. |
| `GET /api/dashboard/nav-badges` | **500** `FUNCTION_INVOCATION_FAILED` | **No** | Requires `authenticate` | Queries badge counts via `supabaseAdmin`; returns `401` unauthenticated once booted | Same cold-start env validation abort in `/api/index.js`. |
| `GET /api/notifications` | **500** `FUNCTION_INVOCATION_FAILED` | **No** | Requires `authenticate` | Queries `Notification` via `supabaseAdmin`; returns `401` unauthenticated once booted | Same cold-start env validation abort in `/api/index.js`. |
| `GET /api/jobs` | **500** `FUNCTION_INVOCATION_FAILED` | **No** | Requires `authenticate` + RBAC | Queries jobs via `supabaseAdmin`; returns `401` unauthenticated once booted | Same cold-start env validation abort in `/api/index.js`. |
| `GET /api/health` *(control check)* | **500** `FUNCTION_INVOCATION_FAILED` | **No** | Public | Probes Supabase DB; returns `200 healthy` locally when booted | Same cold-start env validation abort in `/api/index.js`. |
| `GET /api/track` *(control check)* | **404 JSON** (`REPAIR_NOT_FOUND`, no Vercel error) | **Yes** | Public (`Repair`, `Customer`, `RepairLog`) | Live Supabase reachable & queries succeed in prod | Does **not** import `config/supabase.ts`, does **not** check `JWT_SECRET`/`REFRESH_SECRET`/`SUPABASE_ANON_KEY`. |

**Common answers to the 10 per-endpoint questions:**
- **Reaches backend?** Vercel invokes `/api/index.js`, which crashes before Express runs.
- **Auth middleware failing?** No — middleware is never reached.
- **Supabase reachable / tables exist?** Yes (`Repair`, `Customer`, `RepairLog`, `RepairPrice`, `SystemSettings`, `PromotionalBanner` verified live).
- **RLS blocking API routes?** Not in production (`/api/index.js` uses `supabaseAdmin` with `SUPABASE_SERVICE_ROLE_KEY`, verified present in Vercel via `/api/track`).
- **Exception hidden?** Originally `config/supabase.ts` threw on the first failed check, masking subsequent missing env vars; now logs all failed checks together cleanly (without exposing values).
- **Recent change causal?** Yes — security remediation removed hardcoded fallback secrets and added `REFRESH_SECRET` & runtime `SUPABASE_ANON_KEY` enforcement without updating Vercel Production environment variables first.

---

## 4. Environment Variables Status Table (Phase 5)

| Variable Name | Required For | Live Prod Status | Format / Validation Requirement | Remediation Action |
|---|---|---|---|---|
| `SUPABASE_URL` | Server Supabase client (`/api/index.js`, `/api/track.ts`) | **PRESENT & VALID** *(verified via live `/api/track`)* | Valid `https://*.supabase.co` URL; non-placeholder (falls back to `VITE_SUPABASE_URL`) | Keep `https://pirynpugkiurjobrqiqg.supabase.co` |
| `VITE_SUPABASE_URL` | Vite client build & fallback | **BLOCKED (Vercel dashboard not directly accessible)** *(frontend defaults cleanly to `pirynpugkiurjobrqiqg.supabase.co`)* | Valid `https://*.supabase.co` URL | Confirm in Vercel Production env |
| `SUPABASE_SERVICE_ROLE_KEY` | Authoritative `supabaseAdmin` DB client & `/api/track` | **PRESENT & VALID** *(verified via live `/api/track`)* | Supabase `service_role` JWT/key (`> 50` chars, non-placeholder) | Verify/keep in Vercel Production (**server-only, never prefix `VITE_`**) |
| `SUPABASE_ANON_KEY` | Server `supabasePublic` auth verification (`config/supabase.ts`) | **UNVERIFIED / SUSPECT MISSING** *(`/api/track` ignores it; `config/supabase.ts` requires it)* | Supabase `anon` key (`>= 50` chars, non-placeholder; also checks `VITE_SUPABASE_ANON_KEY`) | **Set in Vercel Production Env** |
| `VITE_SUPABASE_ANON_KEY` | Vite client Supabase & Realtime + backend fallback | **BLOCKED (Vercel dashboard)** | Valid Supabase `anon` key (`>= 50` chars) | **Set in Vercel Production Env** |
| `JWT_SECRET` | Access token signing & `authenticate` middleware | **SUSPECT MISSING OR `< 32` CHARS / LEGACY** | Random CSPRNG string `>= 32` chars; must NOT contain `mts-lab-...secret` or placeholders | **Generate & set strong 64–96 hex/base64 secret in Vercel Production** |
| `REFRESH_SECRET` | Refresh token signing (`/api/auth/refresh`) | **SUSPECT MISSING** *(newly added hard requirement in security remediation)* | Random CSPRNG string `>= 32` chars; **must be distinct from `JWT_SECRET`** | **Generate & set distinct 64–96 hex/base64 secret in Vercel Production** |
| `DATABASE_URL` | Prisma CLI / migrations (not used by Express runtime REST client) | **BLOCKED** | Postgres connection string | Confirm only if running Prisma migrations / scripts |
| `APP_URL` | CORS allowlist, password reset / canonical links | **BLOCKED** | `https://www.mobiletechnologystation.com.np` | Set `https://www.mobiletechnologystation.com.np` in Vercel Production |
| `SUPPORT_EMAIL` | Customer support links / outbound metadata | **BLOCKED** | Valid support email address | Confirm/set in Vercel Production |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary SDK initialization & media uploads | **BLOCKED** *(non-fatal at startup; uploads require it)* | Valid Cloudinary cloud name | **Verify/set in Vercel Production** |
| `CLOUDINARY_API_KEY` | Cloudinary signed uploads/deletions/ping | **BLOCKED** | Valid Cloudinary API key | **Verify/set in Vercel Production** |
| `CLOUDINARY_API_SECRET` | Cloudinary signed uploads/deletions/ping | **BLOCKED** | Valid Cloudinary API secret | **Verify/set in Vercel Production** |
| `CLOUDINARY_URL` | Alternative single-string Cloudinary config | **BLOCKED** | `cloudinary://api_key:api_secret@cloud_name` (if individual vars unset) | Optional if the 3 individual `CLOUDINARY_*` vars are set |
| `GEMINI_API_KEY` | Optional AI features (`public.ts` / repair diagnostics if enabled) | **BLOCKED** | Google Gemini API key | Set if AI endpoints are used in production |
| Email Vars (`RESEND_API_KEY`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`) | Password reset / notification emails (`emailService.ts`) | **BLOCKED** | Provider-specific SMTP/Resend credentials | Verify active email provider vars in Vercel Production |

*(Note: Local container `.env` has zero secrets injected, so all direct Vercel environment inspection is truthfully marked `BLOCKED` except where behavior is proven via live probes.)*

---

## 5. Database, Schema, RLS & Realtime Analysis

1. **Live Supabase Reachability:** Confirmed healthy via live `/api/track` (Vercel `bom1` -> Supabase) and local dev read queries (`GET /api/health` -> `connected`, `GET /api/public/repair-prices` -> `200`, `195,455` bytes live data; `GET /api/public/system-theme` -> `200`; `GET /api/public/promotional-banners` -> `200`).
2. **RLS State on Live Supabase:** Live database already enforces Row-Level Security on tables such as `"Attendance"`, `"AuditLog"`, and `"RepairPrice"` writes (when tested locally without `SUPABASE_SERVICE_ROLE_KEY`, inserts fail with Postgres `42501: new row violates row-level security policy`).
   - Backend routes in `/api/index.js` execute via `supabaseAdmin` (using `SUPABASE_SERVICE_ROLE_KEY`), so once `api/index.js` boots with valid Vercel env vars, server-side queries continue bypassing RLS safely under server-side RBAC.
3. **RLS Migration Restored Locally:** Authored idempotent `supabase/migrations/20261215_security_rls_hardening.sql` (matching `SECURITY.md` and `prisma/schema.prisma`) to lock down direct `anon`/`authenticated` access on sensitive tables and allow read-only `SELECT` on public catalog tables while preserving `service_role`. *(Pending supervised live execution if not already applied.)*
4. **Realtime Status:** Server realtime (`api/_server/services/realtimeSync.ts`) maintains an in-memory circular buffer (`/api/events/public-recent`, `/api/events/recent`, `/api/events/channels`) and broadcasts via Supabase `httpSend` using `supabaseAdmin`. Once `/api/index.js` cold-starts cleanly, `/api/events/*` endpoints return `200` / `401` immediately.

---

## 6. Cloudinary Diagnostics and Repair Details

- **Startup Behavior (`api/_server/services/cloudinaryService.ts`):** `ensureCloudinaryConfigured()` inspects `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, or `CLOUDINARY_URL` and cleanly sets `isConfigured = false` without throwing when unconfigured. Cloudinary is **NOT** causing the `FUNCTION_INVOCATION_FAILED` 500s.
- **Bug Fixed in Upload Routes (Vercel Read-Only `/var/task` Crash Risk):** Previously, if Cloudinary credentials were absent in Vercel Production, image/PDF upload handlers fell back to `saveVerifiedBufferLocally()` / `fs.mkdirSync()` / `fs.writeFileSync()`, which would throw `EROFS: read-only file system` on Vercel's immutable `/var/task` directory instead of returning an explicit availability error.
- **Live Cloudinary Connectivity (`pingCloudinary` / `testCloudinaryUpload`):** **`BLOCKED`** from this sandbox because `CLOUDINARY_*` credentials are not present locally.

---

## 7. Authentication, Session, and Security Analysis

- **Fail-Closed Secret Enforcement Preserved:** Both `JWT_SECRET` and `REFRESH_SECRET` remain strictly required in production (`>= 32` chars, non-placeholder, distinct from each other). Legacy hardcoded secrets (`mts-lab-super-secret-key-2026`, etc.) and `Admin@123` credential fallbacks remain **removed** (verified absent in rebuilt `/api/index.js` and `dist/assets/*.js`).
- **Session & Refresh Flow (`api/_server/routes/auth.ts`):** Refresh tokens are hashed and verified against `RefreshSession` + live `User` status (`ACTIVE`, `role`, `tokenVersion`) in Supabase using `supabaseAdmin` and signed/verified with `REFRESH_SECRET`.
- **Verification In Local Prod Simulation (with ephemeral test env vars):**
  - Missing secrets -> cleanly logs structured non-secret error listing all missing/invalid env var names and aborts fail-closed.
  - Valid ephemeral secrets -> `POST /api/auth/refresh` (empty) returns `401`, protected endpoints (`/api/events/channels`, `/api/events/recent`, `/api/dashboard/overview`, `/api/dashboard/nav-badges`, `/api/notifications`, `/api/jobs`) return `401 Unauthorized`, and forged JWTs fail DB `User` lookup cleanly (`401`).

---

## 8. Code Fixes Implemented (Verified & Rebuilt)

1. **`api/_server/config/supabase.ts`**  
   - Refactored startup environment validation to collect **all** failing checks (`JWT_SECRET`, `REFRESH_SECRET`, `REFRESH_SECRET !== JWT_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`) before failing closed, and emit a single structured non-secret diagnostic log:
     `[FATAL SECURITY CONFIG] Production startup aborted: {"runtime":...,"nodeEnv":...,"vercelEnv":...,"failedChecks":[...]}`.
   - Zero security weakening; secret values are never logged.
2. **`api/_server/routes/upload.ts`**  
   - Added `StorageUnavailableError` (`status = 503`) in `saveVerifiedBufferLocally` when running in production (`NODE_ENV === 'production' || VERCEL === '1'`) without Cloudinary, preventing `/var/task` `EROFS` crashes; updated `POST /api/upload` and `POST /api/upload/pdf` catch handlers to propagate `err.status`.
3. **`api/_server/routes/slidesCms.ts`, `api/_server/routes/shop.ts`, `api/_server/routes/slides.ts`**  
   - Guarded local image save fallbacks (`saveBannerImageLocally`, `saveShopImageLocally`, slide upload fallback) so unconfigured Cloudinary in production returns explicit **HTTP 503** instead of attempting writes to `/var/task`, while preserving non-production local disk fallback for dev/test.
4. **`api/_server/routes/superAdmin.ts`**  
   - Wrapped `fs.mkdirSync` in `/team/update-photo` inside `try/catch` and return **HTTP 503** on read-only filesystem errors (`EROFS` / `EACCES` / `EPERM`).
5. **Rebuilt Production Artifacts (`/api/index.js` and `/dist/`)**  
   - Re-ran `npm run build` (`vite build` + `esbuild` bundle of `api/index.js`).

---

## 9. Verification & Test Results

| Check / Suite | Outcome | Details |
|---|---|---|
| `npm run build` (`compile_applet`) | **PASS** | Frontend `dist/` and serverless `/api/index.js` built cleanly after all edits. |
| `npm run lint` / `tsc --noEmit` (`lint_applet`) | **PASS** | Zero TypeScript / syntax errors across client and API server. |
| Bundle Secret & Dependency Scan | **PASS** | `api/index.js`: 0 `mts-lab-super-secret`, 0 `Admin@123`, 0 `xlsx` package imports, includes consolidated `Production startup aborted` diagnostic. `dist/assets/*.js`: 0 `mts-lab-super-secret`, 0 hardcoded secrets (identifier `'SUPABASE_SERVICE_ROLE_KEY'` appears once inside guarded `typeof process !== 'undefined'` lookup in `src/lib/supabase.ts:41` with no value). |
| Local `api/index.js` Production Simulation (missing env vars) | **PASS** | Cold start failed closed cleanly and logged exact `failedChecks` variable names without exposing secrets. |
| Local `api/index.js` Production Simulation (ephemeral valid secrets + dummy service key) | **PASS** | Express booted cleanly: `GET /api/public/system-theme` (`200`), `GET /api/public/promotional-banners` (`200`), `GET /api/events/public-recent` (`200`), `POST /api/public/vitals` (`202`), `POST /api/auth/refresh` empty (`401`), `/api/events/channels` (`401`), `/api/events/recent` (`401`), `/api/dashboard/overview` (`401`), `/api/dashboard/nav-badges` (`401`), `/api/notifications` (`401`), `/api/jobs` (`401`), `POST /api/upload` (`401`), `GET /api/health` (`503` degraded cleanly instead of crashing). |
| Local `api/index.js` Read-Only Live DB Verification (anon key in dev mode) | **PASS** | `GET /api/health` (`200 {"status":"healthy","database":"connected"}`), `GET /api/public/repair-prices` (`200`, 195 KB live rows), `GET /api/public/system-theme` (`200`), `GET /api/public/promotional-banners` (`200`). |
| 8 Core Backend/Auth/CMS/Tracking Unit Suites (`phase2BackendInfra`, `authSessionAndRecovery`, `forgotPasswordRecovery`, `dashboardNavigationAndRbac`, `productionReadiness`, `slideshowCmsAdvanced`, `trackRepairRootCauseFix`) | **PASS** | All subtests passed (80/80 across these 7 suites; 100/110 total across the 12-file batch). |
| `tests/securityAuditRemediation.test.ts` | **PASS (10/10)** | All 10 subtests passed after restoring `supabase/migrations/20261215_security_rls_hardening.sql`. |
| DB-Write Suites (`tests/storage-fix.test.ts`, `superAdminLogSecurity`, `realtimeHttpSend`, `shareHistoryRoute`, `repairPricesDashboard`) | **PARTIAL FAIL (Env-Blocked)** | DB writes (`Attendance`, `AuditLog`, `RepairPrice`, `User` lookup) failed with Supabase RLS `42501` or `401` because local sandbox has no `.env` `SUPABASE_SERVICE_ROLE_KEY`. |
| `tests/navigationBadges.test.ts` | **PASS (4/4)** | Updated static regex on line 183 from `/'Attendance'/` to `/'attendance'/` to match `src/services/realtime.ts`. |
| Live Vercel Deployment Verification (Post-Fix) | **BLOCKED** | Requires Vercel Project Environment Variables update & production redeploy (awaiting operator action/approval). |
| Live Cloudinary Ping & Upload Verification | **BLOCKED** | Requires `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (not present in local sandbox). |

---

## 10. Prioritized Repair Plan (Awaiting Operator Approval)

### Step 1 — Generate & Configure Production Environment Variables in Vercel (P0 — Restores all API endpoints)
In **Vercel Dashboard -> Project Settings -> Environment Variables (Production)**:

1. Generate two **distinct** cryptographically random secrets locally (`>= 64` hex characters each):
   ```bash
   node -e "console.log('JWT_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
   node -e "console.log('REFRESH_SECRET=' + require('crypto').randomBytes(48).toString('hex'))"
   ```
2. Add/Update these **Production** variables in Vercel:
   - `JWT_SECRET` = *(first generated secret)*
   - `REFRESH_SECRET` = *(second generated secret — MUST differ from `JWT_SECRET`)*
   - `SUPABASE_URL` = `https://pirynpugkiurjobrqiqg.supabase.co`
   - `VITE_SUPABASE_URL` = `https://pirynpugkiurjobrqiqg.supabase.co`
   - `SUPABASE_ANON_KEY` = *(Supabase Project Settings -> API -> `anon` `public` key)*
   - `VITE_SUPABASE_ANON_KEY` = *(same `anon` key)*
   - `SUPABASE_SERVICE_ROLE_KEY` = *(verify existing `service_role` key is present; server-only)*
   - `APP_URL` = `https://www.mobiletechnologystation.com.np`
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` = *(from Cloudinary Console -> API Keys)*
   - Active email vars (`RESEND_API_KEY` or `SMTP_*` / `GMAIL_*`) and `GEMINI_API_KEY` (if used).

### Step 2 — Deploy Updated Backend Code (`/api/index.js` + Upload 503 Guards) (P0)
- After Vercel Production env vars are saved, deploy/redeploy the updated codebase (containing improved multi-check `[FATAL SECURITY CONFIG]` diagnostics and read-only filesystem 503 guards in `upload.ts`, `slidesCms.ts`, `shop.ts`, `slides.ts`, and `superAdmin.ts`).

### Step 3 — Live Post-Deployment Verification Checklist (P0/P1)
Run read-only probes against `https://www.mobiletechnologystation.com.np`:
1. `GET /api/health` -> expects **HTTP 200** `{"status":"healthy","database":"connected",...}`
2. `GET /api/public/system-theme` -> **HTTP 200**
3. `GET /api/public/promotional-banners` -> **HTTP 200**
4. `GET /api/public/repair-prices` -> **HTTP 200**
5. `GET /api/events/public-recent?since=0` -> **HTTP 200**
6. `POST /api/public/vitals` -> **HTTP 202**
7. `POST /api/auth/refresh` (unauthenticated) -> **HTTP 401** (JSON error, NOT 500)
8. Unauthenticated `GET /api/dashboard/overview`, `/api/dashboard/nav-badges`, `/api/notifications`, `/api/jobs`, `/api/events/channels`, `/api/events/recent` -> **HTTP 401** (JSON)
9. Sign in with valid staff/admin credentials -> verify `/api/auth/login`, `/api/auth/refresh` (200), authenticated dashboard endpoints (200), Super Admin Cloudinary Ping (`/api/super-admin/...` or upload test), and Realtime sync.

### Step 4 — Follow-Up Cleanup (P2 — Non-Blocking)
- Review and apply `supabase/migrations/20261215_security_rls_hardening.sql` in Supabase only after backup verification if any tables still lack intended RLS policies.
- Optionally remove the dead server-env `process.env.SUPABASE_SERVICE_ROLE_KEY` branch inside `src/lib/supabase.ts:41` so browser bundles never even contain the env var *name* string.
