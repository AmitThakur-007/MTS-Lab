# MTS Lab — Role-Based Dashboard Skeleton Loading & Responsive UI Audit Report

**Audit Scope:** Full role-based dashboard architecture, shared skeleton design system, route/Suspense transitions, async data-fetching & error lifecycles, theme contrast (`Light`, `Dark`, `Night`, `Neutral-Default`, and `Dashain`/`Tihar`/`Holi`/`Nepali New Year` festival themes), accessibility, and viewport responsiveness (`320px` phones through `3840px` 4K/TV displays).  
**Outcome:** All dashboard roles and audited sub-modules render geometry-matched, theme-token-aware, ARIA-accessible skeleton placeholders with zero generic spinner loaders on content panels, zero premature empty-state flashes, zero layout overflow, and zero TypeScript or build errors.

---

## 1. Executive Summary

An end-to-end inspection of the MTS Lab frontend revealed several structural gaps in how dashboards transitioned from route load to hydrated data:

1. **Role-Generic Overview Skeletons:** `OverviewLoadingSkeleton` previously rendered a single uniform 4-card + 2-chart + 1-table placeholder regardless of whether the signed-in user was a `SUPER_ADMIN`, `TECHNICIAN`, `RECEPTIONIST`, `ACCOUNTANT`, `INVENTORY_MANAGER`, or `CUSTOMER`.
2. **Spinner Overlays Instead of Layout Skeletons:** Several sub-dashboards and cards—including `TechnicianDashboard` completed-work tables, `Products` inventory, `DamageOverviewCards`, and `RepairRelatedDamage`—displayed centered `Loader2` spinners instead of structured layout placeholders.
3. **Premature Empty-State & Zero-Value Flashes:** `TechnicianOverview` initialized its Attendance Overview card with fallback strings (`NOT CHECKED IN`, `0 hrs`, `100%`) before `/api/attendance` resolved, and `Overview.tsx` returned `null` when `data` failed instead of surfacing a retry state. `TechnicianRepairs` and `TechnicianTransfers` similarly conflated network failure with an empty list.
4. **Hardcoded Colors & Missing Accessibility Semantics:** Legacy skeletons in `CourierSkeletons`, `Inventory`, `Tracking`, `UserOverviewCards`, `RouteSkeletonFallback`, and `DashboardRouteFallback` used hardcoded `bg-slate-200 dark:bg-slate-800` shades or plain `<div>`s instead of the unified `--skeleton-bg` token, and lacked `role="status"`, `aria-busy="true"`, `sr-only` announcements, or `motion-reduce:animate-none` guards.
5. **Layout Geometry Mismatches:** `TechnicianOverviewSkeleton` used a rigid `h-72` block instead of matching the live Performance Metrics + 6-tile Device Category strip + Attendance Overview composition; `DashboardRouteFallback` did not differentiate 6-card technician routes/roles from 4-card management grids; and `UserOverviewCards` forced `grid-cols-3` even on sub-400px mobile screens.

All identified issues have been permanently resolved using the unified `<Skeleton />` primitive (`src/components/ui/skeleton.tsx`) and shared layout library (`src/components/common/SkeletonLoaders.tsx`), verified across `compile_applet`, `lint_applet`, 14 automated test suites (`112/112` passing checks), and live headless Chromium verification.

---

## 2. Role-Based Dashboard Architecture Map

Roles are normalized centrally via `normalizeRole` (`src/lib/roles.ts`) without altering existing RBAC definitions or API contracts:

