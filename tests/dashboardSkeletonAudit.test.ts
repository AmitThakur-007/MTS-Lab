import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { Skeleton } from '../src/components/ui/skeleton';
import {
  StatCardSkeleton,
  TableSkeleton,
  FilterBarSkeleton,
  ChartSkeleton,
  TechnicianManagerTransfersSkeleton,
  TechnicianManagerWorkloadSkeleton,
  TechnicianManagerAssignmentsSkeleton,
  TechnicianManagerPrioritiesSkeleton,
  ProductsInventorySkeleton,
  RepairDamageRecordsSkeleton,
  ManagerWorkloadTrackerSkeleton,
} from '../src/components/common/SkeletonLoaders';
import { OverviewLoadingSkeleton } from '../src/components/dashboard/overview/OverviewLoadingSkeleton';
import {
  TechnicianOverviewSkeleton,
  TechnicianRepairsSkeleton,
  TechnicianTransfersSkeleton,
  TechnicianTableSkeleton,
} from '../src/pages/technician/TechnicianSkeletons';
import { CourierMetricsSkeleton, CourierRecordsSkeleton } from '../src/components/courier/CourierSkeletons';
import { DamageOverviewCards } from '../src/components/repair-damage/DamageOverviewCards';

const projectRoot = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(projectRoot, relPath), 'utf8');

test('Shared Skeleton primitive uses theme tokens, aria-hidden, and reduced-motion guard', () => {
  const html = renderToStaticMarkup(React.createElement(Skeleton, { className: 'h-4 w-24' }));
  assert.ok(html.includes('aria-hidden="true"'), 'Base Skeleton element must expose aria-hidden="true"');
  assert.ok(html.includes('bg-[var(--skeleton-bg)]'), 'Base Skeleton must use --skeleton-bg semantic token');
  assert.ok(html.includes('motion-reduce:animate-none'), 'Base Skeleton must respect prefers-reduced-motion');
  assert.ok(html.includes('motion-safe:animate-pulse'), 'Base Skeleton must pulse only when motion is safe');
});

test('OverviewLoadingSkeleton renders role-accurate skeletons for all roles with live-region semantics', () => {
  const roles = [
    'SUPER_ADMIN',
    'ADMIN',
    'MANAGER',
    'HEAD_TECHNICIAN',
    'LEAD_TECHNICIAN',
    'TECHNICIAN',
    'TECHNICAL_ASSISTANT',
    'RECEPTIONIST',
    'ACCOUNTANT',
    'INVENTORY_MANAGER',
    'CUSTOMER',
  ];

  const renderedByRole: Record<string, string> = {};
  for (const role of roles) {
    const html = renderToStaticMarkup(React.createElement(OverviewLoadingSkeleton, { role }));
    renderedByRole[role] = html;
    assert.ok(html.includes(`data-role-skeleton="${role}"`), `Missing role attribute for ${role}`);
    assert.ok(html.includes('role="status"'), `Missing role="status" for ${role}`);
    assert.ok(html.includes('aria-busy="true"'), `Missing aria-busy="true" for ${role}`);
    assert.ok(html.includes('Loading dashboard overview...'), `Missing sr-only loading text for ${role}`);
    assert.ok(html.includes('bg-[var(--skeleton-bg)]'), `Missing theme token skeleton fill for ${role}`);
    assert.ok(html.includes('motion-reduce:animate-none'), `Missing reduced-motion guard for ${role}`);
  }

  // Verify structural differentiation between distinct roles
  assert.notEqual(renderedByRole['SUPER_ADMIN'], renderedByRole['TECHNICIAN']);
  assert.notEqual(renderedByRole['RECEPTIONIST'], renderedByRole['INVENTORY_MANAGER']);
  assert.notEqual(renderedByRole['CUSTOMER'], renderedByRole['MANAGER']);
});

