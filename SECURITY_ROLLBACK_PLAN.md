# MTS Lab — Security Rollback Plan

Use this plan if an issue is detected after deploying `security/phase3-hardening` or applying Phase 3 database changes.

---

## 1. Severity Triage & Immediate Code Rollback (Vercel)
If regression occurs in application behavior (routing, auth, uploads, UI image rendering, or API contracts):
1. **Instant Production Rollback via Vercel:**
   - Open **Vercel Dashboard -> Deployments -> Previous Known-Good Deployment -> Promote to Production** (`< 30 seconds`, zero rebuild required).
2. **Git Branch Rollback:**
   - Because `security/phase3-hardening` contains isolated, logical commits on a dedicated branch, `main` remains untouched until explicitly merged.
   - To revert a specific Phase 3 fix on branch without losing security protections, run `git revert <commit_sha>` targeting the offending commit only.

---

## 2. Database Migration Rollback (Supabase PostgreSQL)
Note: Phase 3 backend code includes graceful fallback logic if `SecurityState`, `consume_security_rate_limit`, `delete_repairs_atomic`, or `reopen_repair_atomic` are absent. Removing Phase 3 DB objects will **not** break application reads/writes when paired with compatible code, though rate limits and repair atomic RPCs fall back to application-layer execution.

### Step 2A — Roll Back Phase 3 Objects Only
Run `supabase/migrations/ROLLBACK_20261216_phase3_security_hardening.sql` in the Supabase SQL Editor:
```sql
BEGIN;

DROP FUNCTION IF EXISTS public.reopen_repair_atomic(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.delete_repairs_atomic(TEXT[]);
DROP FUNCTION IF EXISTS public.consume_security_rate_limit(TEXT, TEXT, INTEGER, INTEGER);

DROP POLICY IF EXISTS "service_role_full_access_SecurityState" ON public."SecurityState";
DROP TABLE IF EXISTS public."SecurityState";

COMMIT;
```
**Data Impact:** Only ephemeral rate-limit sliding-window entries and expired/active reset-token JTI markers stored in `SecurityState` are removed. **Zero customer, repair, warranty, revenue, inventory, or audit data is touched.**

### Step 2B — Roll Back Phase 2 AuditLog Separation (Only If Needed)
If rolling back to pre-Phase-2 code:
- Run `supabase/migrations/ROLLBACK_20261216_auditlog_operational_separation.sql` (preserves source operational `AuditLog` entries; verify first with `supabase/verification/auditlog_reconciliation_check.sql`).

### Step 2C — Emergency CORS or CSP Header Adjustment
- **Untrusted domain false-positive on `/api/track`:** Update `ALLOWED_CORS_ORIGINS` in Vercel Environment Variables to add the legitimate domain (comma-separated) and redeploy — **no code change required** and never restore wildcard `*`.
- **Unexpected CSP block on newly onboarded media host:** Temporarily switch `Content-Security-Policy` to `Content-Security-Policy-Report-Only` in `vercel.json` / `api/_server/app.ts` while auditing the blocked directive (`report-uri` / browser DevTools Console), rather than removing `object-src 'none'` or `frame-ancestors 'self'`.

---

## 3. Post-Rollback Verification
- [ ] Confirm `/api/health` returns `200 { "status": "healthy", "database": "connected" }`.
- [ ] Confirm staff login (`/api/auth/login`) and public tracking (`/api/track`) succeed.
- [ ] Confirm `User`, `Repair`, `BatteryWarranty`, and `AuditLog` row counts match pre-deployment backup snapshot.
- [ ] Document incident cause and forward-fix plan before re-promoting Phase 3 changes.
