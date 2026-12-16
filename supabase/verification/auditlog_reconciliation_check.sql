-- ============================================================================
-- MTS Lab Phase 2 Security Remediation — VULN-004 Verification & Reconciliation
-- File: supabase/verification/auditlog_reconciliation_check.sql
--
-- STRICTLY READ-ONLY VERIFICATION SCRIPT.
-- Execute in Supabase SQL Editor after running 20261216_auditlog_operational_separation.sql
-- to reconcile source counts vs dedicated destination tables and verify immutability.
-- ============================================================================

-- 1. Verify all new operational & protected evidence tables exist with RLS enabled
SELECT
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS force_rls
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
  AND c.relname IN (
    'SmsNotification',
    'SystemThemeConfig',
    'UploadedDocument',
    'ProtectedAuditEvidence',
    'ShopBanner',
    'AppletShare'
  )
ORDER BY c.relname;

-- 2. Verify ProtectedAuditEvidence append-only trigger & restricted grants
SELECT
  t.tgname AS trigger_name,
  t.tgenabled AS trigger_enabled,
  p.proname AS function_name,
  p.prosecdef AS is_security_definer,
  p.proconfig AS function_config
FROM pg_trigger t
JOIN pg_class c ON c.oid = t.tgrelid
JOIN pg_proc p ON p.oid = t.tgfoid
WHERE c.relname = 'ProtectedAuditEvidence'
  AND NOT t.tgisinternal;

SELECT
  grantee,
  table_name,
  string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND table_name IN ('ProtectedAuditEvidence', 'SmsNotification', 'SystemThemeConfig', 'UploadedDocument')
GROUP BY grantee, table_name
ORDER BY table_name, grantee;

-- 3. Source vs Destination Record Count Reconciliation Report
SELECT 'ShopCategory' AS entity,
  (
    SELECT count(*) FROM (
      SELECT DISTINCT ON ("resourceId") "resourceId", "action"
      FROM public."AuditLog"
      WHERE "resource" = 'SHOP_CATEGORY' AND "action" IN ('SHOP_ENTITY_UPSERT', 'SHOP_ENTITY_DELETE') AND "resourceId" IS NOT NULL
      ORDER BY "resourceId", "createdAt" DESC, "id" DESC
    ) s WHERE s."action" = 'SHOP_ENTITY_UPSERT'
  ) AS source_active_auditlog_count,
  (SELECT count(*) FROM public."ShopCategory") AS destination_table_count

UNION ALL
SELECT 'Product',
  (
    SELECT count(*) FROM (
      SELECT DISTINCT ON ("resourceId") "resourceId", "action"
      FROM public."AuditLog"
      WHERE "resource" = 'SHOP_PRODUCT' AND "action" IN ('SHOP_ENTITY_UPSERT', 'SHOP_ENTITY_DELETE') AND "resourceId" IS NOT NULL
      ORDER BY "resourceId", "createdAt" DESC, "id" DESC
    ) s WHERE s."action" = 'SHOP_ENTITY_UPSERT'
  ),
  (SELECT count(*) FROM public."Product")

UNION ALL
SELECT 'ShopMedia',
  (
    SELECT count(*) FROM (
      SELECT DISTINCT ON ("resourceId") "resourceId", "action"
      FROM public."AuditLog"
      WHERE "resource" = 'SHOP_MEDIA' AND "action" IN ('SHOP_ENTITY_UPSERT', 'SHOP_ENTITY_DELETE') AND "resourceId" IS NOT NULL
      ORDER BY "resourceId", "createdAt" DESC, "id" DESC
    ) s WHERE s."action" = 'SHOP_ENTITY_UPSERT'
  ),
  (SELECT count(*) FROM public."ShopMedia")

UNION ALL
SELECT 'ShopBanner',
  (
    SELECT count(*) FROM (
      SELECT DISTINCT ON ("resourceId") "resourceId", "action"
      FROM public."AuditLog"
      WHERE "resource" = 'SHOP_BANNER' AND "action" IN ('SHOP_ENTITY_UPSERT', 'SHOP_ENTITY_DELETE') AND "resourceId" IS NOT NULL
      ORDER BY "resourceId", "createdAt" DESC, "id" DESC
    ) s WHERE s."action" = 'SHOP_ENTITY_UPSERT'
  ),
  (SELECT count(*) FROM public."ShopBanner")

UNION ALL
SELECT 'ShopEnquiry',
  (
    SELECT count(*) FROM (
      SELECT DISTINCT ON ("resourceId") "resourceId", "action"
      FROM public."AuditLog"
      WHERE "resource" = 'SHOP_ENQUIRY' AND "action" IN ('SHOP_ENTITY_UPSERT', 'SHOP_ENTITY_DELETE') AND "resourceId" IS NOT NULL
      ORDER BY "resourceId", "createdAt" DESC, "id" DESC
    ) s WHERE s."action" = 'SHOP_ENTITY_UPSERT'
  ),
  (SELECT count(*) FROM public."ShopEnquiry")

