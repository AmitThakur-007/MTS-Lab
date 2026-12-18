import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf-8');

test('Repair-Related Damage Hub & Dashboard-Wide Responsiveness Suite', async (t) => {
  await t.test('1. RepairRelatedDamage page eliminates mobile header clipping, overflow, and small touch targets', () => {
    const src = read('src/pages/dashboard/RepairRelatedDamage.tsx');

    assert.match(src, /id="repair-damage-dashboard"/, 'Main container keeps #repair-damage-dashboard id');
    assert.match(src, /w-full min-w-0 max-w-7xl 2xl:max-w-\[1600px\].*overflow-x-clip/, 'Root container enforces min-w-0, large-display max-width, and overflow-x-clip');

    const h1Match = src.match(/<h1\b[^>]*>[\s\S]*?<\/h1>/);
    assert.ok(h1Match, 'Header renders an <h1> title');
    assert.doesNotMatch(h1Match[0], /\btruncate\b/, 'Header <h1> must not truncate on mobile');
    assert.match(h1Match[0], /whitespace-normal break-words/, 'Header <h1> wraps cleanly');

    const subtitleMatch = src.match(/isSuperAdmin \|\| isAdmin[\s\S]*?<\/p>/);
    assert.ok(subtitleMatch, 'Header renders role subtitle');
    const subtitleTag = src.match(/<p className="[^"]*whitespace-normal break-words[^"]*">\s*\{isSuperAdmin \|\| isAdmin/);
    assert.ok(subtitleTag, 'Header subtitle wraps with whitespace-normal break-words instead of truncating');
    assert.doesNotMatch(subtitleTag[0], /\btruncate\b/, 'Header subtitle must not use truncate');

    assert.match(src, /grid grid-cols-2 sm:flex sm:flex-wrap/, 'Header action bar uses 2-col mobile grid stacking cleanly into desktop flex');
    assert.match(src, /min-h-\[44px\]/, 'Mobile header buttons satisfy 44px touch targets');
    assert.match(src, /bg-\[var\(--surface\)\][\s\S]*border-\[var\(--line\)\]/, 'Header & containers use semantic surface and line tokens');
  });

  await t.test('2. DamageOverviewCards, DamageFilters, DamageCard, and DamageTableView prevent truncation & preserve table scroll', () => {
    const cardsSrc = read('src/components/repair-damage/DamageOverviewCards.tsx');
    const filtersSrc = read('src/components/repair-damage/DamageFilters.tsx');
    const tableSrc = read('src/components/repair-damage/DamageTableView.tsx');
    const cardSrc = read('src/components/repair-damage/DamageCard.tsx');

    assert.doesNotMatch(cardsSrc, /\btruncate\b/, 'KPI metric labels, values, and subtitles do not truncate');
    assert.match(cardsSrc, /whitespace-normal break-words/, 'KPI cards wrap labels/subtitles cleanly');
    assert.match(cardsSrc, /xl:grid-cols-4/, 'KPI cards scale cleanly to 4 columns on desktop');

    assert.match(filtersSrc, /w-full/, 'Filter SelectTriggers stretch full width on mobile grids');
    assert.match(filtersSrc, /bg-\[var\(--surface\)\]/, 'Filters use semantic surface tokens');
    assert.match(cardSrc, /bg-\[var\(--raised\)\]/, 'Damage cards use semantic raised tokens');

    assert.match(tableSrc, /className="mts-table-scroll"/, 'DamageTableView renders inside horizontal mts-table-scroll wrapper');
    assert.match(tableSrc, /min-w-\[820px\]/, 'DamageTableView preserves full desktop column widths via horizontal scroll');
    assert.match(tableSrc, /whitespace-nowrap/, 'DamageTableView column headers do not wrap/collapse');
  });

  await t.test('3. All 4 Repair-Related Damage dialogs fit mobile/keyboard viewports cleanly', () => {
    for (const file of [
      'src/components/repair-damage/RecordDamageDialog.tsx',
      'src/components/repair-damage/EditDamageDialog.tsx',
      'src/components/repair-damage/DamageDetailsDialog.tsx',
    ]) {
      const src = read(file);
      assert.match(src, /max-h-\[90dvh\]/, `${file} uses dynamic viewport max-height (90dvh)`);
      assert.match(src, /pr-10/, `${file} clears close button with pr-10 header padding`);
      assert.match(src, /min-h-0/, `${file} sets min-h-0 on scrollable flex container`);
      assert.match(src, /overscroll-contain/, `${file} isolates scroll with overscroll-contain`);
      assert.match(src, /flex-col-reverse sm:flex-row/, `${file} stacks footer action buttons cleanly on mobile`);
    }

    const archiveSrc = read('src/components/repair-damage/ArchiveDamageDialog.tsx');
    assert.match(archiveSrc, /max-h-\[90dvh\]/, 'ArchiveDamageDialog limits height to 90dvh');
    assert.match(archiveSrc, /w-full sm:w-auto/, 'ArchiveDamageDialog buttons stretch full width on mobile');
  });

  await t.test('4. Shared DashboardLayout prevents safe-area header squeeze, 320px overflow, and scales for large screens', () => {
    const layoutSrc = read('src/components/DashboardLayout.tsx');
    const headerMatch = layoutSrc.match(/<header[\s\S]*?<\/header>/);
    assert.ok(headerMatch, 'DashboardLayout defines <header>');
    const header = headerMatch[0];

    assert.match(header, /<header className="[^"]*pt-\[env\(safe-area-inset-top\)\][^"]*overflow-x-clip/, 'Header applies safe-area-inset-top and overflow-x-clip on outer element');
    assert.match(header, /<div className="h-16 sm:h-\[70px\] flex items-center/, 'Inner flex bar owns h-16 sm:h-[70px] independently of safe-area padding');
    assert.match(layoutSrc, /2xl:max-w-\[1600px\]/, 'Main content container expands cleanly on ultra-wide/TV screens');
  });

  await t.test('5. Role overview dashboards and OverviewStatCard stack safely on 320px mobile viewports', () => {
    const statCardSrc = read('src/components/dashboard/overview/OverviewStatCard.tsx');
    assert.doesNotMatch(statCardSrc, /\btruncate\b/, 'OverviewStatCard avoids truncating metric values or subtitles');
    assert.match(statCardSrc, /break-words/, 'OverviewStatCard wraps long text safely');

    const overviews = [
      'src/components/dashboard/overview/SuperAdminOverview.tsx',
      'src/components/dashboard/overview/AdminOverview.tsx',
      'src/components/dashboard/overview/ManagerOverview.tsx',
      'src/components/dashboard/overview/HeadTechnicianOverview.tsx',
      'src/components/dashboard/overview/TechnicianOverview.tsx',
      'src/components/dashboard/overview/ReceptionistOverview.tsx',
      'src/components/dashboard/overview/AccountantOverview.tsx',
    ];
    for (const file of overviews) {
      const src = read(file);
      assert.match(src, /grid-cols-1 min-\[420px\]:grid-cols-2/, `${file} falls back to 1 column below 420px`);
    }
  });

  await t.test('6. Role-specific dashboard hubs use 320px-safe KPI grids, non-clipping containers, and responsive dialogs', () => {
    for (const file of [
      'src/pages/dashboard/BatteryWarrantyManagement.tsx',
      'src/pages/dashboard/RepairPrices.tsx',
      'src/pages/dashboard/CustomerHub.tsx',
      'src/pages/dashboard/CourierManagement.tsx',
      'src/pages/dashboard/Repairs.tsx',
      'src/pages/dashboard/ManagerDashboard.tsx',
      'src/pages/dashboard/Staff.tsx',
      'src/pages/dashboard/SmsReports.tsx',
      'src/pages/dashboard/SmsCenter.tsx',
      'src/pages/dashboard/TechnicianDashboard.tsx',
    ]) {
      const src = read(file);
      assert.match(src, /grid-cols-1 min-\[380px\]:grid-cols-2/, `${file} KPI grids stack cleanly to 1 column below 380px`);
    }

    const smsReportsSrc = read('src/pages/dashboard/SmsReports.tsx');
    assert.doesNotMatch(smsReportsSrc, /overflow-x-hidden/, 'SmsReports uses overflow-x-clip instead of overflow-x-hidden');

    const techMgrSrc = read('src/pages/dashboard/TechnicianManager.tsx');
    assert.doesNotMatch(techMgrSrc, /overflow-x-hidden/, 'TechnicianManager uses overflow-x-clip instead of overflow-x-hidden');

    const productsSrc = read('src/pages/dashboard/Products.tsx');
    assert.match(productsSrc, /p-4 sm:p-8 lg:p-10/, 'Products empty/main card uses compact mobile padding');
    assert.match(productsSrc, /max-h-\[90dvh\]/, 'Products dialogs constrain height to 90dvh');

    const securitySrc = read('src/pages/dashboard/SecuritySurveillance.tsx');
    assert.match(securitySrc, /grid-cols-1 min-\[420px\]:grid-cols-2 md:grid-cols-4/, 'SecuritySurveillance tabs stack cleanly on narrow phones');
    assert.match(securitySrc, /bg-\[var\(--surface\)\]/, 'SecuritySurveillance uses semantic surface tokens');
  });
});
