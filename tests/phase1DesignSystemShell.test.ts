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

  await t.test('1. Centralized Semantic Design Tokens & Exact Dark/Light Palettes', () => {
    const requiredTokens = [
      '--app-background',
      '--sidebar-background',
      '--workspace-background',
      '--surface-primary',
      '--surface-secondary',
      '--surface-elevated',
      '--surface-hover',
      '--border-default',
      '--border-subtle',
      '--text-primary',
      '--text-secondary',
      '--text-muted',
      '--text-disabled',
      '--accent-primary',
      '--accent-secondary',
      '--accent-light',
      '--accent-hover',
      '--accent-subtle',
      '--accent-border',
      '--focus-ring',
      '--status-success',
      '--status-warning',
      '--status-danger',
      '--status-info',
      '--nav-active-bg',
      '--nav-active-border',
      '--nav-active-text',
      '--nav-active-icon',
      '--nav-hover-bg',
      '--modal-surface',
      '--overlay-scrim',
    ];
    for (const token of requiredTokens) {
      assert.ok(css.includes(`${token}:`), `index.css defines semantic token ${token}`);
    }

    // Dark Mode Palette
    assert.match(css, /\.dark\s*\{[\s\S]*--app-background:\s*#0B0D13/, 'Dark app background is #0B0D13');
    assert.match(css, /\.dark\s*\{[\s\S]*--sidebar-background:\s*#0B0D13/, 'Dark sidebar background is #0B0D13');
    assert.match(css, /\.dark\s*\{[\s\S]*--workspace-background:\s*#10131C/, 'Dark workspace background is #10131C');
    assert.match(css, /\.dark\s*\{[\s\S]*--surface-primary:\s*#161A26/, 'Dark primary surface is #161A26');
    assert.match(css, /\.dark\s*\{[\s\S]*--surface-secondary:\s*#1C2130/, 'Dark secondary surface is #1C2130');
    assert.match(css, /\.dark\s*\{[\s\S]*--text-primary:\s*#F3F5F8/, 'Dark primary text is #F3F5F8');

    // Light Mode Palette
    assert.match(css, /--app-background:\s*#FFFFFF/, 'Light app background is #FFFFFF');
    assert.match(css, /--workspace-background:\s*#F4F6FA/, 'Light workspace background is #F4F6FA');
    assert.match(css, /--surface-secondary:\s*#F8FAFC/, 'Light secondary surface is #F8FAFC');
    assert.match(css, /--text-primary:\s*#0F172A/, 'Light primary text is #0F172A');

    // Brand Accent Tokens
    assert.match(css, /--accent-primary:\s*#8B5CF6/, 'Primary brand accent is #8B5CF6');
    assert.match(css, /--accent-secondary:\s*#6366F1/, 'Secondary indigo accent is #6366F1');
    assert.match(css, /--accent-light:\s*#A78BFA/, 'Light lavender accent is #A78BFA');
  });

  await t.test('2. Authoritative Pre-Hydration Script (No Duplicate Theme Scripts) & ThemeContext Sync', () => {
    const preHydrationMatches = html.match(/mtslab-theme-preference/g) || [];
    assert.equal(preHydrationMatches.length, 1, 'index.html runs a single pre-hydration theme bootstrap script');
    assert.ok(html.includes('mts-theme-color'), 'index.html maintains dynamic theme-color meta element');
    assert.match(themeContext, /setAttribute\('data-theme',\s*isDark\s*\?\s*'dark'\s*:\s*'light'\)/, 'ThemeContext syncs data-theme cleanly');
    assert.match(themeContext, /style\.colorScheme\s*=\s*isDark\s*\?\s*'dark'\s*:\s*'light'/, 'ThemeContext syncs browser colorScheme');
    assert.match(themeContext, /metaThemeColor/, 'ThemeContext syncs browser theme-color meta');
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
    assert.match(overviewHeader, /bg-\[var\(--surface-primary\)\]/, 'OverviewHeader uses semantic surface token');
    assert.match(overviewHeader, /rounded-2xl/, 'OverviewHeader matches shell banner radius');

    assert.doesNotMatch(technicianHeader, /Abishek thakur/i, 'TechnicianHeader removes hardcoded staff name');
    assert.doesNotMatch(technicianHeader, /12:00:00 PM/, 'TechnicianHeader removes fake static fallback clock string');
    assert.match(technicianHeader, /Asia\/Kathmandu/, 'TechnicianHeader formats live Asia/Kathmandu NPT clock');
    assert.match(technicianHeader, /bg-\[var\(--surface-primary\)\]/, 'TechnicianHeader uses semantic surface token');

    assert.match(overviewSkeleton, /bg-\[var\(--surface-primary\)\]/, 'OverviewLoadingSkeleton uses semantic surface token');
  });
});
