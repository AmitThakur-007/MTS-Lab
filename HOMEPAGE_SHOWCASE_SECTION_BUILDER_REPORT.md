# MTS LAB — ADVANCED HOMEPAGE SHOWCASE & SECTION BUILDER REPORT

## 1. Executive Summary

The existing **Shop Management → Homepage Product Showcase** feature (`/dashboard/shop/homepage-showcase`) and its public homepage integration directly below **Curated Repair Services** (`src/pages/Home.tsx`) have been upgraded into a multi-section **Homepage Showcase & Section Builder**.

Authorized administrators (`SUPER_ADMIN`, `ADMIN`) can now create and manage unlimited independent homepage sections for both **Products** and **Repair Services**, switch each section between **Horizontal Scroll Container** (`HORIZONTAL`) and **Normal Container / Grid** (`GRID`) layouts, curate items from live Shop Catalog Products, live Repair Price Services, or manual entries, and configure **Static Promotional Image Slots** rendered cleanly below showcase sections.

All existing single-section endpoints, public fallback contracts, role-based access rules, light/dark themes, and Shop Management routes were extended in place without duplicating schemas, product tables, service catalogs, or dashboard sub-routes.

---

## 2. Architecture & Schema Extensions

### 2.1 Shared TypeScript Contracts (`src/types/shop.ts`)

Extended the Shop & Showcase domain types with backwards compatibility:

- `HomepageSectionContentType`: `'PRODUCTS' | 'SERVICES'`
- `HomepageSectionLayout`: `'HORIZONTAL' | 'GRID'`
- `HomepageSectionSourceMode`: `'EXISTING' | 'MANUAL' | 'MIXED'`
- `HomepageServicePriceType`: `'FIXED' | 'STARTING_FROM' | 'ON_INSPECTION' | 'CONTACT_FOR_PRICE'`
- `HomepageShowcaseItemType`: extended with `'EXISTING_SERVICE'` alongside `'EXISTING_PRODUCT'` and `'MANUAL'`
- `HomepageShowcaseLinkedServiceSummary`: typed contract referencing `RepairPrice` records (`id`, `brand`, `model`, `variant`, `deviceType`, `category`, `problem`, `serviceName`, `description`, `price`, `originalPrice`, `priceType`, `status`, `estimatedTime`, `warrantyDays`, `slug`, `destinationUrl`)
- `HomepageShowcaseSectionRecord` & `HomepageShowcaseResolvedSection`: section configuration (`title`, `subtitle`, `sectionType`, `layout`, `contentSource`, `displayOrder`, `maxItems`, `isActive`, `isPublished`, `ctaLabel`, `ctaUrl`, `items`, `counts`)
- `HomepageStaticSlotRecord`: static slot configuration (`id`, `name`, `heading`, `description`, `imageUrl`, `mobileImageUrl`, `altText`, `destinationUrl`, `isExternalUrl`, `displayOrder`, `isActive`, `isPublished`)
- `HomepageShowcaseAdminPayload` & `HomepageShowcasePublicPayload`: extended with `sections` and `staticSlots` (plus section/service/slot summary metrics in `counts`) while retaining `config`, `items`, `enabled`, `heading`, `subtitle`, and `maxItems` for full backwards compatibility.

### 2.2 Storage Schema & Auto-Migration (`api/_server/services/shopStorage.ts`)

- Stored inside existing `ShopSettings` record (`id = 'homepage-product-showcase'`) under `storeJson.version = 2` and `homepageSectionsJson: { version: 2, sections, staticSlots }`.
- **Transparent v1 → v2 Auto-Migration**: Existing single-section v1 `{ config, items }` records automatically normalize on read into the first `'PRODUCTS'` / `'HORIZONTAL'` section while preserving display order and item IDs.
- **Live Repair Service Integration**:
  - Added `registerRepairServicesLoaderForShowcase` / `listRepairServicesForShowcase` reusing `parseServiceItem`, `sanitizeServiceDescription`, and `buildSlugMap` from `repairPriceImportExportService.ts` and `api/_server/routes/repairPrices.ts`.
  - Resolves live `RepairPrice` price, `originalPrice`, `priceType`, `status`, `estimatedTime`, and `/services/:slug` destination URLs on read.
  - Supports custom optional visual `imageUrl` override on `EXISTING_SERVICE` cards without modifying underlying `RepairPrice` rows.
  - Automatically hides `EXISTING_PRODUCT` items whose catalog product is not `PUBLISHED` and `EXISTING_SERVICE` items whose repair service is `INACTIVE` or missing from the public payload without deleting admin configuration.
- **Media Usage Tracking**: Upgraded `listShopMedia()` usage resolution to scan all `sections[].items[].imageUrl` and `staticSlots[].imageUrl` / `staticSlots[].mobileImageUrl` references so shared assets cannot be accidentally orphaned.
- **Live Cache Invalidation**: Registered `onRepairPricesChanged(() => notifyShopSeoChanged())` in `api/_server/routes/shop.ts` so `RepairPrice` edits or deletions immediately clear the `'shop-public'` response cache.

