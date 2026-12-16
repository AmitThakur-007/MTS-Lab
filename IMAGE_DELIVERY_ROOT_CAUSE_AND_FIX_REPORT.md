# MTS Lab — Complete Image Delivery & Serverless Storage Root-Cause Investigation and Permanent Fix Report

**Target Application:** MTS Lab (`https://www.mobiletechnologystation.com.np/`)
**Date:** December 16, 2026
**Scope:** End-to-end audit and permanent remediation of image delivery, Cloudinary integration, Vercel serverless filesystem storage, CMS/catalog display logic, leadership team portrait persistence, and frontend resilient image rendering.

---

## 1. Executive Summary & Diagnostic Classification

This investigation traced every image pipeline from React UI components through backend Express endpoints (`/api/*`) to Supabase PostgreSQL and Cloudinary CDN. Multiple independent root causes were identified and permanently resolved in code, while two live production operational conditions were also isolated.

| Finding | Classification | Affected Website Areas | Permanent Resolution |
|---|---|---|---|
| **Vercel Read-Only Filesystem `ENOENT`/`EROFS` Errors** (`slidesStorage.ts`, `slides.ts`, `upload.ts`, `superAdmin.ts`, plus previously remediated `promotionalBannersStorage.ts`, `shopStorage.ts`, `systemThemeService.ts`, `public.ts`) | **Confirmed (Code Root Cause)** | Hero slides, promotional banners, shop config/catalog, media uploads, About leadership photos | Replaced direct `/var/task/data` / `public/images/team` writes with `isLocalSnapshotEnabled()` guards, threw structured HTTP `503` on serverless when DB/Cloudinary is unavailable, and persisted leadership photo overrides durably in Cloudinary + Supabase. |
| **`ShopProductDetailPage.tsx` `sr-only` Cached-Image Deadlock** | **Confirmed (Code Root Cause)** | Shop product detail gallery (`/shop/:slug`) | Removed `sr-only` hiding class, converted `ShopProductGallerySkeleton` to an `absolute inset-0 pointer-events-none` overlay, and added `mainImgRef.current?.complete && naturalWidth > 0` synchronization on mount/src change so cached images render immediately. |
| **Leadership Team Photo Persistence Gap** | **Confirmed (Code Root Cause)** | About page (`/about`) leadership cards & Super Admin photo upload (`POST /api/admin/team/update-photo`) | Integrated Cloudinary (`folder: mts_lab/leadership`), added Supabase persistence via `UploadedDocument` (`docType = 'LEADERSHIP_PHOTO'`) + `AuditLog` fallback, exposed public `GET /api/public/leadership-photos`, and wired `About.tsx` to hydrate overrides with clean fallback to bundled `/images/team/*.jpg` portraits. |
| **Unnormalized `http://res.cloudinary.com` Mixed-Content & Raw `<img>` Fragility** | **Confirmed (Code Root Cause)** | Promotional banners, Media Library, Shop dashboard, Product catalog, Staff/Settings/Inventory previews | Added `normalizeCloudinaryUrl()` / `normalizeDeliveryImageUrl()` upgrading `http://res.cloudinary.com/` to `https://`, hardened transform/public-ID parsing in `cloudinaryService.ts` & `imageOptimization.ts`, and deployed `<SafeImage>` across dashboard and storefront surfaces. |
| **Live Production Empty CMS Payloads & Stale Serverless Bundle** | **Confirmed (Production Data / Pending Deployment)** | `https://www.mobiletechnologystation.com.np/` (`/api/public/promotional-banners`, `/api/public/shop/catalog`) | Live probes showed `/api/public/promotional-banners` returning `200 {"banners":[]}` and `/api/public/shop/catalog` returning empty arrays because live Supabase tables currently hold 0 published rows (`PromotionalBanner`, `Product`, `ShopBanner`) and live Vercel still serves the pre-fix bundle until redeployed. |
| **CSP / CORS / Static Asset Blocking** | **Not Responsible** | Public static assets & Cloudinary CDN requests | Live response headers carry no `Content-Security-Policy` blocking `res.cloudinary.com`, and bundled static images (`/images/team/*.jpg`, `/assets/images/*.jpg`) return `200 OK`. |

---

## 2. End-to-End Trace by Website Area

