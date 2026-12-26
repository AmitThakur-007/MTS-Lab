import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function hexToRgb(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [
    parseInt(full.slice(0, 2), 16),
    parseInt(full.slice(2, 4), 16),
    parseInt(full.slice(4, 6), 16),
  ];
}

function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const fg = hexToRgb(fgHex);
  const bg = hexToRgb(bgHex);
  assert.ok(fg && bg, `Invalid hex pair: ${fgHex} vs ${bgHex}`);
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractVars(css: string, selectorSnippet: string): Record<string, string> {
  const idx = css.indexOf(selectorSnippet);
  assert.ok(idx !== -1, `Could not find selector block: ${selectorSnippet}`);
  const openBrace = css.indexOf('{', idx);
  assert.ok(openBrace !== -1, `Missing opening brace for: ${selectorSnippet}`);
  const closeBrace = css.indexOf('}', openBrace);
  assert.ok(closeBrace !== -1, `Missing closing brace for: ${selectorSnippet}`);
  const body = css.slice(openBrace + 1, closeBrace);
  const vars: Record<string, string> = {};
  const re = /(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{3,6})\s*;/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(body)) !== null) {
    vars[match[1]] = match[2].toUpperCase();
  }
  return vars;
}

test('Public Normal-Mode Black/Neutral Theme — scope, contrast, accent cleanup, and dashboard isolation', async (t) => {
  const tokensCss = read('src/styles/tokens.css');
  const indexCss = read('src/index.css');
  const indexHtml = read('index.html');
  const appSrc = read('src/App.tsx');

  const lightVars = extractVars(tokensCss, 'html[data-surface-scope="public"]:not(.theme-festival)');
  const darkVars = extractVars(tokensCss, 'html[data-surface-scope="public"].dark:not(.theme-festival)');
  const nightVars = extractVars(tokensCss, 'html[data-surface-scope="public"].theme-night:not(.theme-festival)');

  const lightBridge = extractVars(indexCss, 'html[data-surface-scope="public"]:not(.theme-festival)');
  const darkBridge = extractVars(indexCss, 'html[data-surface-scope="public"].dark:not(.theme-festival)');
  const nightBridge = extractVars(indexCss, 'html[data-surface-scope="public"].theme-night:not(.theme-festival)');

  await t.test('1. Exact requested Light, Dark, and Night public palettes are defined', () => {
    assert.equal(lightVars['--bg'], '#F7F7F8');
    assert.equal(lightVars['--surface'], '#FFFFFF');
    assert.equal(lightVars['--raised'], '#F1F1F3');
    assert.equal(lightVars['--ink'], '#111113');
    assert.equal(lightVars['--ink-2'], '#52525B');
    assert.equal(lightVars['--brand-fill'], '#111113');
    assert.equal(lightVars['--on-brand'], '#FFFFFF');

    assert.equal(darkVars['--bg'], '#0F0F10');
    assert.equal(darkVars['--surface'], '#18181B');
    assert.equal(darkVars['--raised'], '#222226');
    assert.equal(darkVars['--ink'], '#F4F4F5');
    assert.equal(darkVars['--ink-2'], '#B4B4BB');
    assert.equal(darkVars['--brand-fill'], '#F4F4F5');
    assert.equal(darkVars['--on-brand'], '#111113');

    assert.equal(nightVars['--bg'], '#050505');
    assert.equal(nightVars['--surface'], '#0D0D0F');
    assert.equal(nightVars['--raised'], '#151518');
    assert.equal(nightVars['--ink'], '#E8E8EA');
    assert.equal(nightVars['--ink-2'], '#A6A6AD');
    assert.equal(nightVars['--brand-fill'], '#E4E4E7');
    assert.equal(nightVars['--on-brand'], '#0A0A0A');
  });

  await t.test('2. WCAG contrast passes >= 4.5:1 for text/buttons/status and >= 3:1 for borders/focus rings', () => {
    const modePairs: Array<[string, Record<string, string>, Record<string, string>]> = [
      ['light', lightVars, lightBridge],
      ['dark', darkVars, darkBridge],
      ['night', nightVars, nightBridge],
    ];

    for (const [mode, tv, bv] of modePairs) {
      const textChecks: Array<[string, string, string]> = [
        ['--ink on --bg', tv['--ink'], tv['--bg']],
        ['--ink on --surface', tv['--ink'], tv['--surface']],
        ['--ink on --raised', tv['--ink'], tv['--raised']],
        ['--ink-2 on --bg', tv['--ink-2'], tv['--bg']],
        ['--ink-2 on --surface', tv['--ink-2'], tv['--surface']],
        ['--ink-2 on --raised', tv['--ink-2'], tv['--raised']],
        ['--ink-3 on --surface', tv['--ink-3'], tv['--surface']],
        ['--ink-3 on --raised', tv['--ink-3'], tv['--raised']],
        ['--brand on --surface', tv['--brand'], tv['--surface']],
        ['--brand on --brand-soft', tv['--brand'], tv['--brand-soft']],
        ['--on-brand on --brand-fill', tv['--on-brand'], tv['--brand-fill']],
        ['--on-brand on --brand-fill-hover', tv['--on-brand'], tv['--brand-fill-hover']],
        ['--ok on --surface', tv['--ok'], tv['--surface']],
        ['--ok on --ok-soft', tv['--ok'], tv['--ok-soft']],
        ['--warn on --surface', tv['--warn'], tv['--surface']],
        ['--warn on --warn-soft', tv['--warn'], tv['--warn-soft']],
        ['--bad on --surface', tv['--bad'], tv['--surface']],
        ['--bad on --bad-soft', tv['--bad'], tv['--bad-soft']],
        ['--info on --surface', tv['--info'], tv['--surface']],
        ['--info on --info-soft', tv['--info'], tv['--info-soft']],
        ['--disabled-text on --disabled-bg', tv['--disabled-text'], tv['--disabled-bg']],
        ['--footer-accent on #090D16', bv['--footer-accent'], '#090D16'],
        ['--footer-accent on #111827', bv['--footer-accent'], '#111827'],
        ['#090D16 on --footer-accent', '#090D16', bv['--footer-accent']],
        ['--shop-text-primary on --shop-surface', bv['--shop-text-primary'], bv['--shop-surface']],
        ['--shop-text-secondary on --shop-surface', bv['--shop-text-secondary'], bv['--shop-surface']],
        ['--shop-cta-text on --shop-cta-bg', bv['--shop-cta-text'], bv['--shop-cta-bg']],
      ];

      for (const [label, fg, bg] of textChecks) {
        const r = contrastRatio(fg, bg);
        assert.ok(r >= 4.5, `[${mode}] ${label} (${fg} on ${bg}) = ${r.toFixed(2)}:1 < 4.5:1`);
      }

      const uiChecks: Array<[string, string, string]> = [
        ['--line-strong on --bg', tv['--line-strong'], tv['--bg']],
        ['--line-strong on --surface', tv['--line-strong'], tv['--surface']],
        ['--line-strong on --raised', tv['--line-strong'], tv['--raised']],
        ['--focus-ring on --bg', tv['--focus-ring'], tv['--bg']],
        ['--focus-ring on --surface', tv['--focus-ring'], tv['--surface']],
        ['--shop-border-strong on --shop-surface', bv['--shop-border-strong'], bv['--shop-surface']],
      ];

      for (const [label, fg, bg] of uiChecks) {
        const r = contrastRatio(fg, bg);
        assert.ok(r >= 3.0, `[${mode}] ${label} (${fg} on ${bg}) = ${r.toFixed(2)}:1 < 3.0:1`);
      }
    }
  });

  await t.test('3. Scope applies on <html> (covers portals/modals), excludes festivals, and preserves dashboard purple', () => {
    // Dashboard tokens stay purple
    assert.match(tokensCss, /--brand:\s*#5645C0/);
    assert.match(tokensCss, /--brand-fill:\s*#6C5CD6/);
    assert.match(tokensCss, /--brand:\s*#A89DF5/);

    // Pre-paint guard sets/removes data-surface-scope="public"
    assert.match(indexHtml, /data-surface-scope/);
    assert.match(indexHtml, /pathLower === '\/dashboard'/);
    assert.match(indexHtml, /pathLower === '\/technician'/);
    assert.match(indexHtml, /pathLower === '\/repairs'/);

    // Runtime route sync updates <html> attribute on navigation
    assert.match(appSrc, /function RouteSurfaceScopeSync/);
    assert.match(appSrc, /<RouteSurfaceScopeSync\s*\/>/);
    assert.match(appSrc, /isPublicSnowfallRoute\(pathname\)/);
    assert.match(appSrc, /root\.setAttribute\('data-surface-scope', 'public'\)/);
    assert.match(appSrc, /root\.removeAttribute\('data-surface-scope'\)/);

    // Paragraph link underlines & focus-visible outline exist in public scope
    assert.match(indexCss, /html\[data-surface-scope="public"\]:not\(\.theme-festival\) p a\s*\{[\s\S]*?text-decoration:\s*underline/);
    assert.match(indexCss, /html\[data-surface-scope="public"\]:not\(\.theme-festival\) button:focus-visible,\s*html\[data-surface-scope="public"\]:not\(\.theme-festival\) a:focus-visible\s*\{[\s\S]*?outline:\s*2px solid var\(--focus-ring\)/);
    assert.doesNotMatch(indexCss, /html\[data-surface-scope="public"\]:not\(\.theme-festival\) (?:input|textarea|select):focus-visible/);
    assert.match(indexCss, /html\[data-surface-scope="public"\] :is\([\s\S]*?input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\)[\s\S]*?textarea,\s*select\s*\):focus-visible\s*\{\s*outline:\s*2px solid transparent;/);
  });

  await t.test('4. Public accent purple/indigo/violet removed while social, WhatsApp, and repair status colors stay', () => {
    const publicFiles = [
      'src/pages/Home.tsx',
      'src/pages/Services.tsx',
      'src/components/HeroSlider.tsx',
      'src/components/slideshow/PromotionalBannerSlideshow.tsx',
      'src/lib/serviceCardStyle.tsx',
    ];

    for (const rel of publicFiles) {
      const src = read(rel);
      assert.doesNotMatch(
        src,
        /\b(?:bg|text|border|from|to)-(?:indigo|purple|violet)-\d+|#(?:6366f1|5645c0|6c5cd6|4f46e5|7c3aed|312e81)/i,
        `Unexpected purple/indigo/violet accent found in ${rel}`
      );
    }

    // Preserved colors: Instagram hover, repair status, WhatsApp
    assert.match(read('src/components/Navbar.tsx'), /hover:to-purple-600/, 'Instagram social hover preserved');
    assert.match(read('src/pages/Tracking.tsx'), /WAITING_FOR_PARTS[\s\S]*?bg-purple-600/, 'Repair status color preserved');
    assert.match(read('src/components/common/WhatsAppChatWidget.tsx'), /#25D366/i, 'WhatsApp brand color preserved');

    // Public shop/footer neutral blocks no longer contain indigo/violet hexes
    for (const [label, vars] of [
      ['light', lightBridge],
      ['dark', darkBridge],
      ['night', nightBridge],
    ] as const) {
      assert.notEqual(vars['--shop-brand-indigo'], '#312E81', `[${label}] --shop-brand-indigo must not be indigo`);
      assert.notEqual(vars['--shop-brand-indigo'], '#26234A', `[${label}] --shop-brand-indigo must not be violet`);
      assert.notEqual(vars['--footer-accent'], '#A99FF5', `[${label}] --footer-accent must not be violet`);
      assert.notEqual(vars['--footer-accent'], '#A89DF5', `[${label}] --footer-accent must not be violet`);
    }
  });
});
