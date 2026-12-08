import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  resolveDashboardRouteMeta,
  isDashboardNavItemActive,
  REVENUE_ROLES,
  REVENUE_SUB_ROUTES,
} from '../src/lib/dashboardRoutes';

test('1. Dashboard route metadata & left header title synchronization across all modules', () => {
  const cases: Array<{ path: string; role: string; expectedTitle: string; navPath: string }> = [
    { path: '/dashboard', role: 'SUPER_ADMIN', expectedTitle: 'Overview', navPath: '/dashboard' },
    { path: '/dashboard', role: 'MANAGER', expectedTitle: 'Manager Hub', navPath: '/dashboard' },
    { path: '/dashboard/repairs', role: 'ADMIN', expectedTitle: 'Repairs', navPath: '/dashboard/repairs' },
    { path: '/dashboard/customers', role: 'RECEPTIONIST', expectedTitle: 'Customer Hub', navPath: '/dashboard/customers' },
    { path: '/dashboard/battery-warranty', role: 'RECEPTIONIST', expectedTitle: 'Battery Warranty Hub', navPath: '/dashboard/battery-warranty' },
    { path: '/dashboard/attendance', role: 'ACCOUNTANT', expectedTitle: 'Attendance', navPath: '/dashboard/attendance' },
    { path: '/dashboard/inventory', role: 'INVENTORY_MANAGER', expectedTitle: 'Inventory Hub', navPath: '/dashboard/inventory' },
    { path: '/dashboard/staff', role: 'SUPER_ADMIN', expectedTitle: 'Staff Management', navPath: '/dashboard/staff' },
    { path: '/dashboard/repair-damage', role: 'TECHNICIAN', expectedTitle: 'Repair-Related Damage', navPath: '/dashboard/repair-damage' },
    { path: '/dashboard/settings', role: 'INVENTORY_MANAGER', expectedTitle: 'Settings', navPath: '/dashboard/settings' },
    { path: '/dashboard/security-surveillance', role: 'ADMIN', expectedTitle: 'Security & Surveillance', navPath: '/dashboard/security-surveillance' },
    { path: '/technician/overview', role: 'TECHNICIAN', expectedTitle: 'Overview', navPath: '/technician/overview' },
    { path: '/technician/repairs', role: 'TECHNICAL_ASSISTANT', expectedTitle: 'Repairs', navPath: '/technician/repairs' },
    { path: '/technician/transfers', role: 'HEAD_TECHNICIAN', expectedTitle: 'Transfers', navPath: '/technician/transfers' },
  ];

  for (const c of cases) {
    const meta = resolveDashboardRouteMeta(c.path, c.role);
    assert.equal(meta.title, c.expectedTitle, `${c.path} (${c.role}) should resolve title ${c.expectedTitle}`);
    assert.equal(meta.documentTitle, `${c.expectedTitle} | MTS Lab`);
    assert.equal(meta.navPath, c.navPath);
    assert.equal(meta.isKnownRoute, true);
    assert.equal(meta.isAuthorized, true);
    assert.equal(isDashboardNavItemActive(c.navPath, c.path, c.role), true);
  }
});

