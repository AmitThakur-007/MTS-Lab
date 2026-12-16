# MTS Lab — Vercel Serverless Storage Error: Root-Cause Analysis & Permanent Fix Report

## 1. Executive Summary

Public storefront and promotional banner endpoints on Vercel (`https://www.mobiletechnologystation.com.np/`) logged `ENOENT: no such file or directory, open '/var/task/data/*.tmp'` warnings during cold starts and SWR cache misses because both `promotionalBannersStorage.ts` and `shopStorage.ts` attempted to persist JSON snapshots onto Vercel's read-only `/var/task` deployment filesystem during read hydration.

This fix makes **Supabase/PostgreSQL the sole durable source of truth**, keeps in-memory `BoundedSwrCache` for fast warm-instance reads, disables all local JSON snapshot and server-disk writes in serverless (`VERCEL`, `AWS_LAMBDA_FUNCTION_NAME`, `/var/task`) and production (`NODE_ENV=production`) runtimes via a shared helper (`api/_server/utils/localSnapshot.ts`), eliminates stale snapshot precedence over database values, and propagates genuine database/network errors as HTTP `503` without poisoning schema capability flags or leaking internal details.

---

## 2. Verified Root Cause

1. **Read-only `/var/task/data` writes during public `GET` requests**:
   - `vercel.json` routes `/api/(.*)` to the bundled Express serverless function `api/index.js` (compiled from `api/_server/app.ts`).
   - On `GET /api/public/promotional-banners`, `GET /api/public/shop/config`, and `GET /api/public/shop/catalog`, when `BoundedSwrCache.getOrSet()` expired (30s TTL) and the 4s hydration throttle elapsed, `listPromotionalBanners()`, `getShopSettings()`, and `queryPublicShopCatalog()` called `hydrateSnapshotFromSupabase()`.
   - `hydrateSnapshotFromSupabase()` queried Supabase, populated `memorySnapshot`, and unconditionally called `saveLocalSnapshot(next)`—even on read-only public `GET` requests.
2. **Silent `mkdirSync` swallow producing `ENOENT` on `writeFileSync`**:
   - `saveLocalSnapshot()` wrote to `${file}.${process.pid}.tmp` under `path.join(process.cwd(), 'data')` (`/var/task/data` on Vercel).
   - `ensureDataDir()` silently swallowed the `EROFS` / `EACCES` error from `fs.mkdirSync('/var/task/data', { recursive: true })`, so the directory never existed. The subsequent `fs.writeFileSync('/var/task/data/*.tmp')` then failed with `ENOENT: no such file or directory`.
3. **Environment detection was missing**:
   - Neither `promotionalBannersStorage.ts` nor `shopStorage.ts` checked `VERCEL`, `VERCEL_ENV`, `AWS_LAMBDA_FUNCTION_NAME`, or `NODE_ENV=production` before invoking snapshot FS helpers.
4. **Stale local snapshot precedence & masked database failures**:
   - In `getShopSettings()`, `snapshot.settings` previously took precedence over authoritative `ShopSettings` database rows (`snapshot.settings?.seo || dbRow?.seoJson || ...`).
   - Supabase `{ error }` responses were frequently ignored or caused schema capability flags (`*Supported`) to flip to `false`, masking real outages behind empty arrays or hardcoded defaults (`HTTP 200`) instead of `HTTP 503`.
5. **Duplicated flawed pattern across other backend modules**:
   - The same unguarded local filesystem write pattern existed in `app.ts` (startup `mkdirSync` on `uploads/` and `public/assets/images/`), `slidesCms.ts`, `shop.ts`, `public.ts` (`saveInquiryRecord`), `repairPrices.ts` (custom folders JSON), and `systemThemeService.ts` (theme JSON fallback).

---

## 3. Affected Files & Functions

