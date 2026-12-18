import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  NavCountBadge,
  normalizeBadgeCount,
  formatBadgeCount,
} from '../src/components/common/NavCountBadge';
import {
  resolveBadgeCountForNavItem,
  type NavigationBadgeCounts,
} from '../src/hooks/useNavigationBadges';

const projectRoot = process.cwd();

test('NavCountBadge Normalization & Formatting Rules', () => {
  assert.equal(normalizeBadgeCount(0), null);
  assert.equal(normalizeBadgeCount(-1), null);
  assert.equal(normalizeBadgeCount(-100), null);
  assert.equal(normalizeBadgeCount(null), null);
  assert.equal(normalizeBadgeCount(undefined), null);
  assert.equal(normalizeBadgeCount(Number.NaN), null);
  assert.equal(normalizeBadgeCount(Number.POSITIVE_INFINITY), null);
  assert.equal(normalizeBadgeCount(false), null);
  assert.equal(normalizeBadgeCount(true), null);
  assert.equal(normalizeBadgeCount(''), null);
  assert.equal(normalizeBadgeCount('   '), null);
  assert.equal(normalizeBadgeCount('0'), null);
  assert.equal(normalizeBadgeCount('-4'), null);
  assert.equal(normalizeBadgeCount('abc'), null);

  assert.equal(normalizeBadgeCount(1), 1);
  assert.equal(normalizeBadgeCount(2), 2);
  assert.equal(normalizeBadgeCount(6), 6);
  assert.equal(normalizeBadgeCount(15), 15);
  assert.equal(normalizeBadgeCount('6'), 6);
  assert.equal(normalizeBadgeCount(3.9), 3);

  assert.equal(formatBadgeCount(0), null);
  assert.equal(formatBadgeCount(null), null);
  assert.equal(formatBadgeCount(1), '1');
  assert.equal(formatBadgeCount(6), '6');
  assert.equal(formatBadgeCount(99, 99), '99');
  assert.equal(formatBadgeCount(100, 99), '99+');
  assert.equal(formatBadgeCount(214, 99), '99+');
});

test('NavCountBadge Zero-Count Hiding & Preserved Visual Styling', () => {
  // Zero, negative, null, undefined, and NaN must render completely empty markup
  for (const emptyCount of [0, -3, null, undefined, Number.NaN, '0']) {
    const html = renderToStaticMarkup(
      React.createElement(NavCountBadge, { count: emptyCount })
    );
    assert.equal(html, '', `Expected empty markup for badge count ${String(emptyCount)}`);
  }

  // Positive counts render circular badge in expanded/mobile default variant
  const oneHtml = renderToStaticMarkup(
    React.createElement(NavCountBadge, { count: 1, variant: 'default', tone: 'crimson' })
  );
  assert.match(oneHtml, /data-testid="nav-count-badge"/);
  assert.match(oneHtml, /rounded-full/);
  assert.match(oneHtml, /bg-\[var\(--bad-soft\)\] text-\[var\(--bad\)\]/);
  assert.match(oneHtml, />1<\/span>/);

  // Transfers amber badge in collapsed sidebar mode
  const transferHtml = renderToStaticMarkup(
    React.createElement(NavCountBadge, { count: 6, variant: 'collapsed', tone: 'amber' })
  );
  assert.match(transferHtml, /bg-\[var\(--warn-soft\)\] text-\[var\(--warn\)\]/);
  assert.match(transferHtml, />6<\/span>/);

  // Header bell variant with >99 clamp
  const bellHtml = renderToStaticMarkup(
    React.createElement(NavCountBadge, { count: 142, variant: 'bell', maxDisplay: 99 })
  );
  assert.match(bellHtml, /bg-\[var\(--bad\)\] text-\[var\(--on-brand\)\]/);
  assert.match(bellHtml, />99\+<\/span>/);
});

