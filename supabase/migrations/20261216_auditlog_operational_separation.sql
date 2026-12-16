-- ============================================================================
-- MTS Lab Phase 2 Security Remediation — VULN-004: Operational Data Separation
-- File: supabase/migrations/20261216_auditlog_operational_separation.sql
--
-- IMPORTANT:
--   - Do NOT auto-execute against production without backup & staging verification.
--   - Completely idempotent: safe to inspect and safe against repeated runs.
--   - NEVER deletes source rows from "AuditLog".
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. SCHEMA EVOLUTION FOR EXISTING OPERATIONAL TABLES
-- ============================================================================

-- 1a. Complete ShopBanner schema so all banner fields live in ShopBanner (not AuditLog)
ALTER TABLE public."ShopBanner"
  ADD COLUMN IF NOT EXISTS "badgeText" TEXT,
  ADD COLUMN IF NOT EXISTS "tabletImageUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "secondaryCtaText" TEXT,
  ADD COLUMN IF NOT EXISTS "secondaryCtaUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "publishState" TEXT NOT NULL DEFAULT 'PUBLISHED',
  ADD COLUMN IF NOT EXISTS "hasUnpublishedChanges" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "publishedSnapshotJson" JSONB,
  ADD COLUMN IF NOT EXISTS "targetDevice" TEXT NOT NULL DEFAULT 'all',
  ADD COLUMN IF NOT EXISTS "staticSlotConfigJson" JSONB,
  ADD COLUMN IF NOT EXISTS "deviceConfigsJson" JSONB;

CREATE INDEX IF NOT EXISTS "ShopBanner_publishState_idx"
  ON public."ShopBanner" ("publishState");

-- 1b. Align AppletShare table with route persistence requirements
ALTER TABLE public."AppletShare"
  ALTER COLUMN "userId" DROP NOT NULL;

ALTER TABLE public."AppletShare"
  ADD COLUMN IF NOT EXISTS "title" TEXT,
  ADD COLUMN IF NOT EXISTS "permissionsJson" JSONB,
  ADD COLUMN IF NOT EXISTS "shareToken" TEXT,
  ADD COLUMN IF NOT EXISTS "url" TEXT,
  ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "createdById" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "AppletShare_shareToken_key"
  ON public."AppletShare" ("shareToken")
  WHERE "shareToken" IS NOT NULL;

CREATE INDEX IF NOT EXISTS "AppletShare_shareToken_idx"
  ON public."AppletShare" ("shareToken");

CREATE INDEX IF NOT EXISTS "AppletShare_createdById_idx"
  ON public."AppletShare" ("createdById");

CREATE INDEX IF NOT EXISTS "AppletShare_createdAt_idx"
  ON public."AppletShare" ("createdAt");

-- ============================================================================
-- 2. DEDICATED OPERATIONAL & APPEND-ONLY AUDIT EVIDENCE TABLES
-- ============================================================================

-- 2a. SmsNotification (dedicated customer SMS/WhatsApp communication log)
CREATE TABLE IF NOT EXISTS public."SmsNotification" (
  "id" TEXT NOT NULL,
  "repairId" TEXT NOT NULL,
  "repairNumber" TEXT NOT NULL,
  "customerId" TEXT,
  "customerName" TEXT NOT NULL,
  "customerPhoneRaw" TEXT NOT NULL,
  "customerPhoneNormalized" TEXT NOT NULL,
  "customerPhoneInternational" TEXT NOT NULL,
  "deviceModel" TEXT NOT NULL,
  "deviceBrand" TEXT,
  "messageType" TEXT NOT NULL DEFAULT 'REPAIR_COMPLETED_SMS',
  "messageContent" TEXT NOT NULL,
  "characterCount" INTEGER NOT NULL DEFAULT 0,
  "encodingType" TEXT NOT NULL DEFAULT 'GSM_7',
  "segmentCount" INTEGER NOT NULL DEFAULT 1,
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "channel" TEXT NOT NULL DEFAULT 'WINDOWS_PHONE_LINK',
  "senderStaffId" TEXT NOT NULL,
  "senderStaffName" TEXT NOT NULL,
  "senderStaffRole" TEXT NOT NULL,
  "failureReason" TEXT,
  "retryCount" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT,
  "initiatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "openedAt" TIMESTAMP(3),
  "sentAt" TIMESTAMP(3),
  "confirmedAt" TIMESTAMP(3),
  "failedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SmsNotification_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "SmsNotification_repairId_idx" ON public."SmsNotification" ("repairId");
CREATE INDEX IF NOT EXISTS "SmsNotification_repairNumber_idx" ON public."SmsNotification" ("repairNumber");
CREATE INDEX IF NOT EXISTS "SmsNotification_customerId_idx" ON public."SmsNotification" ("customerId");
CREATE INDEX IF NOT EXISTS "SmsNotification_customerPhoneNormalized_idx" ON public."SmsNotification" ("customerPhoneNormalized");
CREATE INDEX IF NOT EXISTS "SmsNotification_status_idx" ON public."SmsNotification" ("status");
CREATE INDEX IF NOT EXISTS "SmsNotification_channel_idx" ON public."SmsNotification" ("channel");
CREATE INDEX IF NOT EXISTS "SmsNotification_createdAt_idx" ON public."SmsNotification" ("createdAt");

-- 2b. SystemThemeConfig (dedicated global theme & festival scheduling state)
CREATE TABLE IF NOT EXISTS public."SystemThemeConfig" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "activeTheme" TEXT NOT NULL DEFAULT 'neutral-default',
  "effectiveTheme" TEXT NOT NULL DEFAULT 'neutral-default',
  "festivalGreeting" TEXT NOT NULL DEFAULT 'Serving with Excellence & Precision at MTS Lab Kathmandu',
  "customMessage" TEXT,
  "scheduleJson" JSONB,
  "isScheduledActive" BOOLEAN NOT NULL DEFAULT false,
  "festivalModeEnabled" BOOLEAN NOT NULL DEFAULT false,
  "activeFestival" TEXT NOT NULL DEFAULT 'dashain',
  "updatedBy" TEXT,
  "updatedByName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SystemThemeConfig_pkey" PRIMARY KEY ("id")
);

