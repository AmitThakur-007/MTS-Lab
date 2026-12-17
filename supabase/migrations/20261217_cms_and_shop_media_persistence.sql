-- ============================================================================
-- MTS LAB: CMS, SLIDESHOW, SHOP & PRODUCT MEDIA PERSISTENCE MIGRATION
-- Target: Supabase PostgreSQL (Idempotent, safe for repeated runs)
-- Matches: prisma/schema.prisma + VULN-007 RLS hardening (service_role only)
-- ============================================================================

-- 1. BannerCategory
CREATE TABLE IF NOT EXISTS public."BannerCategory" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "description" TEXT,
  "color" TEXT NOT NULL DEFAULT '#6366F1',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "displayOrder" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BannerCategory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "BannerCategory_name_key" ON public."BannerCategory"("name");
CREATE UNIQUE INDEX IF NOT EXISTS "BannerCategory_slug_key" ON public."BannerCategory"("slug");
CREATE INDEX IF NOT EXISTS "BannerCategory_isActive_idx" ON public."BannerCategory"("isActive");
CREATE INDEX IF NOT EXISTS "BannerCategory_displayOrder_idx" ON public."BannerCategory"("displayOrder");

-- 2. PromotionalBanner
CREATE TABLE IF NOT EXISTS public."PromotionalBanner" (
  "id" TEXT NOT NULL,
  "eyebrowLabel" TEXT,
  "title" TEXT NOT NULL,
  "subtitle" TEXT,
  "promotionalDescription" TEXT,
  "ctaText" TEXT,
  "ctaUrl" TEXT,
  "ctaOpenInNewTab" BOOLEAN NOT NULL DEFAULT false,
  "categoryId" TEXT,
  "categoryName" TEXT NOT NULL DEFAULT 'General Announcements',
  "desktopImageUrl" TEXT NOT NULL DEFAULT '',
  "desktopImageMetaJson" JSONB,
  "mobileImageUrl" TEXT,
  "mobileImageMetaJson" JSONB,
  "desktopConfigJson" JSONB,
  "mobileConfigJson" JSONB,
  "overlayStrength" TEXT NOT NULL DEFAULT 'medium',
  "textAlign" TEXT NOT NULL DEFAULT 'left',
  "contentPosition" TEXT NOT NULL DEFAULT 'left',
  "themeColor" TEXT NOT NULL DEFAULT '#6366F1',
  "featureTagsJson" JSONB,
  "displayOrder" INTEGER NOT NULL DEFAULT 1,
  "isPublished" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "scheduleStartAt" TIMESTAMPTZ(3),
  "scheduleEndAt" TIMESTAMPTZ(3),
  "createdById" TEXT,
  "createdByName" TEXT,
  "updatedById" TEXT,
  "updatedByName" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PromotionalBanner_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "PromotionalBanner_isPublished_isActive_idx" ON public."PromotionalBanner"("isPublished", "isActive");
CREATE INDEX IF NOT EXISTS "PromotionalBanner_categoryId_idx" ON public."PromotionalBanner"("categoryId");
CREATE INDEX IF NOT EXISTS "PromotionalBanner_displayOrder_idx" ON public."PromotionalBanner"("displayOrder");
CREATE INDEX IF NOT EXISTS "PromotionalBanner_scheduleStartAt_scheduleEndAt_idx" ON public."PromotionalBanner"("scheduleStartAt", "scheduleEndAt");

-- 3. SlideshowSettings
CREATE TABLE IF NOT EXISTS public."SlideshowSettings" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "autoplayEnabled" BOOLEAN NOT NULL DEFAULT true,
  "slideDurationSeconds" INTEGER NOT NULL DEFAULT 5,
  "transitionStyle" TEXT NOT NULL DEFAULT 'fade',
  "transitionDurationMs" INTEGER NOT NULL DEFAULT 500,
  "pauseOnHover" BOOLEAN NOT NULL DEFAULT true,
  "pauseOnFocus" BOOLEAN NOT NULL DEFAULT true,
  "showControls" BOOLEAN NOT NULL DEFAULT true,
  "showIndicators" BOOLEAN NOT NULL DEFAULT true,
  "loop" BOOLEAN NOT NULL DEFAULT true,
  "updatedByName" TEXT,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SlideshowSettings_pkey" PRIMARY KEY ("id")
);

