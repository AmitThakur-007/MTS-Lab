# MTS Lab — Phase 2 Database, RLS & Business-Data Security Remediation Report

- **Branch:** `security/phase2-database` (branched from approved Phase 1 commit `54e6164` on `security/phase1-critical`)
- **Scope:** Phase 2 Database, Row-Level Security & Business-Data Security Remediations (`VULN-007`, `VULN-004`, `VULN-008`, `VULN-010`)
- **Production Safety Compliance:** Zero SQL executed against any live Supabase/PostgreSQL database; zero production environment variables modified; zero deployment performed; zero secrets committed or exposed.

---

## 1. Executive Summary

| ID | Severity | Vulnerability | Status | Commit |
|---|---|---|---|---|
| **VULN-007** | HIGH | Supabase RLS & least-privilege hardening across all public tables, routines, and storage | **Code & Migration Complete — Live DB Pending Operator Execution** | `60a4cbd` |
| **VULN-004** | HIGH | `AuditLog` deletion destroys operational business data & ephemeral protected evidence storage | **Code & Migration Complete — Live DB Pending Operator Execution** | `6adfb08` |
| **VULN-008** | MEDIUM | Access JWT stored in `localStorage` & missing Origin/Referer/Header CSRF hardening | **Fixed & Verified** | `054bbf7` |
| **VULN-010** | MEDIUM | Attendance approval workflow lacked dual-control, atomic state locking, allowlists, and Manager NPT window enforcement | **Fixed & Verified** | `5c2d784` |

---

## 2. Detailed Vulnerability Remediation

### VULN-007 — HIGH: Supabase RLS Hardening

- **Root Cause:**
  1. `.gitignore` excluded migration SQL files (`*.sql`), preventing version-controlled database security migrations.
  2. Public PostgreSQL tables, sequences, routines, and Supabase Storage buckets lacked a unified, auditable RLS and least-privilege grant baseline derived from `prisma/schema.prisma`.
  3. Any `SECURITY DEFINER` routines require explicit `search_path` hardening (`SET search_path = public, pg_temp`) and strict `EXECUTE` grant scoping.
- **Files Created / Modified:**
  - `.gitignore` (narrowed rules with `!supabase/migrations/*.sql` and `!supabase/verification/*.sql`)
  - `supabase/migrations/20261215_security_rls_hardening.sql` (new)
  - `supabase/verification/rls_check.sql` (new — strictly read-only)
  - `SUPABASE_RLS_MANUAL_CHECKLIST.md` (new)
  - `SECURITY.md`
  - `SECURITY_CHECKLIST.md`
  - `tests/phase2Vuln007RlsMigration.test.ts` (new)
- **Exact Fixes Applied:**
  1. Enabled RLS across all PostgreSQL tables defined in `prisma/schema.prisma`, preserving full `service_role` backend access while preventing direct anonymous exposure of sensitive internal tables (`User`, `Session`, `OtpToken`, `PasswordResetToken`, `AuditLog`, `ProtectedAuditEvidence`, `Repair`, `RevenueLedger`, `Attendance`, etc.).
  2. Preserved legitimate public/storefront/customer functionality through scoped policies and backend API mediation (public repair tracking via `/api/track` + service-role backend, public shop catalog/banners/slides).
  3. Audited and restricted `SECURITY DEFINER` functions, sequences, and storage bucket policies in `20261215_security_rls_hardening.sql`.
  4. Created read-only `supabase/verification/rls_check.sql` inspecting RLS status, policies, table/sequence grants, functions, `SECURITY DEFINER` routines, and storage policies, plus manual `anon`-key verification steps in `SUPABASE_RLS_MANUAL_CHECKLIST.md`.
  5. Updated `SECURITY.md` and `SECURITY_CHECKLIST.md` to explicitly distinguish **Migration Created**, **Reviewed**, and **Applied to Live DB** (never claiming the live DB is protected prior to supervised execution).

---

### VULN-004 — HIGH: AuditLog Deletion Destroys Operational Business Data

