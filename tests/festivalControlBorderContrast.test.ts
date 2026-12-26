import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

type RGB = [number, number, number];

const ROOT = process.cwd();
const INDEX_CSS = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
const TOKENS_CSS = fs.readFileSync(path.join(ROOT, 'src/styles/tokens.css'), 'utf8');

const CONTROL_BORDER_TOKENS = [
  '--line-strong',
  '--border-strong',
  '--input',
  '--btn-secondary-border',
  '--shop-border-strong',
] as const;

const BACKGROUND_TOKENS = [
  '--bg',
  '--surface',
  '--raised',
  '--shop-bg',
  '--shop-surface',
  '--shop-surface-secondary',
  '--btn-secondary-bg',
  '--surface-primary',
  '--surface-secondary',
  '--surface-elevated',
  '--card',
] as const;

const EXPECTED_SUBTLE_DIVIDERS: Record<string, { line: string; shopBorder: string }> = {
  '.theme-festival-dashain': { line: '#EBD9C3', shopBorder: '#EBD9C3' },
  '.theme-festival-dashain.dark': { line: '#3A2A2A', shopBorder: '#3A2A2A' },
  '.theme-festival-dashain[data-theme="night"]': { line: '#291E1E', shopBorder: '#291E1E' },
  '.theme-festival-tihar': { line: '#2C3648', shopBorder: '#2C3648' },
  '.theme-festival-tihar.theme-light': { line: '#EADBBF', shopBorder: '#EADBBF' },
  '.theme-festival-tihar[data-theme="night"]': { line: '#222B3B', shopBorder: '#222B3B' },
  '.theme-festival-holi': { line: '#F2E1EA', shopBorder: '#F2E1EA' },
  '.theme-festival-holi.dark': { line: '#3C2B3C', shopBorder: '#3C2B3C' },
  '.theme-festival-holi[data-theme="night"]': { line: '#2B1E2B', shopBorder: '#2B1E2B' },
  '.theme-festival-nepali-new-year': { line: '#DCE5D8', shopBorder: '#DCE5D8' },
  '.theme-festival-nepali-new-year.dark': { line: '#2A3F36', shopBorder: '#2A3F36' },
  '.theme-festival-nepali-new-year[data-theme="night"]': { line: '#1E2E27', shopBorder: '#1E2E27' },
  '.theme-festival-christmas': { line: '#D4E0D6', shopBorder: '#D4E0D6' },
  '.theme-festival-christmas.dark': { line: '#294133', shopBorder: '#294133' },
  '.theme-festival-christmas[data-theme="night"]': { line: '#213026', shopBorder: '#213026' },
  '.theme-festival-international-new-year': { line: '#D8DCE8', shopBorder: '#D8DCE8' },
  '.theme-festival-international-new-year.dark': { line: '#2C3449', shopBorder: '#2C3449' },
  '.theme-festival-international-new-year[data-theme="night"]': { line: '#212838', shopBorder: '#212838' },
  '.theme-festival-chhath': { line: '#EED8C5', shopBorder: '#EED8C5' },
  '.theme-festival-chhath.dark': { line: '#233D5E', shopBorder: '#233D5E' },
  '.theme-festival-chhath[data-theme="night"]': { line: '#1E3047', shopBorder: '#1E3047' },
};

function parseColor(value: string, backdrop?: RGB): RGB | null {
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
    return [
      Number.parseInt(trimmed.slice(1, 3), 16),
      Number.parseInt(trimmed.slice(3, 5), 16),
      Number.parseInt(trimmed.slice(5, 7), 16),
    ];
  }
  const rgba = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([0-9.]+))?\s*\)$/);
  if (rgba && backdrop) {
    const alpha = rgba[4] !== undefined ? Number.parseFloat(rgba[4]) : 1;
    return [
      Math.round(Number.parseInt(rgba[1], 10) * alpha + backdrop[0] * (1 - alpha)),
      Math.round(Number.parseInt(rgba[2], 10) * alpha + backdrop[1] * (1 - alpha)),
      Math.round(Number.parseInt(rgba[3], 10) * alpha + backdrop[2] * (1 - alpha)),
    ];
  }
  return null;
}