-- 2c. UploadedDocument (dedicated PDF service slip & battery warranty document registry)
CREATE TABLE IF NOT EXISTS public."UploadedDocument" (
  "id" TEXT NOT NULL,
  "docType" TEXT NOT NULL DEFAULT 'GENERAL',
  "referenceNumber" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "secureUrl" TEXT,
  "publicId" TEXT,
  "storageProvider" TEXT NOT NULL DEFAULT 'LOCAL_STORAGE',
  "bytes" INTEGER NOT NULL DEFAULT 0,
  "format" TEXT DEFAULT 'pdf',
  "resourceType" TEXT DEFAULT 'raw',
  "metadataJson" JSONB,
  "uploadedById" TEXT,
  "uploadedByName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UploadedDocument_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "UploadedDocument_docType_idx" ON public."UploadedDocument" ("docType");
CREATE INDEX IF NOT EXISTS "UploadedDocument_referenceNumber_idx" ON public."UploadedDocument" ("referenceNumber");
CREATE INDEX IF NOT EXISTS "UploadedDocument_createdAt_idx" ON public."UploadedDocument" ("createdAt");

-- 2d. ProtectedAuditEvidence (durable, serverless-safe, append-only compliance evidence)
CREATE TABLE IF NOT EXISTS public."ProtectedAuditEvidence" (
  "id" TEXT NOT NULL,
  "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actorId" TEXT NOT NULL,
  "actorEmail" TEXT,
  "actorName" TEXT,
  "actorRole" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "targetCategory" TEXT NOT NULL,
  "targetCount" INTEGER NOT NULL DEFAULT 0,
  "targetIdsJson" JSONB,
  "reason" TEXT,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "isProtectedEvidence" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProtectedAuditEvidence_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProtectedAuditEvidence_actorId_idx" ON public."ProtectedAuditEvidence" ("actorId");
CREATE INDEX IF NOT EXISTS "ProtectedAuditEvidence_action_idx" ON public."ProtectedAuditEvidence" ("action");
CREATE INDEX IF NOT EXISTS "ProtectedAuditEvidence_timestamp_idx" ON public."ProtectedAuditEvidence" ("timestamp");

-- ============================================================================
-- 3. RLS, LEAST-PRIVILEGE GRANTS & APPEND-ONLY DATABASE PROTECTIONS
-- ============================================================================

DO $$
DECLARE
  tbl TEXT;
  rw_tables TEXT[] := ARRAY['SmsNotification', 'SystemThemeConfig', 'UploadedDocument'];
  pol_name TEXT;
BEGIN
  FOREACH tbl IN ARRAY rw_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', tbl);

    FOR pol_name IN
      SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl
    LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol_name, tbl);
    END LOOP;

    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS PERMISSIVE FOR ALL TO service_role USING (true) WITH CHECK (true)',
      'service_role_full_access_' || lower(tbl),
      tbl
    );
  END LOOP;
END
$$;

-- ProtectedAuditEvidence: strict append-only (SELECT + INSERT only for service_role; trigger blocks UPDATE/DELETE)
ALTER TABLE public."ProtectedAuditEvidence" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."ProtectedAuditEvidence" FROM PUBLIC, anon, authenticated;
REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public."ProtectedAuditEvidence" FROM service_role;
GRANT SELECT, INSERT ON TABLE public."ProtectedAuditEvidence" TO service_role;

DROP POLICY IF EXISTS service_role_full_access_protectedauditevidence ON public."ProtectedAuditEvidence";
DROP POLICY IF EXISTS service_role_select_protectedauditevidence ON public."ProtectedAuditEvidence";
DROP POLICY IF EXISTS service_role_insert_protectedauditevidence ON public."ProtectedAuditEvidence";

CREATE POLICY service_role_select_protectedauditevidence
  ON public."ProtectedAuditEvidence"
  AS PERMISSIVE
  FOR SELECT
  TO service_role
  USING (true);

CREATE POLICY service_role_insert_protectedauditevidence
  ON public."ProtectedAuditEvidence"
  AS PERMISSIVE
  FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.prevent_protected_audit_evidence_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'ProtectedAuditEvidence is append-only and immutable (% is prohibited).', TG_OP
    USING ERRCODE = '42501';
END;
$$;

REVOKE ALL ON FUNCTION public.prevent_protected_audit_evidence_mutation() FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_prevent_protected_audit_evidence_mutation ON public."ProtectedAuditEvidence";
CREATE TRIGGER trg_prevent_protected_audit_evidence_mutation
  BEFORE UPDATE OR DELETE ON public."ProtectedAuditEvidence"
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_protected_audit_evidence_mutation();

-- ============================================================================
-- 4. IDEMPOTENT DATA MIGRATION FROM AuditLog & Notification
--    (Preserves ALL source AuditLog rows; safe on repeated execution)
-- ============================================================================

-- 4a. Migrate latest ShopCategory state from AuditLog (if not soft-deleted)
WITH latest_shop_cat AS (
  SELECT DISTINCT ON ("resourceId")
    "resourceId",
    "action",
    CASE
      WHEN "metadata" IS NOT NULL AND trim("metadata") LIKE '{%' THEN "metadata"::jsonb
      ELSE NULL
    END AS meta,
    "createdAt"
  FROM public."AuditLog"
  WHERE "resource" = 'SHOP_CATEGORY'
    AND "action" IN ('SHOP_ENTITY_UPSERT', 'SHOP_ENTITY_DELETE')
    AND "resourceId" IS NOT NULL
  ORDER BY "resourceId", "createdAt" DESC, "id" DESC
)
INSERT INTO public."ShopCategory" (
  "id", "name", "slug", "imageUrl", "shortDescription", "displayOrder",
  "status", "isArchived", "seoMetaTitle", "seoMetaDescription", "seoCanonicalSlug",
  "createdById", "updatedById", "createdAt", "updatedAt"
)
SELECT
  COALESCE(meta->>'id', "resourceId"),
  COALESCE(NULLIF(trim(meta->>'name'), ''), 'Category ' || left("resourceId", 8)),
  COALESCE(NULLIF(trim(meta->>'slug'), ''), 'category-' || left("resourceId", 8)),
  meta->>'imageUrl',
  meta->>'shortDescription',
  COALESCE((meta->>'displayOrder')::integer, 1),
  COALESCE(meta->>'status', 'ACTIVE'),
  COALESCE((meta->>'isArchived')::boolean, false),
  meta->>'seoMetaTitle',
  meta->>'seoMetaDescription',
  meta->>'seoCanonicalSlug',
  meta->>'createdById',
  meta->>'updatedById',
  COALESCE((meta->>'createdAt')::timestamp, "createdAt"),
  COALESCE((meta->>'updatedAt')::timestamp, "createdAt")
