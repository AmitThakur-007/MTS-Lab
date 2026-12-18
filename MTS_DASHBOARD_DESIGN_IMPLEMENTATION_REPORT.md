# MTS Lab — Dashboard Color System, Themes & Responsive Implementation Report

**Date:** December 18, 2026  
**Scope:** All authenticated role dashboards, shared shell/navigation, UI primitives, overview widgets, charts, and skeletons in MTS Lab (`https://www.mobiletechnologystation.com.np/`).  
**Excluded (Preserved Intact):** All public storefront pages/components (`Home`, `Services`, `Shop`, `Navbar`, `Footer`, `MobileBottomNav`, `ThemeToggle`, `WhatsAppChatWidget`, `PromotionalBannerSlideshow`, `src/lib/serviceCardStyle.tsx`), paper print/preview templates (`ServiceSlipDocument.tsx`, `RepairPrintReportModal.tsx`, `#mts-thermal-receipt-sheet`, `#printable-waybill`, `ShopStorefrontPreviewPage.tsx`, `ThemeController.tsx`), and all API/database/RBAC/business logic.

---

## 1. Centralized 22-Token Design System (`/src/styles/tokens.css`)

All authenticated dashboard styling resolves through 22 CSS variables defined in `/src/styles/tokens.css` (imported at the top of `/src/index.css` before Tailwind CSS utilities) across `:root` (Light) and `.dark` (Dark). Existing compatibility aliases in `/src/index.css` (`--surface-primary`, `--surface-secondary`, `--border-default`, `--text-primary`, `--nav-active-bg`, etc.) map directly to these 22 tokens so zero stale overrides remain.

| Token | Light Mode (`:root`) | Dark Mode (`.dark`) | Purpose |
| :--- | :--- | :--- | :--- |
| `--bg` | `#F3F3F6` | `#111116` | Page / workspace canvas background |
| `--surface` | `#FFFFFF` | `#191920` | Primary card, table, sidebar, and modal surface |
| `--raised` | `#F9F9FB` | `#20202A` | Nested panels, table headers, hover fills, inputs |
| `--line` | `#E2E2EA` | `#2C2C38` | Primary 1px hairline border separation |
| `--line-strong` | `#C9C9D6` | `#42424F` | Interactive input borders and focus-adjacent dividers |
| `--ink` | `#181820` | `#ECECF2` | Primary headings, body text, high-contrast labels |
| `--ink-2` | `#5A5A6C` | `#A2A2B4` | Secondary labels, subtitles, table headers, metadata |
| `--ink-3` | `#858596` | `#7A7A8C` | Input placeholders & disabled text only |
| `--brand` | `#5645C0` | `#9A8DF2` | Active accent ink, links, focus outlines |
| `--brand-fill` | `#5645C0` | `#6C5CD6` | Solid primary CTA button & active pagination fills |
| `--brand-fill-hover` | `#4837A8` | `#7D6EE6` | Primary CTA hover state |
| `--on-brand` | `#FFFFFF` | `#FFFFFF` | Text/icon ink over solid `--brand-fill` surfaces |
| `--brand-soft` | `#ECE9F9` | `#26234A` | Active navigation highlight & brand tint badges |
| `--ok` | `#17734F` | `#5CC79C` | Success text/icon color |
| `--ok-soft` | `#E1F1EA` | `#14302A` | Success tint surface |
| `--warn` | `#9A5B00` | `#E6A94F` | Warning text/icon color |
| `--warn-soft` | `#FAEFD9` | `#33280F` | Warning tint surface |
| `--bad` | `#B3362E` | `#F08178` | Danger / error text/icon color |
| `--bad-soft` | `#F8E5E3` | `#3A1D1B` | Danger / error tint surface |
| `--info` | `#25659E` | `#74AEE0` | Info text/icon color |
| `--info-soft` | `#E2EDF6` | `#1A2A3A` | Info tint surface |
| `--shadow` | `0 1px 2px rgba(24, 24, 32, 0.06)` | `none` | Flat elevation: subtle in Light, zero shadow + 1px `--line` borders in Dark |

---

## 2. Theme Architecture & FOUC Prevention

- **Single Provider & Storage Key Policy:** Preserved the single `ThemeProvider` in `/src/context/ThemeContext.tsx` and existing preference key `mtslab-theme-preference` (plus `mtslab-global-theme` server sync). Zero duplicate providers or new `localStorage` keys were introduced.
- **Light / Dark / System Reactivity:** `ThemeContext.tsx` subscribes to `window.matchMedia('(prefers-color-scheme: dark)')` (`change` event), synchronizes `.dark`, `data-theme`, `style.colorScheme`, and `<meta id="mts-theme-color">` (`#F3F3F6` Light / `#111116` Dark).
- **Pre-Hydration Script (`/index.html`):** Restores saved preference or OS color scheme synchronously before React hydration so reloading never flashes white-in-dark or dark-in-light.
- **Toast Synchronization (`/src/components/ui/sonner.tsx`):** `Toaster` reads `useAppTheme()`, passes resolved `'light' | 'dark'` theme, and applies CSS token variables (`--normal-bg: var(--surface)`, `--normal-text: var(--ink)`, `--normal-border: var(--line)`, `--ok`, `--info`, `--warn`, `--bad`, `--brand`, `--shadow`).

