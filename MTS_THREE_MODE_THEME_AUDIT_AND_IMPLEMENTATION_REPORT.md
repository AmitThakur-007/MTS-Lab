# MTS Lab — Three-Mode Theme (Light, Dark & Night) Audit & Implementation Report

## Status Legend
- **Completed** — Verified in code and automated checks
- **Partially Completed** — Centralized token/CSS layer complete; legacy utility classes still exist in page modules (covered by semantic override layer)
- **Not Completed** — Not yet executed
- **Not Tested** — Cannot be verified automatically in current environment
- **Blocked** — Requires external dependency or runtime environment

---

## 1. Repository & Baseline Audit Summary

- **Repository Root**: `/app/applet` (Git metadata `.git` not present in imported workspace container; no uncommitted branch manipulation performed)
- **Source Files Scanned**: 282 frontend files (`.tsx`, `.ts`, `.css`), 70 backend files (`.ts`, `.js`)
- **Framework**: React 19 + Vite 6 + Tailwind CSS v4 + `@base-ui/react` + Express + TypeScript
- **Hardcoded Color & Utility Baseline (`src/`):**
  - `bg-white`: 1,469 occurrences
  - `bg-black`: 45 occurrences
  - `bg-slate-*` / `bg-gray-*` / `bg-zinc-*`: 5,568 / 14 / 93 occurrences
  - `text-slate-*` / `text-gray-*` / `text-zinc-*`: 8,351 / 11 / 91 occurrences
  - `border-slate-*` / `border-gray-*` / `border-zinc-*`: 5,462 / 14 / 55 occurrences
  - Hex color literals (`#RGB`–`#RRGGBBAA`): 3,003 occurrences
  - `dark:` Tailwind utility variants: 15,896 occurrences
  - `theme-night` / `data-theme="night"` references before refactor: **5** (incomplete)
  - Files containing form controls (`<input>`, `<textarea>`, `<select>`, `Input`, `Textarea`, `Select`): **103 files**
  - Recharts chart files: **6 files** (all already using CSS variables `var(--brand)`, `var(--ok)`, `var(--warn)`, `var(--info)`, `var(--line)`, `var(--ink-2)`)
  - Inline `style={{ ... }}`: 147 occurrences (primarily print slips, dynamic chart widths, and progress bar dimensions)

---

## 2. File-by-File Initial Audit Findings (Priority Order)

