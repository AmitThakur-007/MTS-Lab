import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf-8');

test('Three-Mode Theme System (Light, Dark & Night Mode)', async (t) => {
  const tokensCss = read('src/styles/tokens.css');
  const indexCss = read('src/index.css');
  const indexHtml = read('index.html');
  const themeContext = read('src/context/ThemeContext.tsx');
  const themeToggle = read('src/components/common/ThemeToggle.tsx');
  const sonner = read('src/components/ui/sonner.tsx');
  const resetPassword = read('src/pages/ResetPassword.tsx');
  const commandPalette = read('src/components/common/CommandPalette.tsx');
  const dashboardLayout = read('src/components/DashboardLayout.tsx');
  const mobileBottomNav = read('src/components/common/MobileBottomNav.tsx');
  const horizontalStrip = read('src/components/common/HorizontalScrollStrip.tsx');
  const settings = read('src/pages/dashboard/Settings.tsx');
  const themeController = read('src/pages/dashboard/ThemeController.tsx');
  const inputUi = read('src/components/ui/input.tsx');
  const textareaUi = read('src/components/ui/textarea.tsx');
  const selectUi = read('src/components/ui/select.tsx');
  const login = read('src/pages/Login.tsx');

  await t.test('1. Centralized OLED-neutral Night Mode 22-token block in tokens.css', () => {
    const nightStart = tokensCss.indexOf('[data-theme="night"]');
    assert.ok(nightStart !== -1, 'tokens.css defines [data-theme="night"] selector');
    const nightBlock = tokensCss.slice(nightStart);

    const requiredNightTokens: Record<string, string> = {
      '--bg': '#070709',
      '--surface': '#0E0E12',
      '--raised': '#15151B',
      '--line': '#23232C',
      '--line-strong': '#353542',
      '--ink': '#E6E6EE',
      '--ink-2': '#9B9BAE',
      '--ink-3': '#78788A',
      '--brand': '#A89DF5',
      '--brand-fill': '#6455C8',
      '--brand-fill-hover': '#7567D8',
      '--on-brand': '#FFFFFF',
      '--brand-soft': '#1C1A33',
      '--ok': '#58C197',
      '--ok-soft': '#0F261F',
      '--warn': '#DFA34A',
      '--warn-soft': '#261D0B',
      '--bad': '#EA7B72',
      '--bad-soft': '#2C1513',
      '--info': '#6EA5DA',
      '--info-soft': '#12202E',
      '--shadow': 'none',
    };

    for (const [token, expected] of Object.entries(requiredNightTokens)) {
      const re = new RegExp(`${token}:\\s*${expected.replace('#', '\\#')}`);
      assert.match(nightBlock, re, `Night token ${token} must equal ${expected}`);
    }

    assert.match(
      tokensCss,
      /html\[data-theme="night"\]\[data-sidebar-surface="black"\]/,
      'tokens.css supports optional pure-black sidebar in Night Mode'
    );
  });

  await t.test('2. index.css removes legacy neon Night palette, covers [data-theme="night"], dual festivals & autofill', () => {
    assert.doesNotMatch(indexCss, /--primary:\s*#38BDF8/, 'Legacy neon #38BDF8 Night primary removed');
    assert.doesNotMatch(indexCss, /--app-background:\s*#05070C/, 'Legacy blue-black #05070C Night canvas removed');
    assert.match(indexCss, /\[data-theme="night"\],\s*\.theme-night/, 'index.css bridges [data-theme="night"] and .theme-night');
    assert.match(indexCss, /\.theme-festival-christmas\[data-theme="night"\]/, 'Christmas dual-appearance Night override defined');
    assert.match(indexCss, /\.theme-festival-international-new-year\[data-theme="night"\]/, 'International New Year dual-appearance Night override defined');
    assert.match(indexCss, /input:-webkit-autofill/, 'Standardized autofill rules exist for inputs');
    assert.match(indexCss, /textarea:-webkit-autofill/, 'Standardized autofill rules exist for textareas');
    assert.match(indexCss, /select:-webkit-autofill/, 'Standardized autofill rules exist for selects');
    assert.match(indexCss, /input\[readonly\]/, 'Read-only input token rules defined');
    assert.match(indexCss, /\[data-theme="night"\]\s+\.check-repair-price-button/, 'Hero primary CTA covers Night Mode');
    assert.match(indexCss, /\[data-theme="night"\]\s+\.track-repair-status-button/, 'Hero secondary CTA covers Night Mode');
    assert.match(indexCss, /\.mts-site-footer/, 'Permanent dark footer isolation preserved');
  });

  await t.test('3. Exact data-theme="light|dark|night" emission in index.html & ThemeContext', () => {
    assert.equal(
      (indexHtml.match(/mtslab-theme-preference/g) || []).length,
      1,
      'index.html keeps exactly one pre-hydration theme script'
    );
    assert.match(indexHtml, /var resolvedMode = isNight \? 'night' : \(isDark \? 'dark' : 'light'\)/, 'index.html emits night|dark|light');
    assert.match(indexHtml, /if \(themeToApply === 'night'\) metaHex = '#070709'/, 'index.html uses #070709 meta theme-color for Night');
    assert.match(themeContext, /isNightMode:\s*boolean/, 'ThemeContext exposes isNightMode');
    assert.match(themeContext, /const resolvedMode = isNightMode \? 'night' : isDarkMode \? 'dark' : 'light'/, 'ThemeContext resolves exact 3-mode data-theme');
    assert.match(themeContext, /if \(effectiveTheme === 'night'\) metaHex = '#070709'/, 'ThemeContext uses #070709 meta theme-color for Night');
    assert.match(themeContext, /\['light',\s*'dark',\s*'night',\s*'system'\]/, 'Dual-appearance festivals accept night preference');
  });

  await t.test('4. Shared inputs, Sonner, ThemeToggle, CommandPalette, Auth & Layout use semantic 3-mode tokens', () => {
    for (const [name, src] of [
      ['input.tsx', inputUi],
      ['textarea.tsx', textareaUi],
    ]) {
      assert.match(src, /read-only:bg-\[var\(--raised\)\]/, `${name} defines semantic read-only surface`);
      assert.match(src, /disabled:border-\[var\(--line\)\]/, `${name} defines semantic disabled border`);
    }
    assert.match(selectUi, /bg-\[var\(--modal-surface\)\]/, 'select.tsx scroll buttons use --modal-surface');

    assert.match(sonner, /const\s*\{\s*isDarkMode\s*\}\s*=\s*useAppTheme\(\)/, 'sonner.tsx uses authoritative isDarkMode');
    assert.match(resetPassword, /const\s*\{\s*isDarkMode(?:,\s*isNightMode)?,\s*setUserPreference\s*\}\s*=\s*useAppTheme\(\)/, 'ResetPassword.tsx uses authoritative isDarkMode');
    assert.match(commandPalette, /act-theme-night/, 'CommandPalette exposes Night Mode action');
    assert.match(commandPalette, /isDarkMode/, 'CommandPalette uses isDarkMode');
    assert.match(themeToggle, /MoonStar/, 'ThemeToggle includes Night Mode icon');
    assert.match(themeToggle, /handleSelectPreference\('night'\)/, 'ThemeToggle lets users pick Night Mode');
    assert.match(dashboardLayout, /isNightMode/, 'DashboardLayout header trigger reflects Night Mode');
    assert.match(settings, /swatch:\s*'bg-\[#070709\]'/, 'Settings Night swatch matches OLED palette');
    assert.match(themeController, /bg:\s*'#070709'/, 'ThemeController Night preview matches OLED palette');
    assert.doesNotMatch(mobileBottomNav, /#111827|#1E293B|#E2E8F0/, 'MobileBottomNav uses semantic tokens instead of hardcoded hex');
    assert.doesNotMatch(horizontalStrip, /#111827|#1E293B|#E2E8F0/, 'HorizontalScrollStrip uses semantic tokens instead of hardcoded hex');
    assert.doesNotMatch(login, /dark:bg-\[#0B0F19\]/, 'Login root uses semantic tokens instead of hardcoded #0B0F19');

    for (const [name, src] of [
      ['DashboardLayout.tsx', dashboardLayout],
      ['ThemeController.tsx', themeController],
      ['Settings.tsx', settings],
      ['ThemeToggle.tsx', themeToggle],
    ]) {
      assert.doesNotMatch(src, /\b(Sparkles|Sparkle|Wand2|Wand|Stars|Bot)\b/, `${name} avoids AI/sparkle iconography`);
    }
  });
});