| Role (`normalizeRole`) | Primary Entry (`/dashboard`) | Overview Sub-Route (`/dashboard/overview`) | Core Workspace & Sub-Modules |
| :--- | :--- | :--- | :--- |
| `SUPER_ADMIN` | `Overview` (`SuperAdminOverview`) | `Overview` (`SuperAdminOverview`) | Executive KPIs, System Health Telemetry, Quick Actions, Revenue & Repair Trends, Courier/Security/Staff/SMS/Settings/SuperAdmin |
| `ADMIN` | `Overview` (`AdminOverview`) | `Overview` (`AdminOverview`) | Operational KPIs, Quick Actions, Operations Trends, Recent Activity, Technician Manager, Repairs, Couriers, Inventory, Damage |
| `MANAGER` | `ManagerDashboard` (`/dashboard`) | `Overview` (`ManagerOverview`) | Shop Command Overview (`ManagerWorkloadTrackerSkeleton`, timeline banner), Technician Manager, Repairs, Transfers, Attendance |
| `HEAD_TECHNICIAN` / `LEAD_TECHNICIAN` | `TechnicianOverview` (`/dashboard`) | `Overview` (`HeadTechnicianOverview`) | Head/Lead Technician KPIs, Device Category Strip, Attendance Overview, Technician Queue, Transfers, Team Supervision |
| `TECHNICIAN` | `TechnicianOverview` (`/dashboard`) | `Overview` (`TechnicianOverview`) | Personal Active Repairs, Completed Today, Turnaround/Performance Cards, Device Category Strip, Attendance Overview, Repairs, Transfers |
| `TECHNICAL_ASSISTANT` | `TechnicianOverview` (`/dashboard`) | `Overview` (`TechnicianOverview`) | Normalized via `isTechnicianRole` / `normalizeRole` to technician workspace & `TECHNICIAN` overview skeleton |
| `RECEPTIONIST` | `Overview` (`ReceptionistOverview`) | `Overview` (`ReceptionistOverview`) | Intake & Pickup KPIs, Check-in/Checkout Queue, Customer Handoff & SMS Readiness |
| `ACCOUNTANT` | `Overview` (`AccountantOverview`) | `Overview` (`AccountantOverview`) | Revenue, Paid vs. Pending Balances, Financial Ledger & Expense Summary |
| `INVENTORY_MANAGER` | `Overview` (`InventoryManagerOverview`) | `Overview` (`InventoryManagerOverview`) | Stock Health KPIs, Low-Stock Alerts, Reorder Queue, Inventory Table |
| `CUSTOMER` (incl. `USER`) | `Overview` (`CustomerOverview`) | `Overview` (`CustomerOverview`) | Active Repair Tracker Cards, Warranty/Support Status, Recent Service History |

---

## 3. Existing Skeleton Audit & Root Causes Found

| Audit Finding | Affected Files / Modules | Resolution Applied |
| :--- | :--- | :--- |
| Generic `Loader2` spinners in data panels | `TechnicianDashboard.tsx`, `Products.tsx`, `DamageOverviewCards.tsx`, `RepairRelatedDamage.tsx` | Replaced with `TechnicianTableSkeleton`, `ProductsInventorySkeleton`, inline `<Skeleton />` metric bars, and `RepairDamageRecordsSkeleton` |
| Identical overview skeleton across all roles | `OverviewLoadingSkeleton.tsx`, `Overview.tsx` | Rebuilt `OverviewLoadingSkeleton` to inspect `normalizeRole(role)` and render 9 distinct role-matched layouts with `data-role-skeleton` |
| False default attendance values before fetch | `TechnicianOverview.tsx` | Gated Attendance Overview card on `attendanceOverview.loading` (inline `role="status"` `<Skeleton />`) and `attendanceOverview.error` retry button |
| Silent `null` or false empty state on error | `Overview.tsx`, `TechnicianOverview.tsx`, `TechnicianRepairs.tsx`, `TechnicianTransfers.tsx`, `Products.tsx` | Added explicit `fetchError` / `overviewError` banners with retry actions while keeping layout intact |
| Missing Suspense route-to-role matching | `Dashboard.tsx` (`DashboardRouteFallback`), `App.tsx` (`RouteSkeletonFallback`, `SessionRestoringLoader`) | Wired `useLocation` + `useAuthStore` into `DashboardRouteFallback` (6-card grid for tech routes/roles vs. 4-card grid otherwise) and unified on `--skeleton-bg` |
| Hardcoded slate colors & missing ARIA | `CourierSkeletons.tsx`, `SkeletonLoaders.tsx`, `Inventory.tsx`, `Tracking.tsx`, `UserOverviewCards.tsx`, `ManagerDashboard.tsx` | Standardized on `<Skeleton />` (`--skeleton-bg`), `role="status"`, `aria-busy="true"`, `sr-only` labels, and `motion-reduce:animate-none` |
| Tab skeletons missing in Technician Manager | `TransferRequestsTab.tsx`, `TechnicianWorkloadTab.tsx`, `RepairAssignmentsTab.tsx`, `PriorityManagementTab.tsx` | Created & wired dedicated skeletons (`TechnicianManagerTransfersSkeleton`, `TechnicianManagerWorkloadSkeleton`, `TechnicianManagerAssignmentsSkeleton`, `TechnicianManagerPrioritiesSkeleton`) |
| Mobile narrow-screen cramping (`<400px`) | `UserOverviewCards.tsx`, `Inventory.tsx` | Changed rigid `grid-cols-3` / `grid-cols-2` to `grid-cols-1 min-[400px]:grid-cols-3` and `grid-cols-1 min-[380px]:grid-cols-2 lg:grid-cols-4` |