-- 4. HomeSlide (base + extended columns)
CREATE TABLE IF NOT EXISTS public."HomeSlide" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "imageUrl" TEXT NOT NULL DEFAULT '',
  "buttonText" TEXT DEFAULT 'Check Repair Price',
  "buttonLink" TEXT DEFAULT '/services?focus=search',
  "displayOrder" INTEGER NOT NULL DEFAULT 1,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "createdBy" TEXT,
  "updatedBy" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "HomeSlide_pkey" PRIMARY KEY ("id")
);
ALTER TABLE public."HomeSlide" ADD COLUMN IF NOT EXISTS "buttonText" TEXT DEFAULT 'Check Repair Price';
ALTER TABLE public."HomeSlide" ADD COLUMN IF NOT EXISTS "buttonLink" TEXT DEFAULT '/services?focus=search';
ALTER TABLE public."HomeSlide" ADD COLUMN IF NOT EXISTS "displayOrder" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE public."HomeSlide" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE public."HomeSlide" ADD COLUMN IF NOT EXISTS "createdBy" TEXT;
ALTER TABLE public."HomeSlide" ADD COLUMN IF NOT EXISTS "updatedBy" TEXT;
ALTER TABLE public."HomeSlide" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE public."HomeSlide" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX IF NOT EXISTS "HomeSlide_status_idx" ON public."HomeSlide"("status");
CREATE INDEX IF NOT EXISTS "HomeSlide_displayOrder_idx" ON public."HomeSlide"("displayOrder");

-- 5. ShopCategory
CREATE TABLE IF NOT EXISTS public."ShopCategory" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "imageUrl" TEXT,
  "shortDescription" TEXT,
  "displayOrder" INTEGER NOT NULL DEFAULT 1,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "isArchived" BOOLEAN NOT NULL DEFAULT false,
  "seoMetaTitle" TEXT,
  "seoMetaDescription" TEXT,
  "seoCanonicalSlug" TEXT,
  "createdById" TEXT,
  "updatedById" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShopCategory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ShopCategory_name_key" ON public."ShopCategory"("name");
CREATE UNIQUE INDEX IF NOT EXISTS "ShopCategory_slug_key" ON public."ShopCategory"("slug");
CREATE INDEX IF NOT EXISTS "ShopCategory_slug_idx" ON public."ShopCategory"("slug");
CREATE INDEX IF NOT EXISTS "ShopCategory_status_idx" ON public."ShopCategory"("status");
CREATE INDEX IF NOT EXISTS "ShopCategory_isArchived_idx" ON public."ShopCategory"("isArchived");
CREATE INDEX IF NOT EXISTS "ShopCategory_displayOrder_idx" ON public."ShopCategory"("displayOrder");

-- 6. Product (create base if absent + add all extended & SEO/AEO columns)
CREATE TABLE IF NOT EXISTS public."Product" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "price" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "discountPrice" DOUBLE PRECISION,
  "stockQuantity" INTEGER NOT NULL DEFAULT 0,
  "category" TEXT NOT NULL DEFAULT 'Uncategorized',
  "imageUrl" TEXT,
  "rating" DOUBLE PRECISION NOT NULL DEFAULT 4.5,
  "isFeatured" BOOLEAN NOT NULL DEFAULT false,
  "isBestSeller" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "slug" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "sku" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "shortDescription" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "fullDescription" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "priceLabel" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "showPublicPrice" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "trackStock" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "availabilityStatus" TEXT NOT NULL DEFAULT 'IN_STOCK';
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "categoryId" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "brand" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "model" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "galleryImagesJson" JSONB;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "specificationsJson" JSONB;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "customEnquiryMessage" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "status" TEXT NOT NULL DEFAULT 'DRAFT';
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "rating" DOUBLE PRECISION NOT NULL DEFAULT 4.5;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "seoTitle" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "seoMetaDescription" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "seoCanonicalUrl" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "focusKeyword" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "secondaryKeywords" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "ogTitle" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "ogDescription" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "ogImageUrl" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "noIndex" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "aeoDirectAnswer" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "aeoFaqsJson" JSONB;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMPTZ(3);
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "createdById" TEXT;
ALTER TABLE public."Product" ADD COLUMN IF NOT EXISTS "updatedById" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Product_slug_key" ON public."Product"("slug") WHERE "slug" IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS "Product_sku_key" ON public."Product"("sku") WHERE "sku" IS NOT NULL;
CREATE INDEX IF NOT EXISTS "Product_slug_idx" ON public."Product"("slug");
CREATE INDEX IF NOT EXISTS "Product_sku_idx" ON public."Product"("sku");
CREATE INDEX IF NOT EXISTS "Product_status_idx" ON public."Product"("status");
CREATE INDEX IF NOT EXISTS "Product_categoryId_idx" ON public."Product"("categoryId");
CREATE INDEX IF NOT EXISTS "Product_category_idx" ON public."Product"("category");
CREATE INDEX IF NOT EXISTS "Product_brand_idx" ON public."Product"("brand");
CREATE INDEX IF NOT EXISTS "Product_availabilityStatus_idx" ON public."Product"("availabilityStatus");
CREATE INDEX IF NOT EXISTS "Product_noIndex_idx" ON public."Product"("noIndex");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Product_categoryId_fkey'
  ) THEN
    ALTER TABLE public."Product"
      ADD CONSTRAINT "Product_categoryId_fkey"
      FOREIGN KEY ("categoryId") REFERENCES public."ShopCategory"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- 7. ShopMedia