test('Role-Based Badge Resolution Across All Dashboard Roles', () => {
  const sampleCounts: NavigationBadgeCounts = {
    unreadNotifications: 12,
    attendance: 3,
    transfers: 4,
    technicianManager: 5,
    securitySurveillance: 2,
  };

  // Super Admin sees Security & Surveillance, Attendance, and Technician Manager (not Technician Transfers)
  assert.equal(resolveBadgeCountForNavItem('Security & Surveillance', sampleCounts, 'SUPER_ADMIN'), 2);
  assert.equal(resolveBadgeCountForNavItem('Attendance', sampleCounts, 'SUPER_ADMIN'), 3);
  assert.equal(resolveBadgeCountForNavItem('Technician Manager', sampleCounts, 'SUPER_ADMIN'), 5);
  assert.equal(resolveBadgeCountForNavItem('Transfers', sampleCounts, 'SUPER_ADMIN'), 0);

  // Admin & Manager see Attendance & Technician Manager; Admin can also resolve Security count if accessed
  assert.equal(resolveBadgeCountForNavItem('Attendance', sampleCounts, 'MANAGER'), 3);
  assert.equal(resolveBadgeCountForNavItem('Technician Manager', sampleCounts, 'MANAGER'), 5);
  assert.equal(resolveBadgeCountForNavItem('Security & Surveillance', sampleCounts, 'MANAGER'), 0);
  assert.equal(resolveBadgeCountForNavItem('Security & Surveillance', sampleCounts, 'ADMIN'), 2);

  // Technicians see Transfers & their scoped Attendance, never Technician Manager or Security
  for (const techRole of ['TECHNICIAN', 'LEAD_TECHNICIAN', 'HEAD_TECHNICIAN', 'TECHNICAL_ASSISTANT']) {
    assert.equal(resolveBadgeCountForNavItem('Transfers', sampleCounts, techRole), 4);
    assert.equal(resolveBadgeCountForNavItem('Attendance', sampleCounts, techRole), 3);
    assert.equal(resolveBadgeCountForNavItem('Technician Manager', sampleCounts, techRole), 0);
    assert.equal(resolveBadgeCountForNavItem('Security & Surveillance', sampleCounts, techRole), 0);
  }

  // Receptionist & Accountant see Attendance, not Transfers/Manager/Security
  for (const staffRole of ['RECEPTIONIST', 'ACCOUNTANT']) {
    assert.equal(resolveBadgeCountForNavItem('Attendance', sampleCounts, staffRole), 3);
    assert.equal(resolveBadgeCountForNavItem('Transfers', sampleCounts, staffRole), 0);
    assert.equal(resolveBadgeCountForNavItem('Technician Manager', sampleCounts, staffRole), 0);
    assert.equal(resolveBadgeCountForNavItem('Security & Surveillance', sampleCounts, staffRole), 0);
  }

  // Inventory Manager & Basic User see zero pending sidebar counts
  for (const limitedRole of ['INVENTORY_MANAGER', 'USER']) {
    assert.equal(resolveBadgeCountForNavItem('Attendance', sampleCounts, limitedRole), 0);
    assert.equal(resolveBadgeCountForNavItem('Transfers', sampleCounts, limitedRole), 0);
    assert.equal(resolveBadgeCountForNavItem('Technician Manager', sampleCounts, limitedRole), 0);
    assert.equal(resolveBadgeCountForNavItem('Security & Surveillance', sampleCounts, limitedRole), 0);
  }

  // Modules without actionable badge counters must always resolve to 0
  for (const nonBadgeItem of [
    'Repairs',
    'Repair-Related Damage',
    'Battery Warranty Hub',
    'Courier Hub',
    'Inventory Hub',
    'Customer Hub',
    'Staff Management',
    'Revenue Hub',
    'SMS Center',
    'SMS Reports',
    'Settings',
  ]) {
    assert.equal(resolveBadgeCountForNavItem(nonBadgeItem, sampleCounts, 'SUPER_ADMIN'), 0);
  }
});