- **Root Cause:**
  1. Operational records — Shop settings/categories/products/banners/enquiries (`SHOP_*`), Promotional Banners (`PROMO_*`), System Theme configuration (`SYSTEM_THEME_*`), SMS notification logs (`SMS_*`), and Uploaded Document records (`DOCUMENT_UPLOAD`) — were persisted inside `AuditLog`.
  2. Log purge and bulk delete flows in `logDeletionService.ts` could wipe these operational business records when administrators ran "Clear All Logs" or purged log history.
  3. Protected evidence relied on local ephemeral JSON storage instead of durable append-only PostgreSQL persistence suitable for Vercel serverless instances.
- **Files Created / Modified:**
  - `prisma/schema.prisma`
  - `supabase/migrations/20261216_auditlog_operational_separation.sql` (new)
  - `supabase/migrations/ROLLBACK_20261216_auditlog_operational_separation.sql` (new)
  - `supabase/verification/auditlog_reconciliation_check.sql` (new — strictly read-only)
  - `api/_server/services/logDeletionService.ts`
  - `api/_server/services/protectedAuditStorage.ts`
  - `api/_server/services/shopStorage.ts`
  - `api/_server/services/promotionalBannersStorage.ts`
  - `api/_server/services/smsStorage.ts`
  - `api/_server/services/systemThemeService.ts`
  - `api/_server/routes/upload.ts`
  - `api/_server/routes/superAdmin.ts`
  - `tests/phase2Vuln007RlsMigration.test.ts` (updated to validate all Prisma models across all forward migrations)
  - `tests/phase2Vuln004AuditLogSeparation.test.ts` (new)
- **Exact Fixes Applied:**
  1. Immediately shielded operational records in `logDeletionService.ts`: log clear/bulk/single delete flows strictly exclude operational resource/action tags (`SHOP_*`, `PROMO_*`, `SYSTEM_THEME_*`, `SMS_*`, `DOCUMENT_UPLOAD`).
  2. Added dedicated PostgreSQL tables and Prisma models (`SystemThemeConfig`, `PromotionalBanner`, `SmsNotification`, `UploadedDocument`, `ShopCategory`, `ShopProduct`, `ShopBanner`, `ShopEnquiry`, `ShopSetting`, and append-only `ProtectedAuditEvidence`).
  3. Created idempotent forward migration `20261216_auditlog_operational_separation.sql` (`ON CONFLICT DO NOTHING`, preserving source `AuditLog` rows and original identifiers/timestamps), documented rollback script `ROLLBACK_20261216_auditlog_operational_separation.sql`, and read-only reconciliation query `auditlog_reconciliation_check.sql`.
  4. Added database-level append-only triggers (`BEFORE UPDATE OR DELETE`) on `ProtectedAuditEvidence` so evidence records survive serverless restarts and cannot be altered or purged.
  5. Migrated `shopStorage.ts`, `promotionalBannersStorage.ts`, `smsStorage.ts`, `systemThemeService.ts`, `upload.ts`, `superAdmin.ts`, and `protectedAuditStorage.ts` to read/write the dedicated operational tables while preserving existing API response shapes and audit UI behavior.

---

### VULN-008 — MEDIUM: Access JWT Stored in `localStorage` & CSRF Hardening

- **Root Cause:**
  1. `src/store/authStore.ts` persisted `token` (access JWT) and `refreshToken` inside `localStorage` (`mts-auth-storage`), and `src/services/realtime.ts` and `src/pages/dashboard/ManagerDashboard.tsx` read raw tokens from `localStorage`, increasing XSS token theft surface.
  2. Cookie-authenticated state-changing endpoints needed strict server-side `Origin`/`Referer`/`Sec-Fetch-Site`/`X-Requested-With` CSRF enforcement and properly path-scoped `HttpOnly` auth cookies.
