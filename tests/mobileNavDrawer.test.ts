import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const navbarCode = fs.readFileSync(path.join(root, 'src/components/Navbar.tsx'), 'utf-8');

function extractMobileDrawerSection(src: string): string {
  const start = src.indexOf('{/* Unified Mobile & Tablet Navigation Drawer');
  assert.ok(start !== -1, 'Mobile & Tablet Navigation Drawer comment marker must exist');
  return src.slice(start);
}

test('Mobile & Tablet Navigation Drawer Redesign (< 1024px)', async (t) => {
  const drawerSection = extractMobileDrawerSection(navbarCode);

  await t.test('1. Removes Appearance block from drawer while preserving header ThemeToggle on all mobile routes including /shop', () => {
    assert.doesNotMatch(drawerSection, /Appearance/, 'Drawer must not contain Appearance section');
    assert.doesNotMatch(drawerSection, /ThemeToggle/, 'Drawer must not render ThemeToggle');
    assert.doesNotMatch(navbarCode, /variant="segmented"/, 'Segmented ThemeToggle removed from drawer');

    // Header ThemeToggle stays rendered unconditionally (outside !isShopIndexRoute block)
    const searchBranchEnd = navbarCode.indexOf('{!isShopIndexRoute && (');
    const mobileToggleIdx = navbarCode.indexOf(
      '<ThemeToggle size="sm" isHeroOverlay={isHeroOverlay} className="lg:hidden" />'
    );
    assert.ok(searchBranchEnd !== -1 && mobileToggleIdx > searchBranchEnd, 'Header mobile ThemeToggle stays visible on /shop and all routes');
  });

  await t.test('2. Uses 3-part layout (fixed header, scrollable middle menu, compact footer) with 100dvh and safe areas', () => {
    assert.match(drawerSection, /id="mobile-nav-drawer"/);
    assert.match(drawerSection, /h-\[100dvh\] max-h-\[100dvh\]/);
    assert.match(drawerSection, /flex flex-col overflow-hidden/);
    assert.doesNotMatch(drawerSection, /<motion\.aside[^>]*overflow-y-auto/, 'Outer drawer container must not scroll; only middle scrolls');
    assert.match(drawerSection, /flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain/);
    assert.match(drawerSection, /env\(safe-area-inset-top\)/);
    assert.match(drawerSection, /env\(safe-area-inset-bottom\)/);
    assert.match(drawerSection, /env\(safe-area-inset-left\)/);
    assert.match(drawerSection, /env\(safe-area-inset-right\)/);
    assert.match(drawerSection, /Connect With MTS Lab/);
    assert.match(drawerSection, /min-h-\[52px\]/);
    assert.match(drawerSection, /min-w-\[44px\] min-h-\[44px\]/);
  });

  await t.test('3. Renders Shop categories as an even 3x2 responsive card grid (>=340px) with All products card', () => {
    const categoriesPanel = drawerSection.slice(
      drawerSection.indexOf('id="mobile-shop-categories-panel"'),
      drawerSection.indexOf('</AnimatePresence>')
    );
    assert.match(categoriesPanel, /grid grid-cols-1 min-\[340px\]:grid-cols-2 gap-2/);
    assert.doesNotMatch(categoriesPanel, /col-span-2/, 'All products card sits in 3x2 grid cell without col-span-2');
    assert.doesNotMatch(categoriesPanel, /ChevronRight/, 'All products card has no chevron');
    assert.match(categoriesPanel, /All products/);
    assert.match(drawerSection, /SHOP_DEVICE_SUB_ITEMS\.map/);
    assert.match(drawerSection, /aria-controls="mobile-shop-categories-panel"/);

    for (const [label, subPath] of [
      ['Smartphones', '/shop?device=smartphones'],
      ['iPhones', '/shop?device=iphones'],
      ['Android Phones', '/shop?device=android'],
      ['iPads', '/shop?device=ipads'],
      ['Tablets', '/shop?device=tablets'],
    ]) {
      assert.ok(navbarCode.includes(label), `Includes Shop category ${label}`);
      assert.ok(navbarCode.includes(subPath), `Preserves Shop category path ${subPath}`);
    }
  });

  await t.test('4. Follows theme variables only inside drawer without hard-coded colors or dark: overrides', () => {
    assert.doesNotMatch(drawerSection, /\bdark:/, 'Drawer must not use dark: overrides');
    assert.doesNotMatch(
      drawerSection,
      /\b(?:bg|text|border)-(?:slate|gray|zinc|neutral|stone|black|white)(?:-\d+|\/\d+)/,
      'Drawer must not use hard-coded neutral color classes'
    );
    assert.match(drawerSection, /bg-\[var\(--overlay-scrim\)\]/);
    assert.match(drawerSection, /bg-\[var\(--surface\)\]/);
    assert.match(drawerSection, /bg-\[var\(--raised\)\]/);
    assert.match(drawerSection, /bg-\[var\(--brand-fill\)\]/);
    assert.match(drawerSection, /text-\[var\(--on-brand\)\]/);
    assert.match(drawerSection, /text-\[var\(--ink\)\]/);
    assert.match(drawerSection, /text-\[var\(--ink-2\)\]/);
  });

  await t.test('5. Preserves auth items, focus trapping/restoration, reduced motion, body scroll lock, and desktop navbar', () => {
    assert.match(navbarCode, /useReducedMotion/);
    assert.match(navbarCode, /prefersReducedMotion/);
    assert.match(navbarCode, /motion-reduce:transition-none/);
    assert.match(navbarCode, /menuToggleButtonRef/);
    assert.match(navbarCode, /drawerCloseButtonRef/);
    assert.match(navbarCode, /drawerRef/);
    assert.match(navbarCode, /e\.key !== 'Tab'/);
    assert.match(navbarCode, /document\.addEventListener\('focusin', handleFocusIn\)/);
    assert.match(navbarCode, /document\.body\.style\.overflow = 'hidden'/);
    assert.match(drawerSection, /Go to Dashboard/);
    assert.match(navbarCode, /const desktopNavCapsule = \(/);
  });
});
