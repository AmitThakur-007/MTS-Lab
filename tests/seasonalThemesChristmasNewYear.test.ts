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

    // Skeleton matches 10-card catalog
    const skelHtml = renderToStaticMarkup(React.createElement(ThemeControllerSkeleton));
    const cardCount = (skelHtml.match(/rounded-2xl p-4 sm:p-5/g) || []).length;
    assert.equal(cardCount, 10, 'ThemeControllerSkeleton renders 10 catalog cards');
  });

  await t.test('2. Dual Light & Dark polarity resolution preserves seasonal themes without conflicts', () => {
    assert.ok(DUAL_APPEARANCE_FESTIVAL_THEMES.includes('christmas'));
    assert.ok(DUAL_APPEARANCE_FESTIVAL_THEMES.includes('international-new-year'));
    assert.ok(!DUAL_APPEARANCE_FESTIVAL_THEMES.includes('nepali-new-year'));

    // Christmas defaults to Light, supports Dark & System
    assert.equal(resolveThemeIsDark('christmas', 'global', false), false);
    assert.equal(resolveThemeIsDark('christmas', 'global', true), false);
    assert.equal(resolveThemeIsDark('christmas', 'light', true), false);
    assert.equal(resolveThemeIsDark('christmas', 'dark', false), true);
    assert.equal(resolveThemeIsDark('christmas', 'system', false), false);
    assert.equal(resolveThemeIsDark('christmas', 'system', true), true);

    // International New Year defaults to Midnight Navy Dark, supports Light & System
    assert.equal(resolveThemeIsDark('international-new-year', 'global', false), true);
    assert.equal(resolveThemeIsDark('international-new-year', 'global', true), true);
    assert.equal(resolveThemeIsDark('international-new-year', 'light', true), false);
    assert.equal(resolveThemeIsDark('international-new-year', 'dark', false), true);
    assert.equal(resolveThemeIsDark('international-new-year', 'system', false), false);
    assert.equal(resolveThemeIsDark('international-new-year', 'system', true), true);

    // Existing themes keep fixed polarity
    assert.equal(resolveThemeIsDark('nepali-new-year', 'dark', true), false);
    assert.equal(resolveThemeIsDark('dashain', 'dark', true), false);
    assert.equal(resolveThemeIsDark('holi', 'dark', true), false);
    assert.equal(resolveThemeIsDark('tihar', 'light', false), true);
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

    assert.match(css, /@keyframes mtsSleighTransit/);
    assert.match(css, /@keyframes mtsNewYearFloat/);
    assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.mts-sleigh-track/);
  });

  await t.test('4. ChristmasSnowfall & FestivalDecorations enforce non-interactive layering, Santa artwork, and cleanup', () => {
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
    assert.match(decoSrc, /christmas_santa_reindeer_/);
    assert.match(decoSrc, /Merry Christmas/);
    assert.match(decoSrc, /Happy New Year/);
    assert.match(decoSrc, /mts-sleigh-track/);
    assert.match(decoSrc, /mts-newyear-particle/);
    assert.match(decoSrc, /pointer-events-none/);

    // Verify generated image asset actually exists on disk
    const imgMatch = decoSrc.match(/@\/assets\/images\/(christmas_santa_reindeer_[^'"\s]+)/);
    assert.ok(imgMatch && imgMatch[1], 'FestivalDecorations references generated Santa illustration');
    const imgPath = path.join(process.cwd(), 'src', 'assets', 'images', imgMatch[1]);
    assert.ok(fs.existsSync(imgPath), 'Generated Santa illustration exists in src/assets/images');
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
});