FROM latest_shop_cat
WHERE "action" = 'SHOP_ENTITY_UPSERT'
  AND meta IS NOT NULL
ON CONFLICT DO NOTHING;

-- 4b. Migrate / enrich Product from AuditLog (if not deleted)
WITH latest_shop_product AS (
  SELECT DISTINCT ON ("resourceId")
    "resourceId",
    "action",
    CASE
      WHEN "metadata" IS NOT NULL AND trim("metadata") LIKE '{%' THEN "metadata"::jsonb
      ELSE NULL
    END AS meta,
    "createdAt"
  FROM public."AuditLog"
  WHERE "resource" = 'SHOP_PRODUCT'
    AND "action" IN ('SHOP_ENTITY_UPSERT', 'SHOP_ENTITY_DELETE')
    AND "resourceId" IS NOT NULL
  ORDER BY "resourceId", "createdAt" DESC, "id" DESC
)
INSERT INTO public."Product" (
  "id", "name", "slug", "sku", "description", "shortDescription", "fullDescription",
  "price", "discountPrice", "priceLabel", "showPublicPrice", "stockQuantity", "trackStock",
  "availabilityStatus", "category", "categoryId", "brand", "model", "imageUrl",
  "galleryImagesJson", "specificationsJson", "customEnquiryMessage", "status",
  "rating", "isFeatured", "isBestSeller", "seoTitle", "seoMetaDescription",
  "seoCanonicalUrl", "focusKeyword", "secondaryKeywords", "ogTitle", "ogDescription",
  "ogImageUrl", "noIndex", "aeoDirectAnswer", "aeoFaqsJson", "publishedAt",
  "createdById", "updatedById", "createdAt", "updatedAt"
)
SELECT
  COALESCE(meta->>'id', "resourceId"),
  COALESCE(NULLIF(trim(meta->>'name'), ''), 'Product ' || left("resourceId", 8)),
  meta->>'slug',
  meta->>'sku',
  meta->>'description',
  meta->>'shortDescription',
  meta->>'fullDescription',
  COALESCE((meta->>'price')::double precision, 0),
  NULLIF(meta->>'discountPrice', '')::double precision,
  meta->>'priceLabel',
  COALESCE((meta->>'showPublicPrice')::boolean, true),
  COALESCE((meta->>'stockQuantity')::integer, 0),
  COALESCE((meta->>'trackStock')::boolean, true),
  COALESCE(meta->>'availabilityStatus', 'IN_STOCK'),
  COALESCE(NULLIF(trim(meta->>'category'), ''), 'Uncategorized'),
  CASE
    WHEN meta->>'categoryId' IS NOT NULL AND EXISTS (
      SELECT 1 FROM public."ShopCategory" c WHERE c."id" = meta->>'categoryId'
    ) THEN meta->>'categoryId'
    ELSE NULL
  END,
  meta->>'brand',
  meta->>'model',
  meta->>'imageUrl',
  COALESCE(meta->'galleryImages', meta->'galleryImagesJson'),
  COALESCE(meta->'specifications', meta->'specificationsJson'),
  meta->>'customEnquiryMessage',
  COALESCE(meta->>'status', 'DRAFT'),
  COALESCE((meta->>'rating')::double precision, 4.5),
  COALESCE((meta->>'isFeatured')::boolean, false),
  COALESCE((meta->>'isBestSeller')::boolean, false),
  meta->>'seoTitle',
  meta->>'seoMetaDescription',
  meta->>'seoCanonicalUrl',
  meta->>'focusKeyword',
  meta->>'secondaryKeywords',
  meta->>'ogTitle',
  meta->>'ogDescription',
  meta->>'ogImageUrl',
  COALESCE((meta->>'noIndex')::boolean, false),
  meta->>'aeoDirectAnswer',
  COALESCE(meta->'aeoFaqs', meta->'aeoFaqsJson'),
  NULLIF(meta->>'publishedAt', '')::timestamp,
  meta->>'createdById',
  meta->>'updatedById',
  COALESCE((meta->>'createdAt')::timestamp, "createdAt"),
  COALESCE((meta->>'updatedAt')::timestamp, "createdAt")
FROM latest_shop_product
WHERE "action" = 'SHOP_ENTITY_UPSERT'
  AND meta IS NOT NULL
ON CONFLICT DO NOTHING;

