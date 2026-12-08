import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const projectRoot = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(projectRoot, relPath), 'utf-8');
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

  await t.test('1. Core Tooltip exports, dual API, and Base UI portal/collision primitives', () => {
    for (const sym of [
      'Tooltip',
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
    assert.match(tooltipSrc, /collisionPadding=\{8\}/, 'Enables viewport collision padding');
    assert.match(tooltipSrc, /z-\[80\]/, 'Layers tooltips above dialogs and select popovers');
    assert.match(tooltipSrc, /pointer-events-none/, 'Prevents tooltip popup from intercepting pointer events');
  });

  await t.test('2. Light Mode & Dark Mode styling, typography, and smart wrapping', () => {
    // Light Mode high-contrast dark surface
    assert.match(tooltipSrc, /bg-\[#0F172A\]/, 'Light mode uses deep charcoal-slate background');
    assert.match(tooltipSrc, /text-white/, 'Light mode uses crisp white text');
    assert.match(tooltipSrc, /border-slate-800/, 'Light mode uses subtle dark border');

    // Dark Mode elevated slate surface
    assert.match(tooltipSrc, /dark:bg-slate-800/, 'Dark mode uses elevated slate surface');
    assert.match(tooltipSrc, /dark:text-slate-50/, 'Dark mode uses bright slate-50 text');
    assert.match(tooltipSrc, /dark:border-slate-700\/80/, 'Dark mode uses slate-700/80 border');

    // Arrow matches surface in both modes
    assert.match(
      tooltipSrc,
      /bg-\[#0F172A\] fill-\[#0F172A\] dark:bg-slate-800 dark:fill-slate-800/,
      'Tooltip arrow matches popup background in both themes'
    );

    // Typography & smart wrapping
    assert.match(tooltipSrc, /text-xs font-medium tracking-wide/, 'Enforces clean xs medium tracking-wide typography');
    assert.match(tooltipSrc, /whitespace-normal break-words/, 'Supports wrapping for long or maxWidth tooltips');
    assert.match(tooltipSrc, /whitespace-nowrap/, 'Uses single-line nowrap for short labels');
  });

  await t.test('3. Global delays, fast transitions, and reduced-motion accessibility', () => {
    assert.match(tooltipSrc, /delay = 200/, 'Uses 200ms default open delay');
    assert.match(tooltipSrc, /closeDelay = 80/, 'Uses 80ms close delay');
    assert.match(tooltipSrc, /timeout = 400/, 'Uses 400ms adjacent-hover warm timeout');
    assert.match(tooltipSrc, /duration-150/, 'Uses ~150ms tooltip animation duration');
    assert.match(tooltipSrc, /motion-reduce:transition-none/, 'Respects reduced-motion utility classes');
    assert.match(
      indexCss,
      /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\[data-slot="tooltip-content"\]/,
      'Global CSS suppresses tooltip animation under prefers-reduced-motion'
    );
  });

  await t.test('4. Touch-hover suppression and disabled-child wrapping', () => {
    assert.match(tooltipSrc, /\(hover: none\) and \(pointer: coarse\)/, 'Detects coarse/no-hover touch devices');
    assert.match(tooltipSrc, /event\.pointerType === "touch"/, 'Tracks recent touch interactions to block synthetic hover popups');
    assert.match(tooltipSrc, /className="inline-flex shrink-0 align-middle"/, 'Safely wraps disabled child elements so tooltips remain accessible');
  });

  await t.test('5. Application-wide adoption across root App, DashboardLayout, technician, and public pages', () => {
    assert.match(appSrc, /<TooltipProvider>/, 'Root App mounts global TooltipProvider');
    assert.match(dashboardLayoutSrc, /<TooltipShortcut keys=/, 'DashboardLayout displays platform-aware shortcut hints in tooltips');
    assert.doesNotMatch(dashboardLayoutSrc, /\btitle="MTS Lab Dashboard"/, 'DashboardLayout sidebar brand uses unified Tooltip instead of native title');
    assert.doesNotMatch(themeToggleSrc, /\btitle=/, 'ThemeToggle uses unified Tooltip without native title attributes');
    assert.doesNotMatch(techRepairsSrc, /title="(Grid Cards View|Compact Table View|Reset All Filters|Technical Remarks & Notes|View Full Ticket Details)"/, 'TechnicianRepairs uses unified Tooltip for action controls');
    assert.doesNotMatch(trackingSrc, /title="Copy Repair Number"/, 'Public Tracking page uses unified Tooltip for copy button');
    assert.doesNotMatch(servicesSrc, /title="(Clear search|Clear all active filters)"/, 'Public Services page uses unified Tooltip for filter/clear controls');
  });
});
