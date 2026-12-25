import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  VALID_THEMES,
  FESTIVAL_THEMES,
  DEFAULT_FESTIVAL_GREETINGS,
  isScheduleActiveNow,
  getSystemThemeConfig,
  updateSystemThemeConfig,
} from '../api/_server/services/systemThemeService';
import {
  ThemeProvider,
  VALID_THEME_IDS,
  FESTIVAL_THEME_IDS,
  DUAL_APPEARANCE_FESTIVAL_THEMES,
  resolveThemeIsDark,
} from '../src/context/ThemeContext';
import { ThemeControllerSkeleton } from '../src/components/common/SkeletonLoaders';
import { ChristmasSnowfall } from '../src/components/theme/ChristmasSnowfall';
import { SantaReindeerArtwork } from '../src/components/theme/SantaReindeerArtwork';
import { ChristmasAnimationErrorBoundary } from '../src/components/theme/ChristmasAnimationErrorBoundary';
import {
  FLIGHT_PATTERN_IDS,
  buildFlightTrajectory,
  getResponsiveSantaSize,
  pickNextFlightPattern,
  subscribeSantaTestFlyby,
  triggerSantaTestFlyby,
} from '../src/components/theme/santaFlightPaths';
import { IDLE_FLYBY_DURATION_MS, IdleFlybyScheduler } from '../src/hooks/useIdleFlyby';
import { getFestivalBadgeMeta, FESTIVAL_BADGE_META } from '../src/components/theme/festivalMeta';
import { InternationalNewYearArtwork } from '../src/components/theme/FestivalDecorations';
import {
  Trees,
  Sun,
  Flame,
  Palette,
  Calendar,
  PartyPopper,
  MoonStar,
  CalendarHeart,
} from 'lucide-react';

const read = (relPath: string) =>
  fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');