-- 4c. Migrate ShopMedia from AuditLog
WITH latest_shop_media AS (
  SELECT DISTINCT ON ("resourceId")
    "resourceId",
    "action",
    CASE
      WHEN "metadata" IS NOT NULL AND trim("metadata") LIKE '{%' THEN "metadata"::jsonb
      ELSE NULL
    END AS meta,
    "createdAt"
  FROM public."AuditLog"
  WHERE "resource" = 'SHOP_MEDIA'
    AND "action" IN ('SHOP_ENTITY_UPSERT', 'SHOP_ENTITY_DELETE')
    AND "resourceId" IS NOT NULL
  ORDER BY "resourceId", "createdAt" DESC, "id" DESC
)
INSERT INTO public."ShopMedia" (
  "id", "url", "secureUrl", "publicId", "storageProvider", "folder",
  "fileName", "mimeType", "format", "bytes", "width", "height",
  "altText", "caption", "entityType", "entityId", "uploadedById",
  "uploadedByName", "createdAt", "updatedAt"
)
SELECT
  COALESCE(meta->>'id', "resourceId"),
  COALESCE(meta->>'url', ''),
  meta->>'secureUrl',
  meta->>'publicId',
  COALESCE(meta->>'storageProvider', 'LOCAL_STORAGE'),
  COALESCE(meta->>'folder', 'mts_lab/products'),
  meta->>'fileName',
  COALESCE(meta->>'mimeType', 'application/octet-stream'),
  meta->>'format',
  COALESCE((meta->>'bytes')::integer, 0),
  NULLIF(meta->>'width', '')::integer,
  NULLIF(meta->>'height', '')::integer,
  meta->>'altText',
  meta->>'caption',
  COALESCE(meta->>'entityType', 'PRODUCT'),
  meta->>'entityId',
  meta->>'uploadedById',
  meta->>'uploadedByName',
  COALESCE((meta->>'createdAt')::timestamp, "createdAt"),
  COALESCE((meta->>'updatedAt')::timestamp, "createdAt")
FROM latest_shop_media
WHERE "action" = 'SHOP_ENTITY_UPSERT'
  AND meta IS NOT NULL
  AND COALESCE(meta->>'url', '') <> ''
ON CONFLICT ("id") DO NOTHING;

-- 4d. Migrate and backfill ShopBanner extended columns from AuditLog
WITH latest_shop_banner AS (
  SELECT DISTINCT ON ("resourceId")
    "resourceId",
    "action",
    CASE
      WHEN "metadata" IS NOT NULL AND trim("metadata") LIKE '{%' THEN "metadata"::jsonb
      ELSE NULL
    END AS meta,
    "createdAt"
  FROM public."AuditLog"
  WHERE "resource" = 'SHOP_BANNER'
    AND "action" IN ('SHOP_ENTITY_UPSERT', 'SHOP_ENTITY_DELETE')
    AND "resourceId" IS NOT NULL
  ORDER BY "resourceId", "createdAt" DESC, "id" DESC
)
INSERT INTO public."ShopBanner" (
  "id", "title", "subtitle", "badgeText", "promotionalDescription",
  "desktopImageUrl", "tabletImageUrl", "mobileImageUrl",
  "ctaText", "ctaUrl", "secondaryCtaText", "secondaryCtaUrl",
  "placement", "categoryId", "categoryName", "displayOrder", "status",
  "publishState", "hasUnpublishedChanges", "publishedAt", "publishedSnapshotJson",
  "targetDevice", "staticSlotConfigJson", "deviceConfigsJson",
  "startsAt", "endsAt", "createdById", "updatedById", "createdAt", "updatedAt"
)
SELECT
  COALESCE(meta->>'id', "resourceId"),
  COALESCE(NULLIF(trim(meta->>'title'), ''), 'Banner ' || left("resourceId", 8)),
  meta->>'subtitle',
  meta->>'badgeText',
  meta->>'promotionalDescription',
  COALESCE(meta->>'desktopImageUrl', ''),
  meta->>'tabletImageUrl',
  meta->>'mobileImageUrl',
  meta->>'ctaText',
  meta->>'ctaUrl',
  meta->>'secondaryCtaText',
  meta->>'secondaryCtaUrl',
  COALESCE(meta->>'placement', 'SHOP_HERO'),
  meta->>'categoryId',
  meta->>'categoryName',
  COALESCE((meta->>'displayOrder')::integer, 1),
  COALESCE(meta->>'status', 'ACTIVE'),
  COALESCE(meta->>'publishState', 'PUBLISHED'),
  COALESCE((meta->>'hasUnpublishedChanges')::boolean, false),
  NULLIF(meta->>'publishedAt', '')::timestamp,
  COALESCE(meta->'publishedSnapshot', meta->'publishedSnapshotJson'),
  COALESCE(meta->>'targetDevice', 'all'),
  COALESCE(meta->'staticSlotConfig', meta->'staticSlotConfigJson'),
  COALESCE(meta->'deviceConfigs', meta->'deviceConfigsJson'),
  NULLIF(meta->>'startsAt', '')::timestamp,
  NULLIF(meta->>'endsAt', '')::timestamp,
  meta->>'createdById',
  meta->>'updatedById',
  COALESCE((meta->>'createdAt')::timestamp, "createdAt"),
  COALESCE((meta->>'updatedAt')::timestamp, "createdAt")
FROM latest_shop_banner
WHERE "action" = 'SHOP_ENTITY_UPSERT'
  AND meta IS NOT NULL
ON CONFLICT ("id") DO UPDATE SET
  "badgeText" = COALESCE(public."ShopBanner"."badgeText", EXCLUDED."badgeText"),
  "tabletImageUrl" = COALESCE(public."ShopBanner"."tabletImageUrl", EXCLUDED."tabletImageUrl"),
  "secondaryCtaText" = COALESCE(public."ShopBanner"."secondaryCtaText", EXCLUDED."secondaryCtaText"),
  "secondaryCtaUrl" = COALESCE(public."ShopBanner"."secondaryCtaUrl", EXCLUDED."secondaryCtaUrl"),
  "publishState" = COALESCE(NULLIF(public."ShopBanner"."publishState", ''), EXCLUDED."publishState"),
  "publishedAt" = COALESCE(public."ShopBanner"."publishedAt", EXCLUDED."publishedAt"),
  "publishedSnapshotJson" = COALESCE(public."ShopBanner"."publishedSnapshotJson", EXCLUDED."publishedSnapshotJson"),
  "staticSlotConfigJson" = COALESCE(public."ShopBanner"."staticSlotConfigJson", EXCLUDED."staticSlotConfigJson"),
  "deviceConfigsJson" = COALESCE(public."ShopBanner"."deviceConfigsJson", EXCLUDED."deviceConfigsJson");

