import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TooltipProvider } from '../src/components/ui/tooltip';
import { SidebarContext, type SidebarContextType } from '../src/context/SidebarContext';
import ActiveStaffSurveillance, { type StaffUser } from '../src/components/security/ActiveStaffSurveillance';
import SecurityMetricsSummary from '../src/components/security/SecurityMetricsSummary';
import DeviceControlRegistry from '../src/components/security/DeviceControlRegistry';
import AccessRequestsManager from '../src/components/security/AccessRequestsManager';
import ActivityTimelineSurveillance from '../src/components/security/ActivityTimelineSurveillance';
import {
  ActiveStaffTableSkeleton,
  SecurityModuleTableSkeleton,
} from '../src/components/common/SkeletonLoaders';
import { DASHBOARD_ROUTE_TABLE } from '../src/lib/dashboardRoutes';

const rootDir = process.cwd();
const readSrc = (relPath: string) => fs.readFileSync(path.resolve(rootDir, relPath), 'utf8');

function renderWithProviders(element: React.ReactElement, isCollapsed = false): string {
  const sidebarVal: SidebarContextType = {
    isCollapsed,
    isSidebarOpen: false,
    toggleSidebarCollapse: () => {},
    setIsSidebarOpen: () => {},
    setIsCollapsed: () => {},
    sidebarWidth: isCollapsed ? 72 : 264,
  };

  return renderToStaticMarkup(
    React.createElement(
      SidebarContext.Provider,
      { value: sidebarVal },
      React.createElement(TooltipProvider, null, element)
    )
  );
}

const sampleStaff: StaffUser[] = [
  {
    id: 'staff-1',
    name: 'Amit Thakur',
    email: 'amitthakur63017900@gmail.com',
    role: 'SUPER_ADMIN',
    department: 'All Repair',
    accountStatus: 'ACTIVE',
    isActive: true,
    twoFactorEnabled: true,
    lastActiveAt: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
    presenceStatus: 'ONLINE',
    devicesCount: 3,
    activeDevicesCount: 2,
    devices: [
      { id: 'd1', status: 'APPROVED' },
      { id: 'd2', status: 'APPROVED' },
      { id: 'd3', status: 'REVOKED' },
    ],
    lastIpAddress: '103.163.182.44',
    lastKnownDevice: 'Chrome 135 • Windows 11 Workstation',
  },
  {
    id: 'staff-2',
    name: 'Manish Kushawaha',
    email: 'kushawhamanish56@gmail.com',
    role: 'HEAD_TECHNICIAN',
    department: 'Display packing',
    accountStatus: 'APPROVED',
    isActive: true,
    twoFactorEnabled: false,
    lastActiveAt: new Date(Date.now() - 8 * 60 * 1000).toISOString(),
    presenceStatus: 'IDLE',
    devicesCount: 2,
    activeDevicesCount: 2,
    devices: [
      { id: 'd4', status: 'APPROVED' },
      { id: 'd5', status: 'APPROVED' },
    ],
    lastIpAddress: '27.34.68.190',
    lastKnownDevice: 'Safari Mobile • iPhone 15 Pro',
  },
  {
    id: 'staff-3',
    name: 'Ramesh Lead Technician',
    email: 'ramesh.lead.diagnostics@mtslab.np',
    role: 'LEAD_TECHNICIAN',
    department: 'Motherboard Micro-Soldering',
    accountStatus: 'SUSPENDED',
    isActive: false,
    twoFactorEnabled: true,
    lastActiveAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
    presenceStatus: 'OFFLINE',
    devicesCount: 1,
    activeDevicesCount: 0,
    devices: [{ id: 'd6', status: 'BLOCKED' }],
    lastIpAddress: '110.44.120.11',
    lastKnownDevice: 'Edge • macOS',
  },
  {
    id: 'staff-4',
    name: 'Kiran Technical Assistant',
    email: 'kiran.asst@mtslab.np',
    role: 'TECHNICAL_ASSISTANT',
    department: 'Battery Calibration',
    accountStatus: 'ACTIVE',
    isActive: true,
    twoFactorEnabled: false,
    presenceStatus: 'OFFLINE',
    devicesCount: 0,
    activeDevicesCount: 0,
    devices: [],
  },
];