---

## 3. Backend API Endpoints (`api/_server/routes/shop.ts`)

All existing endpoints remain functional alongside the new section, item, service catalog, and static slot APIs:

| Method & Endpoint | Access Role | Purpose |
|---|---|---|
| `GET /api/public/shop/homepage-showcase` | Public | Returns active & published `sections` (with active available items capped by `maxItems`) and `staticSlots` |
| `GET /api/shop/homepage-showcase` | `SHOP_ACCESS_ROLES` | Returns admin payload with all sections, items, source availability flags, counts, and static slots |
| `GET /api/shop/homepage-showcase/services` | `SHOP_ACCESS_ROLES` | Search/filter active & inactive repair services (`status`, `category`, `brand`, `search`) |
| `POST /api/shop/homepage-showcase/sections` | `SHOP_ADMIN_ROLES` | Create new Product or Service section (`{ payload, sectionId }`) |
| `PUT /api/shop/homepage-showcase/sections/:sectionId` | `SHOP_ADMIN_ROLES` | Update section metadata, layout (`HORIZONTAL`/`GRID`), visibility, publishing, or CTAs |
| `POST /api/shop/homepage-showcase/sections/:sectionId/duplicate` | `SHOP_ADMIN_ROLES` | Duplicate section and items as a new draft (`{ payload, sectionId }`) |
| `PATCH /api/shop/homepage-showcase/sections/reorder` | `SHOP_ADMIN_ROLES` | Reorder homepage showcase sections (`orderedIds`) |
| `DELETE /api/shop/homepage-showcase/sections/:sectionId` | `SHOP_ADMIN_ROLES` | Delete showcase section without touching Shop products, Repair services, or Media assets |
| `POST /api/shop/homepage-showcase/sections/:sectionId/items` | `SHOP_ADMIN_ROLES` | Add existing Shop products, existing Repair services, or manual items (blocks duplicate product/service IDs per section; allows cross-section reuse) |
| `PUT /api/shop/homepage-showcase/sections/:sectionId/items/:itemId` | `SHOP_ADMIN_ROLES` | Edit manual item details or attach custom visual image to an `EXISTING_SERVICE` item |
| `PATCH /api/shop/homepage-showcase/sections/:sectionId/items/:itemId/status` | `SHOP_ADMIN_ROLES` | Toggle item active/hidden status inside a section |
| `PATCH /api/shop/homepage-showcase/sections/:sectionId/items/reorder` | `SHOP_ADMIN_ROLES` | Reorder items within a section |
| `DELETE /api/shop/homepage-showcase/sections/:sectionId/items/:itemId` | `SHOP_ADMIN_ROLES` | Remove item assignment from section without modifying source records |
| `POST /api/shop/homepage-showcase/static-slots` | `SHOP_ADMIN_ROLES` | Create Static Promotional Image Slot (`{ payload, slotId }`) |
| `PUT /api/shop/homepage-showcase/static-slots/:slotId` | `SHOP_ADMIN_ROLES` | Update static slot image(s), alt text, caption, link, visibility, or publish status |
| `PATCH /api/shop/homepage-showcase/static-slots/reorder` | `SHOP_ADMIN_ROLES` | Reorder Static Promotional Image Slots |
| `DELETE /api/shop/homepage-showcase/static-slots/:slotId` | `SHOP_ADMIN_ROLES` | Delete static slot without deleting files in Shop Media Library |

All admin mutations invoke `logAuditFromRequest(...)` and sanitize destination URLs (`sanitizeShopCtaUrl`), image URLs (`isValidShopImageUrl`), and text inputs server-side.

---

## 4. Public Storefront Renderer & Skeletons

- **`src/components/shop/HomepageProductsShowcaseSection.tsx`**:
  - Exported reusable components: `ShowcaseProductCard`, `ShowcaseServiceCard`, `HomepageShowcaseSectionView`, `ShowcaseStaticSlotsBlock`, and `HomepageProductsShowcaseSection`.
  - Renders all active & published sections ordered by `displayOrder`, switching per section between `HorizontalScrollStrip` (`HORIZONTAL`) and responsive CSS Grid (`GRID` — 1 col XS → 2 col SM → 3 col MD → 4 col LG+).
  - Renders **Products** via `ShowcaseProductCard` (with NPR currency formatting, discount strikethrough when present, and real availability status — zero invented pricing/stock) and **Services** via `ShowcaseServiceCard` (with `getCategoryInfo` category icon, device icon, optional custom uploaded visual or clean icon-first header, optional turnaround time, and `renderServicePriceBadge` supporting `FIXED`, `STARTING_FROM`, `ON_INSPECTION`, and `CONTACT_FOR_PRICE`).
  - Renders **Static Promotional Image Slots** cleanly below showcase sections using `object-contain` desktop images and optional mobile portrait images (`block md:hidden`), optional captions outside the artwork, and optional sanitized internal/external links.
  - Real-time listener subscribes to `['product', 'shopproduct', 'repairPrice', 'repairprice', 'price', 'shopsettings', 'homepageshowcase']`.
  - Strict Light & Dark theme compliance (slate/obsidian tokens, zero `dark:bg-black`, `zinc-*`, `cyan-*`, `sky-*`, or prohibited decorative icons).