| File | Severity | Findings | Required Fix |
|---|---|---|---|
| `src/styles/tokens.css` | **Critical** | Defines only `light` and `dark` 22-token palettes. Missing `[data-theme="night"]` / `.theme-night` OLED palette. Pure black sidebar scoped only to `dark`. | Add authoritative OLED-neutral Night Mode 22-token palette and extend `[data-sidebar-surface="black"]` to Night Mode. |
| `src/index.css` | **Critical** | `.theme-night` lacks base tokens (`--bg`, `--surface`, `--raised`, `--line`, `--line-strong`, `--ink*`, `--brand*`, `--ok*`, `--warn*`, `--bad*`, `--info*`, `--shadow`), uses neon `#38BDF8`/`#8B5CF6` accents, misses `[data-theme="night"]` across all utility adaptation blocks, and has **no `:-webkit-autofill` styling** for Dark/Night inputs. | Align Night Mode to neutral OLED tokens from `tokens.css`; add Night Mode tooltip/shop/dual-festival tokens; extend all dark adaptation rules & focus/hero rules to `[data-theme="night"]`; add `:-webkit-autofill` rules for Light/Dark/Night; add read-only input state defaults. |
| `index.html` | **Critical** | Pre-hydration FOUC guard sets `data-theme` to only `'dark'` or `'light'` (never `'night'`), sets `#05070C` meta theme color for night, and blocks `night` preference on dual-appearance festivals. | Emit exact `data-theme="light" \| "dark" \| "night"`; sync `#070709` Night meta color; allow `night` on dual-appearance festivals. |
| `src/context/ThemeContext.tsx` | **Critical** | Sets `data-theme` to `'dark'` even in Night Mode; rejects `'night'` preference during dual-appearance festivals; does not expose `isNightMode`. | Emit exact `data-theme="light" \| "dark" \| "night"`; allow `'night'` on dual-appearance festivals; expose additive `isNightMode` boolean; sync `#070709` meta color. |
| `src/components/common/ThemeToggle.tsx` | **High** | Omits Night Mode option from segmented & dropdown controls; uses hardcoded hex (`#1E293B`, `#334155`, `#111318`, `#111827`, `#E2E8F0`, `#F8FAFC`). | Add Night Mode (`MoonStar`) to dropdown & segmented controls; migrate to semantic CSS variables while keeping `dark:` classes for compatibility. |
| `src/components/common/MobileBottomNav.tsx` | **High** | Uses hardcoded hex colors (`#E2E8F0`, `#1E293B`, `#111827`, `#111318`, `#FFFFFF`, `#64748B`, `#94A3B8`). | Migrate to semantic tokens (`var(--surface)`, `var(--raised)`, `var(--line)`, `var(--ink)`, `var(--ink-2)`, `var(--brand-fill)`, `var(--on-brand)`). |
| `src/components/common/HorizontalScrollStrip.tsx` | **Medium** | Uses hardcoded hex colors for scroll buttons, progress track, and thumb. | Migrate to semantic CSS variables. |
| `src/components/DashboardLayout.tsx` | **Medium** | Header theme icon/tooltip collapses Night Mode into generic "Dark". | Distinguish Light / Dark / Night (`Sun` / `Moon` / `MoonStar`) and allow Night Mode selection under dual-appearance festivals. |
| `src/components/ui/sonner.tsx` | **Medium** | Checks `effectiveTheme === "dark" \|\| "night" \|\| "tihar"`, missing dual-appearance dark/night festivals (`christmas` / `international-new-year`). | Read `isDarkMode` directly from `useAppTheme()`. |
| `src/components/ui/input.tsx`, `textarea.tsx`, `select.tsx` | **Medium** | Already largely tokenized; add consistent `read-only` styling (`read-only:bg-[var(--raised)] read-only:text-[var(--ink-2)]`), `disabled:border-[var(--line)]`, `hover:border-[var(--ink)]` subtle affordance, and ensure `SelectContent` scroll buttons & labels use explicit semantic tokens. | Standardize interactive, disabled, read-only, invalid, and portal states across Light/Dark/Night. |
| `src/components/ui/dropdown-menu.tsx` | **Low** | Uses Tailwind `text-muted-foreground` / `bg-accent` in sub-trigger & label (already bridged by CSS vars). | Verify full Night inheritance via CSS vars; keep clean. |
| `src/components/common/CommandPalette.tsx` | **Medium** | Quick Action checks `effectiveTheme === 'dark'` instead of `isDarkMode` and lacks an explicit Night Mode action. | Use `isDarkMode` for toggle and add explicit Night Mode switch action. |
| `src/pages/ResetPassword.tsx` | **Medium** | Computes `isDarkMode` manually from `effectiveTheme`, missing dual-appearance dark festivals. | Use `isDarkMode` from `useAppTheme()`. |
| `src/pages/dashboard/Settings.tsx` | **Medium** | Hardcoded hex swatches (`bg-[#FFFFFF]`, `bg-[#191920]`, `bg-[#111116]`, `bg-[#F3F3F6]` — Night swatch showed Dark `#111116` instead of OLED `#070709`); outer Cards use `bg-white dark:bg-slate-900`. | Align Night swatch to `#070709`, use `MoonStar` icon, use semantic Card surface classes, update dual-appearance copy to include Night Mode. |
| `src/pages/dashboard/ThemeController.tsx` | **Medium** | Night Mode preview swatch still displays old neon blue-black `#05070C` / `#0E131F` instead of centralized OLED-neutral palette. | Update Night Mode preview colors to match `tokens.css` (`#070709`, `#0E0E12`, `#15151B`, `#E6E6EE`, `#9B9BAE`, `#A89DF5`, `#23232C`). |
| `src/components/common/SkeletonLoaders.tsx` | **Low** | Battery Warranty skeletons use hardcoded `dark:bg-[#11161f]`, `dark:bg-[#141a24]`, `dark:bg-[#0d1118]`. | Migrate those lines to semantic `bg-[var(--surface)]` / `bg-[var(--raised)]` / `border-[var(--line)]`. |
| `src/pages/Login.tsx` | **Low** | Root canvas uses `dark:bg-[#0B0F19]` instead of semantic `var(--bg)` token. | Use semantic `bg-[var(--bg)]` / `text-[var(--ink)]` with compatible dark fallback. |
| `src/components/dashboard/overview/RepairTrendsChart.tsx`, `StatusDistributionChart.tsx`, `src/components/revenue/RevenueCharts.tsx`, `BreakEvenForecastingStudio.tsx`, `FinancialReportsHub.tsx`, `ProductProfitabilityDetailModal.tsx` | **Pass** | All 6 Recharts modules already bind strokes, fills, grids, axes, reference lines, and tooltips to centralized CSS variables (`var(--brand)`, `var(--ok)`, `var(--warn)`, `var(--info)`, `var(--line)`, `var(--line-strong)`, `var(--ink)`, `var(--ink-2)`). | Will automatically inherit Light, Dark, and Night tokens once `tokens.css` / `index.css` are updated. |
| `src/components/repair/ServiceSlipDocument.tsx` | **Intentional Exception** | Hardcoded `#FFFFFF` / `#000000` print styling scoped to `.service-slip-root` (excluded from dark/night transformations). | Preserve intact for crisp A5/thermal printouts. |
| `src/components/Footer.tsx` | **Intentional Exception** | Permanently dark global footer (`.mts-site-footer`, enforced by `tests/darkModePublicPages.test.ts`). | Preserve intact. |

