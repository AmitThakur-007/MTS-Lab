import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cleanNepalPhone, isValidNepalPhone } from '../api/_server/routes/customers';
import { normalizeRole } from '../api/_server/middleware/rbac';

const projectRoot = process.cwd();

// =========================================================================
// TEST SUITE 1: Nepal Phone Normalization & Validation Engine
// =========================================================================
test('Nepal Phone Engine: correctly cleans and normalizes various formats', () => {
  // Mobile with +977 prefix
  assert.equal(cleanNepalPhone('+977-9841234567'), '9841234567');
  assert.equal(cleanNepalPhone('+977 9801234567'), '9801234567');
  assert.equal(cleanNepalPhone('+977 9741234567'), '9741234567');

  // Mobile with leading 977 without plus
  assert.equal(cleanNepalPhone('9779841234567'), '9841234567');

  // Mobile with hyphens and spaces
  assert.equal(cleanNepalPhone('984-123-4567'), '9841234567');
  assert.equal(cleanNepalPhone('980 123 4567'), '9801234567');

  // Landline numbers
  assert.equal(cleanNepalPhone('01-4234567'), '014234567');
  assert.equal(cleanNepalPhone('01 4234567'), '014234567');
  assert.equal(cleanNepalPhone('+977-01-4234567'), '014234567');
});

test('Nepal Phone Engine: validates 10-digit mobile starting with 98 and 97', () => {
  // Valid NTC / Ncell mobile
  assert.equal(isValidNepalPhone('9841234567'), true);
  assert.equal(isValidNepalPhone('9801234567'), true);
  assert.equal(isValidNepalPhone('9812345678'), true);
  assert.equal(isValidNepalPhone('9851000000'), true);

  // Valid 97 series (NTC / Smart Cell)
  assert.equal(isValidNepalPhone('9741234567'), true);
  assert.equal(isValidNepalPhone('9761234567'), true);
  assert.equal(isValidNepalPhone('+977-9741234567'), true);

  // Valid Kathmandu and regional landlines
  assert.equal(isValidNepalPhone('014234567'), true);
  assert.equal(isValidNepalPhone('01-4234567'), true);

  // Invalid numbers
  assert.equal(isValidNepalPhone('1234567890'), false); // Doesn't start with 98/97 or 0
  assert.equal(isValidNepalPhone('984123456'), false);   // Only 9 digits
  assert.equal(isValidNepalPhone('98412345678'), false); // 11 digits
  assert.equal(isValidNepalPhone('abcdefghij'), false);  // Non-numeric
  assert.equal(isValidNepalPhone(''), false);            // Empty
});

// =========================================================================
// TEST SUITE 2: RBAC Normalization & Customer Hub Access Policy
// =========================================================================
test('RBAC Engine: correctly authorizes SUPER_ADMIN, ADMIN, and MANAGER', () => {
  const allowedRoles = ['SUPER_ADMIN', 'ADMIN', 'MANAGER'];

  // Super Admin
  assert.equal(normalizeRole('SUPER_ADMIN'), 'SUPER_ADMIN');
  assert.equal(normalizeRole('superadmin'), 'SUPER_ADMIN');
  assert.equal(allowedRoles.includes(normalizeRole('SUPER_ADMIN')), true);

  // Admin
  assert.equal(normalizeRole('ADMIN'), 'ADMIN');
  assert.equal(allowedRoles.includes(normalizeRole('ADMIN')), true);

  // Manager
  assert.equal(normalizeRole('MANAGER'), 'MANAGER');
  assert.equal(allowedRoles.includes(normalizeRole('MANAGER')), true);

  // Unauthorized roles
  assert.equal(allowedRoles.includes(normalizeRole('TECHNICIAN')), false);
  assert.equal(allowedRoles.includes(normalizeRole('LEAD_TECHNICIAN')), false);
  assert.equal(allowedRoles.includes(normalizeRole('RECEPTIONIST')), false);
  assert.equal(allowedRoles.includes(normalizeRole('CUSTOMER')), false);
});