| File | Role & Key Functions Updated |
| --- | --- |
| `api/_server/utils/localSnapshot.ts` | **New shared utility**: `isServerlessRuntime()`, `isLocalSnapshotEnabled()`, `isMissingSchemaError()`, `readLocalSnapshotJson()`, `writeLocalSnapshotJson()` |
| `api/_server/services/promotionalBannersStorage.ts` | `hydrateSnapshotFromSupabase()`, `detectSchemaCapabilities()`, `listPromotionalBanners()`, `listBannerCategories()`, `getSlideshowSettings()`, CRUD mutations, `resetPromotionalBannersCacheForTest()` |
| `api/_server/services/shopStorage.ts` | `hydrateSnapshotFromSupabase()`, `detectSchemaCapabilities()`, `getShopSettings()`, `getPublicShopConfig()`, `queryPublicShopCatalog()`, `listShopCategories()`, `listShopProducts()`, `listShopMedia()`, `listShopBanners()`, `listShopEnquiries()`, `listShopRedirects()`, all CRUD/settings/redirect mutations, `resetShopStorageCacheForTest()` |
| `api/_server/routes/slidesCms.ts` | `saveBannerImageLocally()` (fail-closed `503` when `!isLocalSnapshotEnabled()`), `handlePublicPromotionalBanners()`, admin GET/upload handlers (`503` propagation) |
| `api/_server/routes/shop.ts` | `saveShopImageLocally()` (fail-closed `503` when `!isLocalSnapshotEnabled()`), `handleGetPublicShopConfig()`, `handleGetPublicCatalog()`, `handleGetPublicProducts()`, `handleGetPublicProductByIdOrSlug()`, `handleGetPublicCategories()`, `handleGetPublicBanners()`, admin GET handlers (`503` propagation) |
| `api/_server/app.ts` | Guarded startup `fs.mkdirSync` calls for `uploads/` and `public/assets/images/` with `isLocalSnapshotEnabled()`, added JSON 404 for missing `/uploads/*` |
| `api/_server/routes/public.ts` | Guarded `saveInquiryRecord()` with `isLocalSnapshotEnabled()` |
| `api/_server/routes/repairPrices.ts` | Guarded `getFolderStoreCandidatePaths()`, `ensureFoldersHydrated()`, `persistCustomFolders()` with `isLocalSnapshotEnabled()` |
| `api/_server/services/systemThemeService.ts` | Guarded `getConfigCandidatePaths()`, `persistToFile()`, `readFromFile()` with `isLocalSnapshotEnabled()` |
| `tests/vercelServerlessStorageFix.test.ts` | **New automated test suite** covering env detection, Vercel Preview & Production HTTP integration, zero FS writes, `503` DB outage propagation & recovery, and local dev snapshots |
| `api/index.js` & `dist/server.cjs` | Rebuilt production bundles via `npm run build` |

---

## 4. Storage Architecture Implemented

1. **Primary Durable Source of Truth**: Supabase/PostgreSQL (`PromotionalBanner`, `BannerCategory`, `SlideshowSettings`, `ShopCategory`, `Product`, `ShopMedia`, `ShopBanner`, `ShopEnquiry`, `ShopSettings`, `ShopRedirect`, `SystemThemeConfig`, `ProtectedAuditLog`).
2. **Warm-Instance In-Memory Caching**: Existing `BoundedSwrCache` (`serverCache` in `api/_server/services/serverCache.ts`) remains active with `realtimeSync.ts` invalidation (`promo-banners`, `shop-public`, `system-theme`).
3. **Local Development Only Snapshots**: `isLocalSnapshotEnabled()` returns `true` **only** when neither `isServerlessRuntime()` (`VERCEL`, `VERCEL_ENV`, `VERCEL_URL`, `AWS_LAMBDA_FUNCTION_NAME`, `LAMBDA_TASK_ROOT`, `/var/task`) nor `NODE_ENV === 'production'` is active. In production/Vercel, local disk snapshots are completely bypassed—never read, never initialized, and never written.

---

## 5. Detailed Changes