const sampleDevices = [
  {
    id: 'dev-1',
    userId: 'staff-1',
    deviceIdentifier: 'fp_99887766554433221100',
    deviceName: 'Lab Bench MacBook Pro',
    deviceType: 'LAPTOP',
    browser: 'Chrome 135',
    os: 'macOS 15',
    ipAddress: '103.163.182.44',
    status: 'APPROVED',
    lastUsedAt: new Date(Date.now() - 3 * 60 * 1000).toISOString(),
    createdAt: new Date(Date.now() - 10 * 86400 * 1000).toISOString(),
    user: {
      id: 'staff-1',
      name: 'Amit Thakur',
      email: 'amitthakur63017900@gmail.com',
      role: 'SUPER_ADMIN',
      department: 'All Repair',
    },
  },
  {
    id: 'dev-2',
    userId: 'staff-2',
    deviceIdentifier: 'fp_aabbccddeeff112233',
    deviceName: 'Unknown Android Handset',
    deviceType: 'SMARTPHONE',
    browser: 'Mobile Chrome',
    os: 'Android 15',
    ipAddress: '27.34.68.190',
    status: 'REVOKED',
    lastUsedAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
    createdAt: new Date(Date.now() - 5 * 86400 * 1000).toISOString(),
    user: {
      id: 'staff-2',
      name: 'Manish Kushawaha',
      email: 'kushawhamanish56@gmail.com',
      role: 'HEAD_TECHNICIAN',
      department: 'Display packing',
    },
  },
];

const sampleAccessRequests = [
  {
    id: 'req-1',
    fullName: 'Sabin Shrestha',
    email: 'sabin.shrestha.repair@gmail.com',
    requestedRole: 'TECHNICIAN',
    status: 'PENDING',
    department: 'iPhone Display Lab',
    createdAt: new Date(Date.now() - 45 * 60 * 1000).toISOString(),
  },
];