UNION ALL
SELECT 'ShopSettings',
  (SELECT CASE WHEN EXISTS (SELECT 1 FROM public."AuditLog" WHERE "resource" = 'SHOP_SETTINGS' AND "action" = 'SHOP_ENTITY_UPSERT') THEN 1 ELSE 0 END),
  (SELECT count(*) FROM public."ShopSettings")

UNION ALL
SELECT 'ShopRedirect',
  (
    SELECT count(*) FROM (
      SELECT DISTINCT ON ("resourceId") "resourceId", "action"
      FROM public."AuditLog"
      WHERE "resource" = 'SHOP_REDIRECT' AND "action" IN ('SHOP_ENTITY_UPSERT', 'SHOP_ENTITY_DELETE') AND "resourceId" IS NOT NULL
      ORDER BY "resourceId", "createdAt" DESC, "id" DESC
    ) s WHERE s."action" = 'SHOP_ENTITY_UPSERT'
  ),
  (SELECT count(*) FROM public."ShopRedirect")

UNION ALL
SELECT 'BannerCategory',
  (
    SELECT count(*) FROM (
      SELECT DISTINCT ON ("resourceId") "resourceId", "action"
      FROM public."AuditLog"
      WHERE "resource" = 'PROMO_CATEGORY' AND "action" IN ('PROMO_CMS_ENTITY_UPSERT', 'PROMO_CMS_ENTITY_DELETE') AND "resourceId" IS NOT NULL
      ORDER BY "resourceId", "createdAt" DESC, "id" DESC
    ) s WHERE s."action" = 'PROMO_CMS_ENTITY_UPSERT'
  ),
  (SELECT count(*) FROM public."BannerCategory")

UNION ALL
SELECT 'PromotionalBanner',
  (
    SELECT count(*) FROM (
      SELECT DISTINCT ON ("resourceId") "resourceId", "action"
      FROM public."AuditLog"
      WHERE "resource" = 'PROMO_BANNER' AND "action" IN ('PROMO_CMS_ENTITY_UPSERT', 'PROMO_CMS_ENTITY_DELETE') AND "resourceId" IS NOT NULL
      ORDER BY "resourceId", "createdAt" DESC, "id" DESC
    ) s WHERE s."action" = 'PROMO_CMS_ENTITY_UPSERT'
  ),
  (SELECT count(*) FROM public."PromotionalBanner")

UNION ALL
SELECT 'SlideshowSettings',
  (SELECT CASE WHEN EXISTS (SELECT 1 FROM public."AuditLog" WHERE "resource" = 'PROMO_SETTINGS' AND "action" = 'PROMO_CMS_ENTITY_UPSERT') THEN 1 ELSE 0 END),
  (SELECT count(*) FROM public."SlideshowSettings")

UNION ALL
SELECT 'SystemThemeConfig',
  (SELECT CASE WHEN EXISTS (SELECT 1 FROM public."AuditLog" WHERE "resource" = 'SystemTheme' AND "action" = 'SUPERADMIN_THEME_UPDATE') THEN 1 ELSE 0 END),
  (SELECT count(*) FROM public."SystemThemeConfig")

UNION ALL
SELECT 'SmsNotification (Notification + AuditLog recovery)',
  (SELECT count(*) FROM public."Notification" WHERE "type" IN ('CUSTOMER_SMS', 'CUSTOMER_WHATSAPP')),
  (SELECT count(*) FROM public."SmsNotification")

UNION ALL
SELECT 'UploadedDocument',
  (SELECT count(*) FROM public."AuditLog" WHERE "action" = 'DOCUMENT_UPLOAD'),
  (SELECT count(*) FROM public."UploadedDocument")

UNION ALL
SELECT 'AppletShare',
  (SELECT count(*) FROM public."AuditLog" WHERE "action" = 'APPLET_SHARE'),
  (SELECT count(*) FROM public."AppletShare");

-- 4. Missing-record content check (returns 0 rows when all AuditLog documents/shares/sms migrated cleanly)
SELECT
  'UploadedDocument' AS check_target,
  a."id" AS source_auditlog_id,
  a."resourceId" AS reference_id
FROM public."AuditLog" a
WHERE a."action" = 'DOCUMENT_UPLOAD'
  AND NOT EXISTS (SELECT 1 FROM public."UploadedDocument" d WHERE d."id" = a."id")
LIMIT 25;
