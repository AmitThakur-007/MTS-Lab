import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('Dashboard Header Redesign — Minimal Header Without Role & Workspace Labels', async (t) => {
  const layoutPath = path.join(process.cwd(), 'src/components/DashboardLayout.tsx');
  const dashboardPath = path.join(process.cwd(), 'src/pages/Dashboard.tsx');
  const layoutContent = fs.readFileSync(layoutPath, 'utf-8');
  const dashboardContent = fs.readFileSync(dashboardPath, 'utf-8');

  // Extract top <header>...</header> block from DashboardLayout.tsx
  const headerMatch = layoutContent.match(/<header[\s\S]*?<\/header>/);
  assert.ok(headerMatch, 'DashboardLayout contains a <header> element');
  const headerContent = headerMatch[0];

  // Extract left section of <header> (before Right section comment)
  const rightMarkerIdx = headerContent.indexOf('{/* Right:');
  assert.ok(rightMarkerIdx !== -1, 'Header separates left and right sections cleanly');
  const leftHeaderContent = headerContent.slice(0, rightMarkerIdx);
  const rightHeaderContent = headerContent.slice(rightMarkerIdx);

  await t.test('1. Left header section contains NO role badge, role icon, separator dot, or workspace label', () => {
    assert.doesNotMatch(leftHeaderContent, /roleInfo\.workspace/, 'Does not render roleInfo.workspace in header');
    assert.doesNotMatch(leftHeaderContent, /roleInfo\.label/, 'Does not render roleInfo.label in left header');
    assert.doesNotMatch(leftHeaderContent, /roleInfo\.badgeClass/, 'Does not render role badge in left header');
    assert.doesNotMatch(leftHeaderContent, /RoleIcon/, 'Does not render RoleIcon / shield icon in header');
    assert.doesNotMatch(leftHeaderContent, />•</, 'Does not render separator dot in header');
    assert.doesNotMatch(layoutContent, /const RoleIcon/, 'Removes unused RoleIcon declaration');
  });

  await t.test('2. Left header section keeps mobile drawer toggle only without duplicating desktop sidebar toggle', () => {
    assert.doesNotMatch(headerContent, /onClick=\{toggleSidebarCollapse\}/, 'Header must NOT render duplicate desktop collapse/expand toggle');
    assert.doesNotMatch(headerContent, /PanelLeftOpen|PanelLeftClose/, 'Header must NOT duplicate aside collapse/expand icons');
    assert.match(leftHeaderContent, /onClick=\{\(\) => setIsSidebarOpen\(true\)\}/, 'Mobile navigation drawer toggle sits in left header');
    assert.match(leftHeaderContent, /aria-label="Open navigation menu"/, 'Mobile menu button has accessible aria-label');
    assert.match(layoutContent, /<aside[\s\S]*onClick=\{toggleSidebarCollapse\}[\s\S]*<\/aside>/, 'Single desktop sidebar collapse/expand toggle lives inside <aside>');
  });

  await t.test('3. Right header section retains Quick Search, Help, Theme Toggle, Notifications, and User Profile Menu', () => {
    assert.match(rightHeaderContent, /setIsCommandPaletteOpen\(true\)/, 'Retains Quick Search trigger');
    assert.match(rightHeaderContent, /Quick Search\.\.\./, 'Retains Quick Search label');
    assert.match(rightHeaderContent, /⌘K/, 'Retains Cmd+K shortcut badge');
    assert.match(rightHeaderContent, /setIsShortcutsOpen\(true\)/, 'Retains Help / Keyboard Shortcuts button');
    assert.match(rightHeaderContent, /aria-label="Select Color Theme"/, 'Retains Theme Selector dropdown');
    assert.match(rightHeaderContent, /aria-label=\{`View notifications/, 'Retains Notification Bell dropdown');
    assert.match(rightHeaderContent, /aria-label="User Account Menu"/, 'Retains User Account Menu dropdown');
  });

  await t.test('4. Role information remains intact inside User Profile dropdown and Sidebar user card', () => {
    assert.match(rightHeaderContent, /\{roleInfo\.label\}/, 'User profile trigger & dropdown still display roleInfo.label');
    assert.match(rightHeaderContent, /roleInfo\.badgeClass/, 'User profile dropdown still displays role badge');
    assert.match(layoutContent, /aria-label=\{`Account Settings: \$\{user\?\.name \|\| 'Staff'\}`\}/, 'Sidebar user profile card retains role details');
  });

  await t.test('5. Consistent shared header across all roles in Dashboard.tsx without duplicate headers', () => {
    const headerCount = (layoutContent.match(/<header\b/g) || []).length;
    assert.equal(headerCount, 1, 'DashboardLayout defines exactly one shared header');
    assert.match(dashboardContent, /<DashboardLayout>[\s\S]*<Routes>[\s\S]*<\/Routes>[\s\S]*<\/DashboardLayout>/, 'Dashboard wraps all role routes inside the shared DashboardLayout');
    ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'HEAD_TECHNICIAN', 'LEAD_TECHNICIAN', 'TECHNICIAN'].forEach((role) => {
      assert.ok(layoutContent.includes(role), `Shared DashboardLayout supports role ${role}`);
    });
  });

  await t.test('6. Responsive alignment, Dark/Light mode tokens, and zero horizontal overflow prevention', () => {
    assert.match(headerContent, /h-16 sm:h-\[70px\]/, 'Uses consistent responsive header height');
    assert.match(headerContent, /bg-\[var\(--surface-primary\)\]/, 'Supports semantic Light/Dark header surface');
    assert.match(headerContent, /h-9 (?:w-9 )?lg:h-10/, 'Harmonizes button heights across controls');
    assert.match(leftHeaderContent, /hidden min-\[360px\]:inline/, 'Prevents overflow on narrow 320px smartphones');
  });
});