test('Shared, Courier, Technician, Manager, Products, and Damage skeletons expose proper ARIA status & theme tokens', () => {
  const components: Array<{ name: string; element: React.ReactElement }> = [
    { name: 'TableSkeleton', element: React.createElement(TableSkeleton, { rows: 4, columns: 5 }) },
    { name: 'FilterBarSkeleton', element: React.createElement(FilterBarSkeleton) },
    { name: 'ChartSkeleton', element: React.createElement(ChartSkeleton) },
    { name: 'CourierMetricsSkeleton', element: React.createElement(CourierMetricsSkeleton) },
    { name: 'CourierRecordsSkeleton', element: React.createElement(CourierRecordsSkeleton, { rows: 4 }) },
    { name: 'TechnicianOverviewSkeleton', element: React.createElement(TechnicianOverviewSkeleton) },
    { name: 'TechnicianRepairsSkeleton', element: React.createElement(TechnicianRepairsSkeleton, { viewMode: 'CARDS' }) },
    { name: 'TechnicianTransfersSkeleton', element: React.createElement(TechnicianTransfersSkeleton) },
    { name: 'TechnicianTableSkeleton', element: React.createElement(TechnicianTableSkeleton) },
    { name: 'TechnicianManagerTransfersSkeleton', element: React.createElement(TechnicianManagerTransfersSkeleton) },
    { name: 'TechnicianManagerWorkloadSkeleton', element: React.createElement(TechnicianManagerWorkloadSkeleton) },
    { name: 'TechnicianManagerAssignmentsSkeleton', element: React.createElement(TechnicianManagerAssignmentsSkeleton) },
    { name: 'TechnicianManagerPrioritiesSkeleton', element: React.createElement(TechnicianManagerPrioritiesSkeleton) },
    { name: 'ProductsInventorySkeleton', element: React.createElement(ProductsInventorySkeleton) },
    { name: 'RepairDamageRecordsSkeleton Grid', element: React.createElement(RepairDamageRecordsSkeleton, { viewMode: 'grid' }) },
    { name: 'RepairDamageRecordsSkeleton Table', element: React.createElement(RepairDamageRecordsSkeleton, { viewMode: 'table' }) },
    { name: 'ManagerWorkloadTrackerSkeleton', element: React.createElement(ManagerWorkloadTrackerSkeleton) },
  ];

  for (const { name, element } of components) {
    const html = renderToStaticMarkup(element);
    assert.ok(html.includes('role="status"'), `${name} must include role="status"`);
    assert.ok(html.includes('aria-busy="true"'), `${name} must include aria-busy="true"`);
    assert.ok(html.includes('bg-[var(--skeleton-bg)]'), `${name} must use --skeleton-bg token`);
    assert.ok(html.includes('motion-reduce:animate-none'), `${name} must include motion-reduce:animate-none`);
  }

  // StatCardSkeleton uses Skeleton primitives and mts-surface-card
  const statHtml = renderToStaticMarkup(React.createElement(StatCardSkeleton));
  assert.ok(statHtml.includes('bg-[var(--skeleton-bg)]'));
  assert.ok(statHtml.includes('mts-surface-card'));

  // DamageOverviewCards renders inline skeletons instead of Loader2 while loading
  const damageCardsHtml = renderToStaticMarkup(
    React.createElement(DamageOverviewCards, { stats: null, loading: true, isElevated: true })
  );
  assert.ok(damageCardsHtml.includes('aria-busy="true"'));
  assert.ok(damageCardsHtml.includes('bg-[var(--skeleton-bg)]'));
  assert.doesNotMatch(damageCardsHtml, /animate-spin/);
});

test('Audited dashboard modules eliminate generic loading spinners and handle error fallbacks', () => {
  const overviewSrc = read('src/pages/dashboard/Overview.tsx');
  const dashboardSrc = read('src/pages/Dashboard.tsx');
  const appSrc = read('src/App.tsx');
  const techOverviewSrc = read('src/pages/technician/TechnicianOverview.tsx');
  const techRepairsSrc = read('src/pages/technician/TechnicianRepairs.tsx');
  const techTransfersSrc = read('src/pages/technician/TechnicianTransfers.tsx');
  const productsSrc = read('src/pages/dashboard/Products.tsx');
  const damageSrc = read('src/pages/dashboard/RepairRelatedDamage.tsx');
  const trackingSrc = read('src/pages/Tracking.tsx');
  const managerSrc = read('src/pages/dashboard/ManagerDashboard.tsx');
  const userCardsSrc = read('src/components/dashboard/UserOverviewCards.tsx');

  // Overview passes role and no longer returns bare null on !data
  assert.ok(overviewSrc.includes('<OverviewLoadingSkeleton role={user?.role} />'));
  assert.doesNotMatch(overviewSrc, /if\s*\(!data\)\s*\{\s*return\s+null;\s*\}/);

  // Dashboard & App route fallbacks use theme tokens and role="status"
  assert.ok(dashboardSrc.includes('role="status"') && dashboardSrc.includes('aria-busy="true"'));
  assert.ok(appSrc.includes('role="status"') && appSrc.includes('motion-reduce:animate-none'));

  // Products & Damage no longer render centered Loader2 loading screens
  assert.ok(productsSrc.includes('ProductsInventorySkeleton'));
  assert.doesNotMatch(productsSrc, /<Loader2 className="h-8 w-8 animate-spin text-primary"/);
  assert.ok(damageSrc.includes('RepairDamageRecordsSkeleton'));
  assert.doesNotMatch(damageSrc, /Retrieving repair-related damage records\.\.\./);

  // Technician pages track explicit errors and Attendance overview has skeleton gating
  assert.ok(techOverviewSrc.includes('attendanceOverview.loading') && techOverviewSrc.includes('overviewError'));
  assert.ok(techRepairsSrc.includes('fetchError') && techRepairsSrc.includes('Retry Loading Repairs'));
  assert.ok(techTransfersSrc.includes('fetchError') && techTransfersSrc.includes('Retry Loading Transfers'));

  // Manager dashboard & UserOverviewCards
  assert.ok(managerSrc.includes('ManagerWorkloadTrackerSkeleton'));
  assert.ok(userCardsSrc.includes('min-[400px]:grid-cols-3') && userCardsSrc.includes('motion-reduce:animate-none'));

  // Tracking skeleton includes device info & timeline trace sections
  assert.ok(trackingSrc.includes('Loading repair tracking details...') && trackingSrc.includes('lg:col-span-2'));
});
