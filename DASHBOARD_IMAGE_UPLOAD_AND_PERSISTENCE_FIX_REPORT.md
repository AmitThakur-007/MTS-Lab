# MTS Lab — Dashboard Image Upload, Persistence, Cache & Public Display Fix Report

## 1. Executive Summary

This report documents the root causes identified and permanent fixes implemented across MTS Lab's admin image upload, storage persistence, cache invalidation, and public storefront rendering pipelines. All fixes repair existing uploaders, routes, storage services, Supabase migrations, and UI components without creating parallel upload systems or weakening authentication, RBAC, or magic-byte security checks.

Verified outcomes across the repaired codebase:
- **6 unit/integration/regression test suites (42 tests total)** pass with zero failures.
- **Live HTTP verification** on `http://localhost:3000` and **authenticated end-to-end API smoke tests** across Slideshow CMS, Shop Media, Shop Categories, Shop Hero & Static Slots (`SHOP_STATIC_1..3`), Shop Products, and Legacy Products pass with clean temporary artifact teardown.
- **Production build (`npm run build`), `compile_applet`, and `lint_applet` (`tsc --noEmit`)** succeed with zero errors.

---

## 2. End-to-End Image Workflow Traced

Every dashboard image workflow follows a single unified pipeline:

```text
Dashboard Modal / Form UI
  -> Image Uploader (ImageUpload / bannerImageUpload / shopImageOptimizer)
    -> Express Upload API (/api/admin/slides-cms/upload-image | /api/shop/media/upload | /api/upload/image)
      -> Auth + RBAC + Magic-Byte Validation + Dimensions Check
        -> Cloudinary Upload (Vercel/Production) OR Local /uploads Snapshot (Local Dev Only)
          -> Supabase Table Write (PromotionalBanner / ShopBanner / ShopCategory / Product / ShopMedia / HomeSlide)
            -> Media Reference Linking (ShopMedia.entityId) & Server Cache Invalidation + Realtime Broadcast
              -> Public API Response (Cache-Control: public, max-age=0, must-revalidate + ETag)
                -> Public Page Render (SafeImage / HeroSlider / ShopHeroFourBanner / Shop / ShopProductDetailPage)
```

---

## 3. Root Causes Identified by Module

### A. Homepage Slideshow / Promotional Banner CMS
1. **Stale Cache & Browser Revalidation**: `promotionalBannersStorage.ts` did not invalidate the `promo-banners` server cache namespace upon banner/category/settings mutations, and `GET /api/public/promotional-banners` lacked `max-age=0, must-revalidate`, delaying visibility of published or reordered banners.
2. **Unsaved Upload Wipe During Form Session**: `BannerEditorDialog.tsx` lacked a session-initialization lock (`initializedSessionKeyRef`), allowing background category quick-creates or realtime prop refreshes to re-run the `useEffect` and clear uploaded desktop/mobile image fields mid-edit.
3. **Upload Header & 401 Token Refresh**: `src/lib/bannerImageUpload.ts` sent `'x-device-id'` instead of `'x-device-identifier'` and failed immediately on an expired short-lived JWT (`401`) rather than performing a single refresh attempt via `refreshAuthSession()`.
4. **Shared Asset Deletion Risk**: `deletePromotionalBanner` and `slidesStorage` could delete Cloudinary or local assets without first checking cross-table references across `PromotionalBanner`, `ShopMedia`, `ShopBanner`, and `HomeSlide`.
5. **Silent Schema Degradation**: Missing CMS tables in serverless/production environments could mask `503` unavailability as `404` or local fallback, and lacked periodic schema capability re-probing after migrations are applied.

### B. Shop Management Dashboard, Hero Banners & Static Image Slots (`SHOP_STATIC_1..3`)
1. **Media Library Entity Linking & Usage Count**: `createShopBanner`, `updateShopBanner`, `createShopCategory`, and `updateShopCategory` did not attach `ShopMedia.entityId` for newly associated URLs, and `listShopMedia()` omitted `tabletImageUrl` when calculating `usageCount` and `usedByTitles`.
2. **Reorder Snapshot Desync**: `reorderShopBanners()` updated `displayOrder` without updating `publishedSnapshotJson`, causing public storefront sorting of published static slots and hero banners to retain old ordering until a separate publish call.
3. **Modal Reset During Live Updates**: `ShopBannerFormDialog.tsx` reset unsaved form state and newly uploaded desktop/tablet/mobile images whenever parent props updated while the modal remained open.
4. **Sticky Error State in Thumbnails & Storefront Hero**: `ShopBannersPage.tsx` (`BannerThumbnail`) and `ShopHeroFourBanner.tsx` kept error state keyed only by banner ID (or un-reset `failed` state), preventing a fixed or replaced image URL from re-rendering until full reload.