CREATE TABLE IF NOT EXISTS public."ShopMedia" (
  "id" TEXT NOT NULL,
  "url" TEXT NOT NULL,
  "secureUrl" TEXT,
  "publicId" TEXT,
  "storageProvider" TEXT NOT NULL DEFAULT 'LOCAL_STORAGE',
  "folder" TEXT NOT NULL DEFAULT 'mts_lab/products',
  "fileName" TEXT,
  "mimeType" TEXT NOT NULL,
  "format" TEXT,
  "bytes" INTEGER NOT NULL DEFAULT 0,
  "width" INTEGER,
  "height" INTEGER,
  "altText" TEXT,
  "caption" TEXT,
  "entityType" TEXT NOT NULL DEFAULT 'PRODUCT',
  "entityId" TEXT,
  "uploadedById" TEXT,
  "uploadedByName" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShopMedia_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ShopMedia_entityType_entityId_idx" ON public."ShopMedia"("entityType", "entityId");
CREATE INDEX IF NOT EXISTS "ShopMedia_storageProvider_idx" ON public."ShopMedia"("storageProvider");
CREATE INDEX IF NOT EXISTS "ShopMedia_createdAt_idx" ON public."ShopMedia"("createdAt");

-- 8. ShopBanner (base + static slot & draft/publish extended columns)
CREATE TABLE IF NOT EXISTS public."ShopBanner" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "subtitle" TEXT,
  "badgeText" TEXT,
  "promotionalDescription" TEXT,
  "desktopImageUrl" TEXT NOT NULL DEFAULT '',
  "tabletImageUrl" TEXT,
  "mobileImageUrl" TEXT,
  "ctaText" TEXT,
  "ctaUrl" TEXT,
  "secondaryCtaText" TEXT,
  "secondaryCtaUrl" TEXT,
  "placement" TEXT NOT NULL DEFAULT 'SHOP_HERO',
  "categoryId" TEXT,
  "categoryName" TEXT,
  "displayOrder" INTEGER NOT NULL DEFAULT 1,
  "status" TEXT NOT NULL DEFAULT 'ACTIVE',
  "publishState" TEXT NOT NULL DEFAULT 'PUBLISHED',
  "hasUnpublishedChanges" BOOLEAN NOT NULL DEFAULT false,
  "publishedAt" TIMESTAMPTZ(3),
  "publishedSnapshotJson" JSONB,
  "targetDevice" TEXT NOT NULL DEFAULT 'all',
  "staticSlotConfigJson" JSONB,
  "deviceConfigsJson" JSONB,
  "startsAt" TIMESTAMPTZ(3),
  "endsAt" TIMESTAMPTZ(3),
  "createdById" TEXT,
  "updatedById" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShopBanner_pkey" PRIMARY KEY ("id")
);

ALTER TABLE public."ShopBanner" ADD COLUMN IF NOT EXISTS "badgeText" TEXT;
ALTER TABLE public."ShopBanner" ADD COLUMN IF NOT EXISTS "secondaryCtaText" TEXT;
ALTER TABLE public."ShopBanner" ADD COLUMN IF NOT EXISTS "secondaryCtaUrl" TEXT;
ALTER TABLE public."ShopBanner" ADD COLUMN IF NOT EXISTS "publishState" TEXT NOT NULL DEFAULT 'PUBLISHED';
ALTER TABLE public."ShopBanner" ADD COLUMN IF NOT EXISTS "hasUnpublishedChanges" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public."ShopBanner" ADD COLUMN IF NOT EXISTS "publishedAt" TIMESTAMPTZ(3);
ALTER TABLE public."ShopBanner" ADD COLUMN IF NOT EXISTS "publishedSnapshotJson" JSONB;
ALTER TABLE public."ShopBanner" ADD COLUMN IF NOT EXISTS "targetDevice" TEXT NOT NULL DEFAULT 'all';
ALTER TABLE public."ShopBanner" ADD COLUMN IF NOT EXISTS "staticSlotConfigJson" JSONB;
ALTER TABLE public."ShopBanner" ADD COLUMN IF NOT EXISTS "deviceConfigsJson" JSONB;

