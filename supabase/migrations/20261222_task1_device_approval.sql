-- Task 1: Strict Device Approval Flow (PENDING status + index)
-- Additive, idempotent migration. Apply BEFORE deploying updated API code.
-- Untested against live PostgreSQL in this environment (no local psql available).
--
-- IMPORTANT PRE-CUTOVER CHECK (RUN MANUALLY, READ-ONLY):
-- Before deploying Task 1 backend enforcement, preview any active sessions whose
-- deviceIdentifier is NULL or lacks an APPROVED ApprovedDevice row:
--
--   SELECT s.id AS session_id,
--          s."userId",
--          u.email,
--          u.role,
--          s."deviceIdentifier",
--          ad.status AS device_status,
--          s."expiresAt"
--     FROM public."Session" s
--     JOIN public."User" u ON u.id = s."userId"
--     LEFT JOIN public."ApprovedDevice" ad
--       ON ad."userId" = s."userId"
--      AND ad."deviceIdentifier" = s."deviceIdentifier"
--    WHERE COALESCE(s."isRevoked", FALSE) = FALSE
--      AND s."revokedAt" IS NULL
--      AND s."expiresAt" > NOW()
--      AND (
--        s."deviceIdentifier" IS NULL
--        OR BTRIM(s."deviceIdentifier") = ''
--        OR ad.id IS NULL
--        OR ad.status <> 'APPROVED'
--      )
--    ORDER BY u.role, u.email;
--
-- OPTIONAL ONE-TIME PRE-CUTOVER BACKFILL (REVIEW READ-ONLY QUERY ABOVE FIRST;
-- NEVER TOUCHES REVOKED OR BLOCKED DEVICES):
--
--   INSERT INTO public."ApprovedDevice" (
--     id, "userId", "deviceIdentifier", "deviceName", "deviceType",
--     browser, os, "ipAddress", "userAgent", status,
--     "approvedAt", "lastUsedAt", "createdAt", "updatedAt"
--   )
--   SELECT DISTINCT ON (s."userId", s."deviceIdentifier")
--     gen_random_uuid()::text,
--     s."userId",
--     s."deviceIdentifier",
--     COALESCE(NULLIF(BTRIM(s."deviceName"), ''), 'Existing Active Workstation'),
--     COALESCE(NULLIF(BTRIM(s."deviceType"), ''), 'DESKTOP'),
--     s.browser,
--     s.os,
--     s."ipAddress",
--     s."userAgent",
--     'APPROVED',
--     NOW(),
--     COALESCE(s."lastActiveAt", NOW()),
--     NOW(),
--     NOW()
--     FROM public."Session" s
--    WHERE COALESCE(s."isRevoked", FALSE) = FALSE
--      AND s."revokedAt" IS NULL
--      AND s."expiresAt" > NOW()
--      AND s."deviceIdentifier" IS NOT NULL
--      AND BTRIM(s."deviceIdentifier") <> ''
--    ON CONFLICT ("userId", "deviceIdentifier") DO NOTHING;
--
-- BREAK-GLASS RECOVERY FOR LAST SUPER_ADMIN (IF EMAIL DELIVERY FAILS):
-- Verify identity out-of-band, inspect the pending row, then approve manually in
-- the Supabase Dashboard SQL Editor (no CLI bypass script is provided):
--
--   UPDATE public."ApprovedDevice"
--      SET status = 'APPROVED',
--          "approvedBy" = 'MANUAL_BREAK_GLASS',
--          "approvedAt" = NOW(),
--          "updatedAt" = NOW()
--    WHERE "userId" = '<super-admin-user-id>'
--      AND "deviceIdentifier" = '<device-identifier>'
--      AND status = 'PENDING';

BEGIN;

-- 1. Defensive check: if a manual CHECK constraint exists on ApprovedDevice.status
--    that rejects 'PENDING', replace it so APPROVED, PENDING, REVOKED, BLOCKED are allowed.
DO $$
DECLARE
  v_con RECORD;
BEGIN
  FOR v_con IN
    SELECT con.conname, pg_get_constraintdef(con.oid) AS condef
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
     WHERE nsp.nspname = 'public'
       AND rel.relname = 'ApprovedDevice'
       AND con.contype = 'c'
       AND pg_get_constraintdef(con.oid) ILIKE '%status%'
  LOOP
    IF v_con.condef NOT ILIKE '%PENDING%' THEN
      EXECUTE format('ALTER TABLE public."ApprovedDevice" DROP CONSTRAINT %I', v_con.conname);
      ALTER TABLE public."ApprovedDevice"
        ADD CONSTRAINT "ApprovedDevice_status_check"
        CHECK (status IN ('APPROVED', 'PENDING', 'REVOKED', 'BLOCKED'));
    END IF;
  END LOOP;
END;
$$;

-- 2. Composite lookup index for fast authorization checks on every request
CREATE INDEX IF NOT EXISTS "ApprovedDevice_userId_deviceIdentifier_status_idx"
  ON public."ApprovedDevice" ("userId", "deviceIdentifier", "status");

-- 3. Partial index to speed up admin review of pending device requests
CREATE INDEX IF NOT EXISTS "ApprovedDevice_pending_idx"
  ON public."ApprovedDevice" ("createdAt" DESC)
  WHERE status = 'PENDING';

COMMIT;