### C. Product Management Dashboards (`ShopProductsPage` & Legacy `Products.tsx`)
1. **Product Gallery Desync on Legacy Update/Clear**: Calling `updateShopProduct()` with a new `imageUrl` (or empty `imageUrl: ''`) while omitting `galleryImages` left stale `galleryImages` intact (keeping old `isMain: true` images alive or failing to clear the gallery).
2. **Stale Modal State & File Input Reuse**: `Products.tsx` did not reset `newProduct` to a clean `initialNewProductState` after adding a product and did not synchronize `galleryImages` with `ImageUpload` `onChange`/`onRemove` handlers. `ImageUpload.tsx` also did not clear `fileInputRef.current.value`, blocking re-selection of the same filename after removal/error.
3. **Sticky Public Image Error States & Public Products Caching**: `Shop.tsx` keyed `failedImageIds` solely by `product.id`, `ShopProductDetailPage.tsx` did not reset `imageError` when `activeImage.url` changed, and `GET /api/public/products` needed `public, max-age=0, must-revalidate`.
4. **Extended Column Safeguard**: Missing extended `Product` columns in serverless/production mode must fail closed with HTTP `503` instead of silently discarding `galleryImagesJson` and SEO metadata.

### D. Supabase Schema Drift
- Missing idempotent DDL & strict `service_role` RLS migration guaranteeing all CMS, Shop, Media, Product, and Banner columns exist in production Supabase (`BannerCategory`, `PromotionalBanner`, `SlideshowSettings`, `HomeSlide`, `ShopCategory`, `Product`, `ShopMedia`, `ShopBanner`, `ShopEnquiry`, `ShopSettings`, `ShopRedirect`).

---

## 4. Code Changes Implemented

### Backend Services & Routes
- **`/api/_server/services/promotionalBannersStorage.ts`**:
  - Added `invalidatePromoBannersCache()` across banner, category, settings, and reorder mutations.
  - Added 15-second schema capability re-probe (`SCHEMA_RETRY_COOLDOWN_MS = 15_000`) when any table capability is `false`.
  - Enforced early fail-closed HTTP `503` when `!isLocalSnapshotEnabled()` and CMS tables are unavailable across create/update/reorder/delete operations.
  - Executed `PromotionalBanner` DB deletion prior to asset cleanup and checked cross-table asset references (`PromotionalBanner`, `ShopMedia`, `ShopBanner`, `HomeSlide`) before deleting files/Cloudinary assets.
- **`/api/_server/services/slidesStorage.ts`**:
  - Guarded Cloudinary deletion in `updateSlide` and `deleteSlide` against deleting assets still referenced by other slides.
- **`/api/_server/routes/slidesCms.ts`**:
  - Updated `handlePublicPromotionalBanners` cache control to `public, max-age=0, must-revalidate`.
- **`/api/_server/services/shopStorage.ts`**:
  - Added 15-second schema capability re-probe in `detectSchemaCapabilities()`.
  - Enforced early fail-closed HTTP `503` in `createShopProduct` and `updateShopProduct` when `extendedProductColumnsSupported === false` in non-snapshot mode.
  - Fixed `updateShopProduct()` to clear `galleryImages = []` and `imageUrl = null` when `imageUrl` is cleared without `galleryImages`, and promote a newly provided `imageUrl` to `isMain: true` at `sortOrder: 0` when `galleryImages` is omitted.
  - Added `attachEntityMediaReferences('BANNER' | 'CATEGORY', ...)` and wired it into `createShopCategory`, `updateShopCategory`, `createShopBanner`, and `updateShopBanner`.
  - Updated `listShopMedia()` usage calculation to include `tabletImageUrl` alongside `desktopImageUrl` and `mobileImageUrl`.
  - Updated `reorderShopBanners()` to persist updated `publishedSnapshotJson` in Supabase `.update(...)` when extended banner columns are supported.
- **`/api/_server/routes/products.ts`**:
  - Updated `GET /api/public/products` response header to `public, max-age=0, must-revalidate`.