| Area | Frontend Component | API Endpoint(s) | Storage / CDN Source | Root Cause Found & Fix Applied |
|---|---|---|---|---|
| **Homepage Hero Slides** | `HeroSlider.tsx` | `GET /api/public/slides`, `GET /api/slides`, `POST /api/slides/*` | Supabase `HomeSlide` + Cloudinary / `/assets/images/*` | `slidesStorage.ts` ran top-level `fs.mkdirSync(DATA_DIR)` and swallowed Supabase write failures while attempting local writes. Guarded with `isLocalSnapshotEnabled()`, added `SlidesStorageUnavailableError` (`503`), and normalized returned Cloudinary URLs in `routes/slides.ts`. |
| **Promotional Banners** | `PromotionalBannerSlideshow.tsx`, `SlideshowManagement.tsx`, `BannerEditorDialog.tsx` | `GET /api/public/promotional-banners`, `GET/POST/PUT /api/slides-cms/*` | Supabase `PromotionalBanner` + Cloudinary | Backend `/var/task/data/promotional_banners_cms.json.*.tmp` `ENOENT` fixed via `localSnapshot.ts`; frontend updated to pass URLs through `optimizeImageUrl()`, `getLocalWebpSource()`, `<SafeImage>`, and `onError` gradient fallback. |
| **Shop Banners & Static Slots** | `ShopHeroFourBanner.tsx`, `ShopBannersPage.tsx`, `ShopBannerFormDialog.tsx`, `ShopStorefrontPreviewPage.tsx` | `GET /api/public/shop/catalog`, `GET /api/public/shop/config`, `GET/POST /api/shop/banners/*` | Supabase `ShopBanner` & `ShopSettings` + Cloudinary | Backend `/var/task/data/shop_foundation.json.*.tmp` `ENOENT` fixed; `http://` Cloudinary URLs normalized to `https://`; thumbnails and previews upgraded to `<SafeImage>`. |
| **Shop Product Catalog & Detail** | `Shop.tsx`, `ShopProductDetailPage.tsx`, `ShopSearchAutocompleteDropdown.tsx`, `ShopProductsPage.tsx`, `ShopProductFormDialog.tsx`, `ShopProductPreviewDialog.tsx` | `GET /api/public/shop/catalog`, `GET /api/public/shop/products/:slug`, `/api/shop/products/*` | Supabase `Product` + Cloudinary | Eliminated `sr-only` cached-image deadlock in `ShopProductDetailPage.tsx` using overlay skeleton + `mainImgRef` `complete && naturalWidth > 0` sync; replaced raw product thumbnails with `<SafeImage>` + `<Package>` fallback. |
| **Media Library & General Uploads** | `ShopMediaLibraryPage.tsx`, `ImageUpload.tsx` | `POST /api/upload`, `GET /api/upload/documents`, `GET /api/shop/media` | Cloudinary (`mts_lab/*`) + Supabase `UploadedDocument` / `ShopMedia` | Normalized uploaded URLs to HTTPS; prevented `saveVerifiedBufferLocally` from touching read-only disk in serverless; upgraded Media Library & `ImageUpload` previews to `<SafeImage>`. |
| **Leadership Team Photos** | `About.tsx` | `GET /api/public/leadership-photos`, `POST /api/admin/team/update-photo` | Cloudinary (`mts_lab/leadership`) + Supabase `UploadedDocument` / `AuditLog` + bundled `/images/team/*.jpg` | Previously wrote exclusively to read-only `public/images/team/<file>` (`503 EROFS`) and lacked a read API. Implemented Cloudinary upload + Supabase persistence + `/api/public/leadership-photos` + `About.tsx` hydration with clean fallback; excluded `LEADERSHIP_PHOTO` rows from default `GET /api/upload/documents` listings. |
| **Dashboard Staff, Settings, Products & Inventory** | `Staff.tsx`, `Settings.tsx`, `Products.tsx`, `InventoryFilesManager.tsx`, `ShopCategoriesPage.tsx`, `ShopOverviewPage.tsx`, `ShopSeoManagementPage.tsx` | `/api/users`, `/api/products`, `/api/inventory/*` | Cloudinary / Supabase URLs | Replaced raw `<img>` tags (and hardcoded external Unsplash default in `Products.tsx`) with `<SafeImage>` and contextual icon/initials fallbacks. |

---

## 3. Cloudinary & Environment Configuration Verification