---

## 4. Unified Skeleton Design System & Tokens

Every dashboard skeleton builds on two core layers:

1. **Primitive (`src/components/ui/skeleton.tsx`):**
   - Exposes `aria-hidden="true"` on every visual bar/block.
   - Fills via `bg-[var(--skeleton-bg)]` so contrast adapts automatically across every theme without hardcoded slate overrides.
   - Guards animation with `motion-safe:animate-pulse motion-reduce:animate-none` and `transition-colors`.
2. **Composite Library (`src/components/common/SkeletonLoaders.tsx`):**
   - Provides accessible wrapper containers (`role="status"`, `aria-busy="true"`, `<span className="sr-only">...</span>`) around `StatCardSkeleton`, `TableSkeleton`, `FilterBarSkeleton`, `ChartSkeleton`, and domain-specific skeletons (`TechnicianManager*`, `ProductsInventorySkeleton`, `RepairDamageRecordsSkeleton`, `ManagerWorkloadTrackerSkeleton`).
   - Wraps cards in `.mts-surface-card` with `border-[var(--border-default)]` and `bg-[var(--surface-primary)]` to match mounted component surfaces pixel-for-pixel.

---

## 5. Role-by-Role Skeleton Implementation Summary

- **`SUPER_ADMIN` (`data-role-skeleton="SUPER_ADMIN"`):** Header + live-refresh strip, 4-card executive KPI grid (`xl:grid-cols-4`), Quick Actions bar + System Telemetry card, 2-column Revenue/Status analytics charts, and Recent Activity / Security Log table.
- **`ADMIN` (`data-role-skeleton="ADMIN"`):** Header + action strip, 4-card operational KPI grid, Quick Actions strip, dual analytics charts, and Active Operations table.
- **`MANAGER` (`Overview` + `ManagerDashboard.tsx`):** `OverviewLoadingSkeleton` renders manager KPI row + technician utilization & SLA split + operational table; `ManagerDashboard` pairs `rounded-3xl` `StatCardSkeleton` KPIs with a timeline banner skeleton and `ManagerWorkloadTrackerSkeleton` (`6` cards).
- **`HEAD_TECHNICIAN` / `LEAD_TECHNICIAN`:** `OverviewLoadingSkeleton` renders team queue + assignment KPI strip + transfer & workload panels; `/dashboard` renders `TechnicianOverviewSkeleton` (6 performance tiles, 6-column device category strip, and Attendance Overview section).
- **`TECHNICIAN` & `TECHNICAL_ASSISTANT`:** Both map cleanly to personal queue + completion KPI layout in `OverviewLoadingSkeleton` and `TechnicianOverviewSkeleton` on `/dashboard`, plus inline Attendance Overview `<Skeleton />` state (`Loading attendance overview`).
- **`RECEPTIONIST`:** Intake counter header, 4 intake/pickup KPI cards, Quick Intake Actions strip, and Walk-in / Ready-for-Pickup customer queue table.
- **`ACCOUNTANT`:** Revenue & Ledger header, 4 financial KPI cards, Revenue vs. Outstanding dual-panel summary, and recent invoice/transaction rows.
- **`INVENTORY_MANAGER`:** Stock Command header, 4 inventory health KPI cards, Low-Stock Alert panel + Category breakdown, and stock ledger table.
- **`CUSTOMER` (`CUSTOMER` / `USER`):** Customer service header, compact repair status tracker strip, warranty/service summary cards, and personal repair history list.

---

## 6. Module & Sub-Dashboard Coverage