- **`src/components/shop/ShopSkeletons.tsx` & `src/components/common/SkeletonLoaders.tsx`**:
  - Added and re-exported `HomepageGridSectionSkeleton`, `HomepageStaticSlotsSkeleton`, and `HomepageShowcaseStackSkeleton` with `motion-reduce:animate-none` and dark/light tokens matching the rendered layout.

---

## 5. Dashboard Section Builder & Modals

- **`src/components/shop/ShopShowcaseModals.tsx`**:
  - `ShowcaseSectionFormDialog`: create/edit section title, description, content type (`PRODUCTS` / `SERVICES`, locked while items exist), layout (`HORIZONTAL` / `GRID`), max items, CTA button label & link, Active toggle, and Published toggle.
  - `ShowcaseExistingProductPickerDialog`: multi-select searchable/filterable picker across Shop products showing "Already Added" for items already in the target section while allowing inclusion across different sections.
  - `ShowcaseExistingServicePickerDialog`: multi-select searchable/filterable picker across Repair Services (by search, brand, category, and status).
  - `ShowcaseManualItemDialog`: supports full manual Product & Service item authoring plus lightweight visual image override (`imageUrl` upload / Media Library / paste) for `EXISTING_SERVICE` cards.
  - `ShowcaseStaticSlotDialog`: desktop image (required) + optional mobile portrait image picker using `uploadOptimizedShopImage` & Shop Media Library, alt text, caption heading & description, optional destination link, Active & Published toggles.
- **`src/pages/dashboard/shop/ShopHomepageShowcasePage.tsx`**:
  - 4-tab builder: **Overview**, **Sections**, **Static Image Slots**, and **Live Preview**.
  - Master-detail **Sections Builder**: left directory with drag-and-drop and `ArrowUp`/`ArrowDown` ordering, quick Duplicate/Edit/Delete controls; right workspace with instant **Horizontal Scroll / Normal Grid** toggle, Active/Published switches, "+ Add Existing Products" / "+ Add Existing Services", "+ Add Manual Item", search/source filters, drag-reorder items, per-item image attachment/editing, and confirmation dialogs via `DestructiveConfirmDialog`.
  - **Live Preview**: interactive `Mobile (390px)`, `Tablet (768px)`, and `Desktop (Full)` viewport simulator with optional "Include Active Drafts" toggle rendering actual `HomepageShowcaseSectionView` and `ShowcaseStaticSlotsBlock` components.
  - **RBAC**: Respects `capabilities.canManageSettings` (`RECEPTIONIST` gets read-only mode with clear indicator; `ADMIN`/`SUPER_ADMIN` can edit and publish).

---

## 6. Verification Results

All automated checks passed cleanly after the final code edit:

1. **Applet Build (`compile_applet`)**: Passed cleanly.
2. **TypeScript Compiler (`lint_applet` / `tsc --noEmit`)**: Passed with 0 errors.
3. **Node Automated Test Suites (`npx tsx --test`)**: **45 / 45 passed, 0 failures** across:
   - `tests/homepageProductsShowcase.test.ts` (9 subtests: Home.tsx ordering invariant, HorizontalScrollStrip interaction & click-guard contracts, strict light/dark tokens & anti-slop guards, RecommendedServicesSection SSR, legacy public fallback SSR, skeleton SSR for horizontal/grid/static-slot/stack/dashboard loaders, storage contracts, multi-section Product+Service HORIZONTAL+GRID + Static Slot SSR rendering & ordering, backend RBAC routes & live cache invalidation wiring)
   - `tests/shopLightDarkTheme.test.ts` (6 subtests)
   - `tests/shopMasterPromptRedesign.test.ts` (5 subtests)
   - `tests/shopManagementPhase1.test.ts` (7 subtests)
   - `tests/shopManagementPhase3.test.ts` (7 subtests)
   - `tests/dashboardImageFixRegression.test.ts` (5 subtests)
4. **Live Dev Server HTTP Verification (Port 3000 after `restart_dev_server`)**:
   - `GET /` → `200`
   - `GET /api/public/shop/homepage-showcase` → `200` returning `{ enabled, heading, subtitle, maxItems, items, sections, staticSlots, updatedAt }`
   - `GET /api/shop/homepage-showcase` (unauthenticated) → `401`
   - `GET /api/shop/homepage-showcase/services` (unauthenticated) → `401`
   - `POST /api/shop/homepage-showcase/sections` (unauthenticated) → `401`
   - `POST /api/shop/homepage-showcase/static-slots` (unauthenticated) → `401`
   - *(Note: Headless browser runtime Playwright/Chromium is not pre-installed in this container environment; responsive, Light/Dark, and multi-section layout rendering were verified through React SSR `renderToStaticMarkup` tests and TypeScript compilation.)*