test('Backend & Frontend Real-Time Badge Architecture Integrity', () => {
  const dashboardRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/dashboard.ts'), 'utf-8');
  const attendanceRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/attendance.ts'), 'utf-8');
  const attendanceStorage = fs.readFileSync(path.join(projectRoot, 'api/_server/services/attendanceStorage.ts'), 'utf-8');
  const transferService = fs.readFileSync(path.join(projectRoot, 'api/_server/services/repairTransferService.ts'), 'utf-8');
  const layoutContent = fs.readFileSync(path.join(projectRoot, 'src/components/DashboardLayout.tsx'), 'utf-8');
  const apiContent = fs.readFileSync(path.join(projectRoot, 'src/services/api.ts'), 'utf-8');
  const realtimeContent = fs.readFileSync(path.join(projectRoot, 'src/services/realtime.ts'), 'utf-8');
  const techManagerContent = fs.readFileSync(path.join(projectRoot, 'src/pages/dashboard/TechnicianManager.tsx'), 'utf-8');
  const assignmentsTabContent = fs.readFileSync(path.join(projectRoot, 'src/components/technician-manager/RepairAssignmentsTab.tsx'), 'utf-8');
  const priorityTabContent = fs.readFileSync(path.join(projectRoot, 'src/components/technician-manager/PriorityManagementTab.tsx'), 'utf-8');

  // 1. Authoritative nav-badges endpoint with no-store caching and exact notification counting
  assert.match(dashboardRoute, /router\.get\('\/nav-badges',\s*authenticate/);
  assert.match(dashboardRoute, /Cache-Control', 'no-cache, no-store, must-revalidate'/);
  assert.match(dashboardRoute, /count:\s*'exact',\s*head:\s*true/);

  // 2. Attendance uses status === 'PENDING' (not stale requestStatus === 'PENDING') & filters active staff
  assert.doesNotMatch(dashboardRoute, /rec\.requestStatus === 'PENDING'/);
  assert.match(attendanceRoute, /getAllAttendanceRecords\(\{\s*status:\s*'PENDING'\s*\}\)/);
  assert.match(attendanceRoute, /r\.status === 'PENDING' && staffMap\.has\(r\.userId\)/);
  assert.match(attendanceStorage, /data\.status !== 'PENDING' && existing\.requestStatus === 'PENDING'/);

  // 3. Repair transfer store queries Supabase authoritatively and clears stale memory cache
  assert.match(transferService, /fetchAuthoritativeTransfersFromDb/);
  assert.match(transferService, /transferStore\.clear\(\)/);
  assert.match(transferService, /status:\s*'CANCELLED'/);

  // 4. DashboardLayout routes Security & Surveillance badge properly and uses NavCountBadge + useNavigationBadges
  assert.match(layoutContent, /useNavigationBadges/);
  assert.match(layoutContent, /resolveBadgeCountForNavItem/);
  assert.match(layoutContent, /<NavCountBadge/);
  assert.doesNotMatch(layoutContent, /item\.name === 'Access Requests' &&/);

  // 5. Real-time cache invalidation and local mutation sync
  assert.match(apiContent, /mts-badges-refresh/);
  assert.match(realtimeContent, /'attendance'/);
  assert.match(realtimeContent, /repairtransfer/);

  // 6. Technician Manager payload & terminal status exclusions
  assert.match(techManagerContent, /const action = status === 'ACCEPTED' \? 'ACCEPT' : 'REJECT'/);
  assert.match(techManagerContent, /action,\s*\n\s*responseNote/);
  assert.match(techManagerContent, /TERMINAL_ASSIGNMENT_STATUSES/);
  assert.match(assignmentsTabContent, /TERMINAL_ASSIGNMENT_STATUSES/);
  assert.match(priorityTabContent, /TERMINAL_PRIORITY_STATUSES/);
});