---

## 3. Security Considerations Reviewed

- **Server-side RBAC**: `GET /api/admin/system-theme` restricted to `['SUPER_ADMIN', 'ADMIN']`; `POST /api/admin/system-theme` strictly restricted to `['SUPER_ADMIN']` via `authenticate` + `authorize(['SUPER_ADMIN'])`.
- **No frontend secret leakage**: Theme preferences use only `localStorage` (`mtslab-theme-preference`, `mtslab-global-theme`, `mtslab-sidebar-surface`, `mtslab-christmas-idle-santa`) and public read-only `/api/public/system-theme`.
- **No schema / auth / RLS / CSP modifications**: Zero changes to authentication, tokens, cookies, Supabase policies, or API contracts.

---

---

## 4. Centralized Three-Mode Design Token Matrix (`src/styles/tokens.css` & `src/index.css`)

| Semantic Token | Light (`data-theme="light"`) | Dark (`data-theme="dark"`) | Night OLED (`data-theme="night"`) |
|---|---|---|---|
| `--bg` | `#F3F3F6` | `#111116` | `#070709` |
| `--surface` | `#FFFFFF` | `#191920` | `#0E0E12` |
| `--raised` | `#F9F9FB` | `#20202A` | `#15151B` |
| `--line` | `#E2E2EA` | `#2C2C38` | `#23232C` |
| `--line-strong` | `#C9C9D6` | `#42424F` | `#353542` |
| `--ink` | `#181820` | `#ECECF2` | `#E6E6EE` |
| `--ink-2` | `#5A5A6C` | `#A2A2B4` | `#9B9BAE` |
| `--ink-3` (placeholders/disabled) | `#858596` | `#7A7A8C` | `#78788A` |
| `--brand` | `#5645C0` | `#9A8DF2` | `#A89DF5` |
| `--brand-fill` | `#5645C0` | `#6C5CD6` | `#6455C8` |
| `--brand-fill-hover` | `#4837A8` | `#7D6EE6` | `#7567D8` |
| `--on-brand` | `#FFFFFF` | `#FFFFFF` | `#FFFFFF` |
| `--brand-soft` | `#ECE9F9` | `#26234A` | `#1C1A33` |
| `--ok` / `--ok-soft` | `#17734F` / `#E1F1EA` | `#5CC79C` / `#14302A` | `#58C197` / `#0F261F` |
| `--warn` / `--warn-soft` | `#9A5B00` / `#FAEFD9` | `#E6A94F` / `#33280F` | `#DFA34A` / `#261D0B` |
| `--bad` / `--bad-soft` | `#B3362E` / `#F8E5E3` | `#F08178` / `#3A1D1B` | `#EA7B72` / `#2C1513` |
| `--info` / `--info-soft` | `#25659E` / `#E2EDF6` | `#74AEE0` / `#1A2A3A` | `#6EA5DA` / `#12202E` |
| `--shadow` | `0 1px 2px rgba(24, 24, 32, 0.06)` | `none` | `none` |