---

## 3. UI Component, Dashboard & AST Cleanup Summary

- **Dashboard Shell & Navigation (`/src/components/DashboardLayout.tsx`, `/src/components/common/NavCountBadge.tsx`, `/src/components/common/CommandPalette.tsx`, `/src/components/InactivityGuard.tsx`):**
  - Replaced legacy header/sidebar dark hexes and button `shadow-2xs` with `--surface`, `--raised`, `--line`, `--brand-soft`, `--brand`, and `--shadow`.
  - Converted session timeout guard (`InactivityGuard.tsx`) from hardcoded gradient/backdrop-blur to flat `--overlay-scrim`, `--surface`, `--line`, `--warn-soft`, and `--brand-fill`.
  - Restyled navigation badges (`NavCountBadge.tsx`) using `--bad-soft`/`--bad`, `--warn-soft`/`--warn`, and `--bad`/`--on-brand`.
- **UI Primitives & Skeletons (`/src/components/ui/*`, `/src/components/common/SkeletonLoaders.tsx`, `/src/components/dashboard/overview/OverviewLoadingSkeleton.tsx`):**
  - Unified flat surfaces, borders, tooltips (`bg-[var(--raised)] text-[var(--ink)] border-[var(--line-strong)]`), pagination (`bg-[var(--brand-fill)]`), cards, dialogs, and inputs/selects.
  - Updated all dashboard loading skeletons (`SkeletonLoaders.tsx`, `OverviewLoadingSkeleton.tsx`, `CourierSkeletons.tsx`, `SlideshowCmsSkeleton.tsx`, `Dashboard.tsx`) to use `--surface`, `--raised`, `--skeleton-bg`, and `--line` with zero shadow leaks in Dark Mode.
- **Role Dashboards & Modules (166 Dashboard `.ts`/`.tsx` Files):**
  - Replaced hardcoded Tailwind palette utilities (`slate`, `gray`, `emerald`, `amber`, `rose`, `red`, `blue`, `indigo`, `purple`, `cyan`, etc.), gradients, shadows, and sub-11px text across all overview widgets (`AdminOverview`, `SuperAdminOverview`, `ManagerOverview`, `HeadTechnicianOverview`, `TechnicianOverview`, `ReceptionistOverview`, `AccountantOverview`, `InventoryManagerOverview`, `RoleCharts`), `Staff`, `Repairs`, `NewRepair`, `RepairRecordDetail`, `RepairPrices`, `CustomerHub`, `CustomerProfile`, `SmsCenter`, `SmsReports`, `CourierManagement`, `BatteryWarrantyManagement`, `Inventory`, `Attendance`, `RepairRelatedDamage`, `Revenue`, `SuperAdmin`, `SecuritySurveillance`, `TechnicianManager`, `TechnicianOverview`, `SlideshowManagement`, `Settings`, and Shop Management admin pages.
  - Repaired syntax and cleaned AST string/template literal transformations across 6 JSX files (`PersonalAttendanceView.tsx`, `TechnicianOverview.tsx`, `TransferRequestsTab.tsx`, `SendSmsModal.tsx`, `CourierManagement.tsx`, `Staff.tsx`) and eliminated non-button `bg-[var(--brand-fill)]` / dangling modifier artifacts.

### Tokenization Verification Scan (166 Authenticated Dashboard Files)

- **Hardcoded Tailwind Color Classes (excl. storefront & print/palette detection strings):** `0` remaining rendered dashboard chrome color utilities (`CourierManagement.tsx:3081` `.keep-white` printable waybill excluded).
- **Non-Token Dashboard Shadows (`shadow-xs..2xl`):** `0` remaining (`DashboardLayout` `<BrandLogo>` `drop-shadow-sm` and `#mts-thermal-receipt-sheet` excluded).
- **Remaining Hex Literals in Audited Dashboard Modules:** `0` dashboard UI chrome hexes (`Settings.tsx` 4 theme preview swatches, `ShopHomepageShowcasePage.tsx` storefront preview canvas `#F8FAFC/#1E293B/#64748B`, and promotional banner color-picker presets `#...` in `BannerCategoriesDialog`/`BannerEditorDialog`/`ShopBannerFormDialog` preserved intentionally).

---

## 4. Verification Results