-- 4e. Migrate ShopEnquiry from AuditLog
WITH latest_shop_enquiry AS (
  SELECT DISTINCT ON ("resourceId")
    "resourceId",
    "action",
    CASE
      WHEN "metadata" IS NOT NULL AND trim("metadata") LIKE '{%' THEN "metadata"::jsonb
      ELSE NULL
    END AS meta,
    "createdAt"
  FROM public."AuditLog"
  WHERE "resource" = 'SHOP_ENQUIRY'
    AND "action" IN ('SHOP_ENTITY_UPSERT', 'SHOP_ENTITY_DELETE')
    AND "resourceId" IS NOT NULL
  ORDER BY "resourceId", "createdAt" DESC, "id" DESC
)
INSERT INTO public."ShopEnquiry" (
  "id", "productId", "productTitle", "productSlug", "productSku", "productUrl",
  "categoryName", "whatsappNumber", "whatsappMessage", "source", "status",
  "internalNotes", "handledById", "handledByName", "createdAt", "updatedAt"
)
SELECT
  COALESCE(meta->>'id', "resourceId"),
  meta->>'productId',
  COALESCE(NULLIF(trim(meta->>'productTitle'), ''), 'Product Enquiry'),
  meta->>'productSlug',
  meta->>'productSku',
  COALESCE(meta->>'productUrl', '/shop'),
  meta->>'categoryName',
  COALESCE(meta->>'whatsappNumber', '9779869276668'),
  COALESCE(meta->>'whatsappMessage', ''),
  COALESCE(meta->>'source', 'PRODUCT_DETAIL'),
  COALESCE(meta->>'status', 'NEW'),
  meta->>'internalNotes',
  meta->>'handledById',
  meta->>'handledByName',
  COALESCE((meta->>'createdAt')::timestamp, "createdAt"),
  COALESCE((meta->>'updatedAt')::timestamp, "createdAt")
FROM latest_shop_enquiry
WHERE "action" = 'SHOP_ENTITY_UPSERT'
  AND meta IS NOT NULL
ON CONFLICT ("id") DO NOTHING;

-- 4f. Migrate ShopSettings from AuditLog
WITH latest_shop_settings AS (
  SELECT
    CASE
      WHEN "metadata" IS NOT NULL AND trim("metadata") LIKE '{%' THEN "metadata"::jsonb
      ELSE NULL
    END AS meta,
    "createdAt"
  FROM public."AuditLog"
  WHERE "resource" = 'SHOP_SETTINGS'
    AND "action" = 'SHOP_ENTITY_UPSERT'
  ORDER BY "createdAt" DESC, "id" DESC
  LIMIT 1
)
INSERT INTO public."ShopSettings" (
  "id", "seoJson", "homepageSectionsJson", "whatsappJson", "storeJson",
  "robotsJson", "updatedByName", "createdAt", "updatedAt"
)
SELECT
  'default',
  meta->'seo',
  meta->'homepageSections',
  meta->'whatsapp',
  meta->'store',
  meta->'robots',
  meta->>'updatedByName',
  "createdAt",
  COALESCE((meta->>'updatedAt')::timestamp, "createdAt")
FROM latest_shop_settings
WHERE meta IS NOT NULL
ON CONFLICT ("id") DO NOTHING;

-- 4g. Migrate ShopRedirect from AuditLog
WITH latest_shop_redirect AS (
  SELECT DISTINCT ON ("resourceId")
    "resourceId",
    "action",
    CASE
      WHEN "metadata" IS NOT NULL AND trim("metadata") LIKE '{%' THEN "metadata"::jsonb
      ELSE NULL
    END AS meta,
    "createdAt"
  FROM public."AuditLog"
  WHERE "resource" = 'SHOP_REDIRECT'
    AND "action" IN ('SHOP_ENTITY_UPSERT', 'SHOP_ENTITY_DELETE')
    AND "resourceId" IS NOT NULL
  ORDER BY "resourceId", "createdAt" DESC, "id" DESC
)
INSERT INTO public."ShopRedirect" (
  "id", "sourcePath", "targetPath", "statusCode", "entityType", "entityId",
  "isAuto", "isActive", "hitCount", "lastHitAt", "notes",
  "createdById", "updatedById", "createdAt", "updatedAt"
)
SELECT
  COALESCE(meta->>'id', "resourceId"),
  meta->>'sourcePath',
  meta->>'targetPath',
  COALESCE((meta->>'statusCode')::integer, 301),
  COALESCE(meta->>'entityType', 'MANUAL'),
  meta->>'entityId',
  COALESCE((meta->>'isAuto')::boolean, false),
  COALESCE((meta->>'isActive')::boolean, true),
  COALESCE((meta->>'hitCount')::integer, 0),
  NULLIF(meta->>'lastHitAt', '')::timestamp,
  meta->>'notes',
  meta->>'createdById',
  meta->>'updatedById',
  COALESCE((meta->>'createdAt')::timestamp, "createdAt"),
  COALESCE((meta->>'updatedAt')::timestamp, "createdAt")
FROM latest_shop_redirect
WHERE "action" = 'SHOP_ENTITY_UPSERT'
  AND meta IS NOT NULL
  AND COALESCE(meta->>'sourcePath', '') <> ''
  AND COALESCE(meta->>'targetPath', '') <> ''
ON CONFLICT DO NOTHING;

-- 4h. Migrate Promotional CMS entities from AuditLog (BannerCategory, PromotionalBanner, SlideshowSettings)
WITH latest_promo_cat AS (
  SELECT DISTINCT ON ("resourceId")
    "resourceId",
    "action",
    CASE
      WHEN "metadata" IS NOT NULL AND trim("metadata") LIKE '{%' THEN "metadata"::jsonb
      ELSE NULL
    END AS meta,
    "createdAt"
  FROM public."AuditLog"
  WHERE "resource" = 'PROMO_CATEGORY'
    AND "action" IN ('PROMO_CMS_ENTITY_UPSERT', 'PROMO_CMS_ENTITY_DELETE')
    AND "resourceId" IS NOT NULL
  ORDER BY "resourceId", "createdAt" DESC, "id" DESC
)
INSERT INTO public."BannerCategory" (
  "id", "name", "slug", "description", "color", "isActive", "displayOrder", "createdAt", "updatedAt"
)
SELECT
  COALESCE(meta->>'id', "resourceId"),
  COALESCE(NULLIF(trim(meta->>'name'), ''), 'Category ' || left("resourceId", 8)),
  COALESCE(NULLIF(trim(meta->>'slug'), ''), 'cat-' || left("resourceId", 8)),
  meta->>'description',
  COALESCE(meta->>'color', '#6366F1'),
  COALESCE((meta->>'isActive')::boolean, true),
  COALESCE((meta->>'displayOrder')::integer, 1),
  COALESCE((meta->>'createdAt')::timestamp, "createdAt"),
  COALESCE((meta->>'updatedAt')::timestamp, "createdAt")