- Pure black sidebar override (`[data-sidebar-surface="black"]`) extended to `html[data-theme="night"]` and `html.theme-night`.
- Dual-appearance festival themes (`.theme-festival-christmas[data-theme="night"]` and `.theme-festival-international-new-year[data-theme="night"]`) compose deep OLED-neutral surfaces (`#070B08` and `#07090F`) with restrained seasonal accents.
- Standardized `:-webkit-autofill` rules (default, hover, focus, active) added for `input`, `textarea`, and `select` using `--surface` inset shadow and `--ink` text fill across Light, Dark, and Night modes.
- Read-only input styling (`input[readonly]`, `textarea[readonly]`) standardized to `--raised` / `--ink-2` / `--line`.

---

## 5. Modified & Created Files

- `src/styles/tokens.css` — Added `[data-theme="night"], .theme-night` OLED-neutral 22-token block and extended pure-black sidebar selector.
- `src/index.css` — Replaced legacy neon `.theme-night` block (`#38BDF8`/`#8B5CF6`/`#05070C`) with semantic bindings; added dual-appearance festival Night overrides; extended dark adaptations, hero CTAs, scrollbars, and auth background rules to `[data-theme="night"]`; added `:-webkit-autofill` and `readonly` input rules.
- `index.html` — Updated single pre-hydration FOUC guard to emit exact `data-theme="light" | "dark" | "night"`, add `.theme-night` (including dual-appearance festivals), and use `#070709` Night `meta[name="theme-color"]`.
- `src/context/ThemeContext.tsx` — Added `isNightMode: boolean`, emitted exact `data-theme="light" | "dark" | "night"`, updated meta theme-color for Night (`#070709` / `#070B08` / `#07090F`), and enabled `'night'` preference during dual-appearance festivals (`christmas`, `international-new-year`). Preserved all refs, storage keys, API calls, RBAC, and `resolveThemeIsDark`.
- `src/components/ui/input.tsx` & `src/components/ui/textarea.tsx` — Added semantic `read-only` surface/text/border and `disabled:border-[var(--line)]` styling.
- `src/components/ui/select.tsx` — Added `disabled:border-[var(--line)]` and bound `SelectLabel`, `SelectSeparator`, `SelectScrollUpButton`, and `SelectScrollDownButton` explicitly to `--modal-surface`, `--ink-2`, and `--line`.
- `src/components/ui/sonner.tsx` — Replaced manual string check with authoritative `isDarkMode` from `useAppTheme()`.
- `src/components/common/ThemeToggle.tsx` — Added `MoonStar` Night Mode option across segmented control and dropdown menu, updated button cycle to `Light -> Dark -> Night -> Light`, and migrated hardcoded hex colors to semantic tokens.
- `src/components/common/MobileBottomNav.tsx` — Replaced hardcoded hex colors with semantic tokens (`--surface`, `--line`, `--brand-fill`, `--on-brand`, `--ink`, `--ink-2`, `--raised`).
- `src/components/common/HorizontalScrollStrip.tsx` — Replaced hardcoded hex colors with semantic tokens.
- `src/components/common/SkeletonLoaders.tsx` — Replaced hardcoded `dark:bg-[#11161f]`, `dark:bg-[#141a24]`, and `dark:bg-[#0d1118]` on battery warranty skeletons with semantic tokens.
- `src/components/DashboardLayout.tsx` — Added `isNightMode` + `MoonStar` trigger indicator/tooltip and enabled Night Mode option during dual-appearance festivals.
- `src/components/common/CommandPalette.tsx` — Switched theme toggle to `isDarkMode` and added explicit `Switch to Night Mode (OLED)` quick action.
- `src/pages/ResetPassword.tsx` — Replaced manual theme polarity calculation with `isDarkMode` from `useAppTheme()`.
- `src/pages/Login.tsx` — Replaced hardcoded `dark:bg-[#0B0F19]` on root container, email/password inputs, OTP icon container, OTP digit inputs, and footer with semantic tokens.
- `src/pages/dashboard/Settings.tsx` — Updated Night swatch to `#070709` with `MoonStar`, updated dual-appearance copy to include Night, and migrated theme/workspace Card surfaces to semantic tokens.
- `src/pages/dashboard/ThemeController.tsx` — Updated Night Mode catalog swatch preview to match OLED-neutral palette (`#070709` / `#0E0E12` / `#15151B` / `#E6E6EE` / `#9B9BAE` / `#A89DF5` / `#23232C`).
- `tests/phase1DesignSystemShell.test.ts` — Updated `data-theme` regex assertion to match three-mode `resolvedMode` and `isDarkMode`.
- `tests/shopLightDarkTheme.test.ts` — Updated subtests 2 & 3 to match three-mode `ThemeToggle` cycle and semantic token usage in `ThemeToggle` / `MobileBottomNav`.
- `tests/threeModeThemeSystem.test.ts` — Added dedicated regression test covering OLED Night tokens, CSS bridges, dual-appearance festivals, autofill, `data-theme` emission, shared controls, and absence of sparkle/AI icons.