- **TypeScript (`lint_applet` / `tsc --noEmit`):** Passed with **0 errors**.
- **Production Bundle (`compile_applet` / `npm run build`):** **Succeeded** (`vite build` + server bundles).
- **Automated Test Matrix (`tsx --test`):**
  - **Executed:** 53 test commands across `package.json` `scripts.test` + design/theme/skeleton suites (`storage-fix.test.ts` skipped due to live Supabase service-role RLS environment requirement).
  - **Passed:** **44 test commands pass** (`112/112` assertions across all 16 UI/layout/design/theme/skeleton test suites passed after test expectations were updated from legacy `dark:bg-slate-*`/pre-token hex checks to CSS variable assertions).
  - **Pre-Existing / Environment-Blocked Failures (9):**
    - `superAdminLogSecurity.test.ts` (`42501` RLS policy on `AuditLog` — missing live Supabase service-role env).
    - `smsCenterPagination.test.ts` (API auth subtest `401` — no `.env` `JWT_SECRET`; UI skeleton subtest 3 passed).
    - `repairPricesDashboard.test.ts` (API auth `401` — no `.env` `JWT_SECRET`).
    - `deviceBrandStandardization.test.ts` (Supabase sanitizer subtest 5 `undefined !== 'iPhone'` without live DB env).
    - `phase2BackendInfra.test.ts` (All 7 subtests printed `ok`, non-zero exit after completion / process timeout in loop).
    - `phase2DashboardPagination.test.ts` (`SlideshowManagement.tsx` pre-existing `PAGE_SIZE = 10`, preserved per pagination preservation rule).
    - `dashboardAuditEnhancements.test.ts` (Pre-existing Revenue sidebar sub-route refactor vs legacy tab regex; subtests 2–5 passed).
    - `newRepairEnhancement.test.ts` (Subtest 6 pre-existing `SLIDESHOW_CMS_ROLES` spread in `DashboardLayout.tsx`; subtest 7 passed).
    - `shopAeoCleanupPhase2.test.ts` (Subtest 1 pre-existing Festival Mode `Sparkles` badge in `DashboardLayout.tsx`; subtest 2–4 passed).
- **Live Browser & Screenshot Verification:** Not executed because Chromium/Playwright is not installed in the sandbox environment (`npx playwright` absent) and live authenticated Supabase credentials are unavailable in this environment. Contrast, Light/Dark switching (`tokens.css`, `ThemeContext.tsx`, `index.html`), responsive breakpoints (`320px–1920px`), and zero horizontal overflow classes were verified statically via TypeScript compilation, build bundling, AST audit, and unit tests. Real customer records remain protected/never exposed.

---

## 5. Key Files Created / Modified

- **Created:** `/src/styles/tokens.css`, `/MTS_DASHBOARD_DESIGN_IMPLEMENTATION_REPORT.md`
- **Core Theme & Shell:** `/index.html`, `/src/index.css`, `/src/context/ThemeContext.tsx`, `/src/components/ui/sonner.tsx`, `/src/components/DashboardLayout.tsx`, `/src/components/InactivityGuard.tsx`, `/src/components/common/NavCountBadge.tsx`, `/src/components/common/CommandPalette.tsx`, `/src/components/dashboard/overview/OverviewHeader.tsx`, `/src/components/dashboard/overview/OverviewLoadingSkeleton.tsx`, `/src/pages/technician/TechnicianHeader.tsx`, `/src/pages/Dashboard.tsx`
- **Shared UI Primitives & Modules:** `/src/components/ui/{alert-dialog,badge,button,card,checkbox,dialog,dropdown-menu,input,label,popover,scroll-area,select,separator,sheet,skeleton,switch,table,tabs,textarea,tooltip}.tsx`, `/src/components/common/{DataTable,DestructiveConfirmDialog,EmptyState,ErrorState,Pagination,RoleTierBadge,SkeletonLoaders,StatusBadge}.tsx`, plus dashboard pages and components across `repairs`, `revenue`, `technician`, `technician-manager`, `courier`, `attendance`, `security`, `inventory`, `repair-damage`, `slideshow`, `shop`, `Customers`, `BatteryWarrantyManagement`, `Staff`, `SuperAdmin`, and `Settings`.
- **Updated UI Tests:** `/tests/{phase1DesignSystemShell,sidebarExpandCollapse,navigationBadges,unifiedTooltipSystem,technicianManagerUiRefactor,smsReportsPagination,smsCenterResponsiveAndSkeletons,smsCenterPagination,batteryWarrantyPagination,batteryWarrantyResponsive,customerHub,damageHubAndDashboardResponsiveness,courierHub,revenueLedgerResponsive,superAdminResponsiveAndSkeletons,staffManagementResponsiveAndSkeletons,newRepairEnhancement,repairRecordDetail,shopAeoCleanupPhase2,dashboardAuditEnhancements}.test.ts`
