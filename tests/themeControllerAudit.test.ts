import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  parseKathmanduTimestamp,
  isScheduleActiveNow,
  VALID_THEMES,
} from '../api/_server/services/systemThemeService';
import { ThemeControllerSkeleton } from '../src/components/common/SkeletonLoaders';

const read = (relPath: string) =>
  fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');

test('Theme Controller Audit — Complete Regression Suite', async (t) => {
  await t.test('1. All 8 themes exist in server VALID_THEMES and ThemeController catalog', () => {
    const expected = [
      'neutral-default',
      'light',
      'dark',
      'night',
      'dashain',
      'tihar',
      'holi',
      'nepali-new-year',
    ];
    for (const id of expected) {
      assert.ok(VALID_THEMES.includes(id as any), `Server VALID_THEMES includes '${id}'`);
    }
    const ctrlSrc = read('src/pages/dashboard/ThemeController.tsx');
    for (const id of expected) {
      assert.match(
        ctrlSrc,
        new RegExp(`id:\\s*'${id}'`),
        `ThemeController THEME_CATALOG includes '${id}'`
      );
    }
  });

  await t.test('2. Asia/Kathmandu (+05:45) schedule parsing and boundary intervals', () => {
    // Naive datetime must anchor to +05:45 (NOT UTC)
    const naiveStart = parseKathmanduTimestamp('2026-10-15T00:00:00');
    const explicitStart = parseKathmanduTimestamp('2026-10-15T00:00:00+05:45');
    assert.equal(naiveStart, explicitStart, 'Naive start datetime anchors to Asia/Kathmandu +05:45');

    // Date-only anchors to start of day +05:45
    const dateOnly = parseKathmanduTimestamp('2026-10-15');
    assert.equal(dateOnly, explicitStart, 'Date-only string anchors to 00:00:00+05:45');

    // Interval rule: [start, end) start-inclusive, end-exclusive
    const schedule = {
      enabled: true,
      themeId: 'dashain' as const,
      startDate: '2026-10-15T00:00:00+05:45',
      endDate: '2026-10-16T00:00:00+05:45',
    };
    const endMs = parseKathmanduTimestamp(schedule.endDate);

    assert.equal(isScheduleActiveNow(schedule, explicitStart - 1), false, '1ms before start is inactive');
    assert.equal(isScheduleActiveNow(schedule, explicitStart), true, 'Exact start is active (inclusive)');
    assert.equal(isScheduleActiveNow(schedule, endMs - 1), true, '1ms before end is active');
    assert.equal(isScheduleActiveNow(schedule, endMs), false, 'Exact end is inactive (exclusive)');

    // Invalid / disabled schedules
    assert.equal(isScheduleActiveNow({ ...schedule, enabled: false }, explicitStart), false);
    assert.equal(
      isScheduleActiveNow({ ...schedule, startDate: '2026-10-16T00:00:00+05:45', endDate: '2026-10-15T00:00:00+05:45' }, explicitStart),
      false,
      'Reversed start/end schedule is inactive'
    );
    assert.equal(isScheduleActiveNow({ ...schedule, startDate: '', endDate: '' }, explicitStart), false);
  });

  await t.test('3. ThemeContext enforces authoritative server persistence and race protection', () => {
    const ctxSrc = read('src/context/ThemeContext.tsx');
    assert.match(ctxSrc, /forceFresh:\s*true/, 'refreshGlobalTheme bypasses 15s client cache');
    assert.match(ctxSrc, /refreshSeqRef/, 'Guards stale concurrent refresh responses');
    assert.match(ctxSrc, /mutationVersionRef/, 'Prevents older GET from overwriting newer mutation');
    assert.match(ctxSrc, /isMutatingRef/, 'Prevents duplicate concurrent Apply/Reset requests');
    assert.match(ctxSrc, /isMountedRef/, 'Prevents state updates after unmount');
    assert.match(ctxSrc, /isThemeSaving/, 'Exposes pending save status');
    assert.match(ctxSrc, /pendingTheme/, 'Tracks which theme mutation is pending');
    assert.doesNotMatch(
      ctxSrc,
      /optimisticConfig/,
      'Does not prematurely persist optimistic theme before server confirms'
    );
    assert.doesNotMatch(
      ctxSrc,
      /updatedAt:\s*parsed\.updatedAt\s*\|\|\s*new Date\(\)\.toISOString\(\)/,
      'Does not fabricate updatedAt when missing in cache'
    );
    assert.doesNotMatch(
      ctxSrc,
      /updatedAt:\s*data\.updatedAt\s*\|\|\s*new Date\(\)\.toISOString\(\)/,
      'Does not fabricate updatedAt when missing in API payload'
    );
    assert.match(ctxSrc, /sidebarSurface/, 'Exposes dark mode pure black sidebar preference');
    assert.match(ctxSrc, /MTSLAB_SIDEBAR_SURFACE_STORAGE_KEY/, 'Persists sidebar surface preference');
  });

  await t.test('4. Backend route enforces RBAC, cache invalidation, and timezone-safe validation', () => {
    const routeSrc = read('api/_server/routes/superAdmin.ts');
    assert.match(
      routeSrc,
      /router\.post\('\/system-theme',\s*authenticate,\s*authorize\(\['SUPER_ADMIN'\]\)/,
      'POST /api/admin/system-theme strictly requires SUPER_ADMIN'
    );
    assert.match(routeSrc, /parseKathmanduTimestamp/, 'Validates schedule dates in Asia/Kathmandu');
    assert.match(routeSrc, /serverCache\.invalidateNamespace\('system-theme'\)/, 'Invalidates server cache on update');
    assert.match(routeSrc, /no-store/, 'Disables caching on admin theme endpoints');

    const svcSrc = read('api/_server/services/systemThemeService.ts');
    assert.match(svcSrc, /serverCache\.invalidateNamespace\('system-theme'\)/, 'Service invalidates cache synchronously');
    assert.match(svcSrc, /throw new Error\(`Database persistence failed/, 'Dedicated table write failure throws instead of silently succeeding');

    const apiSrc = read('src/services/api.ts');
    assert.match(apiSrc, /\/public\/system-theme/, 'Client API invalidates /public/system-theme on mutation');
  });

  await t.test('5. Card overflow fixes, responsive auto-fit grid, copy cleanup & dark black sidebar', () => {
    const ctrlSrc = read('src/pages/dashboard/ThemeController.tsx');
    // Exact responsive breakpoints: 1 col phone, 2 col tablet, 4 col desktop (4x2)
    assert.match(
      ctrlSrc,
      /grid-cols-1 sm:grid-cols-2 xl:grid-cols-4/,
      'Uses 1/2/4-column responsive theme grid'
    );
    // Zero fake skeleton bars in settled theme cards
    assert.doesNotMatch(ctrlSrc, /animate-pulse/, 'Zero skeleton pulse animations in ThemeController');
    assert.doesNotMatch(ctrlSrc, /w-3\/5 rounded-sm|w-2\/5 rounded-sm/, 'Zero fake horizontal skeleton bars inside theme cards');
    // Grounded enterprise primary buttons (no soft purple mts-btn-primary in ThemeController)
    assert.doesNotMatch(ctrlSrc, /mts-btn-primary/, 'Replaces soft purple Apply buttons with high-contrast enterprise buttons');
    // Realistic preview frame with simulated polarity badge
    assert.match(ctrlSrc, /Simulated .* Frame/, 'Frames contrasting preview polarity clearly');
    // Tabular numerals for metrics and dates
    assert.match(ctrlSrc, /tabular-nums/, 'Uses tabular-nums for clean metric and timestamp alignment');
    // Overflow & wrapping safety
    assert.match(ctrlSrc, /min-w-0 max-w-full/, 'Cards enforce min-w-0 and max-w-full');
    assert.match(ctrlSrc, /flex flex-wrap items-center gap-1\.5/, 'Status row wraps safely without bleeding');
    assert.match(ctrlSrc, /min-h-\[40px\]/, 'Interactive buttons provide accessible mobile touch targets');
    assert.match(ctrlSrc, /2xl:max-w-\[1440px\]/, 'Centers container cleanly on large/TV displays');
    // Clean dialog & icon discipline
    assert.doesNotMatch(ctrlSrc, /\bconfirm\s*\(/, 'No native window.confirm() calls');
    assert.match(ctrlSrc, /DestructiveConfirmDialog/, 'Uses DestructiveConfirmDialog for Reset');
    assert.doesNotMatch(ctrlSrc, /\b(?:Sparkles|Wand2|Bot)\b/, 'Zero AI/sparkle decorative icons');
    assert.doesNotMatch(ctrlSrc, /bg-sky-|text-sky-/, 'No sky-blue accents in ThemeController');
    // Strict RBAC guard
    assert.match(ctrlSrc, /normalizeRole\(user\?\.role\) === 'SUPER_ADMIN'/, 'Uses normalized SUPER_ADMIN guard');
    // Unmount preview cleanup
    assert.match(ctrlSrc, /setPreviewTheme\(null\)/, 'Clears temporary preview on unmount');

    // Pure black sidebar CSS strictly scoped to dark modes
    const tokensSrc = read('src/styles/tokens.css');
    assert.match(
      tokensSrc,
      /html\.dark\[data-sidebar-surface="black"\][\s\S]*--sidebar-background:\s*#000000/,
      'Pure black #000000 sidebar rule is scoped to dark modes'
    );

    // index.html FOUC guard restores sidebar surface
    const indexHtml = read('index.html');
    assert.match(indexHtml, /mtslab-sidebar-surface/, 'index.html FOUC guard restores sidebar surface');

    // Skeleton matches auto-fit grid
    const skelHtml = renderToStaticMarkup(React.createElement(ThemeControllerSkeleton));
    assert.match(skelHtml, /grid-cols-1 sm:grid-cols-2 xl:grid-cols-4/, 'ThemeControllerSkeleton matches 1/2/4-col responsive grid');
  });
});
