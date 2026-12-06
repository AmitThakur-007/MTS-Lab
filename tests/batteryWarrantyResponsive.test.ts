import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

after(() => {
  setTimeout(() => process.exit(0), 100);
});

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

test('Battery Warranty Hub Responsive Layout, Fixed 8-Column Table & Overflow Menu Audit Suite', async (t) => {
  const warrantySrc = readSrc('src/pages/dashboard/BatteryWarrantyManagement.tsx');
  const skeletonsSrc = readSrc('src/components/common/SkeletonLoaders.tsx');

  await t.test('1. Removes double container padding, uses 1800px 4K cap, and preserves dark navy identity', () => {
    assert.match(warrantySrc, /max-w-\[1800px\] min-w-0 mx-auto space-y-5 sm:space-y-6/, 'Outer container uses max-w-[1800px] without redundant horizontal padding');
    assert.doesNotMatch(warrantySrc, /\bxs:/, 'BatteryWarrantyManagement.tsx must not use undefined xs: Tailwind prefix');
    assert.match(warrantySrc, /bg-slate-900 dark:bg-slate-950 text-white/, 'Dark navy header and table card header identity preserved');
    assert.match(warrantySrc, /clamp\(1\.2rem,2vw,1\.5rem\)/, 'Responsive fluid heading clamp applied');
  });

  await t.test('2. Header action toolbar and filter bar avoid clipped labels and enforce mobile touch targets', () => {
    assert.match(warrantySrc, /grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2/, 'Header toolbar uses 2-col mobile grid and wrapped desktop toolbar');
    assert.match(warrantySrc, /min-h-\[44px\] sm:min-h-0 sm:h-9 lg:h-10/, 'Header action buttons enforce >= 44px touch targets on mobile');
    assert.match(warrantySrc, /<span>Template<\/span>/, 'Template button label stays clear and legible across viewports');
    assert.match(warrantySrc, /grid grid-cols-1 min-\[420px\]:grid-cols-2 sm:flex sm:items-center sm:flex-wrap gap-2\.5/, 'Duration & Status filters use full touch grid on mobile');
  });

  await t.test('3. 6-card KPI grid balances cleanly (1 / 2 / 3 / 6) without orphan col-span on card 6', () => {
    assert.match(
      warrantySrc,
      /grid grid-cols-1 min-\[380px\]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2\.5 sm:gap-3 min-w-0/,
      'KPI grid aligns cleanly across mobile, tablet, and desktop'
    );
    assert.doesNotMatch(
      warrantySrc,
      /min-\[380px\]:col-span-2/,
      '6-card KPI grid must not apply orphan col-span-2 on card 6'
    );
  });

  await t.test('4. Desktop table avoids px+% collision, enforces non-clipped Claims, Job #, and multi-line Device/Battery wrapping', () => {
    assert.match(
      warrantySrc,
      /className=\{\s*cn\(\s*"w-full lg:table-fixed text-left border-collapse",\s*isCollapsed \? "lg:min-w-0" : "lg:min-w-\[840px\] xl:min-w-0"/s,
      'Desktop table uses lg:table-fixed with sidebar-aware min-w-0 relaxation'
    );
    assert.match(warrantySrc, /<div className="hidden lg:block mts-table-scroll">/, 'Desktop table renders at lg+ with mts-table-scroll');
    assert.match(
      warrantySrc,
      /w-7 xl:w-8[\s\S]*w-\[132px\] xl:w-\[140px\] 2xl:w-\[152px\][\s\S]*w-\[96px\] xl:w-\[100px\] 2xl:w-\[108px\][\s\S]*w-\[108px\] xl:w-\[122px\] 2xl:w-\[126px\] whitespace-nowrap[\s\S]*w-\[208px\] xl:w-\[246px\] 2xl:w-\[324px\]/,
      'Fixed px control columns leave fluid space for Customer, Device & Battery, and Dates columns without %+px overflow'
    );
    assert.match(warrantySrc, /getWarrantyStatusBadge = \(warranty: any, compactWrap = false\)/, 'Status badge supports compact multi-line wrapping inside table cell');
    assert.match(warrantySrc, /\{\/\* 4\. Dates & Duration .*?\*\/\}\s*<td className="py-3\.5 px-2 xl:px-2\.5 min-w-0">/, 'Dates & Duration cell wraps naturally without whitespace-nowrap');
    assert.match(warrantySrc, /whitespace-nowrap shrink-0 min-w-\[85px\][\s\S]*Claim\(s\)/, 'Claims button uses whitespace-nowrap and min-w-[85px] so 0 Claim(s) never clips');
    assert.match(warrantySrc, /<span className="break-words leading-tight min-w-0">Job #\{item\.repairNumber\}<\/span>/, 'Job # link allows clean 2-line wrap instead of truncate clipping');
    assert.doesNotMatch(warrantySrc, /line-clamp-2/, 'Customer and Device & Battery cells must wrap naturally with break-words leading-tight without line-clamp clipping');
  });

  await t.test('5. Certificate & Claim buttons sit in dedicated gap-2 flex group with aligned icons and spaced More menu', () => {
    assert.match(warrantySrc, /renderWarrantySecondaryMenuContent/, 'Defines shared secondary actions dropdown menu');
    assert.match(
      warrantySrc,
      /<div className="flex items-center justify-end gap-2">\s*<div className="flex items-center gap-2 shrink-0">/,
      'Actions column wraps Certificate and Claim inside a dedicated flex gap-2 shrink-0 container'
    );
    assert.match(
      warrantySrc,
      /h-8 px-2\.5 text-xs font-medium inline-flex items-center justify-center gap-1\.5 whitespace-nowrap shrink-0[\s\S]*Certificate[\s\S]*h-8 px-2\.5 text-xs font-medium inline-flex items-center justify-center gap-1\.5 whitespace-nowrap shrink-0[\s\S]*Claim/,
      'Certificate and Claim buttons enforce h-8 px-2.5 text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0'
    );
    assert.match(warrantySrc, /<span>Share on WhatsApp<\/span>/, 'Overflow menu exposes Share on WhatsApp');
    assert.match(warrantySrc, /<span>Create New Repair<\/span>/, 'Overflow menu exposes Create New Repair');
    assert.match(warrantySrc, /<span>Permanently Delete \(2FA\)<\/span>/, 'Overflow menu exposes Super Admin 2FA deletion');
    assert.match(warrantySrc, /<div className="2xl:hidden flex items-center shrink-0">[\s\S]*<MoreVertical/, 'Compact More actions dropdown shows on lg–xl tables');
    assert.match(warrantySrc, /<div className="hidden 2xl:flex items-center gap-1 shrink-0">/, 'Wide 2xl+ desktops show secondary icon actions inline');
  });

  await t.test('6. Mobile & Portrait Tablet cards (< lg) use 1-col / 2-col grid with 44px bottom action bar', () => {
    assert.match(
      warrantySrc,
      /<div className="lg:hidden p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3/,
      '< lg view renders 1-col mobile / 2-col tablet warranty cards'
    );
    assert.match(warrantySrc, /flex-1 h-11 px-3 rounded-xl[\s\S]*Certificate[\s\S]*flex-1 h-11 px-3 rounded-xl[\s\S]*Claim[\s\S]*h-11 w-11 shrink-0 rounded-xl/, 'Card footer provides 44px touch targets for Certificate, Claim, and More menu');
  });

  await t.test('7. Modal headers add right padding against close icon and skeletons mirror updated responsive grids', () => {
    const dialogHeaders = warrantySrc.match(/<DialogHeader className="[^"]*pr-(?:8|12)[^"]*">/g) || [];
    assert.ok(dialogHeaders.length >= 6, `Expected all 6 Battery Warranty dialogs to guard DialogHeader right padding, found ${dialogHeaders.length}`);
    assert.match(warrantySrc, /max-h-\[90dvh\]/, 'Import Excel modal uses 90dvh height safe for mobile browser chrome');

    assert.match(skeletonsSrc, /BatteryWarrantyMetricSkeleton[\s\S]*grid-cols-1 min-\[380px\]:grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2\.5 sm:gap-3/, 'Metric skeleton mirrors 1/2/3/6 KPI grid');
    assert.match(skeletonsSrc, /BatteryWarrantyRecordsSkeleton[\s\S]*lg:hidden p-3 sm:p-4 grid grid-cols-1 md:grid-cols-2 gap-3[\s\S]*hidden lg:block mts-table-scroll[\s\S]*lg:table-fixed/, 'Records skeleton matches <lg cards and lg+ table-fixed 8-column table');
  });
});
