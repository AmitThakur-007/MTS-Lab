# MTS Lab — Phase 3 Security Hardening & Production Readiness Report

- **Repository:** `AmitThakur-007/MTS-Lab`
- **Branch:** `security/phase3-hardening` (branched from baseline `f106a7c`)
- **Scope:** Phase 3 Security Remediations (`VULN-009`, `VULN-011`, `VULN-012`, `VULN-013`, `VULN-014`, `VULN-015`, `VULN-016`), Storefront & Dashboard Image Display Repair, and Vercel Serverless Readiness
- **Production Safety Compliance:** Zero SQL or migrations executed against live Supabase/PostgreSQL; zero production environment variables, Cloudinary assets, or DNS records modified; zero deployments executed; zero commits or merges to `main`; zero secrets exposed.

---

## 1. Executive Summary

| ID | Focus Area | Summary of Remediation | Verification |
|---|---|---|---|
| **VULN-009** | Account Enumeration & Recovery Abuse | Uniform HTTP `200`, identical JSON schema, anti-timing floor (`withMinimumResponseTime`), removal of masked email leaks, and per-IP/per-account PostgreSQL-backed rate limiting on auth & recovery flows | `tests/phase3SecurityAndStorage.test.ts`, `tests/forgotPasswordRecovery.test.ts` — **PASS** |
| **VULN-011** | Repair Deletion & Reopen Validation | Strict RBAC (`SUPER_ADMIN`/`ADMIN` delete; `SUPER_ADMIN`/`ADMIN`/`MANAGER` reopen), atomic `delete_repairs_atomic` & `reopen_repair_atomic` RPCs (with CAS fallback), `BatteryWarranty` / `RepairRelatedDamage` FK preservation, `DELETE_REPAIR` / `REOPEN_REPAIR` audit snapshots, and `RepairStatus` allowlists | `tests/phase3SecurityAndStorage.test.ts` — **PASS** |
| **VULN-012** | Spoofable Client IP & Serverless State | Centralized `extractTrustedClientIp` / `getTrustedClientIp` ignoring spoofed leftmost `X-Forwarded-For` claims (`x-vercel-forwarded-for` rightmost hop / `x-real-ip` / socket fallback); persistent Supabase `SecurityState` table + `consume_security_rate_limit` RPC backing distributed rate limits, inquiry deduplication, and single-use password reset token replay prevention | `tests/phase3SecurityAndStorage.test.ts` — **PASS** |
| **VULN-013** | CSP, HSTS, Security Headers & CORS | Aligned strict CSP (`object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'self'`, `form-action 'self'`, SHA-256 theme script hash, Cloudinary & Supabase HTTP/WSS), `X-Frame-Options: SAMEORIGIN`, HSTS (`max-age=31536000; includeSubDomains`), and `X-Content-Type-Options: nosniff` across `vercel.json`, `api/_server/app.ts`, and `api/track.ts`; replaced wildcard CORS on `/api/track` with `ALLOWED_CORS_ORIGINS` allowlist + `Vary: Origin` | `tests/phase3SecurityAndStorage.test.ts`, `dist/server.cjs` production smoke check — **PASS** |
| **VULN-014** | Dependency & Spreadsheet Security | Upgraded `nodemailer` to `^10.6.7` (`@types/nodemailer ^8.0.2`); hardened `ExcelJS` (`excelService.ts`) with ZIP central-directory bomb/ratio checks, macro/ActiveX/encrypted file rejection, parse timeouts, prototype-pollution key filtering (`__proto__`, `constructor`, `prototype`), and XLSX/CSV formula-injection neutralization | `tests/phase3SecurityAndStorage.test.ts`, `jsPDF` & Excel/CSV checks — **PASS** |
| **VULN-015** | Exposed Internal Errors & Correlation IDs | Centralized `sendInternalError` and Express error middleware scrubbing stack traces, SQL queries, and filesystem paths in production while emitting correlated `X-Request-Id` headers and JSON `requestId` fields (fixed `telemetryMiddleware` header overwrite mismatch) | `tests/phase3SecurityAndStorage.test.ts`, `dist/server.cjs` smoke check — **PASS** |
| **VULN-016** | Seed Credentials, Scripts & Serverless FS | Removed weak default passwords (`admin123`, `tech123`, `recep123`) from `prisma/seed.ts` (enforced `SEED_*` env vars + production execution block); scrubbed hardcoded test secrets/credentials from `scripts/*` and `tests/*`; eliminated production FS writes in serverless handlers (`app.ts`, `upload.ts`, `shopStorage.ts`, `public.ts`, etc.) | `tests/phase3SecurityAndStorage.test.ts`, `grep` & build checks — **PASS** |

---

## 2. Technical Remediation Details

### 2.1 VULN-009 — Account Enumeration & Recovery Abuse (`api/_server/routes/auth.ts`, `src/pages/ForgotPassword.tsx`)
- Audited `/api/auth/forgot-password`, `/api/auth/login`, `/api/auth/reset-password`, password change, and OTP verification endpoints.
- Standardized `/api/auth/forgot-password` to return identical HTTP `200` status and identical JSON payload across unknown emails, `CUSTOMER` accounts, `PENDING_APPROVAL`, `DISABLED`/`REJECTED`/`SUSPENDED` accounts, and active staff accounts, eliminating masked-email leaks.
- Applied `withMinimumResponseTime(..., 250)` anti-timing floor across recovery code paths and enforced distributed IP + hashed-identifier rate limits via `checkRateLimitAsync`.