FROM latest_promo_cat
WHERE "action" = 'PROMO_CMS_ENTITY_UPSERT'
  AND meta IS NOT NULL
ON CONFLICT DO NOTHING;

WITH latest_promo_banner AS (
  SELECT DISTINCT ON ("resourceId")
    "resourceId",
    "action",
    CASE
      WHEN "metadata" IS NOT NULL AND trim("metadata") LIKE '{%' THEN "metadata"::jsonb
      ELSE NULL
    END AS meta,
    "createdAt"
  FROM public."AuditLog"
  WHERE "resource" = 'PROMO_BANNER'
    AND "action" IN ('PROMO_CMS_ENTITY_UPSERT', 'PROMO_CMS_ENTITY_DELETE')
    AND "resourceId" IS NOT NULL
  ORDER BY "resourceId", "createdAt" DESC, "id" DESC
)
INSERT INTO public."PromotionalBanner" (
  "id", "eyebrowLabel", "title", "subtitle", "promotionalDescription",
  "ctaText", "ctaUrl", "ctaOpenInNewTab", "categoryId", "categoryName",
  "desktopImageUrl", "desktopImageMetaJson", "mobileImageUrl", "mobileImageMetaJson",
  "desktopConfigJson", "mobileConfigJson", "overlayStrength", "textAlign",
  "contentPosition", "themeColor", "featureTagsJson", "displayOrder",
  "isPublished", "isActive", "scheduleStartAt", "scheduleEndAt",
  "createdById", "createdByName", "updatedById", "updatedByName", "createdAt", "updatedAt"
)
SELECT
  COALESCE(meta->>'id', "resourceId"),
  meta->>'eyebrowLabel',
  COALESCE(NULLIF(trim(meta->>'title'), ''), 'Banner ' || left("resourceId", 8)),
  meta->>'subtitle',
  meta->>'promotionalDescription',
  meta->>'ctaText',
  meta->>'ctaUrl',
  COALESCE((meta->>'ctaOpenInNewTab')::boolean, false),
  meta->>'categoryId',
  COALESCE(meta->>'categoryName', 'General Announcements'),
  COALESCE(meta->>'desktopImageUrl', ''),
  COALESCE(meta->'desktopImageMeta', meta->'desktopImageMetaJson'),
  meta->>'mobileImageUrl',
  COALESCE(meta->'mobileImageMeta', meta->'mobileImageMetaJson'),
  COALESCE(meta->'desktopConfig', meta->'desktopConfigJson'),
  COALESCE(meta->'mobileConfig', meta->'mobileConfigJson'),
  COALESCE(meta->>'overlayStrength', 'medium'),
  COALESCE(meta->>'textAlign', 'left'),
  COALESCE(meta->>'contentPosition', 'left'),
  COALESCE(meta->>'themeColor', '#6366F1'),
  COALESCE(meta->'featureTags', meta->'featureTagsJson'),
  COALESCE((meta->>'displayOrder')::integer, 1),
  COALESCE((meta->>'isPublished')::boolean, false),
  COALESCE((meta->>'isActive')::boolean, true),
  NULLIF(meta->>'scheduleStartAt', '')::timestamp,
  NULLIF(meta->>'scheduleEndAt', '')::timestamp,
  meta->>'createdById',
  meta->>'createdByName',
  meta->>'updatedById',
  meta->>'updatedByName',
  COALESCE((meta->>'createdAt')::timestamp, "createdAt"),
  COALESCE((meta->>'updatedAt')::timestamp, "createdAt")
FROM latest_promo_banner
WHERE "action" = 'PROMO_CMS_ENTITY_UPSERT'
  AND meta IS NOT NULL
ON CONFLICT ("id") DO NOTHING;

WITH latest_promo_settings AS (
  SELECT
    CASE
      WHEN "metadata" IS NOT NULL AND trim("metadata") LIKE '{%' THEN "metadata"::jsonb
      ELSE NULL
    END AS meta,
    "createdAt"
  FROM public."AuditLog"
  WHERE "resource" = 'PROMO_SETTINGS'
    AND "action" = 'PROMO_CMS_ENTITY_UPSERT'
  ORDER BY "createdAt" DESC, "id" DESC
  LIMIT 1
)
INSERT INTO public."SlideshowSettings" (
  "id", "autoplayEnabled", "slideDurationSeconds", "transitionStyle",
  "transitionDurationMs", "pauseOnHover", "pauseOnFocus",
  "showControls", "showIndicators", "loop", "updatedByName", "updatedAt"
)
SELECT
  'default',
  COALESCE((meta->>'autoplayEnabled')::boolean, true),
  COALESCE((meta->>'slideDurationSeconds')::integer, 5),
  COALESCE(meta->>'transitionStyle', 'fade'),
  COALESCE((meta->>'transitionDurationMs')::integer, 500),
  COALESCE((meta->>'pauseOnHover')::boolean, true),
  COALESCE((meta->>'pauseOnFocus')::boolean, true),
  COALESCE((meta->>'showControls')::boolean, true),
  COALESCE((meta->>'showIndicators')::boolean, true),
  COALESCE((meta->>'loop')::boolean, true),
  meta->>'updatedByName',
  COALESCE((meta->>'updatedAt')::timestamp, "createdAt")