### Promotional Banners (`promotionalBannersStorage.ts` & `slidesCms.ts`)
- Replaced inline snapshot file IO with `readLocalSnapshotJson` / `writeLocalSnapshotJson`.
- `hydrateSnapshotFromSupabase()` immediately returns an empty snapshot in production/Vercel and never calls `saveLocalSnapshot()` during reads.
- Separated missing-table/column detection (`isMissingSchemaError()`) from real DB/network failures so transient PostgreSQL outages throw `503` instead of corrupting `schemaCap` flags or returning empty banners.
- Guarded local `/uploads/promo-banner-*` deletion (`fs.unlinkSync`) and `saveBannerImageLocally()` with `isLocalSnapshotEnabled()`.

### Shop Configuration & Catalog (`shopStorage.ts` & `shop.ts`)
- `hydrateSnapshotFromSupabase()` skips all local disk reads/writes when `!isLocalSnapshotEnabled()` and never writes snapshots after Supabase hydration.
- `getShopSettings()` now resolves Supabase `ShopSettings` columns authoritatively (`dbRow || (isLocalSnapshotEnabled() ? snapshot.settings : null) || {}`).
- `detectSchemaCapabilities()` uses `probeCapability()` to mark features unsupported only on missing-schema errors (`42P01`, `42703`, `PGRST205`, `PGRST204`), propagating `503` on genuine database errors.
- All list queries and mutations check Supabase `{ error }`, throw `503` on real DB errors, and only update/save `memorySnapshot` when `isLocalSnapshotEnabled()`.
- `saveShopImageLocally()` refuses local disk writes (`503`) when `!isLocalSnapshotEnabled()`, requiring Cloudinary (`CLOUDINARY_*`) in production/Vercel.

### Related Filesystem Write Paths
- `api/_server/app.ts`: `uploads/` and `public/assets/images/` directories are only created locally when `isLocalSnapshotEnabled()`, static middleware mounts conditionally only if directories exist, and missing `/uploads/*` requests return a clean JSON `404`.
- `api/_server/routes/public.ts`, `api/_server/routes/repairPrices.ts`, `api/_server/services/systemThemeService.ts`: local JSON fallback reads/writes short-circuit cleanly when `!isLocalSnapshotEnabled()`.

---

## 6. Security & Error-Handling Improvements

- **Fail-closed `HTTP 503` behavior**: Real Supabase/PostgreSQL outages return clean, generic JSON `503` error messages (`"Promotional banners database is temporarily unavailable."`, `"Shop storefront configuration database is temporarily unavailable."`, `"Shop storefront catalog database is temporarily unavailable."`) without leaking filesystem paths (`/var/task`), raw SQL error codes (`08006`), or stack traces.
- **No silent downgrade to empty/default `200`**: Public storefront pages no longer mistake DB outages for an empty catalog or reset storefront configuration.
- **Zero unauthenticated/public disk mutation**: Public `GET` handlers never invoke filesystem writes on any runtime.
- **Media upload safety**: Local disk image fallback is blocked in production/serverless (`503`), preventing silent loss of uploaded CMS/product images on ephemeral containers.

---

## 7. Test & Build Verification Results