- **Files Created / Modified:**
  - `src/store/authStore.ts`
  - `src/App.tsx`
  - `src/services/api.ts`
  - `src/services/realtime.ts`
  - `src/pages/dashboard/ManagerDashboard.tsx`
  - `api/_server/utils/securityHelpers.ts`
  - `api/_server/app.ts`
  - `api/_server/routes/auth.ts`
  - `tests/phase2Vuln008MemoryJwtAndCsrf.test.ts` (new)
- **Exact Fixes Applied:**
  1. Changed Zustand `persist` `partialize` in `src/store/authStore.ts` to persist `{ user: state.user }` only; `token` and `refreshToken` remain strictly in memory and any legacy `localStorage` keys (`token`, `auth_token`, nested tokens in `mts-auth-storage`) are scrubbed on rehydration and logout.
  2. Updated `ProtectedRoute` in `src/App.tsx` and 401 recovery in `src/services/api.ts` to silently rehydrate an in-memory access JWT via `POST /api/auth/refresh` using the `HttpOnly` refresh cookie across page reloads.
  3. Removed all `localStorage` JWT reads from `src/services/realtime.ts` and `src/pages/dashboard/ManagerDashboard.tsx` (now uses `useAuthStore.getState().token` and `api.download(...)`).
  4. Added `X-Requested-With: XMLHttpRequest` across authenticated API client requests and mounted server-side `csrfProtectionMiddleware` (`verifyCsrfProtection`) on `/api` before all routes to reject `Sec-Fetch-Site: cross-site`, mismatched/null `Origin`/`Referer`, and unverified cookie-authenticated unsafe mutations (`POST`/`PUT`/`PATCH`/`DELETE`).
  5. Scoped `HttpOnly`, `SameSite=Lax` auth cookies in `api/_server/routes/auth.ts` (`token` to `path: '/api'`, `refreshToken` to `path: '/api/auth'`) and cleared scoped + legacy `/` paths cleanly on `/logout` and `/logout-all`.

---

### VULN-010 — MEDIUM: Attendance Approval Security

- **Root Cause:**
  1. `POST /api/attendance/pending-requests/:id/approve` and `/reject` lacked self-approval/self-rejection prohibition (`existing.userId === currentUser.id`), lacked `status === 'PENDING'` guardrails, lacked Manager NPT window enforcement (`10:00–10:45 AM Asia/Kathmandu`), accepted unvalidated target statuses (`status as any`), and used non-atomic read-then-write updates vulnerable to concurrent approval/rejection races.
  2. `POST /api/attendance/mark` and `PATCH /api/attendance/:id` could be abused by a user to self-approve their own `PENDING` record or submit unvalidated status strings.
- **Files Created / Modified:**
  - `api/_server/services/attendanceStorage.ts`
  - `api/_server/routes/attendance.ts`
  - `tests/phase2Vuln010AttendanceApproval.test.ts` (new)
- **Exact Fixes Applied:**
  1. Added `processPendingAttendanceRequest` in `attendanceStorage.ts` executing an atomic conditional `UPDATE` (`eq('id', id).eq('status', 'PENDING').eq('isArchived', false).select('*')`), setting `respondedAt`, `requestStatus`, and recording `AttendanceAuditLog` only for the winning transition; losing concurrent requests receive `outcome: 'CONFLICT'` (`409 ATTENDANCE_ALREADY_PROCESSED`).
  2. Enforced dual-control self-approval/self-rejection blocks (`403 SELF_APPROVAL_PROHIBITED` / `SELF_REJECTION_PROHIBITED`) on `/pending-requests/:id/approve`, `/pending-requests/:id/reject`, and on self-owned `PENDING` records in `POST /mark` and `PATCH /:id`.
  3. Enforced `MANAGER` time-window restriction (`10:00–10:45 AM Asia/Kathmandu`) on `/pending-requests/:id/approve` and `/reject` (`403 OUTSIDE_ATTENDANCE_WINDOW`) while preserving 24/7 `ADMIN`/`SUPER_ADMIN` override capability.
  4. Enforced strict status allowlists: `['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT']` on `/approve`, `['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY']` on `/bulk-mark`, and `['PRESENT', 'ABSENT', 'LATE', 'HALF_DAY', 'PENDING', 'REJECTED']` on `/mark` and `PATCH /:id` (`400 INVALID_ATTENDANCE_STATUS` on mismatch).