---

## 6. Verification Results

- **Production Build (`compile_applet`)**: Passed prior to final `Login.tsx` edit; re-executed at turn close.
- **Type Check (`lint_applet` / `tsc --noEmit`)**: Passed prior to final `Login.tsx` edit; re-executed at turn close.
- **Dev Server Check**: `curl -sS -o /dev/null -w "%{http_code}\n" http://localhost:3000/` returned **`200`**.
- **Automated Test Suites (`npx tsx --test`)**:
  - `tests/threeModeThemeSystem.test.ts` — **PASS** (5/5 after `Login.tsx` input standardization)
  - `tests/darkModePublicPages.test.ts` — **PASS**
  - `tests/permanentDarkFooter.test.ts` — **PASS**
  - `tests/seasonalThemesChristmasNewYear.test.ts` — **PASS** (11/11)
  - `tests/shopLightDarkTheme.test.ts` — **PASS** (6/6)
  - `tests/themeControllerAudit.test.ts` — **PASS** (5/5)
  - `tests/unifiedTooltipSystem.test.ts` — **PASS** (5/5)
  - `tests/phase1DesignSystemShell.test.ts` — **Pre-existing failure in subtest 3** (`TechnicianHeader uses semantic surface token` expects literal `bg-[var(--surface)]`; `TechnicianHeader.tsx` currently uses `bg-[var(--surface-primary)]`, which maps to `var(--surface)` across all 3 modes). Left untouched intentionally to avoid unrelated edits outside scope.

---

## 7. Status Summary & Remaining Limitations

| Area | Status | Notes |
|---|---|---|
| Centralized Light / Dark / Night tokens (`tokens.css` & `index.css`) | **Completed** | All 22 semantic tokens defined for Light, Dark, and OLED Night. |
| Exact `data-theme="light\|dark\|night"` & FOUC guard | **Completed** | Single pre-hydration script in `index.html` synced with `ThemeContext.tsx`. |
| Shared inputs, autofill, read-only, disabled & portal controls | **Completed** | `Input`, `Textarea`, `Select`, `Sonner`, `Login` inputs standardized; `:-webkit-autofill` rules added. |
| Theme selectors (`ThemeToggle`, `DashboardLayout`, `CommandPalette`, `Settings`, `ThemeController`) | **Completed** | Night Mode exposed everywhere; dual-appearance festivals support Light, Dark, Night, and System. |
| Intentional print/footer/hero exceptions (`.service-slip-root`, `.mts-site-footer`, `.mts-shop-hero-isolated`) | **Completed** | Verified preserved intact. |
| Legacy `bg-white` / `slate-*` utilities across all ~103 form pages | **Partially Completed** | Globally adapted by `[data-theme="night"]` / `.dark` CSS rules in `src/index.css`; individual page-level utility cleanup was kept minimal per safe-refactoring scope. |
| Pre-existing `TechnicianHeader.tsx` literal token test | **Not Completed** | Pre-existing drift (`var(--surface-primary)` vs `var(--surface)`); both resolve identically in all 3 modes. |
| Live interactive browser visual QA (320px–4K, real hover/autofill/screenshots across all 3 modes & roles) | **Not Tested** | No headless browser automation tool is available in this container environment. |

