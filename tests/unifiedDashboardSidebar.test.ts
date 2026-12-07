import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeRole,
  isTechnicianRole,
  isLeadTechnicianRole,
  isSuperAdminRole,
  isManagementRole,
  hasAnyRole,
  formatRoleLabel,
} from '../src/lib/roles.js';

const projectRoot = process.cwd();

test('Unified Dashboard Sidebar & Layout Architecture Verification', async (t) => {
  const layoutContent = fs.readFileSync(path.join(projectRoot, 'src/components/DashboardLayout.tsx'), 'utf-8');
  const dashboardContent = fs.readFileSync(path.join(projectRoot, 'src/pages/Dashboard.tsx'), 'utf-8');
  const appContent = fs.readFileSync(path.join(projectRoot, 'src/App.tsx'), 'utf-8');
  const overviewContent = fs.readFileSync(path.join(projectRoot, 'src/pages/dashboard/Overview.tsx'), 'utf-8');
  const commandPaletteContent = fs.readFileSync(path.join(projectRoot, 'src/components/common/CommandPalette.tsx'), 'utf-8');

  await t.test('1. Single Shared Sidebar (<aside>) and Single Shared Header (<header>) Ownership', () => {
    const asideCount = (layoutContent.match(/<aside\b/g) || []).length;
    const headerCount = (layoutContent.match(/<header\b/g) || []).length;

    assert.equal(asideCount, 1, 'DashboardLayout renders exactly ONE <aside> sidebar component');
    assert.equal(headerCount, 1, 'DashboardLayout renders exactly ONE <header> component');

    // Dashboard.tsx wraps all authenticated routes inside a single DashboardLayout
    const layoutWrapCount = (dashboardContent.match(/<DashboardLayout>/g) || []).length;
    assert.equal(layoutWrapCount, 1, 'Dashboard.tsx mounts exactly ONE <DashboardLayout> shell');
    assert.match(
      dashboardContent,
      /<DashboardLayout>\s*<Routes>[\s\S]*<\/Routes>\s*<\/DashboardLayout>/,
      'All role routes render inside the single shared DashboardLayout'
    );

    // No separate dashboard layout shells or <aside> elements inside dashboard/technician pages
    const dashboardPagesDir = path.join(projectRoot, 'src/pages/dashboard');
    const technicianPagesDir = path.join(projectRoot, 'src/pages/technician');
    for (const dir of [dashboardPagesDir, technicianPagesDir]) {
      for (const file of fs.readdirSync(dir)) {
        if (!file.endsWith('.tsx')) continue;
        const content = fs.readFileSync(path.join(dir, file), 'utf-8');
        assert.doesNotMatch(content, /<aside\b/, `${file} must NOT render a duplicate <aside> sidebar`);
        assert.doesNotMatch(content, /<DashboardLayout\b/, `${file} must NOT mount a nested <DashboardLayout>`);
        assert.doesNotMatch(content, /toggleSidebarCollapse/, `${file} must NOT render duplicate sidebar collapse controls`);
      }
    }
  });

  await t.test('2. Root Cause Fix: Zero Duplicate Sidebar Toggle Controls', () => {
    const headerMatch = layoutContent.match(/<header[\s\S]*?<\/header>/);
    const asideMatch = layoutContent.match(/<aside[\s\S]*?<\/aside>/);
    assert.ok(headerMatch && asideMatch, 'Both <header> and <aside> blocks exist');

    const headerBlock = headerMatch[0];
    const asideBlock = asideMatch[0];

    // Header must NOT contain a desktop collapse/expand button
    assert.doesNotMatch(headerBlock, /toggleSidebarCollapse/, '<header> must NOT contain duplicate desktop sidebar toggle');
    assert.doesNotMatch(headerBlock, /PanelLeftOpen|PanelLeftClose/, '<header> must NOT duplicate sidebar toggle icons');

    // Header has exactly ONE mobile drawer open button
    const mobileMenuCount = (headerBlock.match(/setIsSidebarOpen\(true\)/g) || []).length;
    assert.equal(mobileMenuCount, 1, '<header> renders exactly ONE mobile drawer trigger');

    // Aside owns desktop expand/collapse (1 expanded PanelLeftClose + 1 collapsed PanelLeftOpen branch) and 1 mobile close X
    assert.match(asideBlock, /<PanelLeftClose\b/, '<aside> renders collapse control when expanded');
    assert.match(asideBlock, /<PanelLeftOpen\b/, '<aside> renders expand control when collapsed');
    assert.match(asideBlock, /aria-label="Close sidebar"/, '<aside> renders mobile drawer close control');
  });

  await t.test('3. Comprehensive Role Normalization Utility (Casing, Spaces, Underscores, Aliases)', () => {
    assert.equal(normalizeRole('USER'), 'USER');
    assert.equal(normalizeRole('user'), 'USER');
    assert.equal(normalizeRole('SUPERADMIN'), 'SUPER_ADMIN');
    assert.equal(normalizeRole('super_admin'), 'SUPER_ADMIN');
    assert.equal(normalizeRole('super admin'), 'SUPER_ADMIN');
    assert.equal(normalizeRole('ADMIN'), 'ADMIN');
    assert.equal(normalizeRole('admin'), 'ADMIN');
    assert.equal(normalizeRole('MANAGER'), 'MANAGER');
    assert.equal(normalizeRole('RECEPTIONIST'), 'RECEPTIONIST');
    assert.equal(normalizeRole('TECHNICIAN'), 'TECHNICIAN');
    assert.equal(normalizeRole('LEAD TECHNICIAN'), 'LEAD_TECHNICIAN');
    assert.equal(normalizeRole('lead_technician'), 'LEAD_TECHNICIAN');
    assert.equal(normalizeRole('HEAD TECHNICIAN'), 'HEAD_TECHNICIAN');
    assert.equal(normalizeRole('TECHNICAL ASSISTANT'), 'TECHNICAL_ASSISTANT');
    assert.equal(normalizeRole('ACCOUNTANT'), 'ACCOUNTANT');
    assert.equal(normalizeRole('INVENTORY MANAGER'), 'INVENTORY_MANAGER');

    assert.equal(isTechnicianRole('TECHNICIAN'), true);
    assert.equal(isTechnicianRole('LEAD TECHNICIAN'), true);
    assert.equal(isTechnicianRole('HEAD_TECHNICIAN'), true);
    assert.equal(isTechnicianRole('TECHNICAL_ASSISTANT'), true);
    assert.equal(isTechnicianRole('MANAGER'), false);
    assert.equal(isTechnicianRole('USER'), false);

    assert.equal(isLeadTechnicianRole('LEAD TECHNICIAN'), true);
    assert.equal(isLeadTechnicianRole('HEAD_TECHNICIAN'), true);
    assert.equal(isLeadTechnicianRole('TECHNICIAN'), false);

    assert.equal(isSuperAdminRole('SUPERADMIN'), true);
    assert.equal(isSuperAdminRole('super_admin'), true);
    assert.equal(isSuperAdminRole('ADMIN'), false);

    assert.equal(isManagementRole('SUPERADMIN'), true);
    assert.equal(isManagementRole('admin'), true);
    assert.equal(isManagementRole('Manager'), true);
    assert.equal(isManagementRole('RECEPTIONIST'), false);

    assert.equal(hasAnyRole('LEAD TECHNICIAN', ['TECHNICIAN', 'LEAD_TECHNICIAN']), true);
    assert.equal(hasAnyRole('SUPERADMIN', ['SUPER_ADMIN']), true);
    assert.equal(formatRoleLabel('LEAD TECHNICIAN'), 'LEAD TECHNICIAN');
    assert.equal(formatRoleLabel('SUPERADMIN'), 'SUPER ADMIN');
  });

  await t.test('4. Shared Sidebar & Routes Support Every Required Role Including USER, SUPERADMIN, LEAD TECHNICIAN', () => {
    const requiredRoles = [
      'USER',
      'SUPER_ADMIN',
      'ADMIN',
      'TECHNICIAN',
      'MANAGER',
      'RECEPTIONIST',
      'LEAD_TECHNICIAN',
      'HEAD_TECHNICIAN',
      'TECHNICAL_ASSISTANT',
      'ACCOUNTANT',
      'INVENTORY_MANAGER',
    ];

    for (const role of requiredRoles) {
      assert.ok(layoutContent.includes(`'${role}'`), `DashboardLayout nav/role config explicitly handles ${role}`);
    }

    // Verify App.tsx, Dashboard.tsx, Overview.tsx, CommandPalette.tsx use normalizeRole / hasAnyRole
    assert.match(appContent, /hasAnyRole\(user\.role,\s*roles\)/, 'ProtectedRoute uses normalized role matching');
    assert.match(appContent, /normalizeRole\(user\.role\)\s*===\s*'CUSTOMER'/, 'ProtectedRoute normalizes CUSTOMER check');
    assert.match(dashboardContent, /isTechnicianRole\(user\?\.role\)/, 'Dashboard.tsx uses shared isTechnicianRole');
    assert.match(dashboardContent, /isSuperAdminRole\(user\?\.role\)/, 'Dashboard.tsx uses shared isSuperAdminRole');
    assert.match(overviewContent, /case 'USER':/, 'Overview.tsx explicitly handles USER role');
    assert.match(commandPaletteContent, /normalizeRole\(user\?\.role\)/, 'CommandPalette uses normalized role matching');

    // No duplicate theme-controller route in Dashboard.tsx
    const themeRouteMatches = dashboardContent.match(/path="theme-controller"/g) || [];
    assert.equal(themeRouteMatches.length, 1, 'Dashboard.tsx defines theme-controller route once without duplicates');
  });

  await t.test('5. Mobile Drawer Accessibility, Escape Key, Scroll Lock, Safe-Area & Theme Compatibility', () => {
    assert.match(layoutContent, /e\.key === 'Escape' && isSidebarOpen/, 'Pressing Escape closes open mobile drawer');
    assert.match(layoutContent, /document\.body\.style\.overflow = 'hidden'/, 'Locks body scroll while mobile drawer is open');
    assert.match(layoutContent, /env\(safe-area-inset-top\)/, 'Applies safe-area top inset for notched devices');
    assert.match(layoutContent, /env\(safe-area-inset-left\)/, 'Applies safe-area left inset for mobile drawer');
    assert.match(layoutContent, /bg-\[var\(--sidebar-background\)\][\s\S]*bg-\[var\(--surface-primary\)\]/, 'Supports semantic Dark/Light theme styling on sidebar and header');
    assert.match(layoutContent, /bg-\[var\(--app-background\)\][\s\S]*bg-\[var\(--workspace-background\)\]/, 'Supports semantic Dark/Light theme styling on shell background and main');
  });
});