FROM latest_promo_settings
WHERE meta IS NOT NULL
ON CONFLICT ("id") DO NOTHING;

-- 4i. Migrate latest SystemThemeConfig from AuditLog
WITH latest_theme AS (
  SELECT
    "userId",
    "userName",
    CASE
      WHEN "details" IS NOT NULL AND trim("details") LIKE '{%' THEN "details"::jsonb
      ELSE NULL
    END AS det,
    "createdAt"
  FROM public."AuditLog"
  WHERE "resource" = 'SystemTheme'
    AND "action" = 'SUPERADMIN_THEME_UPDATE'
  ORDER BY "createdAt" DESC, "id" DESC
  LIMIT 1
)
INSERT INTO public."SystemThemeConfig" (
  "id", "activeTheme", "effectiveTheme", "festivalGreeting", "customMessage",
  "scheduleJson", "isScheduledActive", "festivalModeEnabled", "activeFestival",
  "updatedBy", "updatedByName", "createdAt", "updatedAt"
)
SELECT
  'default',
  COALESCE(det->>'activeTheme', 'neutral-default'),
  COALESCE(det->>'effectiveTheme', det->>'activeTheme', 'neutral-default'),
  COALESCE(det->>'festivalGreeting', 'Serving with Excellence & Precision at MTS Lab Kathmandu'),
  det->>'customMessage',
  det->'schedule',
  COALESCE((det->>'isScheduledActive')::boolean, false),
  COALESCE((det->>'effectiveTheme') IN ('dashain', 'tihar', 'holi', 'nepali-new-year'), false),
  CASE
    WHEN (det->>'effectiveTheme') IN ('dashain', 'tihar', 'holi', 'nepali-new-year') THEN det->>'effectiveTheme'
    ELSE 'dashain'
  END,
  "userId",
  COALESCE("userName", det->>'updatedByName'),
  "createdAt",
  "createdAt"
FROM latest_theme
WHERE det IS NOT NULL
ON CONFLICT ("id") DO NOTHING;

-- 4j. Migrate Customer SMS/WhatsApp records from Notification table -> SmsNotification
WITH notif_sms AS (
  SELECT
    "id",
    "repairId",
    "repairNumber",
    "userId",
    "message",
    "type",
    "senderId",
    "senderName",
    "priority",
    "createdAt",
    CASE
      WHEN "metadata" IS NOT NULL AND trim("metadata") LIKE '{%' THEN "metadata"::jsonb
      ELSE '{}'::jsonb
    END AS meta
  FROM public."Notification"
  WHERE "type" IN ('CUSTOMER_SMS', 'CUSTOMER_WHATSAPP')
)
INSERT INTO public."SmsNotification" (
  "id", "repairId", "repairNumber", "customerId", "customerName",
  "customerPhoneRaw", "customerPhoneNormalized", "customerPhoneInternational",
  "deviceModel", "deviceBrand", "messageType", "messageContent",
  "characterCount", "encodingType", "segmentCount", "status", "channel",
  "senderStaffId", "senderStaffName", "senderStaffRole",
  "failureReason", "retryCount", "notes",
  "initiatedAt", "openedAt", "sentAt", "confirmedAt", "failedAt",
  "createdAt", "updatedAt"
)
SELECT
  "id",
  COALESCE("repairId", meta->>'repairId', ''),
  COALESCE("repairNumber", meta->>'repairNumber', ''),
  CASE
    WHEN "userId" LIKE 'customer:%' THEN NULL
    ELSE COALESCE("userId", meta->>'customerId')
  END,
  COALESCE(NULLIF(meta->>'customerName', ''), 'Customer'),
  COALESCE(meta->>'customerPhoneRaw', meta->>'phone', ''),
  COALESCE(meta->>'customerPhoneNormalized', meta->>'phone', ''),
  COALESCE(meta->>'customerPhoneInternational', ''),
  COALESCE(NULLIF(meta->>'deviceModel', ''), 'Device'),
  meta->>'deviceBrand',
  COALESCE(meta->>'messageType', CASE WHEN "type" = 'CUSTOMER_WHATSAPP' THEN 'REPAIR_COMPLETED_WHATSAPP' ELSE 'REPAIR_COMPLETED_SMS' END),
  COALESCE("message", meta->>'messageContent', ''),
  COALESCE((meta->>'characterCount')::integer, length(COALESCE("message", ''))),
  COALESCE(meta->>'encodingType', 'GSM_7'),
  COALESCE((meta->>'segmentCount')::integer, 1),
  COALESCE("priority", meta->>'status', 'STAFF_CONFIRMED_SENT'),
  COALESCE(meta->>'channel', CASE WHEN "type" = 'CUSTOMER_WHATSAPP' THEN 'WHATSAPP' ELSE 'WINDOWS_PHONE_LINK' END),
  COALESCE("senderId", meta->>'senderStaffId', 'system'),
  COALESCE("senderName", meta->>'senderStaffName', 'Staff Member'),
  COALESCE(meta->>'senderStaffRole', 'STAFF'),
  meta->>'failureReason',
  COALESCE((meta->>'retryCount')::integer, 0),
  meta->>'notes',
  COALESCE(NULLIF(meta->>'initiatedAt', '')::timestamp, "createdAt"),
  NULLIF(meta->>'openedAt', '')::timestamp,
  NULLIF(meta->>'sentAt', '')::timestamp,
  NULLIF(meta->>'confirmedAt', '')::timestamp,
  NULLIF(meta->>'failedAt', '')::timestamp,
  "createdAt",
  COALESCE(NULLIF(meta->>'updatedAt', '')::timestamp, "createdAt")
FROM notif_sms
ON CONFLICT ("id") DO NOTHING;

