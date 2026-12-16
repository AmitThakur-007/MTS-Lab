# MTS Lab — Security Deployment Checklist (Phases 1–3)

Follow these steps strictly in order on **Staging** first, verify every check passes, and then repeat in a scheduled maintenance window for **Production**.

---

## 1. Pre-Deployment Preparation
- [ ] Take a fresh **Supabase PostgreSQL point-in-time / manual backup** before running any SQL migration.
- [ ] Confirm code target is built from the reviewed `security/phase3-hardening` release commit (`npm run lint`, `npm run build`, and `npx tsx --test tests/phase3SecurityAndStorage.test.ts` pass cleanly).
- [ ] Confirm no `SEED_*` variables are set in Vercel Production environment variables.

---

## 2. Database Migrations (Supabase SQL Editor — Staging First, Then Production)
Execute each migration file **in chronological order** inside the Supabase SQL Editor (or `psql` using privileged owner credentials):

1. [ ] `supabase/migrations/20261215_phase1_security_remediation.sql`
   - Adds `User.tokenVersion` and `Session.isRevoked` / `Session.revokedAt` + indexes (`VULN-003`).
2. [ ] `supabase/migrations/20261215_security_rls_hardening.sql`
   - Enables RLS across all `public` tables, restricts `anon`/`authenticated` grants, secures `SECURITY DEFINER` `search_path`, and locks storage policies (`VULN-007`).
3. [ ] `supabase/migrations/20261216_auditlog_operational_separation.sql`
   - Creates dedicated operational tables (`SystemThemeConfig`, `PromotionalBanner`, `SmsNotification`, `UploadedDocument`, `ShopCategory`, `ShopProduct`, `ShopBanner`, `ShopEnquiry`, `ShopSetting`, `ProtectedAuditEvidence`) with append-only protection triggers and idempotent data backfill (`VULN-004`).
4. [ ] `supabase/migrations/20261216_phase3_security_hardening.sql`
   - Creates `SecurityState` table + RLS (`service_role` only), `consume_security_rate_limit(...)`, `delete_repairs_atomic(...)`, and `reopen_repair_atomic(...)` RPCs (`VULN-011`, `VULN-012`).

### Read-Only Post-Migration Verification
- [ ] Run `supabase/verification/rls_check.sql` — confirm every table in `public` has `rowsecurity = true` and `SecurityState` grants are restricted to `service_role`.
- [ ] Run `supabase/verification/auditlog_reconciliation_check.sql` — confirm 100% row parity between `AuditLog` operational tags and destination tables.
- [ ] Run anonymous REST API check from `SUPABASE_RLS_MANUAL_CHECKLIST.md` (`User`, `Session`, `Repair`, `SecurityState`, `AuditLog` return empty/401/403 under `anon` key).

---

## 3. Vercel Environment Variables (Scope: Production)
Verify all required variables in **Vercel Dashboard -> Project Settings -> Environment Variables**:
- [ ] `NODE_ENV=production`
- [ ] `JWT_SECRET` (cryptographically random `>= 64` hex chars)
- [ ] `REFRESH_SECRET` (distinct `>= 64` hex chars; must differ from `JWT_SECRET`)
- [ ] `SUPABASE_URL` & `VITE_SUPABASE_URL`
- [ ] `SUPABASE_ANON_KEY` & `VITE_SUPABASE_ANON_KEY`
- [ ] `SUPABASE_SERVICE_ROLE_KEY` (server-only; never expose with `VITE_` prefix)
- [ ] `ALLOWED_CORS_ORIGINS=https://www.mobiletechnologystation.com.np,https://mobiletechnologystation.com.np` (comma-separated allowed origins for `/api/track`; add preview domains only if explicitly needed)
- [ ] `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (required for production image & PDF uploads — no local FS fallback in prod)
- [ ] `APP_URL=https://www.mobiletechnologystation.com.np`
- [ ] `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (and `SUPPORT_EMAIL` / `RESEND_API_KEY` if enabled)

---

## 4. Application Deploy & Post-Deploy Smoke Checks
- [ ] Deploy release build (`npm run build` outputs `dist/`, `dist/server.cjs`, and `api/index.js`).
- [ ] Verify HTTP headers on `https://www.mobiletechnologystation.com.np/`:
  - `Content-Security-Policy` contains `object-src 'none'`, `frame-ancestors 'self'`, `base-uri 'self'`, `form-action 'self'`, `https://res.cloudinary.com`, and `https://*.supabase.co`.
  - `X-Frame-Options: SAMEORIGIN` (no conflicting header values).
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`.
  - `X-Content-Type-Options: nosniff`.
- [ ] Verify `/api/track` CORS:
  - `OPTIONS` from `https://www.mobiletechnologystation.com.np` returns `204` with `Access-Control-Allow-Origin` & `Vary: Origin`.
  - `OPTIONS` from an untrusted origin returns `403` without `Access-Control-Allow-Origin`.
- [ ] Verify `/uploads/<missing>.png` returns JSON `404` (`NotFound`) and unknown `/api/*` returns JSON `404` with matching `X-Request-Id` header and `requestId` body field.
- [ ] Verify storefront & admin image loading:
  - Homepage hero/promo banners load Cloudinary/static assets without console CSP errors.
  - `/shop` product listing & `/shop/products/:slug` gallery images render immediately even on warm browser cache (zero `sr-only` invisibility deadlock).
  - Dashboard upload (`POST /api/upload`) returns `https://res.cloudinary.com/...` URL.
- [ ] Verify auth recovery (`POST /api/auth/forgot-password`): identical HTTP `200` message returned for both unknown emails and registered staff emails without masked email exposure.
- [ ] Trigger a deliberate invalid request / 404 and confirm zero stack traces, SQL strings, or `/var/task` paths appear in responses.
