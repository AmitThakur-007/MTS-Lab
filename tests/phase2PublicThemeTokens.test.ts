import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf8');

function extractBlockByStartSelector(css: string, selectorPrefix: string): string {
  const escaped = selectorPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`^${escaped}[^{]*\\{`, 'm');
  const match = re.exec(css);
  assert.ok(match, `Missing CSS block starting with "${selectorPrefix}"`);
  const braceStart = match.index + match[0].length - 1;
  let depth = 0;
  for (let i = braceStart; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}') {
      depth--;
      if (depth === 0) {
        return css.slice(braceStart + 1, i);
      }
    }
  }
  throw new Error(`Unclosed CSS block starting with "${selectorPrefix}"`);
}

function parseVars(block: string): Record<string, string> {
  const vars: Record<string, string> = {};
  const re = /(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(block)) !== null) {
    vars[m[1]] = m[2].trim();
  }
  return vars;
}

function resolveColor(vars: Record<string, string>, key: string, depth = 0): string {
  assert.ok(depth < 8, `Circular CSS variable reference for ${key}`);
  const raw = vars[key];
  assert.ok(raw, `Token ${key} is missing`);
  const varMatch = /^var\(\s*(--[a-zA-Z0-9-]+)(?:\s*,\s*([^)]+))?\s*\)$/.exec(raw);
  if (varMatch) {
    if (vars[varMatch[1]]) {
      return resolveColor(vars, varMatch[1], depth + 1);
    }
    if (varMatch[2]) {
      return varMatch[2].trim();
    }
  }
  return raw;
}

function hexToRgb(hex: string): [number, number, number] | null {
  const cleaned = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    return [
      parseInt(cleaned[0] + cleaned[0], 16),
      parseInt(cleaned[1] + cleaned[1], 16),
      parseInt(cleaned[2] + cleaned[2], 16),
    ];
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return [
      parseInt(cleaned.slice(0, 2), 16),
      parseInt(cleaned.slice(2, 4), 16),
      parseInt(cleaned.slice(4, 6), 16),
    ];
  }
  return null;
}

function relativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  assert.ok(rgb, `Expected hex color for contrast check, got "${hex}"`);
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const lighter = Math.max(la, lb);
  const darker = Math.min(la, lb);
  return (lighter + 0.05) / (darker + 0.05);
}

const THEME_BLOCKS: Array<{ label: string; selector: string; isFestival: boolean }> = [
  { label: 'normal:light', selector: ':root,', isFestival: false },
  { label: 'normal:dark', selector: '.dark,', isFestival: false },
  { label: 'normal:night', selector: '[data-theme="night"],', isFestival: false },
  { label: 'dashain:light', selector: '.theme-festival-dashain {', isFestival: true },
  { label: 'dashain:dark', selector: '.theme-festival-dashain.dark,', isFestival: true },
  { label: 'dashain:night', selector: '.theme-festival-dashain[data-theme="night"],', isFestival: true },
  { label: 'tihar:dark', selector: '.theme-festival-tihar,', isFestival: true },
  { label: 'tihar:light', selector: '.theme-festival-tihar.theme-light,', isFestival: true },
  { label: 'tihar:night', selector: '.theme-festival-tihar[data-theme="night"],', isFestival: true },
  { label: 'holi:light', selector: '.theme-festival-holi {', isFestival: true },
  { label: 'holi:dark', selector: '.theme-festival-holi.dark,', isFestival: true },
  { label: 'holi:night', selector: '.theme-festival-holi[data-theme="night"],', isFestival: true },
  { label: 'nepali-new-year:light', selector: '.theme-festival-nepali-new-year {', isFestival: true },
  { label: 'nepali-new-year:dark', selector: '.theme-festival-nepali-new-year.dark,', isFestival: true },
  { label: 'nepali-new-year:night', selector: '.theme-festival-nepali-new-year[data-theme="night"],', isFestival: true },
  { label: 'christmas:light', selector: '.theme-festival-christmas {', isFestival: true },
  { label: 'christmas:dark', selector: '.theme-festival-christmas.dark,', isFestival: true },
  { label: 'christmas:night', selector: '.theme-festival-christmas[data-theme="night"],', isFestival: true },
  { label: 'international-new-year:light', selector: '.theme-festival-international-new-year {', isFestival: true },
  { label: 'international-new-year:dark', selector: '.theme-festival-international-new-year.dark,', isFestival: true },
  { label: 'international-new-year:night', selector: '.theme-festival-international-new-year[data-theme="night"],', isFestival: true },
  { label: 'chhath:light', selector: '.theme-festival-chhath {', isFestival: true },
  { label: 'chhath:dark', selector: '.theme-festival-chhath.dark,', isFestival: true },
  { label: 'chhath:night', selector: '.theme-festival-chhath[data-theme="night"],', isFestival: true },
];

