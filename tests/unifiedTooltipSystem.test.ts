import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(projectRoot, relPath), 'utf-8');
}

function relativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  const light = Math.max(la, lb);
  const dark = Math.min(la, lb);
  return (light + 0.05) / (dark + 0.05);
}

test('Application-Wide Unified Tooltip & Hover Label System', async (t) => {
  const tooltipSrc = readSrc('src/components/ui/tooltip.tsx');
  const indexCss = readSrc('src/index.css');
  const appSrc = readSrc('src/App.tsx');
  const dashboardLayoutSrc = readSrc('src/components/DashboardLayout.tsx');
  const themeToggleSrc = readSrc('src/components/common/ThemeToggle.tsx');
  const techRepairsSrc = readSrc('src/pages/technician/TechnicianRepairs.tsx');
  const trackingSrc = readSrc('src/pages/Tracking.tsx');
  const servicesSrc = readSrc('src/pages/Services.tsx');

  await t.test('1. Core Tooltip exports, dual API, AppTooltip alias, and Base UI portal/collision primitives', () => {
    for (const sym of [
      'Tooltip',
      'AppTooltip',
      'TooltipTrigger',
      'TooltipContent',
      'TooltipProvider',
      'TooltipShortcut',
      'getModifierKeyLabel',
    ]) {
      assert.match(tooltipSrc, new RegExp(`\\b${sym}\\b`), `Exports ${sym}`);
    }

    // Declarative & Compound API support
    assert.match(tooltipSrc, /if \(content === undefined\)/, 'Supports compound <Tooltip><TooltipTrigger /><TooltipContent /></Tooltip> API');
    assert.match(tooltipSrc, /side\?: TooltipSide/, 'Supports side prop');
    assert.match(tooltipSrc, /align\?: TooltipAlign/, 'Supports align prop');
    assert.match(tooltipSrc, /sideOffset\?: number/, 'Supports sideOffset prop');
    assert.match(tooltipSrc, /alignOffset\?: number/, 'Supports alignOffset prop');
    assert.match(tooltipSrc, /delayDuration\?: number/, 'Supports delayDuration prop');
    assert.match(tooltipSrc, /disabled\?: boolean/, 'Supports disabled prop');
    assert.match(tooltipSrc, /maxWidth\?: number \| string/, 'Supports maxWidth prop');

    // Portal & collision detection
    assert.match(tooltipSrc, /<TooltipPrimitive\.Portal>/, 'Renders inside portal to escape overflow clipping');
    assert.match(tooltipSrc, /collisionPadding=\{10\}/, 'Enables viewport collision padding');
    assert.match(tooltipSrc, /arrowPadding=\{8\}/, 'Enables arrow padding');
    assert.match(tooltipSrc, /z-\[80\]/, 'Layers tooltips above dialogs and select popovers');
    assert.match(tooltipSrc, /pointer-events-none/, 'Prevents tooltip popup from intercepting pointer events');
    assert.match(tooltipSrc, /max-w-\[min\(240px,calc\(100vw-20px\)\)\]/, 'Prevents overflow on 320px narrow mobile screens');
  });

  await t.test('2. Dedicated Light Mode & Dark Mode tokens meet WCAG AAA contrast with seamless arrow', () => {
    // Dedicated CSS tokens in tooltip.tsx
    assert.match(tooltipSrc, /bg-\[var\(--tooltip-bg\)\]/, 'Tooltip uses dedicated --tooltip-bg token');
    assert.match(tooltipSrc, /text-\[var\(--tooltip-fg\)\]/, 'Tooltip uses dedicated --tooltip-fg token');
    assert.match(tooltipSrc, /border-\[var\(--tooltip-border\)\]/, 'Tooltip uses dedicated --tooltip-border token');
    assert.match(tooltipSrc, /shadow-\[var\(--tooltip-shadow\)\]/, 'Tooltip uses dedicated --tooltip-shadow token');
    assert.match(tooltipSrc, /bg-\[var\(--tooltip-kbd-bg\)\]/, 'Shortcut badge adapts cleanly to tooltip polarity');

    // Seamless directional arrow borders (zero inner diagonal seam)
    assert.match(tooltipSrc, /data-\[side=top\]:border-r data-\[side=top\]:border-b/);
    assert.match(tooltipSrc, /data-\[side=bottom\]:border-l data-\[side=bottom\]:border-t/);
    assert.match(tooltipSrc, /data-\[side=left\]:border-t data-\[side=left\]:border-r/);
    assert.match(tooltipSrc, /data-\[side=right\]:border-b data-\[side=right\]:border-l/);

    // Verify Light & Dark tokens exist in index.css and achieve WCAG AAA contrast (>= 7:1)
    assert.match(indexCss, /--tooltip-bg:\s*#181820;/);
    assert.match(indexCss, /--tooltip-fg:\s*#FFFFFF;/);
    assert.match(indexCss, /--tooltip-bg:\s*#F0F0F5;/);
    assert.match(indexCss, /--tooltip-fg:\s*#181820;/);
    assert.ok(contrastRatio('#181820', '#FFFFFF') >= 15, 'Light mode tooltip contrast >= 15:1');
    assert.ok(contrastRatio('#F0F0F5', '#181820') >= 14, 'Dark mode tooltip contrast >= 14:1');

    // Typography & smart wrapping
    assert.match(tooltipSrc, /text-\[12px\] font-medium leading-\[1\.45\]/, 'Enforces crisp 12px medium 1.45 line-height typography');
    assert.match(tooltipSrc, /whitespace-normal break-words/, 'Supports wrapping for long or maxWidth tooltips');
    assert.match(tooltipSrc, /whitespace-nowrap/, 'Uses single-line nowrap for short labels');
  });

  await t.test('3. Global delays (350ms/100ms), crisp 150ms transitions, and reduced-motion accessibility', () => {
    assert.match(tooltipSrc, /delay = 350/, 'Uses 350ms default open delay');
    assert.match(tooltipSrc, /closeDelay = 100/, 'Uses 100ms close delay');
    assert.match(tooltipSrc, /timeout = 400/, 'Uses 400ms adjacent-hover warm timeout');
    assert.match(tooltipSrc, /duration-150/, 'Uses 150ms tooltip animation duration');
    assert.match(tooltipSrc, /motion-reduce:transition-none/, 'Respects reduced-motion utility classes');
    assert.match(
      indexCss,
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\[data-slot="tooltip-content"\]/,
      'Global CSS suppresses tooltip animation under prefers-reduced-motion'
    );
  });

  await t.test('4. Touch-hover suppression, disabled-child wrapping, and single global TooltipProvider', () => {
    assert.match(tooltipSrc, /\(hover: none\) and \(pointer: coarse\)/, 'Detects coarse/no-hover touch devices');
    assert.match(tooltipSrc, /event\.pointerType === "touch"/, 'Tracks recent touch interactions to block synthetic hover popups');
    assert.match(tooltipSrc, /className="inline-flex shrink-0 align-middle"/, 'Safely wraps disabled child elements so tooltips remain accessible');

    assert.match(appSrc, /<TooltipProvider>/, 'Root App mounts global TooltipProvider');
    const profitSrc = readSrc('src/components/revenue/RepairProfitabilityTable.tsx');
    const techOverviewSrc = readSrc('src/components/technician-manager/TechnicianOverviewTab.tsx');
    assert.doesNotMatch(profitSrc, /<TooltipProvider\b/, 'No duplicate TooltipProvider in RepairProfitabilityTable');
    assert.doesNotMatch(techOverviewSrc, /<TooltipProvider\b/, 'No duplicate TooltipProvider in TechnicianOverviewTab');
  });

  await t.test('5. Application-wide adoption with zero native title attributes on migrated interactive controls', () => {
    assert.match(dashboardLayoutSrc, /<TooltipShortcut keys=/, 'DashboardLayout displays platform-aware shortcut hints in tooltips');
    assert.doesNotMatch(dashboardLayoutSrc, /\btitle="MTS Lab Dashboard"/, 'DashboardLayout sidebar brand uses unified Tooltip instead of native title');
    assert.doesNotMatch(themeToggleSrc, /\btitle=/, 'ThemeToggle uses unified Tooltip without native title attributes');
    assert.doesNotMatch(techRepairsSrc, /title="(Grid Cards View|Compact Table View|Reset All Filters|Technical Remarks & Notes|View Full Ticket Details)"/, 'TechnicianRepairs uses unified Tooltip for action controls');
    assert.doesNotMatch(trackingSrc, /title="Copy Repair Number"/, 'Public Tracking page uses unified Tooltip for copy button');
    assert.doesNotMatch(servicesSrc, /title="(Clear search|Clear all active filters)"/, 'Public Services page uses unified Tooltip for filter/clear controls');

    // Newly migrated interactive buttons
    assert.doesNotMatch(readSrc('src/components/common/CommandPalette.tsx'), /title="Clear search text"/);
    assert.doesNotMatch(readSrc('src/components/repair/RepairRecordDetail.tsx'), /title="Copy IMEI"/);
    assert.doesNotMatch(readSrc('src/pages/dashboard/SlideshowManagement.tsx'), /title="(Preview Banner|Edit Banner)"/);
    assert.doesNotMatch(readSrc('src/components/shop/ShopProductFormDialog.tsx'), /title="(Regenerate slug from title|Move up|Move down)"/);
    assert.doesNotMatch(readSrc('src/pages/dashboard/shop/ShopProductsPage.tsx'), /title="(Preview product|Edit product|Publish product|Unpublish product|Archive product|Delete product|Reset filters)"/);
    assert.doesNotMatch(readSrc('src/pages/dashboard/shop/ShopCategoriesPage.tsx'), /title="(Edit category|Delete category)"/);
    assert.doesNotMatch(readSrc('src/pages/dashboard/shop/ShopRedirectsPage.tsx'), /title="(Edit redirect|Delete redirect)"/);
    assert.doesNotMatch(readSrc('src/pages/dashboard/shop/ShopMediaLibraryPage.tsx'), /title="(Copy image URL|Edit alt text & caption|Delete media asset)"/);
    assert.doesNotMatch(readSrc('src/pages/dashboard/shop/ShopEnquiriesPage.tsx'), /title="(Open WhatsApp Follow-Up|Open Public Product Profile|Open WhatsApp Reply|Update Status & Notes|Delete Enquiry Log)"/);
    assert.doesNotMatch(readSrc('src/pages/dashboard/shop/ShopHomepageSectionsPage.tsx'), /title="(Move section up|Move section down)"/);
    assert.doesNotMatch(readSrc('src/pages/dashboard/shop/ShopHomepageShowcasePage.tsx'), /title="(Duplicate section as draft|Edit section settings|Delete section)"/);
    assert.doesNotMatch(readSrc('src/pages/dashboard/shop/ShopBannersPage.tsx'), /title="(Move left \/ earlier|Move right \/ later|Publish draft live|Preview banner|Publish live|Edit banner|Delete banner|Publish changes live)"/);
  });
});