### 2.2 VULN-011 — Repair Deletion & Reopen Validation (`api/_server/routes/repairs.ts`, `supabase/migrations/20261216_phase3_security_hardening.sql`)
- Restricted `DELETE /api/repairs/:id` and bulk deletion to `['SUPER_ADMIN', 'ADMIN']` and `POST /api/repairs/:id/reopen` to `['SUPER_ADMIN', 'ADMIN', 'MANAGER']`.
- Implemented PostgreSQL RPCs `delete_repairs_atomic` and `reopen_repair_atomic` (`SECURITY DEFINER`, `SET search_path = public, pg_temp`, `service_role`-only) with resilient fallback logic when the Phase 3 SQL migration has not yet been applied:
  - Deletion preserves `BatteryWarranty` and `RepairRelatedDamage` records by detaching `repairId = NULL`, cascades dependent child rows (`RepairLog`, `TechnicianNote`, `Payment`, `RepairTransferRequest`), deletes `Repair`, and logs a `DELETE_REPAIR` audit snapshot (`repairNumber`, `status`, `deviceBrand`, `deviceModel`, `branchId`, `warrantyDetached: true`).
  - Reopen validates prior status strictly against `{'CANCELLED', 'CANNOT_REPAIR'}` (`409` on invalid prior state) and validates `targetStatus` strictly against canonical active `RepairStatus` enum values (`{'PENDING', 'RECEIVED', 'DIAGNOSING', 'IN_PROCESS', 'WAITING_FOR_PARTS', 'TESTING', 'RE_PROBLEM'}` -> `400` otherwise).

### 2.3 VULN-012 — Spoofable Client IP & Serverless Security State (`api/_server/utils/securityHelpers.ts`, `api/_server/services/securityStateService.ts`)
- Replaced direct `X-Forwarded-For` leftmost header reads across routes (`auth.ts`, `public.ts`, `security.ts`, `auditService.ts`, etc.) with `getTrustedClientIp(req)` / `extractTrustedClientIp(headers, fallbackIp)`, trusting `x-vercel-forwarded-for` (rightmost hop), `x-real-ip`, Express `req.ip` (with `app.set('trust proxy', 1)`), or rightmost `x-forwarded-for` only as last resort.
- Migrated rate-limit windows, forgot-password / inquiry deduplication keys, and single-use password-reset JTI replay tracking to Supabase PostgreSQL (`SecurityState` model in `prisma/schema.prisma`, RPC `consume_security_rate_limit` in `20261216_phase3_security_hardening.sql`) behind `securityStateService.ts`.
- **Remaining benign process-local state (documented):**
  - `lastPresenceUpdateMap` in `api/_server/middleware/auth.ts` (60s throttle for non-security `lastActiveAt` / `ApprovedDevice.lastUsedAt` DB timestamps).
  - `serverCache.ts` short-lived read-through public cache (30s TTL) and `telemetryService.ts` bounded ring buffers (metrics/Web Vitals).
  - `realtimeSync.ts` SSE sliding event buffer (`events.ts`).

### 2.4 VULN-013 — CSP, HSTS, Security Headers & CORS (`vercel.json`, `api/_server/app.ts`, `api/track.ts`, `api/_server/utils/securityHelpers.ts`)
- Aligned HTTP security headers across static edge responses (`vercel.json`), Express API/SSR routes (`app.ts`), and standalone Edge/Node function `api/track.ts`:
  - `Content-Security-Policy` enforcing `default-src 'self'`, `base-uri 'self'`, `object-src 'none'`, `frame-ancestors 'self'`, `form-action 'self'`, `script-src 'self' 'sha256-JCSmAfX4Gm0p9iVHzxnhquh7WZ+x+ddmKhP+0YuUojU='` (verified exact match against built `dist/index.html` inline bootstrap theme script), `img-src 'self' data: blob: https://res.cloudinary.com https://*.supabase.co`, and `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://res.cloudinary.com https://api.cloudinary.com`.
  - Fixed `X-Frame-Options` consistently to `SAMEORIGIN` across `vercel.json`, `app.ts`, and `api/track.ts`.
  - Enforced `Strict-Transport-Security: max-age=31536000; includeSubDomains` and `X-Content-Type-Options: nosniff`.
- Replaced `Access-Control-Allow-Origin: *` in `api/track.ts` with `ALLOWED_CORS_ORIGINS`-driven origin allowlist matching + `Vary: Origin` (rejecting untrusted `OPTIONS` preflight with `403`).