// =========================================================================
// TEST SUITE 3: Navigation & Route Registration Verification
// =========================================================================
test('Navigation: Customer Hub is integrated in DashboardLayout with Users icon for SUPER_ADMIN, ADMIN, MANAGER', () => {
  const layoutPath = path.join(projectRoot, 'src/components/DashboardLayout.tsx');
  const content = fs.readFileSync(layoutPath, 'utf8');

  // Verify navigation item existence
  assert.ok(
    content.includes("name: 'Customer Hub'") || content.includes('name: "Customer Hub"'),
    'DashboardLayout must define a Customer Hub navigation item'
  );

  // Verify path is /dashboard/customers
  assert.ok(
    content.includes("path: '/dashboard/customers'"),
    'Customer Hub must navigate to /dashboard/customers'
  );

  // Verify icon is Users
  assert.ok(
    content.includes("icon: Users"),
    'Customer Hub must use the Users icon'
  );

  // Verify role access includes SUPER_ADMIN, ADMIN, MANAGER
  const customerHubNavSlice = content.slice(
    content.indexOf("name: 'Customer Hub'"),
    content.indexOf("name: 'Customer Hub'") + 150
  );
  assert.ok(
    customerHubNavSlice.includes("'SUPER_ADMIN'") &&
    customerHubNavSlice.includes("'ADMIN'") &&
    customerHubNavSlice.includes("'MANAGER'"),
    'Customer Hub navigation item must be authorized for SUPER_ADMIN, ADMIN, and MANAGER'
  );
});

test('Routing: Dashboard.tsx routes /dashboard/customers and /dashboard/customers/:id', () => {
  const dashboardPath = path.join(projectRoot, 'src/pages/Dashboard.tsx');
  const content = fs.readFileSync(dashboardPath, 'utf8');

  // Verify imports
  assert.ok(
    content.includes("import CustomerHub from './dashboard/CustomerHub'") ||
    content.includes('import CustomerHub from "./dashboard/CustomerHub"'),
    'Dashboard.tsx must import CustomerHub'
  );
  assert.ok(
    content.includes("import CustomerProfile from './dashboard/CustomerProfile'") ||
    content.includes('import CustomerProfile from "./dashboard/CustomerProfile"'),
    'Dashboard.tsx must import CustomerProfile'
  );

  // Verify routes mounted
  assert.ok(
    content.includes('<Route path="customers" element={<CustomerHub />} />'),
    'Dashboard.tsx must mount route for customers'
  );
  assert.ok(
    content.includes('<Route path="customers/:id" element={<CustomerProfile />} />'),
    'Dashboard.tsx must mount route for customers/:id'
  );
});

// =========================================================================
// TEST SUITE 4: Critical Data Protection on Customer Deletion
// =========================================================================
test('Data Protection: Backend customer routes protect records with associated repair history', () => {
  const customerRoutesPath = path.join(projectRoot, 'api/_server/routes/customers.ts');
  const content = fs.readFileSync(customerRoutesPath, 'utf8');

  // Verify stats endpoint
  assert.ok(
    content.includes("router.get('/stats'"),
    'Customers router must provide a GET /stats endpoint'
  );

  // Verify bulk-delete endpoint
  assert.ok(
    content.includes("router.post('/bulk-delete'"),
    'Customers router must provide a POST /bulk-delete endpoint'
  );

  // Verify critical repair data protection in single delete
  assert.ok(
    content.includes('totalAssociated > 0') || content.includes('repairCount'),
    'DELETE /:id must inspect associated repair counts'
  );
  assert.ok(
    content.includes('CUSTOMER_ARCHIVED_PROTECTED') || content.includes('archived: true'),
    'DELETE /:id must archive customers with associated repairs instead of hard deleting'
  );

  // Verify role check for permanent deletion: only SUPER_ADMIN can permanently delete
  assert.ok(
    content.includes("userRole === 'SUPER_ADMIN'") || content.includes("role === 'SUPER_ADMIN'"),
    'Only SUPER_ADMIN can execute permanent deletion from database'
  );

  // Verify bulk delete safely archives customers with repairs
  assert.ok(
    content.includes("archivedCount") && content.includes("deletedCount"),
    'Bulk delete must track archived vs deleted counts based on repair history'
  );
});