| Sub-Dashboard / Module | Skeleton Component(s) Verified | Status |
| :--- | :--- | :--- |
| App Session & Route Transitions (`App.tsx`, `Dashboard.tsx`) | `SessionRestoringLoader`, `RouteSkeletonFallback`, `DashboardRouteFallback` | Tokenized, role/route-aware, accessible |
| Dashboard Overview (`Overview.tsx`) | `OverviewLoadingSkeleton` (9 role branches) + `OverviewErrorState` | Verified across roles & themes |
| Technician Workspace (`TechnicianOverview`, `TechnicianRepairs`, `TechnicianTransfers`, `TechnicianDashboard`) | `TechnicianOverviewSkeleton`, `TechnicianRepairsSkeleton`, `TechnicianTransfersSkeleton`, `TechnicianTableSkeleton`, inline attendance skeleton | Zero spinners; retry on error |
| Technician Manager (`TechnicianManager.tsx` & 5 Tabs) | `TechnicianDirectorySkeleton`, `TechnicianManagerTransfersSkeleton`, `TechnicianManagerWorkloadSkeleton`, `TechnicianManagerAssignmentsSkeleton`, `TechnicianManagerPrioritiesSkeleton` | Verified in live headless Chromium per tab |
| Manager Dashboard (`ManagerDashboard.tsx`) | `StatCardSkeleton` (`rounded-3xl`), timeline banner skeleton, `ManagerWorkloadTrackerSkeleton` | Initial load gated cleanly |
| Courier Hub (`CourierSkeletons.tsx`) | `CourierMetricsSkeleton`, `CourierRecordsSkeleton` | `--skeleton-bg` + ARIA status; `courierHub.test.ts` green |
| Products & Inventory (`Products.tsx`, `Inventory.tsx`) | `ProductsInventorySkeleton`, tokenized 4-card + filter + table skeleton | Zero spinners; mobile breakpoints fixed |
| Repair Damage (`DamageOverviewCards.tsx`, `RepairRelatedDamage.tsx`) | Inline `<Skeleton />` metric bars + `RepairDamageRecordsSkeleton` (`grid` & `table`) | Zero spinners; ARIA live regions added |
| Public Tracking (`Tracking.tsx`) | Track progress + Device & Service Info + Diagnostic Activity Trace card skeletons | Tokenized & accessible |
| Pre-audited Sibling Dashboards (preserved & regression-tested) | Repairs, Settings, SuperAdmin, SMS Center, Security Surveillance, Staff Management, Battery Warranty, UserOverviewCards | All regression suites passing (`100%`) |

---

## 7. Data Lifecycle & Error State Synchronization

1. **Initial Load vs. Background Refresh:** Primary skeletons render only when initial data has not yet hydrated (`loading && !data`); subsequent background/realtime refreshes keep mounted UI visible without jarring full-page skeleton replacements.
2. **Error Synchronization:**
   - `Overview.tsx`: Displays `OverviewErrorState` with retry callback whenever `error` is set or `data` fails to load, never returning an empty `null` shell.
   - `TechnicianOverview.tsx`: Separates `overviewError` and `attendanceOverview.error` with targeted retry controls.
   - `TechnicianRepairs.tsx`, `TechnicianTransfers.tsx`, `Products.tsx`: Track `fetchError` independently from empty arrays so failed requests display an error/retry banner instead of `"No records found"`.
3. **Skeleton Dismissal Timing:** Live browser testing confirmed `ADMIN` overview transitions cleanly from `[data-role-skeleton="ADMIN"]` -> retry state on `500` -> hydrated UI on retry with `0` lingering skeleton nodes (`hasSkeletonAfterRetry: 0`).

---

## 8. Responsive Viewport Verification

Browser layout checks in headless Chromium confirmed **`0` horizontal overflow (`scrollWidth <= innerWidth`)** across all tested viewports (`375×812`, `768×1024`, `1440×900`, `1920×1080`, `3840×2160`) on:
- `/dashboard/overview` (Light & Dark themes)
- `/dashboard` (Technician role & Attendance skeleton)
- `/dashboard/inventory` (Mobile 1-col -> 2-col -> 4-col KPI scaling)
- `/dashboard/technician-manager` across `?tab=overview`, `?tab=transfers`, `?tab=workload`, `?tab=assignments`, and `?tab=priority` (desktop `1440×900` + unit responsive breakpoints down to `320px`)

---

## 9. Dark Mode, Theme Token & Contrast Audit

`src/index.css` defines `--skeleton-bg` and `--surface-primary` consistently across all 8 theme scopes:

| Theme Scope | `--surface-primary` | `--skeleton-bg` | Verified in Headless Chromium |
| :--- | :--- | :--- | :--- |
| Root / `.theme-light` / `.theme-neutral-default` | `#FFFFFF` (`rgb(255, 255, 255)`) | `rgba(15, 23, 42, 0.08)` | Yes (`cardBg: rgb(255, 255, 255)`, `skelBg: rgba(15, 23, 42, 0.08)`) |
| `.dark` | `#161A26` (`rgb(22, 26, 38)`) | `rgba(255, 255, 255, 0.08)` | Yes (`cardBg: rgb(22, 26, 38)`, `skelBg: rgba(255, 255, 255, 0.08)`) |
| `.theme-night` | `#0E131F` | `rgba(255, 255, 255, 0.08)` | CSS token verified |
| `.theme-festival-dashain` / `holi` / `nepali-new-year` | `#FFFFFF` | `rgba(28, 25, 23, 0.08)` | CSS token verified |
| `.theme-festival-tihar` | `#131B26` | `rgba(255, 255, 255, 0.09)` | CSS token verified |