### Code Hardening (`api/_server/services/cloudinaryService.ts` & `src/lib/imageOptimization.ts`)
- **Automatic HTTPS Upgrade:** `normalizeCloudinaryUrl()` and `normalizeDeliveryImageUrl()` rewrite `http://res.cloudinary.com/...` to `https://res.cloudinary.com/...` preventing browser mixed-content blocks.
- **Strict Host & Cloud Validation:** `isValidCloudinaryUrl()` parses `URL`, enforces `https:` protocol, checks exact lowercase hostname `res.cloudinary.com` (blocking lookalike domains like `evil-res.cloudinary.com`), and verifies the configured `cloudName` path prefix.
- **Transform-Aware Public ID Extraction:** `extractPublicIdFromUrl()` ignores inline transform segments (`f_auto,q_auto:good,w_...`, `ar_`, `e_`) and version segments (`v123456/`) when deriving the Cloudinary `public_id` for cleanup/deletion.
- **Double-Transform Prevention:** `optimizeImageUrl()` skips rewriting URLs that already contain Cloudinary transformation directives or `data:`/`blob:`/local relative paths.

### Required Production Environment Variables (Names Only)
Verify the following keys are configured in Vercel **Production** environment settings before redeploying (never commit or print secret values):
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` *(or `CLOUDINARY_URL`)*
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`
- `JWT_SECRET`, `REFRESH_SECRET`

Once deployed, Super Admins can verify live Cloudinary connectivity via:
- `GET /api/upload/status` (checks credentials & `cloudinary.api.ping()`)
- `POST /api/upload/test` (performs a live upload + delete round-trip health check)

---

## 4. Files Added & Modified

### Backend (`/api/_server/`)
- **Modified:** `/api/_server/services/cloudinaryService.ts` — HTTPS normalization, hardened URL validation, transform-aware `extractPublicIdFromUrl()`.
- **Modified:** `/api/_server/services/slidesStorage.ts` — Removed eager disk directory creation, gated local snapshots behind `isLocalSnapshotEnabled()`, exported `SlidesStorageUnavailableError` (`503`).
- **Modified:** `/api/_server/routes/slides.ts` — Serverless upload guards, Cloudinary URL normalization, preserved HTTP `503` error codes.
- **Modified:** `/api/_server/routes/upload.ts` — Serverless local-buffer guard, Cloudinary URL normalization, filtered `docType = 'LEADERSHIP_PHOTO'` out of default `/api/upload/documents` results.
- **Added:** `/api/_server/services/leadershipPhotoStorage.ts` — Durable cloud-first leadership portrait override store (`UploadedDocument` primary, `AuditLog` fallback, in-memory & local-dev-only snapshot cache).
- **Modified:** `/api/_server/routes/superAdmin.ts` — Updated `POST /api/admin/team/update-photo` to upload to Cloudinary (`mts_lab/leadership`), persist via `saveLeadershipPhotoOverride()`, invalidate `public-leadership-photos` cache, and fail gracefully with HTTP `503` if unconfigured in serverless.
- **Modified:** `/api/_server/routes/public.ts` — Added `GET /api/public/leadership-photos` and `GET /api/leadership-photos` with ETag & SWR caching.
- **Rebuilt Bundles:** `/api/index.js` and `/dist/server.cjs` rebuilt cleanly from current source.

### Frontend (`/src/`)
- **Added:** `/src/components/common/SafeImage.tsx` — Centralized image wrapper with URL normalization, Cloudinary optimization options, progressive `<picture>` WebP support, `referrerPolicy="no-referrer"`, state reset on `src` change, and resilient fallback UI on `onError`.
- **Modified:** `/src/lib/imageOptimization.ts` — Added `normalizeDeliveryImageUrl()` and case-insensitive/transform-safe `optimizeImageUrl()`.
- **Modified:** `/src/pages/ShopProductDetailPage.tsx` — Eliminated `sr-only` cached-image deadlock via overlay skeleton + `mainImgRef` load check; upgraded thumbnails and related products to `<SafeImage>`.
- **Modified:** `/src/components/slideshow/PromotionalBannerSlideshow.tsx` — Added `optimizeImageUrl()`, `getLocalWebpSource()`, and `imageFailed` fallback handling.
- **Modified:** `/src/pages/About.tsx` — Hydrates persisted leadership photo overrides from `/api/public/leadership-photos` with single-step fallback to bundled portraits and initials card.
- **Modified:** `/src/components/ImageUpload.tsx`, `/src/components/inventory/InventoryFilesManager.tsx`, `/src/components/shop/ShopBannerFormDialog.tsx`, `/src/components/shop/ShopProductFormDialog.tsx`, `/src/components/shop/ShopProductPreviewDialog.tsx`, `/src/components/slideshow/BannerEditorDialog.tsx` — Migrated previews/pickers to `<SafeImage>`.
- **Modified:** `/src/pages/dashboard/Staff.tsx`, `/src/pages/dashboard/Settings.tsx`, `/src/pages/dashboard/Products.tsx`, `/src/pages/dashboard/SlideshowManagement.tsx`, `/src/pages/dashboard/shop/ShopMediaLibraryPage.tsx`, `/src/pages/dashboard/shop/ShopProductsPage.tsx`, `/src/pages/dashboard/shop/ShopCategoriesPage.tsx`, `/src/pages/dashboard/shop/ShopStorefrontPreviewPage.tsx`, `/src/pages/dashboard/shop/ShopOverviewPage.tsx`, `/src/pages/dashboard/shop/ShopSeoManagementPage.tsx` — Migrated thumbnails/avatars/previews to `<SafeImage>` with contextual fallbacks.

