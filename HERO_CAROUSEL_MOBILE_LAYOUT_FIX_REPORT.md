# Hero Carousel Mobile Layout Fix Report

## 1. Root Cause of the Overflow

In `src/components/HeroSlider.tsx`, the bottom slideshow control bar (`[data-hero-controls="true"]`) and its pagination track had four layout defects on narrow viewports:

1. **Unconstrained inline-flex wrapper**: `[data-hero-controls="true"]` used `inline-flex` without `w-full` or `min-w-0` on mobile/tablet, allowing intrinsic child widths to drive layout sizing.
2. **Missing `flex-1 min-w-0 overflow-hidden` on pagination track**: The pagination indicators container only had `min-w-0 shrink` with `overflow: visible` (default). Because every dot/bar button inside it had `shrink-0` and fixed pixel widths (`w-2`/`w-3`/`w-5`/`w-7`), the indicator strip overflowed out of its container and extended behind/underneath the Pause, Previous, and Next buttons whenever slide counts reached 5–25 on narrow screens (e.g., 25 slides required ~308px–460px for indicators alone inside a ~55px–139px mobile track).
3. **Missing tablet & safe-area right-side clearance**: `mts-home-hero-controls` used `pr-16 sm:pr-0`, which cleared the floating WhatsApp button below `640px` only when `safe-area-inset-right` was `0px`, and dropped right clearance at `640px–1023px` (including `768px` tablets) where the floating WhatsApp button still sits in the bottom-right corner (`right: max(14px, env(safe-area-inset-right))`, `56px–60px` wide).
4. **Counter wrapping guard**: The slide counter lacked explicit `whitespace-nowrap`.

---

## 2. Exact Component and Files Modified

- `src/components/HeroSlider.tsx` — Bottom slideshow control bar (`mts-home-hero-controls`, `[data-hero-controls="true"]`, slide counter, `[data-hero-indicators="true"]`, indicator buttons, and action button group).
- `src/index.css` — Scoped `@media (max-width: 1023px)` and `@media (min-width: 640px) and (max-width: 1023px)` rules for `.mts-home-hero-controls` safe-area and floating WhatsApp clearance.
- `HERO_CAROUSEL_MOBILE_LAYOUT_FIX_REPORT.md` — Verification report.

No unrelated homepage components, banner data, CMS logic, or desktop styles were changed.

---

## 3. CSS / Tailwind Changes

### `src/components/HeroSlider.tsx`
- **Main control wrapper (`mts-home-hero-controls`)**: Added `min-w-0` while keeping existing positioning and desktop classes (`lg:pt-0 lg:pr-0 lg:absolute lg:bottom-8 lg:left-0 lg:right-0 lg:px-12 2xl:px-16`).
- **Control bar (`[data-hero-controls="true"]`)**: Updated mobile/tablet classes to `flex items-center w-full min-w-0 max-w-full gap-1.5 min-[375px]:gap-2.5 sm:gap-3.5` while preserving desktop `lg:inline-flex lg:w-auto lg:pointer-events-auto`.
- **Slide counter**: Added `whitespace-nowrap` alongside `shrink-0 tabular-nums` so `01 / 25` never wraps.
- **Pagination indicators track (`[data-hero-indicators="true"]`)**:
  - Applied `flex-1 min-w-0 overflow-hidden flex items-center justify-center lg:flex-initial lg:justify-start lg:max-w-full`.
  - Used responsive mobile gap tightening for higher slide counts (`gap-[1px]` for `> 12` slides on `< 430px`, `gap-0.5` for `> 6` slides, `gap-1` for `<= 6` slides) while keeping `lg:gap-2` on desktop.
- **Individual indicator buttons**:
  - Replaced `shrink-0` and rigid mobile `w-*` classes with fluid flex sizing capped by the original `max-w-*` widths (`flex-1 min-w-0 max-w-*` for inactive; `flex-[4_1_0%] min-w-[4px] max-w-*` / `flex-[2_1_0%]` for active) on `< 1024px`, and `lg:flex-[0_1_2.75rem] lg:w-11` / `lg:flex-[0_1_1.5rem] lg:w-6` on desktop (`>= 1024px`).
- **Action buttons (Pause/Play, Previous, Next)**:
  - Container keeps `shrink-0` (`gap-1 min-[375px]:gap-1.5 sm:gap-2`), and each circular button retains `shrink-0` and exact dimensions (`w-8 h-8 min-[375px]:w-9 min-[375px]:h-9 sm:w-10 sm:h-10 rounded-full`).

### `src/index.css`
- Added mobile/tablet-only (`max-width: 1023px`) safe-area and WhatsApp clearance rules on `.mts-home-hero-controls`:
  - `< 640px`: `padding-left: max(0px, calc(env(safe-area-inset-left, 0px) - 1rem)); padding-right: max(4.25rem, calc(4.5rem + env(safe-area-inset-right, 0px) - 1rem));`
  - `640px–1023px`: `padding-left: max(0px, calc(env(safe-area-inset-left, 0px) - 2rem)); padding-right: max(3.75rem, calc(4.75rem + env(safe-area-inset-right, 0px) - 2rem));`