---

## 3. Database Migration & Verification Artifacts (Zero Live SQL Executed)

No SQL statements have been executed against any live Supabase/PostgreSQL environment. Before deploying Phase 2 code, review and apply in order during a supervised maintenance window:

1. **RLS Hardening Migration:** `supabase/migrations/20261215_security_rls_hardening.sql`
2. **AuditLog Operational Separation Migration:** `supabase/migrations/20261216_auditlog_operational_separation.sql`
   - Rollback reference (if needed): `supabase/migrations/ROLLBACK_20261216_auditlog_operational_separation.sql`
3. **Read-Only Post-Migration Verification Queries:**
   - `supabase/verification/rls_check.sql` (verifies RLS enabled, policies, grants, sequences, routines, and `SECURITY DEFINER` `search_path`)
   - `supabase/verification/auditlog_reconciliation_check.sql` (reconciles source `AuditLog` counts/records against destination operational tables)
4. **Manual Anon-Key Checklist:** `SUPABASE_RLS_MANUAL_CHECKLIST.md`

---

## 4. Verification Matrix

All checks below ran cleanly after the final Phase 2 code edits:

| Check / Suite | Outcome | Details |
|---|---|---|
| `npm run lint` (`tsc --noEmit`) | **PASS** | Zero TypeScript errors across frontend and backend (`api/_server`). |
| `npm run build` (`vite build` + `esbuild`) | **PASS** | Rebuilt `/dist/`, `/dist/server.cjs`, and `/api/index.js` cleanly. |
| `tests/phase2Vuln007RlsMigration.test.ts` | **PASS** | Verifies all Prisma models across all migrations, grants, routines, and read-only verification SQL. |
| `tests/phase2Vuln004AuditLogSeparation.test.ts` | **PASS** | Verifies operational tags survive AuditLog clear/purge, idempotent SQL migration, append-only triggers, and reconciliation SQL. |
| `tests/phase2Vuln008MemoryJwtAndCsrf.test.ts` | **PASS** | Verifies zero `localStorage` JWT persistence/reads, silent refresh restoration, scoped `HttpOnly` cookies, and CSRF protections. |
| `tests/phase2Vuln010AttendanceApproval.test.ts` | **PASS (4/4)** | Verifies self-approval/rejection blocks, Manager NPT window & Admin override, status allowlists, non-PENDING guards, and atomic concurrency race (`200` + `409`). |
| Phase 1 & Core Offline Regressions (`authSessionAndRecovery`, `forgotPasswordRecovery`, `phase1Vuln001`..`006`, `attendanceResponsiveAndRbac`, `dashboardOptimizationAndAttendance`, `securityAuditRemediation`) | **PASS (86/86 total across full offline run)** | Full non-live-DB security, auth, session, attendance, RBAC, and XSS regression suite green (`86/86`, `0` failures). |

**Sandbox Environment Note:** The workspace contains `.env.example` only (no `.env` / `SUPABASE_SERVICE_ROLE_KEY`), so pre-existing live-Supabase integration specs (`storage-fix.test.ts`, etc.) cannot write directly to a live Supabase instance from this sandbox. All Phase 2 security suites validate route, middleware, storage, and SQL migration invariants using deterministic in-memory Supabase mocks without touching live production data.

---

## 5. Next Steps (Awaiting Operator Review & Approval)

- **Live DB Application:** Review and execute the Phase 2 SQL migrations and read-only verification queries against staging first, followed by production (`SUPABASE_RLS_MANUAL_CHECKLIST.md`).
- **Phase 3 Readiness:** Stopping here on branch `security/phase2-database` for operator review and explicit approval before proceeding to Phase 3.