// =========================================================================
// TEST SUITE 5: Customer Hub Component Capabilities & UI Architecture
// =========================================================================
test('CustomerHub Component: provides data table, overview stats, bulk selection, search, and dark mode classes', () => {
  const hubPath = path.join(projectRoot, 'src/pages/dashboard/CustomerHub.tsx');
  const content = fs.readFileSync(hubPath, 'utf8');

  // Verify Overview Stats
  assert.ok(content.includes('totalCustomers'), 'CustomerHub must display total active customers');
  assert.ok(content.includes('addedToday'), 'CustomerHub must display customers added today');
  assert.ok(content.includes('addedThisMonth'), 'CustomerHub must display customers added this month');
  assert.ok(content.includes('withRepairs'), 'CustomerHub must display customers with repair history');

  // Verify Data Table with Checkboxes
  assert.ok(content.includes('<table') || content.includes('table'), 'CustomerHub must support Table View');
  assert.ok(content.includes('selectedIds'), 'CustomerHub must support multi-row selection');
  assert.ok(content.includes('handleSelectAllOnPage'), 'CustomerHub must provide select all on page');

  // Verify Bulk Deletion Dialog
  assert.ok(content.includes('isBulkDeleteOpen'), 'CustomerHub must include Bulk Delete confirmation modal');
  assert.ok(content.includes('/customers/bulk-delete'), 'CustomerHub must call /customers/bulk-delete');

  // Verify Add Customer Dialog
  assert.ok(content.includes('isAddOpen'), 'CustomerHub must include Add Customer modal');
  assert.ok(content.includes('validatePhone'), 'CustomerHub must validate Nepal phone numbers');

  // Verify Edit Customer Dialog
  assert.ok(content.includes('isEditOpen'), 'CustomerHub must include Edit Customer modal');

  // Verify Server-side Pagination & Filters
  assert.ok(content.includes('totalPages') && content.includes('page'), 'CustomerHub must support pagination');
  assert.ok(content.includes('searchQuery'), 'CustomerHub must support live search');
  assert.ok(content.includes('NEPAL_DISTRICTS'), 'CustomerHub must support district filtering');

  // Verify Theme token compatibility
  assert.ok(content.includes('bg-[var(--surface)]'), 'CustomerHub must use semantic surface background tokens');
  assert.ok(content.includes('text-[var(--ink)]'), 'CustomerHub must use semantic ink typography tokens');
  assert.ok(content.includes('border-[var(--line)]'), 'CustomerHub must use semantic border tokens');
});