function relativeLuminance([r, g, b]: RGB): number {
  const channel = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

function contrastRatio(a: RGB, b: RGB): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

interface FestivalBlock {
  selector: string;
  vars: Record<string, string>;
}

function extractFestivalBlocks(css: string): FestivalBlock[] {
  const blocks: FestivalBlock[] = [];
  const blockRe = /([^{}]+)\{([^{}]+)\}/g;
  let match: RegExpExecArray | null;
  while ((match = blockRe.exec(css))) {
    const rawSel = match[1].replace(/\/\*[\s\S]*?\*\//g, '').trim().replace(/\s+/g, ' ');
    if (!rawSel.includes('theme-festival-')) continue;
    const vars: Record<string, string> = {};
    for (const decl of match[2].matchAll(/(--[a-z0-9-]+|color-scheme)\s*:\s*([^;]+);/gi)) {
      vars[decl[1]] = decl[2].trim();
    }
    if (!vars['--bg'] || !vars['--line-strong']) continue;
    blocks.push({ selector: rawSel.split(',')[0].trim(), vars });
  }
  return blocks;
}

test('all 21 festival theme blocks meet >= 3:1 control border contrast across all backgrounds including --shop-surface', () => {
  const blocks = extractFestivalBlocks(INDEX_CSS);
  assert.equal(blocks.length, 21, 'Expected all 7 festivals × 3 modes (21 blocks)');

  for (const block of blocks) {
    assert.ok(block.vars['--shop-surface'], `${block.selector} should define --shop-surface`);

    for (const borderToken of CONTROL_BORDER_TOKENS) {
      const borderValue = block.vars[borderToken];
      assert.ok(borderValue, `${block.selector} should define ${borderToken}`);

      for (const bgToken of BACKGROUND_TOKENS) {
        const bgValue = block.vars[bgToken];
        if (!bgValue) continue;
        const bgRgb = parseColor(bgValue);
        assert.ok(bgRgb, `${block.selector} ${bgToken} should be a valid hex color (${bgValue})`);
        const borderRgb = parseColor(borderValue, bgRgb);
        assert.ok(
          borderRgb,
          `${block.selector} ${borderToken} should resolve against ${bgToken} (${borderValue})`,
        );

        const ratio = contrastRatio(borderRgb, bgRgb);
        assert.ok(
          ratio >= 3.0,
          `${block.selector} ${borderToken} (${borderValue}) vs ${bgToken} (${bgValue}) is ${ratio.toFixed(2)}:1 (< 3.0:1)`,
        );
      }
    }
  }
});

test('festival subtle card and divider tokens (--line, --border, --shop-border) remain unchanged', () => {
  const blocks = extractFestivalBlocks(INDEX_CSS);
  assert.equal(blocks.length, 21);

  for (const block of blocks) {
    const expected = EXPECTED_SUBTLE_DIVIDERS[block.selector];
    assert.ok(expected, `Missing expected subtle divider baseline for ${block.selector}`);
    assert.equal(block.vars['--line'], expected.line, `${block.selector} --line should stay subtle`);
    assert.equal(block.vars['--border'], expected.line, `${block.selector} --border should stay subtle`);
    assert.equal(
      block.vars['--shop-border'],
      expected.shopBorder,
      `${block.selector} --shop-border should stay subtle`,
    );
  }
});

test('normal-mode public black palette and dashboard purple tokens remain unchanged', () => {
  assert.match(TOKENS_CSS, /html\[data-surface-scope="public"\]:not\(\.theme-festival\)/);
  assert.match(TOKENS_CSS, /--brand:\s*#111113;/);
  assert.match(TOKENS_CSS, /--brand:\s*#F4F4F5;/);
  assert.match(TOKENS_CSS, /--brand:\s*#E4E4E7;/);
  assert.match(TOKENS_CSS, /--brand:\s*#5645C0;/);
  assert.match(TOKENS_CSS, /--brand:\s*#9A8DF2;/);
  assert.match(TOKENS_CSS, /--brand-fill:\s*#6C5CD6;/);
  assert.match(TOKENS_CSS, /--brand:\s*#A89DF5;/);
});