test('Christmas Festival & International New Year Themes — Integration & Regression Suite', async (t) => {
  await t.test('1. All 10 themes (8 original + 2 seasonal) exist across backend, frontend context, FOUC guard, and ThemeController', () => {
    const all10 = [
      'neutral-default',
      'light',
      'dark',
      'night',
      'dashain',
      'tihar',
      'holi',
      'nepali-new-year',
      'christmas',
      'international-new-year',
    ] as const;

    for (const id of all10) {
      assert.ok(VALID_THEMES.includes(id), `Server VALID_THEMES includes '${id}'`);
      assert.ok(VALID_THEME_IDS.includes(id), `Client VALID_THEME_IDS includes '${id}'`);
    }

    const expectedFestivals = [
      'dashain',
      'tihar',
      'holi',
      'nepali-new-year',
      'christmas',
      'international-new-year',
    ] as const;

    for (const id of expectedFestivals) {
      assert.ok(FESTIVAL_THEMES.includes(id), `Server FESTIVAL_THEMES includes '${id}'`);
      assert.ok(FESTIVAL_THEME_IDS.includes(id), `Client FESTIVAL_THEME_IDS includes '${id}'`);
    }

    const superAdminSrc = read('api/_server/routes/superAdmin.ts');
    assert.match(superAdminSrc, /'christmas'/);
    assert.match(superAdminSrc, /'international-new-year'/);
    assert.match(superAdminSrc, /christmas:\s*'Christmas Festival'/);
    assert.match(superAdminSrc, /'international-new-year':\s*'International New Year'/);

    const indexHtml = read('index.html');
    assert.match(indexHtml, /'christmas'/);
    assert.match(indexHtml, /'international-new-year'/);
    assert.match(indexHtml, /theme-festival-christmas/);
    assert.match(indexHtml, /theme-festival-international-new-year/);

    const ctrlSrc = read('src/pages/dashboard/ThemeController.tsx');
    for (const id of all10) {
      assert.match(ctrlSrc, new RegExp(`id:\\s*'${id}'`), `ThemeController catalog includes '${id}'`);
    }
    assert.match(ctrlSrc, /name:\s*'Christmas Festival'/);
    assert.match(ctrlSrc, /greeting:\s*'Merry Christmas'/);
    assert.match(ctrlSrc, /description:\s*'Celebrate the season'/);
    assert.match(ctrlSrc, /name:\s*'International New Year'/);
    assert.match(ctrlSrc, /greeting:\s*'Happy New Year'/);
    assert.match(ctrlSrc, /description:\s*'Welcome the New Year'/);
    assert.match(ctrlSrc, /<option value="christmas">Christmas Festival<\/option>/);
    assert.match(ctrlSrc, /<option value="international-new-year">International New Year<\/option>/);

    // Skeleton matches 11-card catalog (including Chhath Puja)
    const skelHtml = renderToStaticMarkup(React.createElement(ThemeControllerSkeleton));
    const cardCount = (skelHtml.match(/rounded-2xl p-4 sm:p-5/g) || []).length;
    assert.equal(cardCount, 11, 'ThemeControllerSkeleton renders 11 catalog cards');
  });

  await t.test('2. Dual Light, Dark & Night polarity resolution supports all 6 festivals while preserving defaults', () => {
    for (const id of ['dashain', 'tihar', 'holi', 'nepali-new-year', 'christmas', 'international-new-year'] as const) {
      assert.ok(DUAL_APPEARANCE_FESTIVAL_THEMES.includes(id), `${id} supports light/dark/night/system`);
    }

    // Light-default festivals preserve light default and allow dark/system overrides
    for (const id of ['dashain', 'holi', 'nepali-new-year', 'christmas'] as const) {
      assert.equal(resolveThemeIsDark(id, 'global', false), false, `${id} global defaults to light`);
      assert.equal(resolveThemeIsDark(id, 'global', true), false, `${id} global ignores OS dark by default`);
      assert.equal(resolveThemeIsDark(id, 'light', true), false, `${id} allows light`);
      assert.equal(resolveThemeIsDark(id, 'dark', false), true, `${id} allows dark`);
      assert.equal(resolveThemeIsDark(id, 'night', false), true, `${id} allows night`);
      assert.equal(resolveThemeIsDark(id, 'system', false), false, `${id} follows light OS`);
      assert.equal(resolveThemeIsDark(id, 'system', true), true, `${id} follows dark OS`);
    }

    // Dark-default festivals preserve dark default and allow light/system overrides
    for (const id of ['tihar', 'international-new-year'] as const) {
      assert.equal(resolveThemeIsDark(id, 'global', false), true, `${id} global defaults to dark`);
      assert.equal(resolveThemeIsDark(id, 'global', true), true, `${id} global stays dark`);
      assert.equal(resolveThemeIsDark(id, 'light', true), false, `${id} allows light`);
      assert.equal(resolveThemeIsDark(id, 'dark', false), true, `${id} allows dark`);
      assert.equal(resolveThemeIsDark(id, 'night', false), true, `${id} allows night`);
      assert.equal(resolveThemeIsDark(id, 'system', false), false, `${id} follows light OS`);
      assert.equal(resolveThemeIsDark(id, 'system', true), true, `${id} follows dark OS`);
    }

    // Base non-festival modes keep fixed polarity
    assert.equal(resolveThemeIsDark('dark', 'light', false), true);
    assert.equal(resolveThemeIsDark('night', 'light', false), true);
    assert.equal(resolveThemeIsDark('light', 'dark', true), false);
    assert.equal(resolveThemeIsDark('neutral-default', 'dark', true), false);
  });

  await t.test('3. CSS design tokens cover both Light & Dark modes for Christmas & International New Year plus reduced motion', () => {
    const css = read('src/index.css');
    assert.match(css, /\.theme-festival-christmas\s*\{/);
    assert.match(css, /\.theme-festival-christmas\.dark/);
    assert.match(css, /#14532D/);
    assert.match(css, /#0B2E20/);
    assert.match(css, /#B4232F/);
    assert.match(css, /#D6B15E/);
    assert.match(css, /#F7F9F7/);
    assert.match(css, /#101813/);

    assert.match(css, /\.theme-festival-international-new-year\s*\{/);
    assert.match(css, /\.theme-festival-international-new-year\.dark/);
    assert.match(css, /#10182B/);
    assert.match(css, /#171B26/);
    assert.match(css, /#F0D48A/);
    assert.match(css, /#F7F7FA/);
    assert.match(css, /#10131D/);

    assert.match(css, /@keyframes mtsReindeerStrideA/);
    assert.match(css, /@keyframes mtsReindeerStrideB/);
    assert.match(css, /@keyframes mtsSantaScarfSway/);
    assert.match(css, /@keyframes mtsNewYearFloat/);
    assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.mts-reindeer-stride-a/);
    assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.mts-reindeer-stride-b/);
    assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.mts-santa-scarf/);
  });

  await t.test('4. Full-viewport Santa portal overlay replaces container-restricted banner animation', () => {
    const snowSrc = read('src/components/theme/ChristmasSnowfall.tsx');
    assert.match(snowSrc, /effectiveTheme === 'christmas'/);
    assert.match(snowSrc, /pointer-events-none/);
    assert.match(snowSrc, /aria-hidden="true"/);
    assert.match(snowSrc, /z-\[1\]/);
    assert.match(snowSrc, /prefers-reduced-motion:\s*reduce/);
    assert.match(snowSrc, /cancelAnimationFrame/);
    assert.match(snowSrc, /visibilitychange/);
    assert.match(snowSrc, /ResizeObserver/);

    const layoutSrc = read('src/components/DashboardLayout.tsx');
    assert.match(layoutSrc, /ChristmasSnowfall/);
    assert.match(layoutSrc, /effectiveTheme === 'christmas'/);
    assert.match(layoutSrc, /z-20/);
    assert.match(layoutSrc, /relative z-10/);

    const decoSrc = read('src/components/theme/FestivalDecorations.tsx');
    assert.match(decoSrc, /SantaReindeerArtwork/);
    assert.match(decoSrc, /staticPose/);
    assert.match(decoSrc, /Merry Christmas/);
    assert.match(decoSrc, /Happy New Year/);
    assert.doesNotMatch(decoSrc, /mts-sleigh-track/);
    assert.doesNotMatch(decoSrc, /christmas_santa_reindeer_/);
    assert.match(decoSrc, /mts-newyear-particle/);
    assert.match(decoSrc, /pointer-events-none/);

    const appSrc = read('src/App.tsx');
    assert.match(appSrc, /ChristmasAnimationErrorBoundary/);
    assert.match(appSrc, /ChristmasSantaViewportOverlay/);
    assert.match(appSrc, /PublicChristmasSnowfall/);

    const overlaySrc = read('src/components/theme/ChristmasSantaViewportOverlay.tsx');
    assert.match(overlaySrc, /createPortal\(/);
    assert.match(overlaySrc, /document\.body/);
    assert.match(overlaySrc, /pointer-events-none/);
    assert.match(overlaySrc, /100dvh/);
    assert.match(overlaySrc, /z-30/);
    assert.match(overlaySrc, /IDLE_FLYBY_DURATION_MS/);
    assert.match(overlaySrc, /requestAnimationFrame/);
    assert.match(overlaySrc, /cancelAnimationFrame/);

    const ctrlSrc = read('src/pages/dashboard/ThemeController.tsx');
    assert.match(ctrlSrc, /Test Flyby/);
    assert.match(ctrlSrc, /Show idle Santa animation/);
    assert.match(ctrlSrc, /triggerSantaTestFlyby/);

    const settingsSrc = read('src/pages/dashboard/Settings.tsx');
    assert.match(settingsSrc, /Show idle Santa animation/);
    assert.match(settingsSrc, /setShowIdleSanta/);
  });

  await t.test('5. Default festival greetings & scheduling intervals support new seasonal themes', () => {
    assert.match(DEFAULT_FESTIVAL_GREETINGS.christmas, /Merry Christmas/);
    assert.match(DEFAULT_FESTIVAL_GREETINGS['international-new-year'], /Happy New Year/);

    const xmasSched = {
      enabled: true,
      themeId: 'christmas' as const,
      startDate: '2026-12-24T00:00:00+05:45',
      endDate: '2026-12-26T23:59:59+05:45',
    };
    const nySched = {
      enabled: true,
      themeId: 'international-new-year' as const,
      startDate: '2026-12-31T00:00:00+05:45',
      endDate: '2027-01-02T23:59:59+05:45',
    };
    assert.equal(isScheduleActiveNow(xmasSched, new Date('2026-12-25T10:00:00+05:45').getTime()), true);
    assert.equal(isScheduleActiveNow(nySched, new Date('2027-01-01T00:05:00+05:45').getTime()), true);
  });

  await t.test('6. SSR markup renders ChristmasSnowfall strictly when active with non-interactive z-[1] layering', () => {
    const xmasHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(ChristmasSnowfall, { forceActive: true, forceDarkMode: true })
      )
    );
    assert.match(xmasHtml, /data-testid="christmas-snowfall"/);
    assert.match(xmasHtml, /pointer-events-none/);
    assert.match(xmasHtml, /aria-hidden="true"/);
    assert.match(xmasHtml, /z-\[1\]/);

    const inactiveHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(ChristmasSnowfall, { forceActive: false })
      )
    );
    assert.doesNotMatch(inactiveHtml, /data-testid="christmas-snowfall"/);
  });

  await t.test('7. Backend systemThemeService persists & restores Christmas and International New Year themes cleanly', async () => {
    const themeFile = path.join(process.cwd(), 'data', 'system_theme.json');
    const hadFile = fs.existsSync(themeFile);
    const originalRaw = hadFile ? fs.readFileSync(themeFile, 'utf8') : null;

    try {
      // Apply Christmas with empty greeting -> resolves to Merry Christmas default
      const xmasApplied = await updateSystemThemeConfig(
        { activeTheme: 'christmas', festivalGreeting: '   ' },
        { id: 'test-sa', name: 'Test Super Admin', role: 'SUPER_ADMIN' }
      );
      assert.equal(xmasApplied.activeTheme, 'christmas');
      assert.equal(xmasApplied.effectiveTheme, 'christmas');
      assert.equal(xmasApplied.activeFestival, 'christmas');
      assert.equal(xmasApplied.festivalModeEnabled, true);
      assert.match(xmasApplied.festivalGreeting, /Merry Christmas/);

      const afterXmasRefresh = getSystemThemeConfig();
      assert.equal(afterXmasRefresh.effectiveTheme, 'christmas');

      // Apply International New Year with empty greeting -> resolves to Happy New Year default
      const nyApplied = await updateSystemThemeConfig(
        { activeTheme: 'international-new-year', festivalGreeting: '' },
        { id: 'test-sa', name: 'Test Super Admin', role: 'SUPER_ADMIN' }
      );
      assert.equal(nyApplied.activeTheme, 'international-new-year');
      assert.equal(nyApplied.effectiveTheme, 'international-new-year');
      assert.equal(nyApplied.activeFestival, 'international-new-year');
      assert.equal(nyApplied.festivalModeEnabled, true);
      assert.match(nyApplied.festivalGreeting, /Happy New Year/);

      const afterNyRefresh = getSystemThemeConfig();
      assert.equal(afterNyRefresh.effectiveTheme, 'international-new-year');

      // Reset to Neutral Default
      const resetRes = await updateSystemThemeConfig(
        { activeTheme: 'neutral-default', festivalModeEnabled: false },
        { id: 'test-sa', name: 'Test Super Admin', role: 'SUPER_ADMIN' }
      );
      assert.equal(resetRes.activeTheme, 'neutral-default');
      assert.equal(resetRes.effectiveTheme, 'neutral-default');
      assert.equal(resetRes.festivalModeEnabled, false);
    } finally {
      if (hadFile && originalRaw !== null) {
        fs.writeFileSync(themeFile, originalRaw, 'utf8');
      } else if (!hadFile && fs.existsSync(themeFile)) {
        fs.unlinkSync(themeFile);
      }
    }
  });

  await t.test('8. All 8 Santa flight trajectories stay bounded, smoothly faded, properly oriented, and responsive (320px–4K)', () => {
    assert.equal(FLIGHT_PATTERN_IDS.length, 8);

    // Deterministic LCG RNG for reproducible checks
    let seed = 42;
    const rng = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };

    // Never repeat consecutive patterns
    let prev: (typeof FLIGHT_PATTERN_IDS)[number] | null = null;
    for (let i = 0; i < 40; i++) {
      const next = pickNextFlightPattern(prev, rng);
      assert.notEqual(next, prev, `pickNextFlightPattern must not repeat '${prev}'`);
      prev = next;
    }

    const viewports = [
      [320, 568],
      [375, 812],
      [430, 932],
      [768, 1024],
      [1024, 768],
      [1280, 720],
      [1440, 900],
      [1920, 1080],
      [2560, 1440],
      [3840, 2160],
    ] as const;

    for (const [vw, vh] of viewports) {
      const size = getResponsiveSantaSize(vw, vh);
      assert.ok(size.width >= 132 && size.width <= 420, `Responsive width bounded at ${vw}x${vh}`);
      assert.ok(size.height > 0 && size.height < vh * 0.3, `Responsive height bounded at ${vw}x${vh}`);

      for (const patternId of FLIGHT_PATTERN_IDS) {
        const traj = buildFlightTrajectory(patternId, vw, vh, { rng, targetOpacity: 0.92 });
        assert.ok(traj.durationMs >= 9500 && traj.durationMs <= 18000, `Duration bounded for ${patternId}`);
        assert.ok(traj.baseScale >= 0.92 && traj.baseScale <= 1.08, `Scale bounded for ${patternId}`);

        const start = traj.sample(0);
        const mid = traj.sample(0.5);
        const end = traj.sample(1);

        for (const s of [start, mid, end]) {
          assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y), `Finite coords for ${patternId}`);
          assert.ok(Number.isFinite(s.angleDeg) && Math.abs(s.angleDeg) <= 34, `Bounded pitch for ${patternId}`);
          assert.ok(s.opacity >= 0 && s.opacity <= 1, `Bounded opacity for ${patternId}`);
        }

        // Entry and exit must sit outside the viewport
        const startOutside = start.x < 0 || start.x > vw || start.y < 0 || start.y > vh;
        const endOutside = end.x < 0 || end.x > vw || end.y < 0 || end.y > vh;
        assert.ok(startOutside, `${patternId} enters outside ${vw}x${vh}`);
        assert.ok(endOutside, `${patternId} exits outside ${vw}x${vh}`);

        // Opacity fades in from 0 and fades out to 0
        assert.equal(start.opacity, 0);
        assert.ok(mid.opacity >= 0.9 && mid.opacity <= 0.93);
        assert.equal(end.opacity, 0);
      }
    }

    // Verify flipX & pitch sign match travel direction (climbing => negative angleDeg even when flipped)
    const brToUl = buildFlightTrajectory('diagonal-br-ul', 1440, 900, { rng: () => 0.5 });
    assert.equal(brToUl.flipX, true);
    assert.ok(brToUl.sample(0.5).angleDeg < 0, 'Climbing BR->UL flipped flight pitches nose upward (angleDeg < 0)');

    const ulToBr = buildFlightTrajectory('diagonal-ul-br', 1440, 900, { rng: () => 0.5 });
    assert.equal(ulToBr.flipX, false);
    assert.ok(ulToBr.sample(0.5).angleDeg > 0, 'Diving UL->BR unflipped flight pitches nose downward (angleDeg > 0)');

    // Typed test-flyby bus delivers and unsubscribes cleanly
    const received: Array<string | undefined> = [];
    const unsubscribe = subscribeSantaTestFlyby((p) => received.push(p));
    assert.equal(triggerSantaTestFlyby('curved-cross'), true);
    unsubscribe();
    assert.equal(triggerSantaTestFlyby('zigzag-ltr'), false);
    assert.deepEqual(received, ['curved-cross']);
  });

  await t.test('9. IdleFlybyScheduler enforces 3-minute idle delay, activity reset, throttling, non-overlap, and tab visibility', (sub) => {
    sub.mock.timers.enable({ apis: ['setTimeout'] });
    assert.equal(IDLE_FLYBY_DURATION_MS, 180_000);

    const triggers: Array<'idle' | 'manual'> = [];
    const cancels: Array<'activity' | 'hidden' | 'disabled'> = [];

    const scheduler = new IdleFlybyScheduler({
      idleMs: IDLE_FLYBY_DURATION_MS,
      onTrigger: (src) => triggers.push(src),
      onCancel: (reason) => cancels.push(reason),
    });

    // Disabled blocks idle trigger
    scheduler.configure({ enabled: false, reducedMotion: false, hidden: false });
    sub.mock.timers.tick(200_000);
    assert.equal(triggers.length, 0);

    // Reduced motion blocks idle trigger
    scheduler.configure({ enabled: true, reducedMotion: true, hidden: false });
    sub.mock.timers.tick(200_000);
    assert.equal(triggers.length, 0);

    // Enabled: no trigger before 180,000 ms, exactly 1 at 180,000 ms
    scheduler.configure({ enabled: true, reducedMotion: false, hidden: false });
    sub.mock.timers.tick(179_999);
    assert.equal(triggers.length, 0);
    sub.mock.timers.tick(1);
    assert.deepEqual(triggers, ['idle']);

    // No overlapping flights while flying
    assert.equal(scheduler.startManualFlight(), false);
    sub.mock.timers.tick(200_000);
    assert.equal(triggers.length, 1);

    // Activity cancels active idle flight & resets fresh 180,000 ms timer
    scheduler.recordActivity('keydown', 10_000);
    assert.deepEqual(cancels, ['activity']);
    sub.mock.timers.tick(179_999);
    assert.equal(triggers.length, 1);

    // pointermove resets countdown and throttles within 500 ms window
    scheduler.recordActivity('pointermove', 200_000);
    sub.mock.timers.tick(100_000);
    // Within 500ms of last accepted pointermove -> ignored (timer does NOT reset)
    scheduler.recordActivity('pointermove', 200_250);
    sub.mock.timers.tick(80_000);
    assert.equal(triggers.length, 2, 'Throttled pointermove must not delay countdown');

    // Manual Test Flyby runs & is NOT canceled by user activity
    scheduler.notifyFlightComplete();
    assert.equal(scheduler.startManualFlight(), true);
    assert.equal(triggers[2], 'manual');
    scheduler.recordActivity('pointerdown', 500_000);
    assert.equal(scheduler.getState().isFlying, true);
    assert.equal(cancels.length, 1);

    // Completing flight requires a fresh 180,000 ms interval
    scheduler.notifyFlightComplete();
    sub.mock.timers.tick(179_999);
    assert.equal(triggers.length, 3);
    sub.mock.timers.tick(1);
    assert.equal(triggers.length, 4);

    // Hidden tab cancels active flight & returning restarts fresh 180,000 ms interval
    scheduler.configure({ enabled: true, reducedMotion: false, hidden: true });
    assert.equal(cancels[1], 'hidden');
    sub.mock.timers.tick(300_000);
    assert.equal(triggers.length, 4);
    scheduler.configure({ enabled: true, reducedMotion: false, hidden: false });
    sub.mock.timers.tick(179_999);
    assert.equal(triggers.length, 4);
    sub.mock.timers.tick(1);
    assert.equal(triggers.length, 5);

    scheduler.destroy();
  });

  await t.test('10. SantaReindeerArtwork renders crisp transparent inline SVG without external assets & ErrorBoundary isolates cleanly', () => {
    const svgHtml = renderToStaticMarkup(
      React.createElement(SantaReindeerArtwork, { isDarkMode: true, staticPose: false })
    );
    assert.match(svgHtml, /data-testid="santa-reindeer-artwork"/);
    assert.match(svgHtml, /viewBox="0 0 640 210"/);
    assert.match(svgHtml, /fill="none"/);
    assert.match(svgHtml, /mts-reindeer-stride-a/);
    assert.match(svgHtml, /mts-reindeer-stride-b/);
    assert.match(svgHtml, /mts-santa-scarf/);
    assert.doesNotMatch(svgHtml, /<image\b/i);
    assert.doesNotMatch(svgHtml, /https?:\/\/(?!www\.w3\.org)/i);

    const staticSvgHtml = renderToStaticMarkup(
      React.createElement(SantaReindeerArtwork, { isDarkMode: false, staticPose: true })
    );
    assert.doesNotMatch(staticSvgHtml, /mts-reindeer-stride-a/);

    const boundaryHtml = renderToStaticMarkup(
      React.createElement(
        ChristmasAnimationErrorBoundary,
        null,
        React.createElement('span', { 'data-testid': 'safe-child' }, 'ok')
      )
    );
    assert.match(boundaryHtml, /data-testid="safe-child"/);
  });

  await t.test('11. Centralized festival icons replace all AI/sparkle icons and 4-point star SVGs', () => {
    assert.equal(FESTIVAL_BADGE_META.christmas.icon, Trees);
    assert.equal(FESTIVAL_BADGE_META.christmas.label, 'Christmas Festival');
    assert.equal(FESTIVAL_BADGE_META.dashain.icon, Sun);
    assert.equal(FESTIVAL_BADGE_META.tihar.icon, Flame);
    assert.equal(FESTIVAL_BADGE_META.holi.icon, Palette);
    assert.equal(FESTIVAL_BADGE_META['nepali-new-year'].icon, Calendar);
    assert.equal(FESTIVAL_BADGE_META['international-new-year'].icon, PartyPopper);

    assert.equal(getFestivalBadgeMeta('diwali').icon, Flame);
    assert.equal(getFestivalBadgeMeta('eid').icon, MoonStar);
    assert.equal(getFestivalBadgeMeta('custom-harvest').icon, CalendarHeart);

    const filesToAudit = [
      'src/components/DashboardLayout.tsx',
      'src/components/theme/festivalMeta.ts',
      'src/components/theme/FestivalDecorations.tsx',
      'src/pages/dashboard/ThemeController.tsx',
      'src/pages/dashboard/Settings.tsx',
    ];
    for (const file of filesToAudit) {
      const content = read(file);
      assert.doesNotMatch(
        content,
        /\b(Sparkles|Sparkle|Wand2|Wand|Stars)\b/,
        `${file} must not import or render AI/sparkle icons`
      );
    }

    const layoutSrc = read('src/components/DashboardLayout.tsx');
    assert.match(layoutSrc, /getFestivalBadgeMeta/);
    assert.match(layoutSrc, /data-testid="header-festival-badge"/);

    // InternationalNewYearArtwork uses midnight clock dial instead of 4-point star path
    const nySvg = renderToStaticMarkup(React.createElement(InternationalNewYearArtwork));
    assert.doesNotMatch(nySvg, /M60 22L64\.5 52\.5L95 57/);
    assert.match(nySvg, /r="26"/);
  });
});
