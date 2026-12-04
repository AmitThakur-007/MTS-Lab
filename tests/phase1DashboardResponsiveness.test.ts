import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { buildCustomerContactLinks } from '../src/lib/nepalPhone.js';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf-8');

test('Phase 1 Dashboard Responsive Refactoring, Zero-Overflow & Repair Optimization Suite', async (t) => {
  await t.test('1. Global CSS & DashboardLayout enforce border-box, min-w-0, and overflow-x-clip without breaking sticky elements', () => {
    const css = read('src/index.css');
    assert.match(css, /box-sizing:\s*border-box/, 'index.css enforces border-box sizing');
    assert.match(css, /overflow-x:\s*clip/, 'html/body enforce overflow-x: clip cleanly');

    const layout = read('src/components/DashboardLayout.tsx');
    assert.match(layout, /overflow-x-clip overflow-y-hidden/, 'DashboardLayout shell uses overflow-x-clip');
    assert.match(layout, /<main className="flex-1 flex flex-col min-w-0 max-w-full/, 'Main column constrains min-w-0 and max-w-full');
    assert.match(layout, /isCollapsed \? "lg:p-7 xl:p-8" : "lg:p-5 xl:p-6"/, 'Main content spacing adapts when sidebar expands/collapses');
    assert.match(layout, /2xl:max-w-\[1600px\]/, 'Large-screen container max width preserved');

    const dialog = read('src/components/ui/dialog.tsx');
    assert.match(dialog, /max-h-\[88dvh\] sm:max-h-\[90dvh\]/, 'Shared Dialog uses dynamic viewport height units');
  });

  await t.test('2. Repairs page optimizes 9-column desktop layout, sidebar-aware table sizing, filter wrapping, and pagination', () => {
    const repairs = read('src/pages/dashboard/Repairs.tsx');

    assert.match(repairs, /useDashboardSidebar/, 'Repairs.tsx integrates sidebar collapse state');
    assert.match(repairs, /REPAIRS_PER_PAGE/, 'Repairs.tsx preserves global REPAIRS_PER_PAGE pagination');
    assert.match(repairs, /lg:table-fixed/, 'Desktop table enforces proportional lg:table-fixed layout');
    assert.doesNotMatch(repairs, /lg:overflow-x-visible/, 'Table wrapper avoids lg:overflow-x-visible page blowout');
    assert.doesNotMatch(repairs, /md:col-span-3/, 'Filter bar replaces md:col-span-3 overflow grid with fluid flex rows');
    assert.match(repairs, /flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2\.5 min-w-0/, 'Filter row 1 uses clean wrapping flex layout');
    assert.match(repairs, /whitespace-nowrap shrink-0/, 'Repair IDs preserve non-truncated single-line presentation');
    assert.match(repairs, /status: statusInfo\.label/, 'Repairs contact buttons pass status label to WhatsApp helper');

    const skeleton = read('src/components/common/SkeletonLoaders.tsx');
    assert.match(skeleton, /grid-cols-1 min-\[380px\]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5/, 'RepairsDashboardSkeleton matches Repairs KPI grid breakpoints');
  });

  await t.test('3. buildCustomerContactLinks produces status-aware WhatsApp messages while staying backward compatible', () => {
    const legacy = buildCustomerContactLinks({
      phone: '9843938135',
      customerName: 'Sushan Malakar',
      deviceName: 'Apple iPhone 14 Pro',
      repairNumber: 'MTS-2026-4301',
    });
    assert.equal(
      legacy.whatsappHref,
      `https://wa.me/9779843938135?text=${encodeURIComponent(
        'Namaste Sushan Malakar, regarding your Apple iPhone 14 Pro repair (#MTS-2026-4301), this is MTS LAB. Please contact us for further information.'
      )}`
    );

    const statusAware = buildCustomerContactLinks({
      phone: '9843938135',
      customerName: 'Sushan Malakar',
      deviceName: 'Apple iPhone 14 Pro',
      repairNumber: 'MTS-2026-4301',
      status: 'Ready for Pickup',
    });
    assert.equal(
      statusAware.whatsappHref,
      `https://wa.me/9779843938135?text=${encodeURIComponent(
        'Namaste Sushan Malakar, regarding your Apple iPhone 14 Pro repair (#MTS-2026-4301), your current repair status is Ready for Pickup. Thank you for choosing MTS LAB.'
      )}`
    );

    const drawer = read('src/components/repair/WorkorderDrawer.tsx');
    assert.match(drawer, /status:\s*statusMeta\.label/, 'WorkorderDrawer passes current status label to buildCustomerContactLinks');
  });

  await t.test('4. Charts and connected dashboard modules prevent shrink/overflow and support complete Dark Mode styling', () => {
    for (const chartFile of [
      'src/components/dashboard/overview/StatusDistributionChart.tsx',
      'src/components/dashboard/overview/RepairTrendsChart.tsx',
      'src/components/revenue/RevenueCharts.tsx',
    ]) {
      const src = read(chartFile);
      assert.match(src, /min-w-0/, `${chartFile} sets min-w-0 on chart containers`);
      assert.match(src, /overflow-hidden/, `${chartFile} bounds responsive SVG chart container`);
    }

    const detail = read('src/components/repair/RepairRecordDetail.tsx');
    assert.doesNotMatch(detail, /overflow-x-hidden/, 'RepairRecordDetail uses overflow-x-clip instead of overflow-x-hidden');
    assert.match(detail, /overflow-x-clip/, 'RepairRecordDetail applies overflow-x-clip');

    const settings = read('src/pages/dashboard/Settings.tsx');
    assert.match(settings, /className="mts-table-scroll"/, 'Settings login logs table uses shared mts-table-scroll wrapper');

    const revenue = read('src/pages/dashboard/Revenue.tsx');
    assert.match(revenue, /min-w-0 w-full/, 'Revenue root enforces min-w-0 w-full');
    assert.match(revenue, /dark:bg-slate-900[\s\S]*dark:border-slate-800/, 'Revenue includes Dark Mode surfaces');
    assert.match(revenue, /flex-wrap items-center gap-2 border-b/, 'Revenue navigation tabs wrap safely on narrow screens');

    const products = read('src/pages/dashboard/Products.tsx');
    assert.match(products, /mts-table-scroll/, 'Products table renders inside mts-table-scroll container');
    assert.match(products, /dark:bg-slate-900[\s\S]*dark:border-slate-800/, 'Products table and dialogs support Dark Mode');

    const inventory = read('src/pages/dashboard/Inventory.tsx');
    assert.match(inventory, /className="mts-table-scroll"/, 'Inventory table view uses mts-table-scroll wrapper');
    assert.match(inventory, /max-w-\[calc\(100vw-1rem\)\]/, 'Inventory batch selection bar caps width cleanly on mobile');
    assert.match(inventory, /dark:bg-slate-900[\s\S]*dark:border-slate-800/, 'Inventory cards/table support Dark Mode');

    const manager = read('src/pages/dashboard/ManagerDashboard.tsx');
    assert.match(manager, /min-w-0 w-full/, 'ManagerDashboard root enforces min-w-0 w-full');
    assert.match(manager, /mts-table-scroll/, 'ManagerDashboard table renders inside mts-table-scroll');
    assert.match(manager, /dark:bg-slate-900[\s\S]*dark:border-slate-800/, 'ManagerDashboard supports Dark Mode');
  });
});