const REQUIRED_CORE_TOKENS = [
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
  '--tooltip-bg',
  '--tooltip-fg',
  '--tooltip-border',
  '--chart-1',
  '--chart-2',
  '--chart-3',
  '--chart-4',
  '--chart-5',
  '--footer-accent',
  '--footer-accent-hover',
  '--footer-border',
  '--footer-ring',
];

const REQUIRED_PREFIXES = ['--shop-', '--status-', '--btn-secondary-'];

test('Phase 2: Public Theme Tokens, Contrast, Pre-Load Parity & Shared Component Guards', async (t) => {
  const indexCss = read('src/index.css');
  const tokensCss = read('src/styles/tokens.css');
  const indexHtml = read('index.html');
  const themeContext = read('src/context/ThemeContext.tsx');

  function getMergedVars(def: { label: string; selector: string; isFestival: boolean }): Record<string, string> {
    const indexBlock = extractBlockByStartSelector(indexCss, def.selector);
    const baseVars = def.isFestival
      ? {}
      : parseVars(extractBlockByStartSelector(tokensCss, def.selector));
    return { ...baseVars, ...parseVars(indexBlock) };
  }

  await t.test('1. All 24 theme variants define canonical, shop, status, tooltip, chart, button, and footer tokens', () => {
    for (const def of THEME_BLOCKS) {
      const vars = getMergedVars(def);

      for (const token of REQUIRED_CORE_TOKENS) {
        assert.ok(vars[token], `${def.label} must define ${token}`);
      }

      for (const prefix of REQUIRED_PREFIXES) {
        const matches = Object.keys(vars).filter((k) => k.startsWith(prefix));
        assert.ok(matches.length >= 2, `${def.label} must define ${prefix}* tokens (found ${matches.length})`);
      }

      if (def.isFestival) {
        for (const [k, v] of Object.entries(vars)) {
          if (k.startsWith('--shop-')) {
            assert.doesNotMatch(
              v,
              /#0891B2|#22D3EE/i,
              `${def.label} token ${k} must not leak default cyan (${v})`
            );
          }
        }
      }
    }
  });

  await t.test('2. WCAG AA contrast (>= 4.5:1) passes for ink, brand CTA, and footer accents across all 24 variants', () => {
    const failures: string[] = [];

    for (const def of THEME_BLOCKS) {
      const vars = getMergedVars(def);

      const bg = resolveColor(vars, '--bg');
      const surface = resolveColor(vars, '--surface');
      const raised = resolveColor(vars, '--raised');
      const ink = resolveColor(vars, '--ink');
      const ink2 = resolveColor(vars, '--ink-2');
      const brandFill = resolveColor(vars, '--brand-fill');
      const onBrand = resolveColor(vars, '--on-brand');
      const footerAccent = resolveColor(vars, '--footer-accent');

      const checks: Array<[string, string, string]> = [
        ['--ink on --bg', ink, bg],
        ['--ink on --surface', ink, surface],
        ['--ink on --raised', ink, raised],
        ['--ink-2 on --bg', ink2, bg],
        ['--ink-2 on --surface', ink2, surface],
        ['--ink-2 on --raised', ink2, raised],
        ['--on-brand on --brand-fill', onBrand, brandFill],
        ['--footer-accent on #090D16', footerAccent, '#090D16'],
        ['--footer-accent on #111827', footerAccent, '#111827'],
        ['#090D16 on --footer-accent', '#090D16', footerAccent],
      ];

      for (const [pair, fg, bgCol] of checks) {
        if (!hexToRgb(fg) || !hexToRgb(bgCol)) continue;
        const ratio = contrastRatio(fg, bgCol);
        if (ratio < 4.5) {
          failures.push(`${def.label}: ${pair} (${fg} on ${bgCol}) = ${ratio.toFixed(2)}:1 (< 4.5:1)`);
        }
      }
    }

    assert.equal(failures.length, 0, `WCAG AA contrast failures:\n${failures.join('\n')}`);
  });

  await t.test('3. index.html pre-load script and ThemeContext match for all 7 festivals, defaults, and theme-color map', () => {
    const all7 = ['dashain', 'tihar', 'holi', 'nepali-new-year', 'christmas', 'international-new-year', 'chhath'];
    for (const id of all7) {
      assert.ok(indexHtml.includes(`'${id}'`), `index.html includes '${id}'`);
      assert.ok(themeContext.includes(`'${id}'`), `ThemeContext includes '${id}'`);
    }

    // Dual-appearance default polarity agreement (tihar & international-new-year dark; others including chhath light)
    assert.match(indexHtml, /themeToApply === 'tihar' \|\| themeToApply === 'international-new-year'/);
    assert.match(themeContext, /themeId === 'tihar' \|\| themeId === 'international-new-year'/);

    // Every festival meta hex appears in both index.html and ThemeContext
    const expectedMetaHexes = [
      '#090707', '#141010', '#FCF6EE', // dashain
      '#06080D', '#0B0F17', '#FCF8F0', // tihar
      '#090609', '#140F14', '#FDF6FA', // holi
      '#060A08', '#0D1411', '#F7FAF5', // nepali-new-year
      '#070B08', '#101813', '#F7F9F7', // christmas
      '#07090F', '#10182B', '#F7F7FA', // international-new-year
      '#060B12', '#0B1626', '#FFF7F0', // chhath
      '#070709', '#111116', '#F3F3F6', // normal
    ];
    for (const hex of expectedMetaHexes) {
      assert.ok(indexHtml.toUpperCase().includes(hex), `index.html theme-color map includes ${hex}`);
      assert.ok(themeContext.toUpperCase().includes(hex), `ThemeContext theme-color map includes ${hex}`);
    }
  });

  await t.test('4. Shared widgets use ThemeContext isDarkMode instead of manual theme-name checks', () => {
    for (const rel of ['src/components/Navbar.tsx', 'src/components/common/WhatsAppChatWidget.tsx']) {
      const src = read(rel);
      assert.doesNotMatch(
        src,
        /effectiveTheme\s*===\s*'dark'\s*\|\|\s*effectiveTheme\s*===\s*'night'/,
        `${rel} must use useAppTheme().isDarkMode instead of manual effectiveTheme checks`
      );
      assert.match(src, /isDarkMode/, `${rel} consumes isDarkMode from useAppTheme()`);
    }
  });

  await t.test('5. Migrated shared components block forbidden hardcoded neutral / dark: classes', () => {
    // ErrorBoundary: fully semantic
    const errorBoundary = read('src/components/ErrorBoundary.tsx');
    assert.doesNotMatch(
      errorBoundary,
      /\bdark:|\b(?:bg|text|border)-(?:white|black|slate|gray|zinc|neutral|red|rose)-\d*/,
      'ErrorBoundary must use semantic theme tokens only'
    );

    // Footer: permanently dark base (#090D16/#111827/#1E293B/#F8FAFC/#CBD5E1/#94A3B8/#64748B/#FFFFFF) + footer vars, no hardcoded cyan
    const footer = read('src/components/Footer.tsx');
    assert.doesNotMatch(footer, /#22D3EE/i, 'Footer must use var(--footer-accent) instead of hardcoded #22D3EE');
    assert.doesNotMatch(footer, /border-\[#1E293B\]/i, 'Footer must use border-[var(--footer-border)] instead of hardcoded border-[#1E293B]');
    assert.ok(footer.includes('var(--footer-accent)'), 'Footer uses var(--footer-accent)');
    assert.ok(footer.includes('var(--footer-border)'), 'Footer uses var(--footer-border)');
    assert.ok(footer.includes('var(--footer-ring)'), 'Footer uses var(--footer-ring)');

    // dropdown-menu.tsx: no dark: destructive override
    const dropdown = read('src/components/ui/dropdown-menu.tsx');
    assert.doesNotMatch(dropdown, /dark:data-\[variant=destructive\]/, 'dropdown-menu.tsx must use semantic --bad/--bad-soft');

    // Navbar.tsx: zero dark: utility overrides (uses semantic tokens; hero overlay keeps explicit white text)
    const navbar = read('src/components/Navbar.tsx');
    assert.doesNotMatch(navbar, /\bdark:/, 'Navbar.tsx must not contain dark: utility overrides');
    assert.ok(navbar.includes('var(--surface)'), 'Navbar.tsx uses semantic --surface token');
    assert.ok(navbar.includes('var(--ink)'), 'Navbar.tsx uses semantic --ink token');
    assert.ok(navbar.includes('var(--brand)'), 'Navbar.tsx uses semantic --brand token');

    // WhatsAppChatWidget.tsx: zero dark: utility overrides; preserves dark header & WhatsApp green
    const whatsapp = read('src/components/common/WhatsAppChatWidget.tsx');
    assert.doesNotMatch(whatsapp, /\bdark:/, 'WhatsAppChatWidget.tsx must not contain dark: utility overrides');
    assert.ok(whatsapp.includes('bg-[var(--tooltip-bg)]'), 'WhatsAppChatWidget tooltip uses semantic tooltip tokens');
    assert.ok(whatsapp.includes('bg-[var(--surface)]/98'), 'WhatsAppChatWidget panel uses semantic surface token');
    assert.ok(whatsapp.includes('bg-[var(--raised)]'), 'WhatsAppChatWidget surfaces use semantic raised token');
    assert.ok(whatsapp.includes('bg-[#25D366]'), 'WhatsAppChatWidget preserves official WhatsApp green');

    // OperatingHours.tsx footer variant uses footer vars
    const hours = read('src/components/OperatingHours.tsx');
    assert.ok(hours.includes('var(--footer-accent)'), 'OperatingHours footer variant uses var(--footer-accent)');
    assert.ok(hours.includes('var(--footer-border)'), 'OperatingHours footer variant uses var(--footer-border)');

    // BrandLogo.tsx auto mode uses semantic tokens and dark mode uses footer accent
    const logo = read('src/components/BrandLogo.tsx');
    assert.ok(logo.includes('var(--ink)'), 'BrandLogo auto mode uses var(--ink)');
    assert.ok(logo.includes('var(--brand)'), 'BrandLogo auto mode uses var(--brand)');
    assert.ok(logo.includes('var(--footer-accent,#22D3EE)'), 'BrandLogo dark mode uses var(--footer-accent)');
  });

  await t.test('6. Theme toggles offer Light, Dark, and Night modes', () => {
    for (const rel of [
      'src/pages/ForgotPassword.tsx',
      'src/pages/ResetPassword.tsx',
      'src/components/common/CommandPalette.tsx',
    ]) {
      const src = read(rel);
      assert.ok(src.includes('isNightMode'), `${rel} reads isNightMode from useAppTheme()`);
      assert.ok(src.includes('MoonStar'), `${rel} uses MoonStar icon for Night mode`);
      assert.ok(src.includes("'night'"), `${rel} switches to 'night' mode`);
    }
  });

  await t.test('7. Phase 3 Chhath Puja festival is registered everywhere, defaults to light, and respects reduced motion', async () => {
    const sysTheme = read('api/_server/services/systemThemeService.ts');
    const superAdmin = read('api/_server/routes/superAdmin.ts');
    const ctrl = read('src/pages/dashboard/ThemeController.tsx');
    const meta = read('src/components/theme/festivalMeta.ts');
    const deco = read('src/components/theme/FestivalDecorations.tsx');
    const apiBundle = read('api/index.js');

    assert.match(sysTheme, /'chhath'/);
    assert.match(sysTheme, /chhath:\s*'छठ पर्वको शुभकामना/);
    assert.match(superAdmin, /'chhath'/);
    assert.match(superAdmin, /chhath:\s*'Chhath Puja'/);
    assert.match(ctrl, /id:\s*'chhath'/);
    assert.match(ctrl, /<option value="chhath">Chhath Puja<\/option>/);
    assert.match(meta, /chhath:\s*\{[\s\S]*label:\s*'Chhath Puja'/);
    assert.match(deco, /data-testid="festival-banner-chhath"/);
    assert.match(deco, /pointer-events-none[\s\S]*mts-chhath-ripple/);
    assert.match(indexCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*\.mts-chhath-ripple/);
    assert.match(apiBundle, /"chhath"/, 'Rebuilt api/index.js must include chhath');

    // Polarity checks: light default, supports dark/night/system
    const { resolveThemeIsDark, DUAL_APPEARANCE_FESTIVAL_THEMES, FESTIVAL_THEME_IDS } = await import(
      '../src/context/ThemeContext'
    );
    assert.ok(FESTIVAL_THEME_IDS.includes('chhath'));
    assert.ok(DUAL_APPEARANCE_FESTIVAL_THEMES.includes('chhath'));
    assert.equal(resolveThemeIsDark('chhath', 'global', false), false);
    assert.equal(resolveThemeIsDark('chhath', 'global', true), false);
    assert.equal(resolveThemeIsDark('chhath', 'light', true), false);
    assert.equal(resolveThemeIsDark('chhath', 'dark', false), true);
    assert.equal(resolveThemeIsDark('chhath', 'night', false), true);
    assert.equal(resolveThemeIsDark('chhath', 'system', false), false);
    assert.equal(resolveThemeIsDark('chhath', 'system', true), true);

    // SSR check of Chhath decoration artwork + banner + card-preview
    const React = (await import('react')).default;
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { ThemeProvider } = await import('../src/context/ThemeContext');
    const { FestivalDecorations } = await import('../src/components/theme/FestivalDecorations');
    const bannerHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(FestivalDecorations, { forcedTheme: 'chhath', forcedDarkMode: false })
      )
    );
    assert.match(bannerHtml, /data-testid="festival-banner-chhath"/);
    assert.match(bannerHtml, /pointer-events-none/);
    assert.match(bannerHtml, /Happy Chhath Puja/);

    const previewHtml = renderToStaticMarkup(
      React.createElement(
        ThemeProvider,
        null,
        React.createElement(FestivalDecorations, { forcedTheme: 'chhath', forcedDarkMode: true, variant: 'card-preview' })
      )
    );
    assert.match(previewHtml, /Chhath Puja/);
  });

  await t.test('8. Phase 4 Batch A migrated pages, child components, and skeletons block hardcoded dark:/neutral/cyan regressions', () => {
    const neutralHexRe = /#(?:E2E8F0|1E293B|111827|F8FAFC|F1F5F9|475569|64748B|94A3B8|CBD5E1|334155|111318|fafafa|22D3EE)\b/i;

    for (const rel of [
      'src/pages/ServiceDetail.tsx',
      'src/components/services/RecommendedServicesSection.tsx',
      'src/components/shop/HomepageProductsShowcaseSection.tsx',
    ]) {
      const src = read(rel);
      assert.doesNotMatch(src, /\bdark:/, `${rel} must not contain dark: utility overrides`);
      assert.doesNotMatch(src, neutralHexRe, `${rel} must not contain hardcoded neutral/cyan hex colors`);
      assert.ok(src.includes('var(--surface)'), `${rel} uses semantic --surface token`);
      assert.ok(src.includes('var(--ink)'), `${rel} uses semantic --ink token`);
    }

    const services = read('src/pages/Services.tsx');
    assert.doesNotMatch(services, /\bdark:/, 'src/pages/Services.tsx must not contain dark: utility overrides');
    assert.doesNotMatch(services, neutralHexRe, 'src/pages/Services.tsx must not contain hardcoded neutral/cyan hex colors');
    assert.doesNotMatch(services, /focus-visible:ring-cyan-/, 'src/pages/Services.tsx must not use cyan focus rings');
    for (const tok of ['var(--bg)', 'var(--surface)', 'var(--raised)', 'var(--ink)', 'var(--line)', 'var(--brand-fill)', 'var(--on-brand)']) {
      assert.ok(services.includes(tok), `src/pages/Services.tsx uses ${tok}`);
    }

    const hero = read('src/components/HeroSlider.tsx');
    assert.doesNotMatch(hero, /\bdark:/, 'src/components/HeroSlider.tsx must not contain dark: utility overrides');
    assert.doesNotMatch(hero, /\bcyan-/, 'src/components/HeroSlider.tsx must not use hardcoded cyan utility classes');

    const home = read('src/pages/Home.tsx');
    const homeWithoutCategoryPalette = home.replace(
      /const POPULAR_REPAIR_CATEGORIES = \[[\s\S]*?\];/,
      ''
    );
    assert.doesNotMatch(homeWithoutCategoryPalette, /\bdark:/, 'src/pages/Home.tsx must not contain dark: overrides outside POPULAR_REPAIR_CATEGORIES accents');
    for (const tok of ['var(--bg)', 'var(--surface)', 'var(--ink)', 'var(--brand-fill)', 'var(--footer-accent)', 'var(--footer-border)']) {
      assert.ok(home.includes(tok), `src/pages/Home.tsx uses ${tok}`);
    }

    const shopSkeletons = read('src/components/shop/ShopSkeletons.tsx');
    for (const fnName of [
      'HomepageRecommendedServicesSkeleton',
      'HomepageProductsShowcaseSkeleton',
      'HomepageGridSectionSkeleton',
      'HomepageStaticSlotsSkeleton',
    ]) {
      const m = shopSkeletons.match(new RegExp(`export function ${fnName}[\\s\\S]*?\\n\\}`));
      assert.ok(m, `${fnName} must exist in ShopSkeletons.tsx`);
      assert.doesNotMatch(m[0], /\bdark:/, `${fnName} must not contain dark: utility overrides`);
      assert.doesNotMatch(m[0], neutralHexRe, `${fnName} must not contain hardcoded neutral hex colors`);
    }

    assert.match(indexCss, /\.mts-shop-hero-isolated/, 'src/index.css must keep .mts-shop-hero-isolated protection');
    const heroBtnCss = indexCss.slice(indexCss.indexOf('.check-repair-price-button') - 200, indexCss.indexOf('.mts-shop-hero-isolated'));
    assert.doesNotMatch(heroBtnCss, /#22D3EE/i, 'Hero button theme rules must use semantic tokens instead of hardcoded #22D3EE');
  });

  await t.test('9. Phase 4 Batch B migrated Shop & Product Detail files block hardcoded dark:/neutral/cyan regressions and preserve hero isolation', () => {
    const neutralHexRe = /#(?:E2E8F0|1E293B|111827|F8FAFC|F1F5F9|475569|64748B|94A3B8|CBD5E1|334155|111318|fafafa|22D3EE)\b/i;

    for (const rel of [
      'src/pages/Shop.tsx',
      'src/pages/ShopProductDetailPage.tsx',
      'src/components/shop/ShopDesktopDiscoveryBar.tsx',
      'src/components/shop/ShopSearchAutocompleteDropdown.tsx',
      'src/components/shop/ShopProductPreviewDialog.tsx',
      'src/components/shop/ShopWhatsAppButton.tsx',
    ]) {
      const src = read(rel);
      assert.doesNotMatch(src, /\bdark:/, `${rel} must not contain dark: utility overrides`);
      assert.doesNotMatch(src, neutralHexRe, `${rel} must not contain hardcoded neutral/cyan hex colors`);
      assert.doesNotMatch(src, /\b(?:bg|text|border)-zinc-\d+/, `${rel} must not contain zinc-* classes`);
      assert.doesNotMatch(src, /\b(?:bg|text|border|ring)-(?:cyan|sky)-\d+/, `${rel} must not contain cyan/sky classes`);
    }

    for (const rel of ['src/pages/Shop.tsx', 'src/pages/ShopProductDetailPage.tsx']) {
      const src = read(rel);
      for (const tok of [
        'var(--bg)',
        'var(--surface)',
        'var(--raised)',
        'var(--line)',
        'var(--line-strong)',
        'var(--ink)',
        'var(--ink-2)',
        'var(--ink-3)',
        'var(--brand)',
        'var(--brand-fill)',
        'var(--on-brand)',
        'var(--ok-soft)',
        'var(--warn-soft)',
        'var(--bad-soft)',
        'var(--info-soft)',
      ]) {
        assert.ok(src.includes(tok), `${rel} uses ${tok}`);
      }
    }

    for (const rel of [
      'src/components/shop/ShopDesktopDiscoveryBar.tsx',
      'src/components/shop/ShopSearchAutocompleteDropdown.tsx',
      'src/components/shop/ShopProductPreviewDialog.tsx',
    ]) {
      const src = read(rel);
      for (const tok of ['var(--surface)', 'var(--raised)', 'var(--line)', 'var(--line-strong)', 'var(--ink)', 'var(--ink-2)', 'var(--ink-3)']) {
        assert.ok(src.includes(tok), `${rel} uses ${tok}`);
      }
      if (rel === 'src/components/shop/ShopSearchAutocompleteDropdown.tsx') {
        assert.ok(src.includes('var(--warn-soft)'), `${rel} uses var(--warn-soft)`);
      } else {
        assert.ok(src.includes('var(--brand)'), `${rel} uses var(--brand)`);
      }
    }

    const shopWa = read('src/components/shop/ShopWhatsAppButton.tsx');
    assert.ok(shopWa.includes('#15803d'), 'ShopWhatsAppButton preserves WhatsApp green brand color');
    assert.ok(shopWa.includes('var(--brand)'), 'ShopWhatsAppButton uses semantic --brand focus ring');
    assert.ok(shopWa.includes('var(--bg)'), 'ShopWhatsAppButton uses semantic --bg ring offset');

    const pdp = read('src/pages/ShopProductDetailPage.tsx');
    assert.ok(pdp.includes('#15803d'), 'ShopProductDetailPage preserves WhatsApp green brand color');

    const shopHero = read('src/components/shop/ShopHeroFourBanner.tsx');
    assert.doesNotMatch(shopHero, /\bdark:/, 'ShopHeroFourBanner.tsx must not contain dark: utility overrides');
    assert.doesNotMatch(shopHero, /\b(?:bg|text|border)-zinc-\d+/, 'ShopHeroFourBanner.tsx must not contain zinc-* classes');
    assert.doesNotMatch(shopHero, /\b(?:bg|text|border|ring)-(?:cyan|sky)-\d+/, 'ShopHeroFourBanner.tsx must not contain cyan/sky classes');
    assert.ok(shopHero.includes('mts-shop-hero-isolated'), 'ShopHeroFourBanner preserves .mts-shop-hero-isolated');
    assert.ok(shopHero.includes('mts-shop-hero-primary-cta keep-white'), 'ShopHeroFourBanner preserves keep-white CTA protection');
    for (const tok of ['var(--surface)', 'var(--raised)', 'var(--line)', 'var(--line-strong)', 'var(--ink)', 'var(--ink-2)', 'var(--brand)', 'var(--brand-fill)', 'var(--on-brand)']) {
      assert.ok(shopHero.includes(tok), `ShopHeroFourBanner uses ${tok}`);
    }

    const shopSkeletons = read('src/components/shop/ShopSkeletons.tsx');
    for (const fnName of [
      'ShopSearchBarSkeleton',
      'ShopHeroCarouselSkeleton',
      'ShopFilterSortBarSkeleton',
      'ShopPublicStorefrontSkeleton',
      'ShopProductProfileSkeleton',
      'ShopProductDetailPreviewSkeleton',
      'ShopCategoryListingSkeleton',
      'ShopSearchResultsSkeleton',
      'ShopProductGridSkeleton',
      'ShopProductGallerySkeleton',
    ]) {
      const m = shopSkeletons.match(new RegExp(`export function ${fnName}[\\s\\S]*?\\n\\}`));
      assert.ok(m, `${fnName} must exist in ShopSkeletons.tsx`);
      assert.doesNotMatch(m[0], /\bdark:/, `${fnName} must not contain dark: utility overrides`);
      assert.doesNotMatch(m[0], neutralHexRe, `${fnName} must not contain hardcoded neutral/cyan hex colors`);
      assert.doesNotMatch(m[0], /\b(?:bg|text|border)-zinc-\d+/, `${fnName} must not contain zinc-* classes`);
      assert.doesNotMatch(m[0], /\b(?:bg|text|border|ring)-(?:cyan|sky)-\d+/, `${fnName} must not contain cyan/sky classes`);
    }
  });

  await t.test('10. Phase 4 Batch C migrated Track Repair, About, Contact & OperatingHours badge block dark:/neutral regressions and keep distinct repair status styles', () => {
    const neutralHexRe = /#(?:E2E8F0|1E293B|111827|F8FAFC|F1F5F9|475569|64748B|94A3B8|CBD5E1|334155|111318|fafafa|22D3EE)\b/i;

    for (const rel of [
      'src/pages/Tracking.tsx',
      'src/pages/About.tsx',
      'src/pages/Contact.tsx',
    ]) {
      const src = read(rel);
      assert.doesNotMatch(src, /\bdark:/, `${rel} must not contain dark: utility overrides`);
      assert.doesNotMatch(src, neutralHexRe, `${rel} must not contain hardcoded neutral/cyan hex colors`);
      assert.doesNotMatch(src, /\b(?:bg|text|border)-slate-\d+/, `${rel} must not contain slate-* classes`);
      assert.doesNotMatch(src, /\b(?:bg|text|border)-zinc-\d+/, `${rel} must not contain zinc-* classes`);
      assert.doesNotMatch(src, /\b(?:bg|text|border)-indigo-\d+/, `${rel} must not contain indigo-* classes`);
      assert.doesNotMatch(src, /\b(?:bg|text|border|ring)-(?:cyan|sky)-\d+/, `${rel} must not contain cyan/sky classes`);
      for (const tok of [
        'var(--bg)',
        'var(--surface)',
        'var(--raised)',
        'var(--line)',
        'var(--line-strong)',
        'var(--ink)',
        'var(--ink-2)',
        'var(--brand)',
        'var(--brand-fill)',
        'var(--on-brand)',
      ]) {
        assert.ok(src.includes(tok), `${rel} uses ${tok}`);
      }
    }

    const opHours = read('src/components/OperatingHours.tsx');
    const badgeBlockMatch = opHours.match(/if \(variant === 'badge'\) \{[\s\S]*?return \([\s\S]*?\);\s*\}/);
    assert.ok(badgeBlockMatch, 'OperatingHours.tsx must define badge variant');
    assert.doesNotMatch(badgeBlockMatch[0], /\bdark:/, 'OperatingHours badge variant must not contain dark: overrides');
    assert.doesNotMatch(badgeBlockMatch[0], /\b(?:bg|text|border)-slate-\d+/, 'OperatingHours badge variant must not contain slate-* classes');
    assert.doesNotMatch(badgeBlockMatch[0], neutralHexRe, 'OperatingHours badge variant must not contain hardcoded neutral hex colors');
    for (const tok of ['var(--surface)', 'var(--line-strong)', 'var(--ink)', 'var(--ink-2)', 'var(--ok)', 'var(--warn)']) {
      assert.ok(badgeBlockMatch[0].includes(tok), `OperatingHours badge variant uses ${tok}`);
    }

    const contactSrc = read('src/pages/Contact.tsx');
    assert.ok(contactSrc.includes('#15803d'), 'Contact.tsx preserves WhatsApp green brand color');
    assert.ok(contactSrc.includes('openstreetmap.org/export/embed.html'), 'Contact.tsx preserves embedded OpenStreetMap iframe');

    const aboutSrc = read('src/pages/About.tsx');
    assert.ok(aboutSrc.includes('bg-white'), 'About.tsx preserves white framing around official MTS Lab logo');
    for (const asset of ['mts-lab-logo.png', 'sabita-thakur.jpg', 'manish-sharma.jpg', 'amit-sharma.jpg']) {
      assert.ok(aboutSrc.includes(asset), `About.tsx preserves photo/logo asset ${asset}`);
    }

    const trackingSrc = read('src/pages/Tracking.tsx');
    const indexCss = read('src/index.css');
    const statusClasses = [
      'mts-repair-status-pending',
      'mts-repair-status-received',
      'mts-repair-status-diagnosing',
      'mts-repair-status-in-process',
      'mts-repair-status-parts',
      'mts-repair-status-testing',
      'mts-repair-status-repaired',
      'mts-repair-status-ready',
      'mts-repair-status-courier',
      'mts-repair-status-delivered',
      'mts-repair-status-reproblem',
      'mts-repair-status-cannot-repair',
      'mts-repair-status-cancelled',
    ];
    for (const cls of statusClasses) {
      assert.ok(trackingSrc.includes(cls), `Tracking.tsx uses distinct repair status class ${cls}`);
      assert.ok(indexCss.includes(`.${cls}`), `src/index.css defines distinct repair status class .${cls}`);
    }
  });

  await t.test('11. Phase 4 Batch D migrated auth, status, legal, 404 pages & OperatingHours home variant use semantic theme tokens', () => {
    const neutralHexRe = /#(?:E2E8F0|1E293B|111827|F8FAFC|F1F5F9|475569|64748B|94A3B8|CBD5E1|334155|111318|fafafa|fdfdfd|f8fafc|090D16|0B0F19|1F2937|22D3EE)\b/i;

    for (const rel of [
      'src/pages/Login.tsx',
      'src/pages/ForgotPassword.tsx',
      'src/pages/ResetPassword.tsx',
      'src/pages/PendingApproval.tsx',
      'src/pages/RejectedAccess.tsx',
      'src/pages/Privacy.tsx',
      'src/pages/Terms.tsx',
      'src/pages/NotFound.tsx',
    ]) {
      const src = read(rel);
      assert.doesNotMatch(src, /\bdark:/, `${rel} must not contain dark: utility overrides`);
      assert.doesNotMatch(src, neutralHexRe, `${rel} must not contain hardcoded neutral/cyan hex colors`);
      assert.doesNotMatch(src, /\b(?:bg|text|border)-slate-\d+/, `${rel} must not contain slate-* classes`);
      assert.doesNotMatch(src, /\b(?:bg|text|border)-zinc-\d+/, `${rel} must not contain zinc-* classes`);
      assert.doesNotMatch(src, /\b(?:bg|text|border)-indigo-\d+/, `${rel} must not contain indigo-* classes`);
      assert.doesNotMatch(src, /\b(?:bg|text|border|ring)-(?:cyan|sky)-\d+/, `${rel} must not contain cyan/sky classes`);
      for (const tok of ['var(--bg)', 'var(--surface)', 'var(--raised)', 'var(--line)', 'var(--ink)', 'var(--ink-2)', 'var(--brand)', 'var(--brand-fill)', 'var(--on-brand)']) {
        assert.ok(src.includes(tok), `${rel} uses ${tok}`);
      }
    }

    const opHours = read('src/components/OperatingHours.tsx');
    const homeBlockMatch = opHours.match(/if \(variant === 'home'\) \{[\s\S]*?return \([\s\S]*?\);\s*\}/);
    assert.ok(homeBlockMatch, 'OperatingHours.tsx must define home variant');
    assert.doesNotMatch(homeBlockMatch[0], /\bdark:/, 'OperatingHours home variant must not contain dark: overrides');
    assert.doesNotMatch(homeBlockMatch[0], /\b(?:bg|text|border)-(?:slate|amber)-\d+/, 'OperatingHours home variant must not contain slate/amber classes');
    assert.ok(homeBlockMatch[0].includes('var(--footer-accent)'), 'OperatingHours home variant uses var(--footer-accent)');
    assert.ok(homeBlockMatch[0].includes('var(--footer-ring)'), 'OperatingHours home variant uses var(--footer-ring)');
  });
});
