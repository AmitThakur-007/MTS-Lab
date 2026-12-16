-- ============================================================================
-- MTS Lab Phase 2 Security Remediation — VULN-004 Rollback Strategy
-- File: supabase/migrations/ROLLBACK_20261216_auditlog_operational_separation.sql
--
-- IMPORTANT:
--   - MANUAL DISASTER-RECOVERY ROLLBACK ONLY. Never run automatically.
--   - Source rows in public."AuditLog" and public."Notification" were NEVER
--     deleted during the forward migration, so source audit records remain intact.
--   - Before dropping newly created tables, verify whether new production rows
--     were written ONLY to SmsNotification, SystemThemeConfig, UploadedDocument,
--     or ProtectedAuditEvidence after the cutover window and back them up first!
-- ============================================================================

BEGIN;

-- 1. Remove append-only trigger & function on ProtectedAuditEvidence
DROP TRIGGER IF EXISTS trg_prevent_protected_audit_evidence_mutation ON public."ProtectedAuditEvidence";
DROP FUNCTION IF EXISTS public.prevent_protected_audit_evidence_mutation();

-- 2. Drop newly added tables (ONLY after exporting post-cutover rows if any)
DROP TABLE IF EXISTS public."ProtectedAuditEvidence";
DROP TABLE IF EXISTS public."UploadedDocument";
DROP TABLE IF EXISTS public."SystemThemeConfig";
DROP TABLE IF EXISTS public."SmsNotification";

-- 3. Revert AppletShare extensions
DROP INDEX IF EXISTS public."AppletShare_shareToken_key";
DROP INDEX IF EXISTS public."AppletShare_shareToken_idx";
DROP INDEX IF EXISTS public."AppletShare_createdById_idx";
DROP INDEX IF EXISTS public."AppletShare_createdAt_idx";

ALTER TABLE public."AppletShare"
  DROP COLUMN IF EXISTS "title",
  DROP COLUMN IF EXISTS "permissionsJson",
  DROP COLUMN IF EXISTS "shareToken",
  DROP COLUMN IF EXISTS "url",
  DROP COLUMN IF EXISTS "expiresAt",
  DROP COLUMN IF EXISTS "createdById";

-- 4. Revert ShopBanner extended columns
DROP INDEX IF EXISTS public."ShopBanner_publishState_idx";

ALTER TABLE public."ShopBanner"
  DROP COLUMN IF EXISTS "badgeText",
  DROP COLUMN IF EXISTS "tabletImageUrl",
  DROP COLUMN IF EXISTS "secondaryCtaText",
  DROP COLUMN IF EXISTS "secondaryCtaUrl",
  DROP COLUMN IF EXISTS "publishState",
  DROP COLUMN IF EXISTS "hasUnpublishedChanges",
  DROP COLUMN IF EXISTS "publishedAt",
  DROP COLUMN IF EXISTS "publishedSnapshotJson",
  DROP COLUMN IF EXISTS "targetDevice",
  DROP COLUMN IF EXISTS "staticSlotConfigJson",
  DROP COLUMN IF EXISTS "deviceConfigsJson";

COMMIT;