test('2. Nested routes, query strings, role restrictions, and unknown 404 routes resolve accurately', () => {
  // Query params must not alter active route or module title
  const withQuery = resolveDashboardRouteMeta('/dashboard/repairs?status=READY_FOR_PICKUP&search=Apple', 'ADMIN');
  assert.equal(withQuery.title, 'Repairs');
  assert.equal(isDashboardNavItemActive('/dashboard/repairs', '/dashboard/repairs?status=URGENT', 'ADMIN'), true);

  // Nested Repair Details highlights Repairs parent, not New Repair
  const repairDetail = resolveDashboardRouteMeta('/dashboard/repairs/REP-2026-009', 'RECEPTIONIST');
  assert.equal(repairDetail.title, 'Repair Details');
  assert.equal(repairDetail.parentTitle, 'Repairs');
  assert.equal(repairDetail.parentPath, '/dashboard/repairs');
  assert.equal(isDashboardNavItemActive('/dashboard/repairs', '/dashboard/repairs/REP-2026-009', 'RECEPTIONIST'), true);
  assert.equal(isDashboardNavItemActive('/dashboard/repairs/new', '/dashboard/repairs/REP-2026-009', 'RECEPTIONIST'), false);

  // New Repair highlights New Repair and NOT /dashboard/repairs
  const newRepair = resolveDashboardRouteMeta('/dashboard/repairs/new', 'RECEPTIONIST');
  assert.equal(newRepair.title, 'New Repair');
  assert.equal(isDashboardNavItemActive('/dashboard/repairs/new', '/dashboard/repairs/new', 'RECEPTIONIST'), true);
  assert.equal(isDashboardNavItemActive('/dashboard/repairs', '/dashboard/repairs/new', 'RECEPTIONIST'), false);

  // Unauthorized access reports Access Restricted
  const restrictedStaff = resolveDashboardRouteMeta('/dashboard/staff', 'TECHNICIAN');
  assert.equal(restrictedStaff.isAuthorized, false);
  assert.equal(restrictedStaff.title, 'Access Restricted');

  const restrictedRevenue = resolveDashboardRouteMeta('/dashboard/revenue', 'RECEPTIONIST');
  assert.equal(restrictedRevenue.isAuthorized, false);
  assert.equal(restrictedRevenue.title, 'Access Restricted');

  // Strict Revenue Hub RBAC: ONLY SUPER_ADMIN and ADMIN are authorized across all 9 sub-routes
  assert.deepEqual([...REVENUE_ROLES], ['SUPER_ADMIN', 'ADMIN']);
  assert.equal(REVENUE_SUB_ROUTES.length, 9);
  for (const role of ['SUPER_ADMIN', 'ADMIN'] as const) {
    for (const sub of REVENUE_SUB_ROUTES) {
      const meta = resolveDashboardRouteMeta(sub.path, role);
      assert.equal(meta.isKnownRoute, true, `${sub.path} is a known route`);
      assert.equal(meta.isAuthorized, true, `${role} is authorized for ${sub.path}`);
      assert.equal(meta.title, sub.label, `${sub.path} resolves title ${sub.label}`);
      assert.equal(isDashboardNavItemActive('/dashboard/revenue', sub.path, role), true);
    }
  }

  for (const deniedRole of [
    'MANAGER',
    'ACCOUNTANT',
    'LEAD_TECHNICIAN',
    'HEAD_TECHNICIAN',
    'TECHNICIAN',
    'TECHNICAL_ASSISTANT',
    'RECEPTIONIST',
    'INVENTORY_MANAGER',
    'USER',
  ]) {
    for (const targetPath of ['/dashboard/revenue', '/dashboard/revenue/repairs', '/dashboard/revenue/reports']) {
      const deniedMeta = resolveDashboardRouteMeta(targetPath, deniedRole);
      assert.equal(deniedMeta.isAuthorized, false, `${deniedRole} must NOT access ${targetPath}`);
      assert.equal(deniedMeta.title, 'Access Restricted');
    }
  }

  // Unknown route inside dashboard reports Page Not Found
  const unknown = resolveDashboardRouteMeta('/dashboard/nonexistent-module-xyz', 'SUPER_ADMIN');
  assert.equal(unknown.isKnownRoute, false);
  assert.equal(unknown.title, 'Page Not Found');
  assert.equal(isDashboardNavItemActive('/dashboard', '/dashboard/nonexistent-module-xyz', 'SUPER_ADMIN'), false);
});