// =========================================================================
// TEST SUITE 6: Responsive Layout, Containment, View Sync & 1:1 Skeleton
// =========================================================================
test('CustomerHub Responsive Layout: enforces fluid fixed tables, mobile auto-cards, filter wrapping, and 1:1 skeleton', () => {
  const hubPath = path.join(projectRoot, 'src/pages/dashboard/CustomerHub.tsx');
  const skeletonPath = path.join(projectRoot, 'src/components/common/SkeletonLoaders.tsx');
  const hub = fs.readFileSync(hubPath, 'utf8');
  const skeletons = fs.readFileSync(skeletonPath, 'utf8');

  // Root container containment & box-sizing (no redundant inner px-6 double-padding or overflow-x-hidden clipping)
  assert.match(hub, /w-full max-w-full min-w-0 box-border/, 'Root wrapper enforces fluid 100% width, min-w-0, and border-box');
  assert.match(hub, /overflow-x-clip/, 'Root wrapper uses overflow-x-clip rather than overflow-x-hidden');
  assert.doesNotMatch(hub, /overflow-x-hidden/, 'CustomerHub must not hide columns with overflow-x-hidden');

  // Desktop 10-column fluid table keeping all 9 data columns visible simultaneously
  assert.match(hub, /xl:table-fixed xl:min-w-0/, 'Desktop table uses fluid xl:table-fixed without forcing horizontal overflow');
  for (const colLabel of [
    'Customer ID',
    'Customer Name',
    'Phone &amp; Contacts',
    'Location',
    'Repairs',
    'Notifications',
    'Registered',
    'Last Activity',
    'Actions',
  ]) {
    assert.ok(hub.includes(colLabel), `Desktop table preserves column header: ${colLabel}`);
  }

  // Tablet intermediate 7-column compact table & Mobile automatic card sync
  assert.match(hub, /hidden md:block xl:hidden[\s\S]*table-fixed/, 'Tablet breakpoint renders compact 7-column fixed table');
  assert.match(hub, /matchMedia\('\(max-width: 767px\)'\)/, 'CustomerHub synchronizes mobile < 768px viewMode automatically to stacked cards');
  assert.match(hub, /grid-cols-1 md:grid-cols-2 xl:grid-cols-3/, 'Card view scales cleanly from 1-col mobile to 2-col tablet and 3-col desktop');

  // Filter chips wrap cleanly on sm+ and scroll strictly internally on narrow mobile
  assert.match(hub, /flex items-center gap-1\.5 overflow-x-auto sm:flex-wrap sm:overflow-visible/, 'Quick filter chips wrap on sm+ without pushing page horizontally');

  // Layout-matched 1:1 Skeleton Loader
  assert.ok(hub.includes('CustomerHubRecordsSkeleton'), 'CustomerHub renders dedicated CustomerHubRecordsSkeleton during initial load');
  assert.ok(skeletons.includes('export function CustomerHubRecordsSkeleton'), 'SkeletonLoaders exports CustomerHubRecordsSkeleton');
  assert.match(skeletons, /hidden md:block xl:hidden/, 'CustomerHubRecordsSkeleton mirrors tablet 7-column layout');
  assert.match(skeletons, /hidden xl:block/, 'CustomerHubRecordsSkeleton mirrors desktop 10-column layout');
  assert.match(
    hub,
    /statsLoading \? \([\s\S]{0,360}role="status"[\s\S]{0,320}<Skeleton/,
    'KPI summary cards show inline Skeleton placeholders with accessible status during statsLoading'
  );
});

// =========================================================================
// TEST SUITE 7: Customer Profile 1:1 Skeleton, Non-Destructive Refresh & Dark/Light Mode
// =========================================================================
test('CustomerProfile: enforces 1:1 layout skeleton, non-destructive background refresh, error UI, and Light/Dark theme consistency', () => {
  const profilePath = path.join(projectRoot, 'src/pages/dashboard/CustomerProfile.tsx');
  const skeletonPath = path.join(projectRoot, 'src/components/common/SkeletonLoaders.tsx');
  const profile = fs.readFileSync(profilePath, 'utf8');
  const skeletons = fs.readFileSync(skeletonPath, 'utf8');

  // Initial load renders 1:1 CustomerProfileSkeleton instead of centered spinner
  assert.match(
    profile,
    /if\s*\(\s*loading\s*\)\s*\{\s*return\s*<CustomerProfileSkeleton\s*\/>\s*;\s*\}/,
    'Initial CustomerProfile loading renders CustomerProfileSkeleton'
  );
  assert.ok(!profile.includes('Loading Customer Profile...'), 'Centered spinner fallback is removed');

  // Repairs reload reuses CustomerProfileRepairListSkeleton (no inline duplicate pulse markup)
  assert.match(
    profile,
    /repairsLoading\s*\?\s*\(\s*<CustomerProfileRepairListSkeleton/,
    'Repair history reload renders shared CustomerProfileRepairListSkeleton'
  );

  // SkeletonLoaders exports both CustomerProfileSkeleton & CustomerProfileRepairListSkeleton
  assert.ok(skeletons.includes('export function CustomerProfileSkeleton'), 'SkeletonLoaders exports CustomerProfileSkeleton');
  assert.ok(skeletons.includes('export function CustomerProfileRepairListSkeleton'), 'SkeletonLoaders exports CustomerProfileRepairListSkeleton');
  assert.match(skeletons, /grid-cols-1 lg:grid-cols-\[340px_1fr\] xl:grid-cols-\[360px_1fr\]/, 'CustomerProfileSkeleton matches 2-column responsive layout');
  assert.match(skeletons, /bg-\[var\(--surface\)\][\s\S]*bg-\[var\(--raised\)\]/, 'CustomerProfileSkeleton uses semantic surface placeholders in both themes');
  assert.match(skeletons, /motion-reduce:animate-none/, 'Base Skeleton respects prefers-reduced-motion');

  // Non-destructive background refresh & dedicated error/not-found UI
  assert.match(profile, /useRealtimeSync\([^)]*\)\s*=>\s*\{[\s\S]*fetchCustomer\(true\)[\s\S]*fetchRepairs\([^)]*true\)/, 'Realtime sync uses background refresh without blanking page');
  assert.match(profile, /<DashboardRefreshButton[\s\S]*fetchCustomer\(true\)[\s\S]*fetchRepairs\([^)]*true\)/, 'DashboardRefreshButton uses background refresh');
  assert.match(profile, /if\s*\(\s*errorState\s*\|\|\s*!customer\s*\)/, 'Dedicated Light/Dark error or missing-customer UI is rendered');
  assert.ok(profile.includes('Customer record not found'), 'Missing customer state displays clear recovery action');

  // Responsive containment & Dark/Light theme tokens
  assert.match(profile, /w-full max-w-full min-w-0 box-border[\s\S]*overflow-x-clip/, 'Root uses fluid width, min-w-0, and overflow-x-clip');
  assert.doesNotMatch(profile, /overflow-x-hidden/, 'CustomerProfile does not clip columns with overflow-x-hidden');
  assert.doesNotMatch(profile, /\bxs:/, 'CustomerProfile does not use undefined xs: Tailwind prefix');
  assert.ok(profile.includes('mts-surface-card') && profile.includes('bg-[var(--surface)]'), 'CustomerProfile uses MTS LAB surface cards and semantic surface tokens');
  assert.ok(profile.includes('mts-input-surface') && profile.includes('mts-btn-primary'), 'CustomerProfile uses theme-aware input and primary CTA tokens');
});