CREATE INDEX IF NOT EXISTS "ShopBanner_placement_idx" ON public."ShopBanner"("placement");
CREATE INDEX IF NOT EXISTS "ShopBanner_status_idx" ON public."ShopBanner"("status");
CREATE INDEX IF NOT EXISTS "ShopBanner_publishState_idx" ON public."ShopBanner"("publishState");
CREATE INDEX IF NOT EXISTS "ShopBanner_categoryId_idx" ON public."ShopBanner"("categoryId");
CREATE INDEX IF NOT EXISTS "ShopBanner_displayOrder_idx" ON public."ShopBanner"("displayOrder");
CREATE INDEX IF NOT EXISTS "ShopBanner_startsAt_idx" ON public."ShopBanner"("startsAt");
CREATE INDEX IF NOT EXISTS "ShopBanner_endsAt_idx" ON public."ShopBanner"("endsAt");

-- 9. ShopEnquiry
CREATE TABLE IF NOT EXISTS public."ShopEnquiry" (
  "id" TEXT NOT NULL,
  "productId" TEXT,
  "productTitle" TEXT NOT NULL,
  "productSlug" TEXT,
  "productSku" TEXT,
  "productUrl" TEXT NOT NULL,
  "categoryName" TEXT,
  "whatsappNumber" TEXT NOT NULL DEFAULT '9779869276668',
  "whatsappMessage" TEXT NOT NULL,
  "source" TEXT NOT NULL DEFAULT 'PRODUCT_DETAIL',
  "status" TEXT NOT NULL DEFAULT 'NEW',
  "internalNotes" TEXT,
  "handledById" TEXT,
  "handledByName" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShopEnquiry_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ShopEnquiry_productId_idx" ON public."ShopEnquiry"("productId");
CREATE INDEX IF NOT EXISTS "ShopEnquiry_status_idx" ON public."ShopEnquiry"("status");
CREATE INDEX IF NOT EXISTS "ShopEnquiry_source_idx" ON public."ShopEnquiry"("source");
CREATE INDEX IF NOT EXISTS "ShopEnquiry_createdAt_idx" ON public."ShopEnquiry"("createdAt");

-- 10. ShopSettings
CREATE TABLE IF NOT EXISTS public."ShopSettings" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "seoJson" JSONB,
  "homepageSectionsJson" JSONB,
  "whatsappJson" JSONB,
  "storeJson" JSONB,
  "robotsJson" JSONB,
  "updatedById" TEXT,
  "updatedByName" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShopSettings_pkey" PRIMARY KEY ("id")
);

-- 11. ShopRedirect
CREATE TABLE IF NOT EXISTS public."ShopRedirect" (
  "id" TEXT NOT NULL,
  "sourcePath" TEXT NOT NULL,
  "targetPath" TEXT NOT NULL,
  "statusCode" INTEGER NOT NULL DEFAULT 301,
  "entityType" TEXT NOT NULL DEFAULT 'MANUAL',
  "entityId" TEXT,
  "isAuto" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "hitCount" INTEGER NOT NULL DEFAULT 0,
  "lastHitAt" TIMESTAMPTZ(3),
  "notes" TEXT,
  "createdById" TEXT,
  "updatedById" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ShopRedirect_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "ShopRedirect_sourcePath_key" ON public."ShopRedirect"("sourcePath");
CREATE INDEX IF NOT EXISTS "ShopRedirect_sourcePath_idx" ON public."ShopRedirect"("sourcePath");
CREATE INDEX IF NOT EXISTS "ShopRedirect_isActive_idx" ON public."ShopRedirect"("isActive");
CREATE INDEX IF NOT EXISTS "ShopRedirect_entityType_idx" ON public."ShopRedirect"("entityType");
CREATE INDEX IF NOT EXISTS "ShopRedirect_entityId_idx" ON public."ShopRedirect"("entityId");

-- ============================================================================
-- STRICT ROW LEVEL SECURITY (SERVICE_ROLE ONLY — SERVER-MEDIATED API ARCHITECTURE)
-- ============================================================================
DO $$
DECLARE
  tbl TEXT;
  target_tables TEXT[] := ARRAY[
    'BannerCategory',
    'PromotionalBanner',
    'SlideshowSettings',
    'HomeSlide',
    'ShopCategory',
    'Product',
    'ShopMedia',
    'ShopBanner',
    'ShopEnquiry',
    'ShopSettings',
    'ShopRedirect'
  ];
BEGIN
  FOREACH tbl IN ARRAY target_tables LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated, PUBLIC;', tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', tbl);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I;', tbl || '_service_role_all', tbl);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO service_role USING (true) WITH CHECK (true);',
      tbl || '_service_role_all',
      tbl
    );
  END LOOP;
END $$;
