# MTS Lab — Homepage Horizontal Products & Accessories + Curated Repair Services Report

## Summary
Upgraded the MTS Lab public homepage (`src/pages/Home.tsx`) and Shop Management Dashboard with:
1. **Horizontal Curated Repair Services (`src/components/services/RecommendedServicesSection.tsx`)**: Converted the homepage and storefront curated repair services showcase into a responsive, swipeable/draggable horizontal scroll container using `HorizontalScrollStrip` (`src/components/common/HorizontalScrollStrip.tsx`) while retaining existing service card fields, pricing badges (`renderServicePriceBadge`), non-image layout, light/dark surface tokens, and `/services/:slug` navigation.
2. **Homepage "Products & Accessories" Section (`src/components/shop/HomepageProductsShowcaseSection.tsx`)**: Added directly below Curated Repair Services on `src/pages/Home.tsx`. Supports live-synced Shop Catalog products (`EXISTING_PRODUCT` referenced by `productId` with no duplicate `Product` rows) alongside manually curated showcase items (`MANUAL`) without fabricating stock, discounts, or cart/checkout actions.
3. **Shop Management Dashboard — Homepage Product Showcase (`src/pages/dashboard/shop/ShopHomepageShowcasePage.tsx`)**: Integrated under Storefront Management (`/dashboard/shop/homepage-showcase`) with full RBAC enforcement (`SUPER_ADMIN` / `ADMIN` full management; `RECEPTIONIST` read-only view), searchable multi-select Shop Catalog picker (duplicate-protected), manual item create/edit modal with image optimization/upload (`uploadOptimizedShopImage`) and Media Library picker, drag-and-drop and Up/Down reordering, active/inactive toggles, section settings, live card preview, and layout-matched skeletons.

## Architecture & Persistence
- **Shared Contracts (`src/types/shop.ts`)**: Added `HomepageShowcaseConfig`, `DEFAULT_HOMEPAGE_SHOWCASE_CONFIG`, `HomepageShowcaseItemRecord`, `HomepageShowcaseResolvedItem`, `HomepageShowcaseAdminPayload`, and `HomepageShowcasePublicPayload`.
- **Storage & Live Sync (`api/_server/services/shopStorage.ts`)**:
  - Persisted showcase configuration (`storeJson`) and ordered item references (`homepageSectionsJson`) in the existing `ShopSettings` table (`id = 'homepage-product-showcase'`) with local snapshot fallback (`ShopFoundationSnapshot.homepageShowcase`), requiring zero destructive schema changes on live Supabase.
  - Resolved `EXISTING_PRODUCT` items live against the Shop Catalog so updates to title, image, category, price, discount, availability, or slug propagate immediately, while `DRAFT`, `UNPUBLISHED`, `ARCHIVED`, or deleted products are excluded from public output.
  - Wired `deleteShopProduct` to automatically prune stale `EXISTING_PRODUCT` and `linkedProductId` references (`pruneDeletedProductFromHomepageShowcase`) and emit `'HomepageShowcase'` realtime updates.
  - Updated `listShopMedia` to count `MANUAL` showcase image usage under `Homepage Showcase: <title>`.
- **API Endpoints (`api/_server/routes/shop.ts`)**:
  - Public cached endpoint: `GET /api/public/shop/homepage-showcase` (with ETag cache invalidation on updates).
  - Admin/Staff endpoints:
    - `GET /api/shop/homepage-showcase` (`SHOP_ACCESS_ROLES`)
    - `PUT /api/shop/homepage-showcase/settings` (`SHOP_ADMIN_ROLES`)
    - `POST /api/shop/homepage-showcase/items` (`SHOP_ADMIN_ROLES`)
    - `PATCH /api/shop/homepage-showcase/items/reorder` (`SHOP_ADMIN_ROLES`)
    - `PUT /api/shop/homepage-showcase/items/:id` (`SHOP_ADMIN_ROLES`)
    - `PATCH /api/shop/homepage-showcase/items/:id/status` (`SHOP_ADMIN_ROLES`)
    - `DELETE /api/shop/homepage-showcase/items/:id` (`SHOP_ADMIN_ROLES`)

## Responsive Horizontal UX, Skeletons & Theme Tokens
- **`src/components/common/HorizontalScrollStrip.tsx`**: Native touch swipe (`snap-x snap-mandatory touch-pan-x`), trackpad scrolling, mouse drag-to-scroll with click-suppression guard (`hasDragged` threshold), Left/Right buttons on desktop and compact controls on mobile, keyboard `ArrowLeft`/`ArrowRight` navigation, `ResizeObserver` overflow detection, `prefers-reduced-motion` support, restrained progress indicator, and zero auto-scrolling or page-level horizontal overflow.
- **Skeletons (`src/components/shop/ShopSkeletons.tsx` & `src/components/common/SkeletonLoaders.tsx`)**: Added `HomepageRecommendedServicesSkeleton`, `HomepageProductsShowcaseSkeleton`, and `ShopHomepageShowcaseDashboardSkeleton` matching light/dark theme tokens and `motion-reduce:animate-none`.
- **Dashboard Navigation (`src/lib/dashboardRoutes.ts`, `src/components/DashboardLayout.tsx`, `src/pages/Dashboard.tsx`, `src/components/common/CommandPalette.tsx`)**: Registered `/dashboard/shop/homepage-showcase` across Shop Management sidebar navigation, lazy routing, role guards, and `Cmd/Ctrl+K` quick search.

## Verification Results
- **Targeted & New Test Suites (`npx tsx --test` across 12 test files including `tests/homepageProductsShowcase.test.ts`, `tests/shopLightDarkTheme.test.ts`, `tests/shopMasterPromptRedesign.test.ts`, `tests/shopManagementPhase1.test.ts`, `tests/shopManagementPhase2.test.ts`, `tests/shopManagementPhase3.test.ts`, `tests/shopPublicRedesignPhase1.test.ts`, `tests/shopAeoCleanupPhase2.test.ts`, `tests/darkModePublicPages.test.ts`, `tests/commandPaletteResponsive.test.ts`, `tests/sidebarExpandCollapse.test.ts`, `tests/dashboardNavigationAndRbac.test.ts`)**: `86/86` passing.
- **TypeScript Lint (`tsc --noEmit` via `lint_applet`)**: Passed with 0 errors.
- **Production Applet Build (`compile_applet`)**: Build succeeded cleanly.
- **Note on Full Test Suite Environment**: Earlier full `npm run test` showed `tests/storage-fix.test.ts` failing on Attendance Supabase RLS (`42501`) because local `.env` had 0 injected environment variables.