-- 4k. Backfill any legacy SMS_NOTIFICATION_CONFIRMED_SENT from AuditLog not in Notification
WITH audit_sms AS (
  SELECT
    "id",
    "userId",
    "userName",
    "userRole",
    "resourceId",
    "createdAt",
    CASE
      WHEN "details" IS NOT NULL AND trim("details") LIKE '{%' THEN "details"::jsonb
      ELSE '{}'::jsonb
    END AS det
  FROM public."AuditLog"
  WHERE "action" = 'SMS_NOTIFICATION_CONFIRMED_SENT'
)
INSERT INTO public."SmsNotification" (
  "id", "repairId", "repairNumber", "customerId", "customerName",
  "customerPhoneRaw", "customerPhoneNormalized", "customerPhoneInternational",
  "deviceModel", "messageType", "messageContent", "characterCount",
  "encodingType", "segmentCount", "status", "channel",
  "senderStaffId", "senderStaffName", "senderStaffRole",
  "initiatedAt", "openedAt", "sentAt", "confirmedAt", "createdAt", "updatedAt"
)
SELECT
  COALESCE(NULLIF(det->>'notificationId', ''), "id"),
  COALESCE("resourceId", det->>'repairId', ''),
  COALESCE(det->>'repairNumber', ''),
  det->>'customerId',
  COALESCE(NULLIF(det->>'customerName', ''), 'Customer'),
  COALESCE(det->>'phone', ''),
  COALESCE(det->>'phone', ''),
  CASE WHEN COALESCE(det->>'phone', '') <> '' THEN '+977' || (det->>'phone') ELSE '' END,
  COALESCE(NULLIF(det->>'deviceModel', ''), 'Device'),
  CASE WHEN (det->>'channel') = 'WHATSAPP' THEN 'REPAIR_COMPLETED_WHATSAPP' ELSE 'REPAIR_COMPLETED_SMS' END,
  COALESCE(det->>'messageContent', 'Customer notification confirmed sent'),
  length(COALESCE(det->>'messageContent', 'Customer notification confirmed sent')),
  'GSM_7',
  1,
  'STAFF_CONFIRMED_SENT',
  COALESCE(det->>'channel', 'WINDOWS_PHONE_LINK'),
  COALESCE("userId", det->>'confirmedByStaffId', 'staff'),
  COALESCE("userName", det->>'confirmedByStaffName', 'Staff Member'),
  COALESCE("userRole", det->>'confirmedByStaffRole', 'STAFF'),
  "createdAt",
  "createdAt",
  COALESCE(NULLIF(det->>'confirmedAt', '')::timestamp, "createdAt"),
  COALESCE(NULLIF(det->>'confirmedAt', '')::timestamp, "createdAt"),
  "createdAt",
  "createdAt"
FROM audit_sms
ON CONFLICT ("id") DO NOTHING;

-- 4l. Migrate UploadedDocument from AuditLog (DOCUMENT_UPLOAD)
WITH audit_docs AS (
  SELECT
    "id",
    "userId",
    "userName",
    "resource",
    "resourceId",
    "createdAt",
    CASE
      WHEN "metadata" IS NOT NULL AND trim("metadata") LIKE '{%' THEN "metadata"::jsonb
      ELSE '{}'::jsonb
    END AS meta
  FROM public."AuditLog"
  WHERE "action" = 'DOCUMENT_UPLOAD'
)
INSERT INTO public."UploadedDocument" (
  "id", "docType", "referenceNumber", "url", "secureUrl", "publicId",
  "storageProvider", "bytes", "format", "resourceType", "metadataJson",
  "uploadedById", "uploadedByName", "createdAt", "updatedAt"
)
SELECT
  "id",
  COALESCE(NULLIF(meta->>'docType', ''), NULLIF("resource", ''), 'GENERAL'),
  COALESCE(NULLIF(meta->>'referenceNumber', ''), NULLIF("resourceId", ''), 'doc'),
  COALESCE(meta->>'url', meta->>'secureUrl', ''),
  COALESCE(meta->>'secureUrl', meta->>'url'),
  meta->>'publicId',
  COALESCE(meta->>'storageProvider', 'LOCAL_STORAGE'),
  COALESCE((meta->>'bytes')::integer, 0),
  COALESCE(meta->>'format', 'pdf'),
  COALESCE(meta->>'resourceType', 'raw'),
  meta,
  COALESCE(meta->>'uploadedById', "userId"),
  COALESCE(meta->>'uploadedByName', "userName", 'System'),
  "createdAt",
  "createdAt"
FROM audit_docs
WHERE COALESCE(meta->>'url', meta->>'secureUrl', '') <> ''
ON CONFLICT ("id") DO NOTHING;

-- 4m. Migrate AppletShare records from AuditLog (APPLET_SHARE)
WITH audit_shares AS (
  SELECT
    "id",
    "userId",
    "resourceId",
    "createdAt",
    CASE
      WHEN "details" IS NOT NULL AND trim("details") LIKE '{%' THEN "details"::jsonb
      ELSE '{}'::jsonb
    END AS det
  FROM public."AuditLog"
  WHERE "action" = 'APPLET_SHARE'
)
INSERT INTO public."AppletShare" (
  "id", "userId", "appletName", "title", "description", "visibility",
  "sharingTarget", "permissionsJson", "shareToken", "url",
  "allowFork", "expiresAt", "createdById", "createdAt", "updatedAt"
)
SELECT
  COALESCE(NULLIF(det->>'id', ''), NULLIF("resourceId", ''), "id"),
  COALESCE("userId", det->>'createdById'),
  COALESCE(NULLIF(det->>'appletName', ''), NULLIF(det->>'title', ''), 'MTS Lab System'),
  COALESCE(NULLIF(det->>'title', ''), NULLIF(det->>'appletName', ''), 'MTS Lab System'),
  det->>'description',
  COALESCE(det->>'visibility', 'PUBLIC'),
  det->>'sharingTarget',
  det->'permissions',
  NULLIF(det->>'shareToken', ''),
  det->>'url',
  COALESCE((det->>'allowFork')::boolean, true),
  NULLIF(det->>'expiresAt', '')::timestamp,
  COALESCE(det->>'createdById', "userId"),
  COALESCE(NULLIF(det->>'createdAt', '')::timestamp, "createdAt"),
  "createdAt"
FROM audit_shares
ON CONFLICT DO NOTHING;

COMMIT;
