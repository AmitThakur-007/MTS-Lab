# Supabase RLS & Security Verification Checklist (VULN-007)

> **Migration Status Distinction**
> - **Migration Created**: YES (`supabase/migrations/20261215_security_rls_hardening.sql`)
> - **Verification Script Created**: YES (`supabase/verification/rls_check.sql`)
> - **Applied to Staging**: `[ ] Pending operator execution`
> - **Applied to Production**: `[ ] Pending operator execution — do NOT mark live DB protected until verified`

---

## 1. Access Inventory Summary

Before locking down tables, every Supabase client path in the codebase was audited:

| Surface | Key / Transport Used | Direct DB Table Access? | Verification |
|---|---|---|---|
| Express / Vercel API (`api/_server/config/supabase.ts`) | `SUPABASE_SERVICE_ROLE_KEY` | Yes (`service_role` bypasses RLS) | Preserved with explicit `GRANT ALL ... TO service_role` and `service_role` policies |
| Public Repair Tracking (`api/track.ts`) | `SUPABASE_SERVICE_ROLE_KEY` in prod | Yes (server-side only) | Production enforces `SUPABASE_SERVICE_ROLE_KEY` |
| Realtime Client (`src/lib/supabase.ts`, `src/services/realtime.ts`) | `VITE_SUPABASE_ANON_KEY` (WebSocket Broadcast) | **No** (uses `supabase.channel(...)` broadcast only) | Zero `supabase.from(...)` or `.rpc(...)` in `src/` |
| Public Storefront / Banners / Slides / Prices / Theme | Express API (`/api/public/*`, `/api/shop/public/*`, `/api/slides-cms/public`) | **No** (server-mediated) | Preserved with zero frontend disruption |
| File & Document Uploads (`api/_server/routes/upload.ts`, `shop.ts`, `slidesCms.ts`) | Cloudinary API / Local non-prod fallback | **No** Supabase Storage calls in code | Storage buckets audited separately in Step 5 |

---

## 2. Pre-Flight Backup & Staging Execution

1. **Create a database backup / snapshot** in Supabase Dashboard (**Database -> Backups**) or via `pg_dump` before running any migration.
2. **Apply on Staging First**:
   - Open Supabase **SQL Editor** on your staging project (or run via Supabase CLI `supabase db push` in staging).
   - Paste and execute `supabase/migrations/20261215_security_rls_hardening.sql`.
   - Also execute `supabase/migrations/20261216_auditlog_operational_separation.sql` (VULN-004) when deploying the full Phase 2 database release.
3. **Run Read-Only Verification**:
   - Execute `supabase/verification/rls_check.sql` in the SQL Editor.
   - Confirm:
     - Every row in Query #1 (`pg_class`) shows `rls_enabled = true` (`OK`).
     - Query #2 (`pg_policies`) shows **no** `anon`, `authenticated`, or `PUBLIC` permissive policies on application tables.
     - Query #3 (`role_table_grants`) shows **no** rows for `anon`, `authenticated`, or `PUBLIC` on `public` application tables.
     - Query #5 shows **no** `SECURITY DEFINER` custom function missing `search_path=public, pg_temp`.

---

## 3. Manual Public `anon` Key Testing (Post-Migration)

Run these checks from a terminal using your project's public `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (never use the service-role key for this test).

```bash
export SUPABASE_URL="https://<your-project-ref>.supabase.co"
export SUPABASE_ANON_KEY="<your-public-anon-key>"

# 1. Sensitive internal tables MUST return 401/403 or empty [] (0 rows exposed)
for tbl in User Session AuditLog Customer Repair Payment OTPVerification PasswordResetToken ApprovedDevice AccessRequest FixedOverheadExpense; do
  echo "=== Testing anon SELECT on $tbl ==="
  curl -s -w "\nHTTP_STATUS:%{http_code}\n" \
    "${SUPABASE_URL}/rest/v1/${tbl}?select=*&limit=5" \
    -H "apikey: ${SUPABASE_ANON_KEY}" \
    -H "Authorization: Bearer ${SUPABASE_ANON_KEY}"
done

# 2. Verify anon CANNOT insert, update, or delete records
curl -s -w "\nHTTP_STATUS:%{http_code}\n" -X POST \
  "${SUPABASE_URL}/rest/v1/AuditLog" \
  -H "apikey: ${SUPABASE_ANON_KEY}" \
  -H "Authorization: Bearer ${SUPABASE_ANON_KEY}" \
  -H "Content-Type: application/json" \
  -d '{"action":"UNAUTHORIZED_TEST","resource":"SecurityTest"}'
```

**Expected Result**:
- All `GET` calls above must return **`401` / `403` (`permission denied for table ...`)** (because table `SELECT` grants were revoked from `anon` and `authenticated`) — zero data rows may ever be returned.
- All `POST`/`PATCH`/`DELETE` calls with `anon` or a logged-in Supabase `authenticated` JWT must return **`401` / `403`**.

---

## 4. Functional Regression Checks (Application Flows)

After applying the migration on staging/production, verify these live features still work seamlessly through the Express API (`service_role`):

- [ ] Public repair tracking (`/track` -> `GET /api/track` / `POST /api/public/track`) returns sanitized repair status.
- [ ] Public storefront (`/shop` -> `/api/shop/public/catalog`, `/products/:slug`, `/banners`, `/categories`).
- [ ] Public homepage slides & promotional banners (`/api/public/slides`, `/api/promotional-banners`).
- [ ] Public repair prices & system theme (`/api/repair-prices`, `/api/public/system-theme`).
- [ ] Realtime Broadcast updates: updating a repair in staff dashboard triggers instant UI refresh via WebSocket `mts_app_db_changes` / authorized staff channel.

---

## 5. Supabase Storage & Realtime Review

1. Run Query #8 in `supabase/verification/rls_check.sql` to inspect `storage.buckets` and `storage.objects` policies.
2. Because MTS Lab uploads media to **Cloudinary**, ensure no unused public-write Supabase Storage buckets exist:
   - If any bucket exists with `public = true` unnecessarily, switch it to `public = false` unless explicitly serving public static assets.
   - Ensure `storage.objects` does **not** have permissive `INSERT`/`UPDATE`/`DELETE` policies granted to `anon` or unauthenticated callers.
3. In Supabase Dashboard -> **Authentication -> Policies** and **Database -> Security Advisor**, confirm zero warnings remain for exposed tables in `public`.

---

## 6. Sign-Off Record

- [ ] Staging SQL migration executed cleanly
- [ ] `rls_check.sql` verified clean in staging
- [ ] `anon` key `curl` tests confirmed `401`/`403` across all sensitive tables
- [ ] Production backup taken prior to apply
- [ ] Production SQL migration executed cleanly
- [ ] Production `rls_check.sql` & functional regression passed