### Tests Added
- **Added:** `/tests/imageDeliveryFix.test.ts` — 6 automated test suites verifying URL normalization/optimization, URL security validation, backend Cloudinary parsing/validation, serverless `slidesStorage` non-write + `503` behavior, `UploadedDocument` leadership photo persistence + `GET /api/public/leadership-photos` + `POST /api/admin/team/update-photo` `503` handling, and frontend `<SafeImage>` / cached-image deadlock fixes.

---

## 5. Verification Results

- **Production Bundle (`npm run build`):** Succeeded (`vite build` + `dist/server.cjs` + `api/index.js`).
- **Automated Test Runs (`npx tsx --test`):**
  - `tests/imageDeliveryFix.test.ts`: **6/6 passed**
  - `tests/vercelServerlessStorageFix.test.ts`: **3/3 passed**
  - `tests/shopPublicRedesignPhase1.test.ts`: **7/7 passed**
  - `tests/shopPublicRedesignPhase2.test.ts`: **4/4 passed**
  - `tests/shopManagementPhase1.test.ts`: **7/7 passed**
  - `tests/shopManagementPhase2.test.ts`: **6/6 passed**
  - `tests/shopManagementPhase3.test.ts`: **7/7 passed**
  - `tests/brandLogo.test.ts`: **7/7 passed**
  - `tests/phase1Vuln004XssAndUrls.test.ts`: **9/9 passed**
- **Vercel Serverless Runtime Smoke Test (`VERCEL=1 NODE_ENV=production node -e "import('./api/index.js')..."`):**
  - Confirmed zero `ENOENT`, zero `EROFS`, and zero `/var/task/data` warnings during cold start and public route requests (`/api/health`, `/api/public/promotional-banners`, `/api/public/shop/config`, `/api/public/shop/catalog`, `/api/slides`, `/api/public/slides`, `/api/public/leadership-photos`).
  - Confirmed graceful HTTP `503` JSON responses on DB-dependent endpoints when database connectivity is absent, and HTTP `200` on preset/default endpoints.
- **Git Status Note:** This imported workspace does not contain a `.git` repository, so local commit/branch/push steps were intentionally skipped.

---

## 6. Post-Deployment Operational Checklist

1. **Deploy Updated Code & Bundle:** Deploy the updated application (including rebuilt `api/index.js` and `dist/`) to Vercel Production.
2. **Verify Environment Variables:** Confirm `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (or `CLOUDINARY_URL`), and Supabase keys are present in Vercel Production.
3. **Run Health Endpoints (Authenticated Super Admin):**
   - `GET https://www.mobiletechnologystation.com.np/api/upload/status` -> verify `connected: true`.
   - `POST https://www.mobiletechnologystation.com.np/api/upload/test` -> verify live upload/delete round-trip succeeds.
4. **Publish Content in CMS (if storefront sections remain empty):**
   - Live production probes previously showed 0 active published items in `PromotionalBanner`, `Product` (`status = 'PUBLISHED'`), and `ShopBanner` (`status = 'PUBLISHED'`, `isActive = true`). Open **Dashboard → Slideshow & Banners** and **Dashboard → Shop Management** to publish/activate banners and products with uploaded Cloudinary images.
5. **Rollback Plan:** Because all database writes remain backward-compatible (`UploadedDocument` uses existing columns with no schema migration required), rolling back simply requires redeploying the previous Vercel deployment artifact in the Vercel dashboard.