- Desktop (`>= 1024px`) rules remain completely untouched.

---

## 4. Mobile & Responsive Viewport Test Results

Tested against the production `dist/` build in headless Chromium (`chrome-headless-shell`) using DevTools device metrics emulation and `getBoundingClientRect()` geometry checks across all 9 target viewports and 1, 5, 10, and 25 slides (36 combinations total; all 36 passed).

Note: With `1` slide, controls are intentionally not rendered (`total > 1` guard), and horizontal overflow remained `false` (`docScrollW === vw`) on every viewport.

### Results for 5, 10, and 25 Slides

| Device category | Width | Slides | Track Width | Indicators Inside Track | Overlap w/ Controls or WhatsApp | Circular Buttons | Single Row | Right Clearance / WA Gap | Horizontal Scroll |
|---|---:|---:|---:|:---:|:---:|:---:|:---:|---:|:---:|
| Small iPhone | 320px | 5 / 10 / 25 | 55.08px | Yes | None | Yes (32x32) | Yes | 84px / 13.84–14.00px | None (320) |
| Android compact | 360px | 5 / 10 / 25 | 94.14–94.75px | Yes | None | Yes (32x32) | Yes | 84px / 14.00px | None (360) |
| iPhone SE | 375px | 5 / 10 / 25 | 84.16px | Yes | None | Yes (36x36) | Yes | 84px / 14.00px | None (375) |
| Standard iPhone | 390px | 5 / 10 / 25 | 98.78px | Yes | None | Yes (36x36) | Yes | 84px / 14.00px | None (390) |
| Android standard | 393px | 5 / 10 / 25 | 101.83–102.16px | Yes | None | Yes (36x36) | Yes | 84px / 14.00px | None (393) |
| Android large | 412px | 5 / 10 / 25 | 120.78px | Yes | None | Yes (36x36) | Yes | 84px / 14.00px | None (412) |
| Large iPhone | 430px | 5 / 10 / 25 | 138.78px | Yes | None | Yes (36x36) | Yes | 84px / 14.00px | None (430) |
| Tablet | 768px | 5 / 10 / 25 | 421.66–422.03px | Yes | None | Yes (40x40) | Yes | 92px / 18.08–18.56px | None (768) |
| Desktop | 1280px | 5 / 10 / 25 | 172 / 332 / 812px | Yes | None | Yes (40x40) | Yes | 197.66–837.66px / >=108.66px | None (1265) |

---

## 5. 25-Slide Stress-Test Result

- At **320px** (narrowest smartphone) with **25 slides**:
  - `document.documentElement.scrollWidth` = `320px` (0px horizontal page overflow).
  - Counter `01 / 25` stayed on a single line (`counterSingleLine: true`).
  - All 25 indicator buttons stayed strictly inside the `55.08px` `[data-hero-indicators="true"]` track (`minDotLeft >= trackRect.left` and `maxDotRight <= trackRect.right`).
  - Active slide indicator remained `>= 4px` wide with animated progress bar running inside it.
  - Pause, Previous, and Next buttons stayed circular (`32px × 32px`), on the same single horizontal row (`singleRow: true`), with zero overlap from indicators and `13.94px` horizontal clearance from the floating WhatsApp button.
- At **1280px** (desktop) with **25 slides**:
  - All 25 bars retained their desktop `24px` inactive / `44px` active widths (`trackWidth: 812px`) in the bottom-left control group without affecting desktop layout.

---

## 6. Confirmation of Design Preservation

- Hero banner shell heights (`100dvh` mobile, `100svh` desktop), background images, `<picture>` responsive variants, contrast overlays, vignettes, typography, font sizes, CTA buttons, control button colors/borders/shapes, autoplay timer logic, and desktop layout remain unchanged.
- Existing test suites `tests/slideshow.test.ts` (8/8) and `tests/slideshowCmsAdvanced.test.ts` (15/15) pass with zero modifications required.

---

## 7. Confirmation of Interactions

Verified interactively in headless Chromium on `320px × 568px` with 25 slides:
- **Next button**: Advances counter from `01 / 25` to `02 / 25`.
- **Previous button**: Returns counter from `02 / 25` to `01 / 25`.
- **Pause / Play button**: Toggles `aria-pressed` from `"false"` to `"true"` cleanly without interfering with navigation.
- **Pagination click**: Clicking slide 10 indicator switches active slide to `10 / 25`.
- **Autoplay & transitions**: Preserved intact via existing `window.setTimeout` and `<AnimatePresence initial={false}>` implementation.

---

## 8. Remaining Limitations

- On ultra-narrow `320px` viewports when 25 slides are active simultaneously, all 25 individual indicator segments fit inside the ~55px track (~1.1px per inactive segment, ~4.3px for the active segment), so tapping a specific individual middle segment by finger at 25 slides on a 320px screen is naturally narrower than standard touch targets; Previous/Next buttons and swipe gestures remain full-sized (`32px × 32px`+) for reliable mobile navigation.
- Browser verification used Chromium headless device emulation; `env(safe-area-inset-*)` behavior was verified by CSS inspection and calculation (`max(...)` safe-area math) rather than physical notched iOS hardware.