### 2.5 VULN-014 — Dependency Security & Spreadsheet Validation (`package.json`, `api/_server/services/excelService.ts`, `api/_server/services/repairPriceImportExportService.ts`)
- Upgraded `nodemailer` from legacy advisory range to `^10.6.7` (with `@types/nodemailer ^8.0.2`) and updated `api/_server/services/emailService.ts` imports.
- Retained `exceljs` (`^4.4.0`, where no breaking-free upstream major replacement exists) with strict defense-in-depth compensating controls in `excelService.ts`:
  - File size ceiling (`10 MB`), ZIP `PK` magic-byte check, ZIP central directory entry count, uncompressed byte cap, and compression ratio (`> 100x`) rejection against zip bombs.
  - Immediate rejection of macro workbooks (`vbaProject.bin`), ActiveX controls (`xl/activeX`), and encrypted packages (`EncryptedPackage` / `EncryptionInfo`).
  - Timeout wrapper (`loadWorkbookWithTimeout`), worksheet/row/column caps, dangerous key stripping (`__proto__`, `constructor`, `prototype`), and cell formula-injection sanitization across XLSX & CSV exports/imports.

### 2.6 VULN-015 — Exposed Internal Errors & Correlation ID Sync (`api/_server/utils/securityHelpers.ts`, `api/_server/services/telemetryService.ts`, `api/_server/routes/*`)
- Audited route handlers (`superAdmin.ts`, `revenue.ts`, `repairs.ts`, `technicianManager.ts`, `sms.ts`, `repairPrices.ts`, `upload.ts`, and sibling routes) for raw `err.message` / stack leaks and standardized `sendInternalError(...)`.
- Fixed a correlation ID divergence bug uncovered during testing: `telemetryMiddleware` previously generated a second UUID overwriting `X-Request-Id` while `req.requestId` held the ID from `correlationIdMiddleware`. Both middlewares now share `req.requestId` identically across HTTP `X-Request-Id` response headers, server telemetry logs, and JSON error payloads.
- Scoped `/api/health` detailed memory/uptime/environment telemetry to non-production mode only.

### 2.7 VULN-016 — Seed Credentials, Scripts & Serverless FS Elimination (`prisma/seed.ts`, `scripts/*`, `api/_server/*`)
- Scrubbed weak hardcoded passwords (`admin123`, `tech123`, `recep123`) and external Unsplash product image URLs from `prisma/seed.ts`; blocked execution in production (`NODE_ENV=production` / `VERCEL=1`) and required `SEED_ADMIN_PASSWORD`, `SEED_TECH_PASSWORD`, and `SEED_RECEP_PASSWORD` environment variables.
- Scrubbed fallback signing secrets and hardcoded test operator credentials from `scripts/*.ts` and `.env.example`.
- Eliminated serverless `ENOENT` / read-only filesystem write reliance across production API handlers (documented in `VERCEL_STORAGE_FIX_REPORT.md`) and repaired storefront/dashboard image display defects across 12 UI files (documented in `IMAGE_DISPLAY_DIAGNOSTIC_REPORT.md`).

---

## 3. Verification Results

| Check | Command / Target | Outcome | Notes |
|---|---|---|---|
| TypeScript Check | `npm run lint` (`tsc --noEmit`) | **PASS (0 errors)** | Verified after all frontend & backend edits |
| Production Build | `npm run build` | **PASS** | Built `dist/`, `dist/server.cjs`, and `api/index.js` |
| Phase 3 Security & Storage Suite | `npx tsx --test tests/phase3SecurityAndStorage.test.ts` | **PASS (7/7)** | Verified `VULN-009`, `011`, `012`, `013`, `014`, `015`, `016` & UI image fixes |
| Phase 1 & 2 Security Regression Suites | `tests/phase2Vuln007RlsMigration.test.ts`, `tests/phase2Vuln008MemoryJwtAndCsrf.test.ts`, `tests/securityAuditRemediation.test.ts`, `tests/forgotPasswordRecovery.test.ts`, `tests/authSessionAndRecovery.test.ts`, `tests/phase2BackendInfra.test.ts`, `tests/productionReadiness.test.ts` | **PASS** | All core security/auth/recovery/infra suites green *(pre-existing `storage-fix.test.ts` and `superAdminLogSecurity.test.ts` write to live Supabase with anon key and hit RLS `42501` in this credential-less sandbox as expected; older pre-Phase-2 tests lacking `Session` table mocks return `401`)* |
| Production Server Smoke Test | `NODE_ENV=production node dist/server.cjs` (ephemeral non-prod test config on port `39199`) | **PASS** | `/uploads/missing.png` returned JSON `404`; `/api/nonexistent` returned JSON `404` with matching `X-Request-Id` and `requestId`; confirmed `X-Frame-Options: SAMEORIGIN`, HSTS, and exact CSP |
| CSP Inline Hash Verification | SHA-256 check on `index.html` & `dist/index.html` | **PASS** | `script[0]` matches `sha256-JCSmAfX4Gm0p9iVHzxnhquh7WZ+x+ddmKhP+0YuUojU=` identically (`script[1]` is non-executable `application/ld+json`) |
| PDF & Spreadsheet Smoke Check | `jsPDF` (`3179` bytes output), `createExcelBuffer` + `parseExcelBuffer`, `buildCsvBuffer` | **PASS** | Confirmed PDF generation, formula neutralization, and zip/macro guards |