### Frontend Uploaders, Dashboards & Storefront Components
- **`/src/lib/bannerImageUpload.ts`**: Switched header to `'x-device-identifier'`, added `'X-Requested-With': 'XMLHttpRequest'`, and implemented single automatic `401` retry via `refreshAuthSession()`.
- **`/src/components/slideshow/BannerEditorDialog.tsx`**: Added `initializedSessionKeyRef` per-session guard (`edit:<id>` / `create`) plus category auto-defaulting without wiping uploaded images or edits.
- **`/src/components/shop/ShopBannerFormDialog.tsx`**: Added `initializedSessionKeyRef` guard (`edit:<id>` / `create:<placement>`) isolating active edits from background prop updates.
- **`/src/components/ImageUpload.tsx`**: Reset `fileInputRef.current.value = ''` inside `handleFileChange` so re-selecting the same file always triggers change events.
- **`/src/pages/dashboard/Products.tsx`**: Added `initialNewProductState` reset after product creation and synchronized `galleryImages` on upload/remove in Add and Edit modals.
- **`/src/pages/dashboard/shop/ShopBannersPage.tsx`**: Reset `BannerThumbnail` `failed` state whenever `src` changes.
- **`/src/pages/Shop.tsx`**: Keyed `failedImageIds` by `${product.id}:${realImageUrl || ''}`.
- **`/src/pages/ShopProductDetailPage.tsx`**: Reset `imageError` and `imageLoaded` when `activeImage?.url` changes.
- **`/src/components/shop/ShopHeroFourBanner.tsx`**: Keyed `failedHeroIds` by `${slide.id}:${url}` so corrected URLs immediately attempt loading.

---

## 5. Supabase Schema & RLS Migration

Created idempotent SQL migration:
- **`/supabase/migrations/20261217_cms_and_shop_media_persistence.sql`**

This migration idempotently creates and upgrades all required tables, columns, foreign keys, indexes, grants, and Row-Level Security policies matching `/SUPABASE_RLS_MANUAL_CHECKLIST.md`:
- Tables covered: `BannerCategory`, `PromotionalBanner`, `SlideshowSettings`, `HomeSlide`, `ShopCategory`, `Product` (extended + SEO/AEO fields), `ShopMedia`, `ShopBanner` (base + static slot + draft/publish snapshot fields), `ShopEnquiry`, `ShopSettings`, and `ShopRedirect`.
- RLS & Grants: Revokes table privileges from `anon`, `authenticated`, and `PUBLIC`, grants full access exclusively to `service_role`, enables RLS on every table, and installs strict `FOR ALL TO service_role` policies so all traffic goes securely through authenticated Express backend routes.

---

## 6. Cloudinary & Vercel Environment Configuration Verification