---

## 10. Accessibility & Reduced-Motion Compliance

- **Live Region Semantics:** Every skeleton wrapper container exposes `role="status"` and `aria-busy="true"`, paired with descriptive screen-reader labels (`<span className="sr-only">` or `aria-label`, e.g., `"Loading dashboard overview..."`, `"Loading attendance overview"`, `"Loading transfer requests"`, `"Loading technician workload matrix"`, `"Loading repair assignment queue"`, `"Loading priority escalation queue"`).
- **Decorative Hiding:** Individual `<Skeleton />` primitives and placeholder blocks carry `aria-hidden="true"` so assistive technologies announce only the region status rather than dozens of empty divs.
- **Reduced Motion:** `Skeleton` and all audited inline card placeholders enforce `motion-safe:animate-pulse motion-reduce:animate-none`.

---

## 11. Automated Tests & Verification Commands Run

| Verification Check | Scope | Result |
| :--- | :--- | :--- |
| `compile_applet` | Full Vite + TypeScript production build | **Passed** |
| `lint_applet` (`tsc --noEmit`) | Workspace-wide static type checking | **Passed** (`0` errors) |
| `npx tsx --test` across 14 skeleton & touched-module suites (`dashboardSkeletonAudit.test.ts` + 13 existing dashboard/responsive suites) | Role rendering, ARIA attributes, `--skeleton-bg` tokens, spinner elimination, responsive markup | **Passed** (`112/112` tests across `5` top-level suites, `0` failures) |
| Headless Chromium (`chrome-headless-shell`) | Dark & Light theme computed CSS on `/dashboard/overview`, error->retry transition, `TechnicianOverview` attendance skeleton, all 5 `TechnicianManager` tabs, `/dashboard/inventory`, multi-viewport overflow (`375px`–`3840px`) | **Passed** (`0` `pageerror`s, `overflow: false` everywhere, exact computed token values confirmed) |

> **Pre-existing Unrelated Failures Noted for Completeness:**  
> Running `npm test` invokes `tsx tests/storage-fix.test.ts` first, which fails against live remote Supabase RLS (`new row violates row-level security policy for table "Attendance"`, Postgres `42501`), halting the chained `&&` script. Separately, untouched legacy tests in `tests/dashboardAuditEnhancements.test.ts` (tests 1 & 4) and `tests/phase2DashboardPagination.test.ts` (test 4) fail on pre-existing untouched modules unrelated to skeleton loading.

---

## 12. Files Created & Modified Index

### Created
- `/tests/dashboardSkeletonAudit.test.ts` — Automated SSR & static-source verification suite for all role skeletons, shared/module skeletons, ARIA semantics, and spinner removal.
- `/DASHBOARD_SKELETON_LOADING_AUDIT_REPORT.md` — This audit report.

### Modified
- `/src/App.tsx`
- `/src/pages/Dashboard.tsx`
- `/src/pages/Tracking.tsx`
- `/src/pages/dashboard/Overview.tsx`
- `/src/pages/dashboard/ManagerDashboard.tsx`
- `/src/pages/dashboard/Products.tsx`
- `/src/pages/dashboard/Inventory.tsx`
- `/src/pages/dashboard/RepairRelatedDamage.tsx`
- `/src/pages/dashboard/TechnicianDashboard.tsx`
- `/src/pages/technician/TechnicianSkeletons.tsx`
- `/src/pages/technician/TechnicianOverview.tsx`
- `/src/pages/technician/TechnicianRepairs.tsx`
- `/src/pages/technician/TechnicianTransfers.tsx`
- `/src/components/common/SkeletonLoaders.tsx`
- `/src/components/courier/CourierSkeletons.tsx`
- `/src/components/dashboard/UserOverviewCards.tsx`
- `/src/components/dashboard/overview/OverviewLoadingSkeleton.tsx`
- `/src/components/dashboard/overview/OverviewStatCard.tsx`
- `/src/components/repair-damage/DamageOverviewCards.tsx`
- `/src/components/technician-manager/TransferRequestsTab.tsx`
- `/src/components/technician-manager/TechnicianWorkloadTab.tsx`
- `/src/components/technician-manager/RepairAssignmentsTab.tsx`
- `/src/components/technician-manager/PriorityManagementTab.tsx`
