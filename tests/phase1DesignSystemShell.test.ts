import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf-8');

test('Phase 1 Global UI Design System, Theme Architecture, Shell & Banners', async (t) => {
  const css = read('src/index.css');
  const html = read('index.html');
  const themeContext = read('src/context/ThemeContext.tsx');
  const layout = read('src/components/DashboardLayout.tsx');
  const overviewHeader = read('src/components/dashboard/overview/OverviewHeader.tsx');
  const technicianHeader = read('src/pages/technician/TechnicianHeader.tsx');
  const overviewSkeleton = read('src/components/dashboard/overview/OverviewLoadingSkeleton.tsx');
  const roleTierBadge = read('src/components/common/RoleTierBadge.tsx');

  const tokensCss = read('src/styles/tokens.css');
  const sonnerUi = read('src/components/ui/sonner.tsx');

  await t.test('1. Centralized Semantic Design Tokens & Exact Dark/Light Palettes', () => {
    const requiredTokens = [
      '--bg',
      '--surface',
      '--raised',
      '--line',
      '--line-strong',
      '--ink',
      '--ink-2',
      '--ink-3',
      '--brand',
      '--brand-fill',
      '--brand-fill-hover',
      '--on-brand',
      '--brand-soft',
      '--ok',
      '--ok-soft',
      '--warn',
      '--warn-soft',
      '--bad',
      '--bad-soft',
      '--info',
      '--info-soft',
      '--shadow',
    ];
    for (const token of requiredTokens) {
      assert.ok(tokensCss.includes(`${token}:`), `src/styles/tokens.css defines semantic token ${token}`);
    }

    assert.match(css, /@import "\.\/styles\/tokens\.css";/, 'index.css imports src/styles/tokens.css');

    // Light Mode Palette
    assert.match(tokensCss, /--bg:\s*#F3F3F6/, 'Light canvas background is #F3F3F6');
    assert.match(tokensCss, /--surface:\s*#FFFFFF/, 'Light primary surface is #FFFFFF');
    assert.match(tokensCss, /--raised:\s*#F9F9FB/, 'Light raised surface is #F9F9FB');
    assert.match(tokensCss, /--ink:\s*#181820/, 'Light primary ink is #181820');
    assert.match(tokensCss, /--brand:\s*#5645C0/, 'Light brand accent is #5645C0');

    // Dark Mode Palette (Flat elevation: zero dark shadow)
    assert.match(tokensCss, /\.dark[\s\S]*--bg:\s*#111116/, 'Dark canvas background is #111116');
    assert.match(tokensCss, /\.dark[\s\S]*--surface:\s*#191920/, 'Dark primary surface is #191920');
    assert.match(tokensCss, /\.dark[\s\S]*--raised:\s*#20202A/, 'Dark raised surface is #20202A');
    assert.match(tokensCss, /\.dark[\s\S]*--ink:\s*#ECECF2/, 'Dark primary ink is #ECECF2');
    assert.match(tokensCss, /\.dark[\s\S]*--brand:\s*#9A8DF2/, 'Dark brand accent is #9A8DF2');
    assert.match(tokensCss, /\.dark[\s\S]*--shadow:\s*none/, 'Dark mode uses flat 1px borders with --shadow: none');
  });

  await t.test('2. Authoritative Pre-Hydration Script (No Duplicate Theme Scripts) & ThemeContext/Sonner Sync', () => {
    const preHydrationMatches = html.match(/mtslab-theme-preference/g) || [];
    assert.equal(preHydrationMatches.length, 1, 'index.html runs a single pre-hydration theme bootstrap script');
    assert.ok(html.includes('mts-theme-color'), 'index.html maintains dynamic theme-color meta element');
    assert.match(
      themeContext,
      /const\s+resolvedMode\s*=\s*isNightMode\s*\?\s*'night'\s*:\s*isDarkMode\s*\?\s*'dark'\s*:\s*'light'[\s\S]*?setAttribute\('data-theme',\s*resolvedMode\)/,
      'ThemeContext syncs data-theme cleanly for light, dark, and night'
    );
    assert.match(themeContext, /style\.colorScheme\s*=\s*isDarkMode\s*\?\s*'dark'\s*:\s*'light'/, 'ThemeContext syncs browser colorScheme');
    assert.match(themeContext, /metaThemeColor/, 'ThemeContext syncs browser theme-color meta');
    assert.match(sonnerUi, /useAppTheme/, 'Sonner toaster reads active ThemeContext state');
    assert.match(sonnerUi, /--normal-bg":\s*"var\(--surface\)"/, 'Sonner toaster uses flat surface token');
  });

  await t.test('3. Shared Role Support & Clean Semantic Banners (Zero Hardcoded Identity or Static Time)', () => {
    const roles = [
      'SUPER_ADMIN',
      'ADMIN',
      'MANAGER',
      'HEAD_TECHNICIAN',
      'LEAD_TECHNICIAN',
      'TECHNICIAN',
      'TECHNICAL_ASSISTANT',
      'RECEPTIONIST',
      'ACCOUNTANT',
      'INVENTORY_MANAGER',
      'USER',
      'CUSTOMER',
    ];
    for (const r of roles) {
      assert.ok(roleTierBadge.includes(`case '${r}'`), `RoleTierBadge handles ${r}`);
      assert.ok(layout.includes(`case '${r}'`), `DashboardLayout role metadata handles ${r}`);
    }

    assert.match(overviewHeader, /getRoleTierDetails\(role\)/, 'OverviewHeader reuses centralized RoleTierBadge metadata');
    assert.match(overviewHeader, /bg-\[var\(--surface\)\]/, 'OverviewHeader uses semantic surface token');
    assert.match(overviewHeader, /rounded-2xl/, 'OverviewHeader matches shell banner radius');

    assert.doesNotMatch(technicianHeader, /Abishek thakur/i, 'TechnicianHeader removes hardcoded staff name');
    assert.doesNotMatch(technicianHeader, /12:00:00 PM/, 'TechnicianHeader removes fake static fallback clock string');
    assert.match(technicianHeader, /Asia\/Kathmandu/, 'TechnicianHeader formats live Asia/Kathmandu NPT clock');
    assert.match(technicianHeader, /bg-\[var\(--surface\)\]/, 'TechnicianHeader uses semantic surface token');

    assert.match(overviewSkeleton, /bg-\[var\(--surface\)\]/, 'OverviewLoadingSkeleton uses semantic surface token');
  });
});