test('3. Frontend navigation sync, RoleGuard, Help modal, Charts, InventoryManagerOverview & Settings overhaul', () => {
  const layoutContent = fs.readFileSync(path.join(process.cwd(), 'src/components/DashboardLayout.tsx'), 'utf-8');
  const dashboardContent = fs.readFileSync(path.join(process.cwd(), 'src/pages/Dashboard.tsx'), 'utf-8');
  const overviewContent = fs.readFileSync(path.join(process.cwd(), 'src/pages/dashboard/Overview.tsx'), 'utf-8');
  const settingsContent = fs.readFileSync(path.join(process.cwd(), 'src/pages/dashboard/Settings.tsx'), 'utf-8');
  const shortcutsContent = fs.readFileSync(path.join(process.cwd(), 'src/components/common/KeyboardShortcutsModal.tsx'), 'utf-8');

  assert.match(layoutContent, /data-testid="dashboard-header-title"/);
  assert.match(layoutContent, /resolveDashboardRouteMeta/);
  assert.match(layoutContent, /isDashboardNavItemActive/);

  assert.match(dashboardContent, /RoleGuard/);
  assert.match(dashboardContent, /DashboardNotFound/);
  assert.match(dashboardContent, /RoleAccessRestricted/);

  assert.match(overviewContent, /InventoryManagerOverview/);
  assert.match(overviewContent, /case 'INVENTORY_MANAGER':/);

  assert.match(shortcutsContent, /Role Quick Guide/);
  assert.match(settingsContent, /api\.patch\('\/auth\/profile'/);
  assert.doesNotMatch(settingsContent, /api\.patch\('\/api\/profile'/);
  assert.match(settingsContent, /useAppTheme/);
  assert.match(settingsContent, /Read-Only System Config/);
});

test('4. Backend RBAC enforcement prevents financial leakage & cross-role IDOR', () => {
  const dashboardRoute = fs.readFileSync(path.join(process.cwd(), 'api/_server/routes/dashboard.ts'), 'utf-8');
  const repairsRoute = fs.readFileSync(path.join(process.cwd(), 'api/_server/routes/repairs.ts'), 'utf-8');
  const customersRoute = fs.readFileSync(path.join(process.cwd(), 'api/_server/routes/customers.ts'), 'utf-8');
  const couriersRoute = fs.readFileSync(path.join(process.cwd(), 'api/_server/routes/couriers.ts'), 'utf-8');
  const revenueRoute = fs.readFileSync(path.join(process.cwd(), 'api/_server/routes/revenue.ts'), 'utf-8');
  const authRoute = fs.readFileSync(path.join(process.cwd(), 'api/_server/routes/auth.ts'), 'utf-8');
  const superAdminRoute = fs.readFileSync(path.join(process.cwd(), 'api/_server/routes/superAdmin.ts'), 'utf-8');

  assert.match(dashboardRoute, /FINANCIAL_ROLES/);
  assert.match(dashboardRoute, /INVENTORY_MANAGER/);
  assert.match(dashboardRoute, /categoryBreakdown/);

  assert.match(repairsRoute, /RESTRICTED_BASIC_TECH_ROLES/);
  assert.match(repairsRoute, /scrubRepairFinancialFields/);
  assert.match(repairsRoute, /FRONT_DESK_OPS_ROLES/);

  assert.match(customersRoute, /authorize\(\['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'\]\)/);
  assert.match(couriersRoute, /router\.use\(authenticate, authorize\(\['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'\]\)\)/);
  assert.match(revenueRoute, /const REVENUE_ANALYTICS_ROLES = \['SUPER_ADMIN', 'ADMIN'\];/);
  assert.match(revenueRoute, /const REVENUE_VIEW_ROLES = \['SUPER_ADMIN', 'ADMIN'\];/);
  assert.doesNotMatch(revenueRoute, /REVENUE_VIEW_ROLES = \[.*(?:ACCOUNTANT|MANAGER|LEAD_TECHNICIAN|HEAD_TECHNICIAN|TECHNICIAN|RECEPTIONIST)/);
  assert.doesNotMatch(revenueRoute, /REVENUE_ANALYTICS_ROLES = \[.*(?:ACCOUNTANT|MANAGER|LEAD_TECHNICIAN|HEAD_TECHNICIAN|TECHNICIAN|RECEPTIONIST)/);

  const accountantOverview = fs.readFileSync(path.join(process.cwd(), 'src/components/dashboard/overview/AccountantOverview.tsx'), 'utf-8');
  const overviewHeader = fs.readFileSync(path.join(process.cwd(), 'src/components/dashboard/overview/OverviewHeader.tsx'), 'utf-8');
  const commandPalette = fs.readFileSync(path.join(process.cwd(), 'src/components/common/CommandPalette.tsx'), 'utf-8');
  assert.doesNotMatch(accountantOverview, /\/dashboard\/revenue/, 'AccountantOverview must not link to restricted Revenue Hub');
  assert.doesNotMatch(overviewHeader, /\/dashboard\/revenue/, 'OverviewHeader must not expose Revenue Hub shortcut to non-admins');
  assert.match(commandPalette, /id: 'nav-revenue'[\s\S]*roles: \['SUPER_ADMIN', 'ADMIN'\]/);

  assert.match(authRoute, /router\.patch\('\/profile'/);
  assert.match(authRoute, /router\.post\('\/password-change\/request'/);
  assert.match(authRoute, /router\.post\('\/password-change\/confirm'/);
  assert.match(authRoute, /router\.delete\('\/sessions-revoke-other'/);
  assert.match(superAdminRoute, /\/change-email\/request/);
  assert.match(superAdminRoute, /\/change-email\/verify-current/);
  assert.match(superAdminRoute, /\/change-email\/confirm/);
});