Inspected environment variable configuration (existence checks only; zero secret values printed):
- In the **local preview container**, `.env` does not set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `REFRESH_SECRET`, or Cloudinary credentials (`CLOUDINARY_URL` / `CLOUDINARY_CLOUD_NAME` + `CLOUDINARY_API_KEY` + `CLOUDINARY_API_SECRET`). Local dev therefore operates with local `/uploads/` storage and in-memory dev session fallback when RLS blocks anonymous writes.
- In **Vercel Production** (where `VERCEL=1` / `NODE_ENV=production` disables local filesystem fallback cleanly), the following environment variables must be present and non-placeholder in the Vercel project settings:
  - `SUPABASE_URL` (and/or `VITE_SUPABASE_URL`)
  - `SUPABASE_ANON_KEY` (and/or `VITE_SUPABASE_ANON_KEY`)
  - `SUPABASE_SERVICE_ROLE_KEY` (required by `api/_server/config/supabase.ts` at startup)
  - `JWT_SECRET` and `REFRESH_SECRET` (distinct CSPRNG secrets >= 32 chars)
  - `CLOUDINARY_URL` **or** all three of `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (required for persistent cloud media uploads on Vercel)

---

## 7. Cache Invalidation, Real-Time Sync & HTTP Cache-Control

- Public APIs serving mutable images (`GET /api/public/promotional-banners`, `GET /api/public/shop/banners`, `GET /api/public/shop/catalog`, `GET /api/public/products`) now consistently emit `Cache-Control: public, max-age=0, must-revalidate` alongside weak ETags (`W/"..."`).
- Server-side `BoundedSwrCache` namespaces (`promo-banners`, `shop-public`, `public-leadership-photos`) are explicitly invalidated on every create, update, publish, reorder, and delete operation.
- Realtime broadcasts preserve isolation (`ShopMedia` upload events notify Media Library listeners without forcing product/banner editor form resets).

---

## 8. Security, Auth & RBAC Preserved

- `api/_server/middleware/auth.ts` remains strictly enforced: HS256 JWT verification requires a valid `sid` (session UUID), matching `Session` row (not revoked/expired), `tokenVersion` check (`tv`), and device authorization check (`checkDeviceAuthorization`).
- Role-based access control (`authorize(['SUPER_ADMIN', 'ADMIN'])` / role matrices) and binary magic-byte + MIME signature inspection on all upload endpoints remain intact and verified (`401` unauthenticated, `403` insufficient role, `400` spoofed MIME/signature).
- Error handlers return sanitized `400`/`404`/`409`/`503` payloads without exposing internal filesystem paths or stack traces.

---

## 9. Verification & Test Suite Results

### Automated Test Suites Executed (`npx tsx --test`)
| Test File | Result | Notes |
| --- | --- | --- |
| `/tests/dashboardImageFixRegression.test.ts` | Passed (5/5) | Fail-closed `503` guards, `promo-banners` cache invalidation, `ShopMedia` `entityId` + `tabletImageUrl` usage, `reorderShopBanners` `publishedSnapshotJson` update, `updateShopProduct` gallery replace/clear, frontend guards |
| `/tests/imageDeliveryFix.test.ts` | Passed (6/6) | Cloudinary URL normalization, `publicId` extraction, leadership overrides, serverless `503` propagation |
| `/tests/shopProductImageUploadReset.test.ts` | Passed (3/3) | Realtime isolation, modal draft persistence, multi-image E2E upload/save/reorder/cleanup & magic-byte validation |
| `/tests/staticSlotBannerSystem.test.ts` | Passed (7/7) | Layout bounds, CSS sanitization, per-device image fallback, draft/publish snapshot isolation, `ShopHeroFourBanner` SSR |
| `/tests/vercelServerlessStorageFix.test.ts` | Passed (6/6) | Vercel preview/production zero-FS writes, `503` error propagation & automatic recovery |
| `/tests/slideshowCmsAdvanced.test.ts` | Passed (15/15) | URL sanitization, Kathmandu scheduling, lifecycle status, RBAC matrix, full banner upload/CRUD/reorder/publish/public flow, `HeroSlider` controls & SSR |

**Total: 42 / 42 tests passed (0 failures).**

### Live HTTP & End-to-End Smoke Verification
- Verified `http://localhost:3000` live routes (`/`, `/api/public/promotional-banners`, `/api/public/shop/banners`, `/api/public/shop/catalog`, `/api/public/products`) return `200` with expected `Cache-Control: public, max-age=0, must-revalidate` headers, and `/api/admin/slides-cms/upload-image` & `/api/shop/media/upload` reject unauthenticated requests with `401`.
- Executed full authenticated E2E HTTP smoke cycle across Promotional Banners, Shop Media Upload (`entityType: BANNER`), Shop Categories, Static Slot (`SHOP_STATIC_1`) create/publish, Shop Product create + legacy `PUT /api/products/:id` image clear, Media Library `usageCount` tracking, and spoofed binary `400` rejection.
- Confirmed zero leftover test files remain in `/uploads/` or `/data/`.

---

## 10. Production Build, Compilation & Lint Status

- `npm run build` (Vite client bundle + Express server build `dist/server.cjs` + Vercel bundle `api/index.js`): **Passed**.
- `compile_applet`: **Passed (`Build succeeded - the applet is compiled`)**.
- `lint_applet` (`tsc --noEmit`): **Passed (0 TypeScript errors)**.

---

## 11. Workspace & Git Repository Status

- Note: `/app/applet` is an imported workspace without a `.git` repository (`git` metadata is not present in this directory). All changes are cleanly saved in the workspace filesystem and verified in `/uploads/` and `/data/` with no test artifacts left behind.

---

## 12. Remaining Deployment Checklist (User Environment Actions)

1. **Apply SQL Migration in Supabase**: Run `/supabase/migrations/20261217_cms_and_shop_media_persistence.sql` in the target Supabase SQL Editor (safe and idempotent if tables already exist; adds missing columns, constraints, indexes, and `service_role`-only RLS).
2. **Confirm Vercel Production Environment Variables**: Verify `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `JWT_SECRET`, `REFRESH_SECRET`, and Cloudinary credentials (`CLOUDINARY_URL` or `CLOUDINARY_CLOUD_NAME` + `CLOUDINARY_API_KEY` + `CLOUDINARY_API_SECRET`) are set in Vercel Production and redeploy so serverless functions run with live DB + Cloudinary persistence.