- **TypeScript check (`npm run lint` / `tsc --noEmit`)**: Passed with 0 errors.
- **Production build (`npm run build` / `compile_applet`)**: Passed; regenerated `dist/` client assets, `dist/server.cjs`, and `api/index.js` (`grep -c "isLocalSnapshotEnabled" api/index.js dist/server.cjs` returned `80` in both bundles).
- **Automated Test Execution (`npx tsx --test`)**:
  - `tests/vercelServerlessStorageFix.test.ts` (**3/3 passed**):
    - Environment guard assertions (`VERCEL`, `VERCEL_ENV=preview|production`, `AWS_LAMBDA_FUNCTION_NAME`, `NODE_ENV=production`, `isMissingSchemaError`).
    - Full Express HTTP integration under both **Vercel Preview** and **Vercel Production**: `/api/public/promotional-banners` (`200`), `/api/public/shop/config` (`200` with authoritative Supabase values), `/api/public/shop/catalog?brand=Apple` (`200`), authenticated CMS banner creation (`201`) + cache invalidation, DB outage `503` propagation (zero `/var/task` or SQL code leaks), recovery back to `200`, **zero `fs.mkdirSync`/`fs.writeFileSync`/`fs.renameSync` calls**, and **zero `ENOENT`/`LOCAL SAVE WARN` warnings**.
    - Isolated temp-dir local dev snapshot round-trip test.
  - Regression suites run (offline/mocked): `phase2Vuln004AuditLogSeparation.test.ts`, `phase2BackendInfra.test.ts`, `productionReadiness.test.ts`, `shopManagementPhase1.test.ts`, `shopManagementPhase2.test.ts`, `shopManagementPhase3.test.ts` — **47/47 total tests passed across all 7 suites**.
  - Note on two pre-existing repo test files unrelated to storage writes: `tests/shopProductImageUploadReset.test.ts` (subtest 3 fails with `401` because its fixture signs an old JWT without `sid`/`Session` required by current `auth.ts`) and `tests/staticSlotBannerSystem.test.ts` (subtest 6 checks a legacy `.range(...)` regex in `shopStorage.ts` removed when `AuditLog` hydration was replaced).

---

## 8. Local Production Preview Verification

Started the compiled production server (`dist/server.cjs`) on isolated port `3099` with `VERCEL=1`, `VERCEL_ENV=production`, `NODE_ENV=production`, and synthetic non-production test environment variables pointing at an unreachable local address (`http://127.0.0.1:59999`) so no live database was touched:

- `GET /` -> `HTTP 200` (served `dist/index.html` cleanly)
- `GET /api/public/promotional-banners` -> `HTTP 503` (`{"error":"Promotional banners database is temporarily unavailable."}`)
- `GET /api/public/shop/config` -> `HTTP 503` (`{"error":"Shop storefront configuration database is temporarily unavailable."}`)
- `GET /api/public/shop/catalog` -> `HTTP 503` (`{"error":"Shop storefront catalog database is temporarily unavailable."}`)
- Server stdout/stderr log check: **Zero** `ENOENT`, **zero** `EROFS`, **zero** `PROMO CMS LOCAL SAVE WARN`, **zero** `SHOP STORAGE LOCAL SAVE WARN`.

---

## 9. Deployment Prerequisites & Manual Vercel/Supabase Checks

Before deploying these changes to Vercel Preview and `https://www.mobiletechnologystation.com.np/`:

1. **Workspace Git Note**: This AI Studio workspace does not contain a `.git` directory (stripped during repository import), so no git commit was created on `security/phase3-hardening`. Apply these verified file changes (including rebuilt `api/index.js`) to the `security/phase3-hardening` branch in your git clone before pushing to a Vercel Preview deployment.
2. **Verify Production Environment Variables in Vercel**:
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `JWT_SECRET`, `REFRESH_SECRET` (distinct, >= 32 characters)
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` (required for CMS/shop image uploads in production since local disk uploads fail closed with `503`)
3. **Verify Supabase Schema & RLS**:
   - Confirm `PromotionalBanner`, `BannerCategory`, `SlideshowSettings`, `ShopCategory`, `Product`, `ShopMedia`, `ShopBanner`, `ShopEnquiry`, `ShopSettings`, and `ShopRedirect` tables exist with `SUPABASE_SERVICE_ROLE_KEY` access enabled.
4. **Post-Deploy Verification**:
   - Test `GET /api/public/promotional-banners`, `GET /api/public/shop/config`, and `GET /api/public/shop/catalog` on a Vercel Preview deployment first and inspect Vercel Runtime Logs to confirm zero `ENOENT` warnings.

---

## 10. Non-Mutation Confirmation

Confirmed:
- **Production Supabase database** was NOT queried or modified.
- **Production environment variables** were NOT modified.
- **Live Vercel deployment** (`https://www.mobiletechnologystation.com.np/`) was NOT redeployed or modified.
- **`main` branch** was NOT modified or pushed to.
