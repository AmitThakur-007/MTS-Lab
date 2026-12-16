# MTS Lab — Production Security Architecture & Controls

## Overview
The **MTS Lab (Mobile Technology Station) Repair Management System** runs on an Express/TypeScript API backend backed by **Supabase PostgreSQL**, a React/Vite single-page frontend, and multi-channel notifications/storage integrations.

---

## 1. Secrets & Fail-Closed Configuration
- **No Hardcoded Secrets or Credentials**: Production startup requires valid `JWT_SECRET`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` environment variables (`api/_server/config/supabase.ts`, `api/track.ts`). No default passwords or fallback signing keys exist in application source code or test suites.
- **Session Secret Isolation**: Access tokens and refresh tokens are verified against strictly configured server secrets without insecure defaults.

---

## 2. Authentication, Sessions & 2FA Security
- **Password Hashing**: User passwords use strong per-user salted bcrypt hashes and are stripped from all user, profile, and event payloads.
- **Session-Backed Refresh Tokens**: Refresh tokens are stored in PostgreSQL (`Session.refreshToken`) as SHA-256 cryptographic digests, bound to HttpOnly cookies (`/api/auth/refresh`, `/api/auth/logout`, `/api/auth/logout-all`), and rotated on refresh. Logout, logout-all, password reset, and user deactivation immediately revoke active DB sessions.
- **CSPRNG Two-Factor Authentication**: 6-digit OTPs are generated via `crypto.randomInt(100000, 1000000)`, hashed before storage, protected by per-user verification attempt limits (lockout after repeated failures), and throttled by resend cooldowns.
- **Database-Backed Password Reset**: Reset tokens use CSPRNG randomness, single-use database persistence, and atomic consumption across stateless/serverless instances.
- **Brute-Force & Enumeration Defenses**: Login, forgot-password, reset-password, 2FA verify/resend, and public repair tracking (`/api/track`) enforce IP/email rate limiting and uniform non-enumerating responses.

---

## 3. Role-Based Access Control (RBAC) & Mass-Assignment Prevention
- **Strict Role Hierarchy**: Backend `authenticate` + `authorize(...)` guards protect operational modules (`/api/users`, `/api/security`, `/api/inventory`, `/api/battery-warranties`, `/api/repair-transfers`, `/api/repair-damage`, `/api/attendance`, `/api/jobs`, `/api/upload`, `/api/events`).
- **SUPER_ADMIN Isolation**: Only `SUPER_ADMIN` accounts can create, promote, modify, change passwords/2FA on, or disable `SUPER_ADMIN` accounts; self-promotion and unauthorized password/2FA changes are blocked server-side.
- **Customer Isolation**: `CUSTOMER` and unauthorized staff accounts are blocked from internal dashboards, bulk inventory mutations, warranty operations, transfer approvals, and file uploads.
- **Explicit Allowlists**: Mutable endpoints validate and extract allowlisted fields rather than passing raw `req.body` objects into database queries.

---

## 4. Real-Time Events, Database Isolation & Input Validation
- **Minimal Real-Time Events**: `/api/events/recent` requires authenticated staff authorization (`CUSTOMER` blocked) and emits minimal event notifications (`id`, `entity`, `action`, `timestamp`, `actorRole`) without PII, password hashes, OTP hashes, or full entity records.
- **PostgreSQL Row-Level Security (RLS) Status**:
  - *Migration Created*: `supabase/migrations/20261215_security_rls_hardening.sql` (plus read-only verification script `supabase/verification/rls_check.sql` and `SUPABASE_RLS_MANUAL_CHECKLIST.md`).
  - *Codebase Review Completed*: Inventory confirms all table reads/writes execute server-side via `service_role`, while frontend Realtime uses Broadcast channels only.
  - *Live Database Application*: **Pending supervised operator execution & verification** — do not consider live Supabase PostgreSQL tables protected until the migration is applied and verified with `rls_check.sql` and `anon` key tests.
- **Injection & XSS Defenses**:
  - PostgREST `.or()` filters sanitize search terms and reject metacharacters/operators (`sanitizePostgrestTerm` / `sanitizePostgrestLikeTerm`).
  - Uploaded images/PDFs verify MIME allowlists and binary magic bytes (SVG and HTML/script payloads rejected; UUID filenames enforced).
  - Spreadsheet exports/imports use `ExcelJS` (SheetJS `xlsx` removed) with macro-workbook rejection and formula-injection neutralization (`'=` prefixing) across backend XLSX/CSV and frontend CSV exports.
  - Print slip rendering avoids `document.write()` and strips active `<script>` / event-handler nodes using safe DOM cloning.

---

## 5. HTTP Security Headers & Audit Logging
- Express disables `X-Powered-By`, sets `trust proxy` to `1`, bounds JSON/URL-encoded payloads to `15mb`, suppresses internal stack/timing telemetry in production (`NODE_ENV=production`), and enforces `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `X-XSS-Protection: 0`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security`.
- Authentication events, role modifications, inventory actions, imports/exports, and security operations record `AuditLog` entries.
