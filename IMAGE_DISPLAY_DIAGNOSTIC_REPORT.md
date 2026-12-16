# MTS Lab — Production Image Display Diagnostic & Repair Report

- **Branch:** `security/phase3-hardening`
- **Scope:** Public storefront (`/`, `/services/*`, `/about`, `/shop`, `/shop/products/:slug`), promotional slideshows, and internal dashboard modules (Products, Staff, Settings, Slideshow CMS, Shop Management, Inventory File Previews)

---

## 1. Root Causes Identified

1. **Cached Image `sr-only` Invisibility Deadlock (`ShopProductDetailPage.tsx`)**
   - Main gallery images applied `&& 'sr-only'` until `onLoad` fired. When an image loaded instantaneously from browser cache (or already completed before React hydrated the handler), `onLoad` never re-triggered, leaving the product hero image permanently hidden (`sr-only`) while the loading skeleton remained visible.
2. **External Third-Party Fallback URL Blocked by CSP (`Products.tsx`, `prisma/seed.ts`)**
   - Product rendering and seed data fell back to external `images.unsplash.com` URLs, which violated strict `img-src 'self' data: blob: https://res.cloudinary.com https://*.supabase.co` Content Security Policy and created external availability dependencies.
3. **Ephemeral `/uploads/*` Paths & Missing Broken-Image Recovery**
   - Legacy category/product/banner records referencing stale local `/uploads/*` paths returned Express/Vercel SPA HTML `index.html` (`200 text/html`) or triggered raw broken `<img>` icons when serverless instances recycled, without `onError` fallback UI (`<Package />`, `<FolderTree />`, initials, or branded gradient backdrops).
   - `ShopCategoriesPage.tsx` still suggested `/uploads/...` placeholders instead of Cloudinary / verified static `/assets/images/...` paths.
4. **Unoptimized Raw Cloudinary URLs & Missing Cross-Origin Referrer Policy**
   - Multiple storefront & dashboard views bypassed `optimizeImageUrl(...)` (`src/lib/imageOptimization.ts`), fetching unresized multi-megabyte originals instead of responsive Cloudinary `f_auto,q_auto,w_*` derivatives.
5. **Stateless Leadership Photo Persistence (`src/pages/About.tsx`, `api/_server/routes/public.ts`)**
   - Public leadership portraits on `/about` were decoupled from persistent API hydration across serverless cold starts.

---

## 2. Static Asset & Path Audit (`public/` vs Codebase)
- Audited all 35 static `/assets/...` and `/images/...` path literals across `src/`, `api/`, and `index.html`:
  - **100% verified present** inside `public/` with exact lowercase/case-sensitive filenames (no broken relative paths or case-sensitivity mismatches on Linux/Vercel edge).
  - `/assets/images/*` and `/public/assets/images/*` cache headers and static routing verified in `vercel.json` and `api/_server/app.ts`.

---

## 3. UI & Backend Fixes Applied

| File | Fix Implemented |
|---|---|
| `src/pages/ShopProductDetailPage.tsx` | Removed `&& 'sr-only'` hiding class; added `mainImgRef` + `useEffect` checking `imgEl.complete && imgEl.naturalWidth > 0` for cached images; overlaid `ShopProductGallerySkeleton` smoothly; added `optimizeImageUrl` (`width: 900` / `480`) and `onError` `<Package />` fallbacks on thumbnails & related items. |
| `src/pages/dashboard/Products.tsx` | Removed `images.unsplash.com` fallback URL; added `optimizeImageUrl`, `referrerPolicy="no-referrer"`, `erroredImageIds`, and `<Package />` fallback. |
| `src/components/slideshow/PromotionalBannerSlideshow.tsx` | Added responsive `optimizeImageUrl` (`760px` mobile / `1600px` desktop) and `imgFailed` `onError` fallback to themed gradient (`banner.themeColor`). |
| `src/components/shop/ShopProductPreviewDialog.tsx` | Added `optimizeImageUrl`, `referrerPolicy="no-referrer"`, and `erroredUrls` `<Package />` fallback across gallery and thumbnails. |
| `src/pages/dashboard/SlideshowManagement.tsx` | Added `optimizeImageUrl` and `erroredBannerIds` `onError` fallbacks across desktop table, tablet table, and mobile cards. |
| `src/pages/dashboard/Staff.tsx` | Added `optimizeImageUrl`, `referrerPolicy="no-referrer"`, and `erroredAvatarUrls` initials fallback across cards, table, and modals. |
| `src/pages/dashboard/Settings.tsx` | Added `optimizeImageUrl`, `referrerPolicy="no-referrer"`, and `avatarError` state handling for backdrop & profile avatar. |
| `src/pages/dashboard/shop/ShopProductsPage.tsx` | Added `optimizeImageUrl`, `referrerPolicy="no-referrer"`, and `erroredImageIds` `<Package />` fallback across all responsive layouts. |
| `src/pages/dashboard/shop/ShopCategoriesPage.tsx` | Added `optimizeImageUrl`, `referrerPolicy="no-referrer"`, `erroredImageIds` + `formImageError` `<FolderTree />` fallbacks, and updated URL placeholder to Cloudinary / `/assets/images/...`. |
| `src/pages/dashboard/shop/ShopStorefrontPreviewPage.tsx` | Added `optimizeImageUrl` and `erroredMediaKeys` fallbacks across hero banners, static slots, product cards, and preview details. |
| `src/pages/dashboard/shop/ShopOverviewPage.tsx` | Added `optimizeImageUrl`, `referrerPolicy="no-referrer"`, and `erroredItemIds` `<Package />` fallback. |
| `src/components/inventory/InventoryFilesManager.tsx` | Added `optimizeImageUrl` and `previewImageError` safe broken-image recovery in preview modal. |
| `src/pages/About.tsx` | Hydrated leadership portrait overrides via `GET /api/public/leadership-photos`. |
| `api/_server/app.ts` & `vercel.json` | Routed missing `/uploads/*` requests to clean JSON `404` (`NotFound`) instead of serving HTML `index.html` with MIME mismatch errors. |

---

## 4. Verification
- `npm run lint` (`tsc --noEmit`): **PASS**
- `npm run build`: **PASS**
- `tests/phase3SecurityAndStorage.test.ts` (`VULN-013`, `VULN-016 & Image Display Fixes`): **PASS** (verified zero Unsplash URLs, `ShopProductDetailPage` cached-image fix, CSP `img-src` Cloudinary/Supabase allowances, and JSON `404` on missing `/uploads/*`).
