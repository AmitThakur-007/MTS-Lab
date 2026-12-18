import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf-8');

test('SMS Center Responsive Table Layout, Actions & Tab-Specific Skeleton Suite', async (t) => {
  const smsCenterSrc = read('src/pages/dashboard/SmsCenter.tsx');
  const skeletonSrc = read('src/components/common/SkeletonLoaders.tsx');
  const layoutSrc = read('src/components/DashboardLayout.tsx');

  await t.test('1. Main DashboardLayout and SMS Center containers adapt fluidly to expanded/collapsed sidebar without horizontal overflow', () => {
    assert.match(layoutSrc, /<main className="[^"]*flex-1 flex flex-col min-w-0 max-w-full[^"]*overflow-x-clip/, 'DashboardLayout main flex container uses min-w-0 max-w-full');
    assert.match(smsCenterSrc, /useDashboardSidebar/, 'SmsCenter consumes useDashboardSidebar()');
    assert.match(smsCenterSrc, /space-y-6 pb-16 min-w-0 w-full overflow-x-clip/, 'SmsCenter root container enforces min-w-0 w-full overflow-x-clip');
    assert.match(smsCenterSrc, /isCollapsed \? 'hidden lg:block' : 'hidden xl:block'/, 'Desktop tables coordinate visibility with sidebar collapse state');
    assert.match(smsCenterSrc, /isCollapsed \? 'lg:hidden' : 'xl:hidden'/, 'Mobile & compact-tablet card views coordinate with sidebar collapse state');
  });

  await t.test('2. All 4 desktop tables use table-fixed, mts-table-scroll, exact column counts, and sidebar-aware min-w relaxation', () => {
    const tableFixedMatches = smsCenterSrc.match(/className=\{cn\(\s*'w-full table-fixed text-left text-xs border-collapse/g);
    assert.ok(tableFixedMatches && tableFixedMatches.length >= 5, 'All 4 main tab tables + metric modal table use table-fixed');

    assert.match(smsCenterSrc, /isCollapsed \? 'lg:min-w-0' : 'xl:min-w-0'/, 'Desktop tables relax min-width smoothly on lg/xl depending on sidebar state');
    assert.doesNotMatch(smsCenterSrc, /min-w-\[820px\]|min-w-\[880px\]|min-w-\[780px\]|min-w-\[840px\]/, 'Legacy hardcoded table min-widths forcing horizontal overflow are removed');

    // Verify Tab 1 & Tab 2 exact 9 headers
    for (const heading of [
      'Repair #',
      'Customer',
      'Phone',
      'Device Model',
      'Repair Problem',
      'Reported Problem',
      'Status',
      'Completed (NPT)',
      'Received (NPT)',
      'SMS Status',
      'Actions',
      'Customer & Recipient',
      'Channel',
      'Message Preview',
      'Opened By',
      'Launched At',
      'Confirm Action',
      'Staff Member',
      'Timestamp',
    ]) {
      assert.ok(smsCenterSrc.includes(`>${heading}<`), `Desktop table includes column header "${heading}"`);
    }
  });

  await t.test('3. Actions column preserves Send SMS, WhatsApp, View, Manager Audit Only, and Confirmation buttons without hiding labels', () => {
    assert.doesNotMatch(smsCenterSrc, /hidden sm:inline[^>]*>WhatsApp/, 'WhatsApp action button text is never hidden inside desktop/mobile action bars');
    assert.match(smsCenterSrc, /<span>Send SMS<\/span>/, 'Send SMS label is rendered explicitly');
    assert.match(smsCenterSrc, /<span>WhatsApp<\/span>/, 'WhatsApp label is rendered explicitly');
    assert.match(smsCenterSrc, /aria-label=\{`View repair #\$\{item\.repairNumber\}`\}/, 'View icon button maintains accessible aria-label');
    assert.match(smsCenterSrc, /Audit Only/, 'Read-only MANAGER role displays Audit Only badge');
    assert.match(smsCenterSrc, /YES — Sent/, 'Confirmation queue shows YES — Sent button');
    assert.match(smsCenterSrc, /NO — Not Sent/, 'Confirmation queue shows NO — Not Sent button');
    assert.match(smsCenterSrc, />\s*Cancel\s*</, 'Confirmation queue shows Cancel button');
  });

  await t.test('4. Controlled text truncation, NPT formatting & tooltips prevent overlapping or clipping', () => {
    assert.match(smsCenterSrc, /formatNepalDateTime/, 'SmsCenter imports and uses formatNepalDateTime for full NPT tooltips');
    assert.match(smsCenterSrc, /formatNepalTime/, 'SmsCenter uses formatNepalTime for NPT time display');
    assert.match(smsCenterSrc, /toNepalDateString/, 'SmsCenter uses toNepalDateString for NPT dates');
    assert.match(smsCenterSrc, /title=\{completedNptFull\}/, 'Repaired completion date provides full NPT timestamp tooltip');
    assert.match(smsCenterSrc, /title=\{receivedNptFull\}/, 'Received date provides full NPT timestamp tooltip');
    assert.match(smsCenterSrc, /title=\{item\.messageContent\}/, 'Truncated message preview provides full message tooltip');
    assert.match(smsCenterSrc, /title=\{item\.problemDescription \|\| 'Inspection'\}/, 'Truncated problem description provides full tooltip');
  });

  await t.test('5. All 4 tabs render responsive mobile & compact tablet card layouts', () => {
    const mobileGridMatches = smsCenterSrc.match(/grid grid-cols-1 md:grid-cols-2 gap-3 min-w-0/g);
    assert.ok(mobileGridMatches && mobileGridMatches.length >= 4, 'All 4 SMS Center tabs render a 1-col mobile / 2-col tablet responsive card grid');
    assert.match(smsCenterSrc, /md:hidden space-y-2\.5/, 'Metric Records dialog includes mobile stacked cards');
  });

  await t.test('6. Tab-specific skeletons in SkeletonLoaders.tsx match every tab layout, Dark/Light mode, and reduced motion', () => {
    assert.match(skeletonSrc, /export function SmsCenterTableSkeleton\(/, 'Exports SmsCenterTableSkeleton');
    assert.match(skeletonSrc, /export function SmsMetricModalSkeleton\(/, 'Exports SmsMetricModalSkeleton');
    assert.match(skeletonSrc, /variant === 'REPAIRED' \|\| variant === 'RECEIVED'/, 'Handles REPAIRED and RECEIVED 9-column skeletons');
    assert.match(skeletonSrc, /variant === 'CONFIRMATION'/, 'Handles CONFIRMATION 7-column skeleton');
    assert.match(skeletonSrc, /Notification Audit History \(8 columns\)/, 'Handles HISTORY 8-column skeleton');

    // Verify 1:1 colgroup & responsive visibility parity between skeleton and real page
    assert.match(skeletonSrc, /isCollapsed \? 'hidden lg:block' : 'hidden xl:block'/, 'Skeleton desktop visibility matches real table');
    assert.match(skeletonSrc, /isCollapsed \? 'lg:hidden' : 'xl:hidden'/, 'Skeleton mobile card visibility matches real mobile cards');
    assert.match(skeletonSrc, /w-\[120px\] xl:w-\[126px\] 2xl:w-\[136px\]/, 'Skeleton Phone colgroup width matches real Repaired/Received Phone colgroup');
    assert.match(skeletonSrc, /w-\[224px\] xl:w-\[228px\] 2xl:w-\[240px\]/, 'Skeleton Actions colgroup width matches real Repaired/Received Actions colgroup');
    assert.match(skeletonSrc, /w-\[258px\] xl:w-\[270px\]/, 'Skeleton Confirm Action colgroup width matches real Confirmation colgroup');
    assert.match(skeletonSrc, /w-\[132px\] xl:w-\[146px\]/, 'Skeleton History Status colgroup width matches real History colgroup');

    assert.match(skeletonSrc, /motion-reduce:animate-none/, 'Skeletons respect prefers-reduced-motion');
    assert.match(skeletonSrc, /bg-\[var\(--skeleton-bg\)\]|bg-\[var\(--raised\)\]/, 'Skeletons use semantic surface/skeleton CSS tokens');
    assert.match(skeletonSrc, /role="status"/, 'Skeletons expose status role for assistive technology');
  });

  await t.test('7. SmsCenter wires SmsCenterTableSkeleton on initial load and preserves existing data on background refresh', () => {
    assert.doesNotMatch(smsCenterSrc, /<TableSkeleton/, 'Generic mismatched TableSkeleton calls are completely replaced');
    assert.match(smsCenterSrc, /<SmsCenterTableSkeleton[\s\S]*variant="REPAIRED"/, 'Repaired tab renders SmsCenterTableSkeleton variant="REPAIRED"');
    assert.match(smsCenterSrc, /<SmsCenterTableSkeleton[\s\S]*variant="RECEIVED"/, 'Received tab renders SmsCenterTableSkeleton variant="RECEIVED"');
    assert.match(smsCenterSrc, /<SmsCenterTableSkeleton[\s\S]*variant="CONFIRMATION"/, 'Confirmation tab renders SmsCenterTableSkeleton variant="CONFIRMATION"');
    assert.match(smsCenterSrc, /<SmsCenterTableSkeleton[\s\S]*variant="HISTORY"/, 'History tab renders SmsCenterTableSkeleton variant="HISTORY"');
    assert.match(smsCenterSrc, /<SmsMetricModalSkeleton/, 'Metric modal renders SmsMetricModalSkeleton');

    assert.match(smsCenterSrc, /repairedLoading && repairedList\.length === 0/, 'Repaired tab only swaps to skeleton when no rows are loaded');
    assert.match(smsCenterSrc, /receivedLoading && receivedList\.length === 0/, 'Received tab only swaps to skeleton when no rows are loaded');
    assert.match(smsCenterSrc, /pendingConfirmationsLoading && pendingConfirmationsList\.length === 0/, 'Confirmation tab preserves loaded rows during refresh');
    assert.match(smsCenterSrc, /historyLoading && historyList\.length === 0/, 'History tab preserves loaded rows during refresh');
    assert.match(smsCenterSrc, /Updating\.\.\./, 'Background refresh shows subtle Updating indicator without wiping loaded rows');
  });

  await t.test('8. Cell overflow boundaries, Phone-to-Device separation, standardized action icons & exact colgroup parity prevent collisions', () => {
    // Repaired & Received Phone column prevents +977 phone-to-device-model collision
    const phoneColMatches = smsCenterSrc.match(/<col className="w-\[120px\] xl:w-\[126px\] 2xl:w-\[136px\]" \/>/g);
    assert.ok(phoneColMatches && phoneColMatches.length === 2, 'Both Repaired and Received tables allocate w-[120px] xl:w-[126px] 2xl:w-[136px] to Phone column');

    const actionsColMatches = smsCenterSrc.match(/w-\[224px\] xl:w-\[228px\] 2xl:w-\[240px\]/g);
    assert.ok(actionsColMatches && actionsColMatches.length === 2, 'Both Repaired and Received tables allocate unclipped Actions column width');

    // Every table cell enforces overflow-hidden containment (no legacy uncontained whitespace-nowrap td)
    assert.doesNotMatch(smsCenterSrc, /<td className="[^"]*\bwhitespace-nowrap\b(?![^"]*\boverflow-hidden\b)/, 'No table <td> uses whitespace-nowrap without overflow-hidden containment');

    // Badges truncate cleanly via an inner <span className="truncate"> inside overflow-hidden inline-flex
    assert.match(smsCenterSrc, /inline-flex max-w-full overflow-hidden[\s\S]*<span className="truncate">\{item\.status\}<\/span>/, 'Status badge truncates cleanly inside cell boundary');

    // Action icons use standardized size-3.5 shrink-0 without redundant mr-1/mr-1.5 fighting Button gap
    assert.doesNotMatch(smsCenterSrc, /<Smartphone className="w-3 h-3 mr-1/, 'Send SMS icon avoids w-3 override and redundant mr-1');
    assert.doesNotMatch(smsCenterSrc, /<MessageSquare className="w-3 h-3 mr-1/, 'WhatsApp icon avoids w-3 override and redundant mr-1');
    assert.match(smsCenterSrc, /<Smartphone className="size-3\.5 shrink-0" \/>/, 'Send SMS icon uses standardized size-3.5 shrink-0');
    assert.match(smsCenterSrc, /<MessageSquare className="size-3\.5 text-\[var\(--ok\)\] shrink-0" \/>/, 'WhatsApp icon uses standardized size-3.5 shrink-0 with semantic ok token');
    assert.match(smsCenterSrc, /<Eye className="size-3\.5 shrink-0" \/>/, 'Desktop View icon uses standardized size-3.5 shrink-0');

    // Skeleton colgroup exact match with real Repaired/Received tables
    assert.match(skeletonSrc, /<col className="w-\[106px\] xl:w-\[114px\] 2xl:w-\[130px\]" \/>/, 'Skeleton Repair # matches real table');
    assert.match(skeletonSrc, /<col className="w-\[92px\] xl:w-\[102px\] 2xl:w-\[124px\]" \/>/, 'Skeleton Status matches real table');
    assert.match(skeletonSrc, /<col className="w-\[88px\] xl:w-\[96px\] 2xl:w-\[116px\]" \/>/, 'Skeleton Date matches real table');
    assert.match(skeletonSrc, /<col className="w-\[88px\] xl:w-\[94px\] 2xl:w-\[104px\]" \/>/, 'Skeleton SMS Status matches real table');
  });
});