test('ActiveStaffSurveillance renders responsive Mobile, Tablet, and 7-col Desktop views adapted to sidebar state', () => {
  const expandedHtml = renderWithProviders(
    React.createElement(ActiveStaffSurveillance, {
      staff: sampleStaff,
      loading: false,
      onSelectUserForTimeline: () => {},
      onInspectDevices: () => {},
    }),
    false
  );

  // All 3 viewports exist with sidebar-aware visibility gates (expanded: desktop >= xl, tablet md..xl)
  assert.match(expandedHtml, /data-testid="active-staff-mobile-cards"/);
  assert.match(expandedHtml, /hidden md:block min-w-0 xl:hidden[^"]*" data-testid="active-staff-tablet-rows"/);
  assert.match(expandedHtml, /hidden min-w-0 xl:block mts-table-scroll" data-testid="active-staff-desktop-table"/);
  assert.match(expandedHtml, /xl:min-w-0"[^>]*id="active-staff-surveillance-table"/);

  // Exact 7-column header labels & colgroup proportions summing to 100%
  for (const heading of [
    'Staff Member',
    'Role &amp; Security',
    'Presence Status',
    'Hardware &amp; Devices',
    'Connection Telemetry',
    'Last Active',
    'Actions',
  ]) {
    assert.ok(expandedHtml.includes(heading), `Missing desktop column header: ${heading}`);
  }
  assert.ok(expandedHtml.includes('table-fixed'));
  for (const pct of ['w-[23%]', 'w-[14%]', 'w-[12%]', 'w-[13%]', 'w-[15%]', 'w-[12%]', 'w-[11%]']) {
    assert.ok(expandedHtml.includes(pct), `Missing colgroup width ${pct}`);
  }

  // Long emails, departments, roles, telemetry, 2FA & presence badges
  assert.ok(expandedHtml.includes('amitthakur63017900@gmail.com'));
  assert.ok(expandedHtml.includes('kushawhamanish56@gmail.com'));
  assert.ok(expandedHtml.includes('Dept: Display packing'));
  assert.ok(expandedHtml.includes('Dept: All Repair'));
  assert.ok(expandedHtml.includes('Head Tech'));
  assert.ok(expandedHtml.includes('Lead Tech'));
  assert.ok(expandedHtml.includes('Tech Asst'));
  assert.ok(expandedHtml.includes('2FA Active'));
  assert.ok(expandedHtml.includes('2FA Inactive'));
  assert.ok(expandedHtml.includes('Online Now'));
  assert.ok(expandedHtml.includes('Idle (&lt;15m)'));
  assert.ok(expandedHtml.includes('Offline'));
  assert.ok(expandedHtml.includes('2 Approved'));
  assert.ok(expandedHtml.includes('1 Blocked'));
  assert.ok(expandedHtml.includes('103.163.182.44'));
  assert.ok(expandedHtml.includes('Never active'));
  assert.ok(expandedHtml.includes('Activity'));

  // Role filter contains extended MTS LAB roles
  for (const roleVal of ['HEAD_TECHNICIAN', 'LEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT', 'RECEPTIONIST', 'ACCOUNTANT']) {
    assert.ok(expandedHtml.includes(`value="${roleVal}"`), `Missing role filter option ${roleVal}`);
  }

  // Collapsed sidebar shifts desktop breakpoint from xl down to lg so 1024px+ uses full desktop table
  const collapsedHtml = renderWithProviders(
    React.createElement(ActiveStaffSurveillance, {
      staff: sampleStaff,
      loading: false,
    }),
    true
  );
  assert.match(collapsedHtml, /hidden md:block min-w-0 lg:hidden[^"]*" data-testid="active-staff-tablet-rows"/);
  assert.match(collapsedHtml, /hidden min-w-0 lg:block mts-table-scroll" data-testid="active-staff-desktop-table"/);
  assert.match(collapsedHtml, /lg:min-w-0"[^>]*id="active-staff-surveillance-table"/);
});

test('ActiveStaffSurveillance renders clean empty state without overflow', () => {
  const emptyHtml = renderWithProviders(
    React.createElement(ActiveStaffSurveillance, {
      staff: [],
      loading: false,
    }),
    false
  );
  assert.ok(emptyHtml.includes('No staff members match the selected filters.'));
});

test('ActiveStaffTableSkeleton and SecurityModuleTableSkeleton match responsive breakpoints and accessibility', () => {
  const expandedSkeleton = renderWithProviders(
    React.createElement(ActiveStaffTableSkeleton, { rows: 6, isCollapsed: false }),
    false
  );
  assert.ok(expandedSkeleton.includes('role="status"'));
  assert.ok(expandedSkeleton.includes('data-testid="active-staff-table-skeleton"'));
  assert.ok(expandedSkeleton.includes('data-sidebar-collapsed="false"'));
  assert.ok(expandedSkeleton.includes('hidden md:block xl:hidden'));
  assert.ok(expandedSkeleton.includes('hidden xl:block'));
  assert.ok(expandedSkeleton.includes('w-[23%]'));
  assert.ok(expandedSkeleton.includes('w-[11%]'));

  const collapsedSkeleton = renderWithProviders(
    React.createElement(ActiveStaffTableSkeleton, { rows: 4, isCollapsed: true }),
    true
  );
  assert.ok(collapsedSkeleton.includes('data-sidebar-collapsed="true"'));
  assert.ok(collapsedSkeleton.includes('hidden md:block lg:hidden'));
  assert.ok(collapsedSkeleton.includes('hidden lg:block'));

  const activeLoadingHtml = renderWithProviders(
    React.createElement(ActiveStaffSurveillance, { staff: [], loading: true }),
    true
  );
  assert.ok(activeLoadingHtml.includes('data-testid="active-staff-table-skeleton"'));
  assert.ok(activeLoadingHtml.includes('data-sidebar-collapsed="true"'));

  const moduleSkeletonHtml = renderWithProviders(
    React.createElement(SecurityModuleTableSkeleton, { rows: 4, columns: 6, isCollapsed: false }),
    false
  );
  assert.ok(moduleSkeletonHtml.includes('role="status"'));
  assert.ok(moduleSkeletonHtml.includes('xl:hidden'));
  assert.ok(moduleSkeletonHtml.includes('xl:block'));
});

test('SecurityMetricsSummary renders dark-mode accessible cards and tabular numbers for loading & loaded states', () => {
  const loadingMetrics = renderWithProviders(
    React.createElement(SecurityMetricsSummary, {
      loading: true,
      stats: {
        totalStaff: 0,
        activeStaffNow: 0,
        totalDevices: 0,
        blockedDevices: 0,
        securityAlertsCount: 0,
        pendingAccessRequests: 0,
      },
    })
  );
  assert.ok(loadingMetrics.includes('motion-reduce:animate-none'));

  const loadedMetrics = renderWithProviders(
    React.createElement(SecurityMetricsSummary, {
      loading: false,
      stats: {
        totalStaff: 12,
        activeStaffNow: 5,
        totalDevices: 19,
        blockedDevices: 2,
        securityAlertsCount: 1,
        pendingAccessRequests: 3,
      },
    })
  );
  assert.ok(loadedMetrics.includes('tabular-nums'));
  assert.ok(loadedMetrics.includes('bg-[var(--ok-soft)] text-[var(--ok)]'));
  assert.ok(loadedMetrics.includes('bg-[var(--ok)]'));
  assert.ok(loadedMetrics.includes('motion-reduce:animate-none'));
  assert.ok(loadedMetrics.includes('Live'));
});

test('Sibling Security modules (DeviceControlRegistry, AccessRequestsManager, ActivityTimelineSurveillance) render cleanly & responsively', () => {
  const devicesLoading = renderWithProviders(
    React.createElement(DeviceControlRegistry, {
      devices: [],
      loading: true,
      onRefresh: () => {},
    }),
    false
  );
  assert.ok(devicesLoading.includes('Loading security records'));

  const devicesLoaded = renderWithProviders(
    React.createElement(DeviceControlRegistry, {
      devices: sampleDevices,
      loading: false,
      onRefresh: () => {},
    }),
    true
  );
  assert.ok(devicesLoaded.includes('Lab Bench MacBook Pro'));
  assert.ok(devicesLoaded.includes('Unknown Android Handset'));
  assert.ok(devicesLoaded.includes('table-fixed'));
  assert.ok(devicesLoaded.includes('lg:hidden'));
  assert.ok(devicesLoaded.includes('lg:block'));

  const requestsLoading = renderWithProviders(
    React.createElement(AccessRequestsManager, {
      requests: [],
      loading: true,
      onRefresh: () => {},
    }),
    false
  );
  assert.ok(requestsLoading.includes('Loading security records'));

  const requestsLoaded = renderWithProviders(
    React.createElement(AccessRequestsManager, {
      requests: sampleAccessRequests,
      loading: false,
      onRefresh: () => {},
    }),
    false
  );
  assert.ok(requestsLoaded.includes('Sabin Shrestha'));
  assert.ok(requestsLoaded.includes('Approve'));
  assert.ok(requestsLoaded.includes('xl:hidden'));
  assert.ok(requestsLoaded.includes('xl:block'));

  const timelineHtml = renderWithProviders(
    React.createElement(ActivityTimelineSurveillance, {
      initialUserId: 'staff-1',
      staffList: sampleStaff,
    }),
    false
  );
  assert.ok(timelineHtml.includes('System Activity &amp; Audit Surveillance Timeline'));
  assert.ok(timelineHtml.includes('Export CSV'));
});

test('Security & Surveillance page layout, modal responsiveness, dark mode, and RBAC rules stay intact', () => {
  const pageSrc = readSrc('src/pages/dashboard/SecuritySurveillance.tsx');
  assert.ok(pageSrc.includes('w-full min-w-0 max-w-full overflow-x-clip'));
  assert.ok(!pageSrc.includes('p-2 sm:p-4 lg:p-6 max-w-[1600px]'), 'Avoid duplicate outer horizontal padding inside DashboardLayout');
  assert.ok(pageSrc.includes('truncate tabular-nums'));

  const activeSrc = readSrc('src/components/security/ActiveStaffSurveillance.tsx');
  assert.ok(activeSrc.includes('<colgroup>'));
  assert.ok(activeSrc.includes('bg-[var(--surface)]') && activeSrc.includes('border-[var(--line)]'));
  assert.ok(activeSrc.includes('motion-reduce:animate-none'));
  assert.ok(!activeSrc.includes('min-w-[1000px]'));

  for (const siblingPath of [
    'src/components/security/DeviceControlRegistry.tsx',
    'src/components/security/AccessRequestsManager.tsx',
    'src/components/security/ActivityTimelineSurveillance.tsx',
  ]) {
    const src = readSrc(siblingPath);
    assert.ok(src.includes('SecurityModuleTableSkeleton'), `${siblingPath} should use SecurityModuleTableSkeleton`);
    assert.ok(src.includes('max-w-[calc(100vw-1.5rem)]'), `${siblingPath} dialogs should constrain width on mobile`);
    assert.ok(src.includes('max-h-[85vh] overflow-y-auto'), `${siblingPath} dialogs should scroll cleanly on short screens`);
    assert.ok(
      src.includes('bg-[var(--surface)]') && src.includes('border-[var(--line)]'),
      `${siblingPath} should use semantic theme surface and border tokens`
    );
  }

  // Verify RBAC for Security Surveillance stays restricted to ADMIN and SUPER_ADMIN
  const securityRoute = DASHBOARD_ROUTE_TABLE.find((r) => r.id === 'security');
  assert.ok(securityRoute, 'Security route entry must exist in DASHBOARD_ROUTE_TABLE');
  assert.ok(securityRoute.exactPaths?.includes('/dashboard/security'));
  assert.deepEqual([...securityRoute.allowedRoles].sort(), ['ADMIN', 'SUPER_ADMIN']);

  const backendSecurity = readSrc('api/_server/routes/security.ts');
  assert.ok(backendSecurity.includes("authorize(['SUPER_ADMIN', 'ADMIN'])"));
});
