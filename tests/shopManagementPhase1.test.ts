import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import {
  getShopCapabilitiesForRole,
  slugifyShopText,
} from '../src/types/shop';
import {
  SHOP_SUB_ROUTES,
  SHOP_MANAGEMENT_ROLES,
  SHOP_ADMIN_ROLES,
  resolveDashboardRouteMeta,
  isDashboardNavItemActive,
} from '../src/lib/dashboardRoutes';

test('Shop Management Phase 1 — Schema, RBAC, Sidebar, Responsive Tables, Skeletons & Storefront', async (t) => {
  const root = process.cwd();
  const prismaSchema = fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf-8');
  const sqlMigrationPath = path.join(root, 'supabase/migrations/20261208_shop_management_phase1.sql');
  const sqlMigration = fs.existsSync(sqlMigrationPath)
    ? fs.readFileSync(sqlMigrationPath, 'utf-8')
    : '';
  const shopRouteCode = fs.readFileSync(path.join(root, 'api/_server/routes/shop.ts'), 'utf-8');
  const legacyProductRouteCode = fs.readFileSync(
    path.join(root, 'api/_server/routes/products.ts'),
    'utf-8'
  );
  const storageCode = fs.readFileSync(
    path.join(root, 'api/_server/services/shopStorage.ts'),
    'utf-8'
  );
  const layoutCode = fs.readFileSync(path.join(root, 'src/components/DashboardLayout.tsx'), 'utf-8');
  const dashboardCode = fs.readFileSync(path.join(root, 'src/pages/Dashboard.tsx'), 'utf-8');
  const productsPageCode = fs.readFileSync(
    path.join(root, 'src/pages/dashboard/shop/ShopProductsPage.tsx'),
    'utf-8'
  );
  const categoriesPageCode = fs.readFileSync(
    path.join(root, 'src/pages/dashboard/shop/ShopCategoriesPage.tsx'),
    'utf-8'
  );
  const skeletonsCode = fs.readFileSync(
    path.join(root, 'src/components/shop/ShopSkeletons.tsx'),
    'utf-8'
  );
  const sharedSkeletonsCode = fs.readFileSync(
    path.join(root, 'src/components/common/SkeletonLoaders.tsx'),
    'utf-8'
  );
  const shopPublicCode = fs.readFileSync(path.join(root, 'src/pages/Shop.tsx'), 'utf-8');

  await t.test('1. Database schema & idempotent migration define ShopCategory, ShopMedia, and extended Product fields', () => {
    assert.match(prismaSchema, /model ShopCategory \{/);
    assert.match(prismaSchema, /model ShopMedia \{/);
    assert.match(prismaSchema, /model Product \{[\s\S]*galleryImagesJson[\s\S]*specificationsJson[\s\S]*availabilityStatus[\s\S]*status/);
    if (sqlMigration) {
      assert.match(sqlMigration, /CREATE TABLE IF NOT EXISTS (public\.)?"ShopCategory"/);
      assert.match(sqlMigration, /CREATE TABLE IF NOT EXISTS (public\.)?"ShopMedia"/);
      assert.match(sqlMigration, /ALTER TABLE (public\.)?"Product"/);
      assert.match(sqlMigration, /ADD COLUMN IF NOT EXISTS "slug"/);
      assert.match(sqlMigration, /ADD COLUMN IF NOT EXISTS "specificationsJson"/);
    }
  });

  await t.test('2. Role-based capabilities accurately separate SUPER_ADMIN/ADMIN, RECEPTIONIST, and unauthorized roles', () => {
    const superCaps = getShopCapabilitiesForRole('superadmin');
    assert.equal(superCaps.canAccessShopDashboard, true);
    assert.equal(superCaps.canPublishProducts, true);
    assert.equal(superCaps.canManageCategories, true);
    assert.equal(superCaps.canDeleteProducts, true);
    assert.equal(superCaps.canDeleteMedia, true);
    assert.equal(superCaps.canManageSettings, true);

    const adminCaps = getShopCapabilitiesForRole('ADMIN');
    assert.equal(adminCaps.canAccessShopDashboard, true);
    assert.equal(adminCaps.canPublishProducts, true);
    assert.equal(adminCaps.canManageCategories, true);

    const recCaps = getShopCapabilitiesForRole('RECEPTIONIST');
    assert.equal(recCaps.canAccessShopDashboard, true);
    assert.equal(recCaps.canViewProducts, true);
    assert.equal(recCaps.canCreateProducts, true);
    assert.equal(recCaps.canEditPermittedProducts, true);
    assert.equal(recCaps.canViewCategories, true);
    assert.equal(recCaps.canUploadMedia, true);
    assert.equal(recCaps.canEditMediaMetadata, true);
    assert.equal(recCaps.canPublishProducts, false);
    assert.equal(recCaps.canArchiveProducts, false);
    assert.equal(recCaps.canDeleteProducts, false);
    assert.equal(recCaps.canManageCategories, false);
    assert.equal(recCaps.canDeleteCategories, false);
    assert.equal(recCaps.canDeleteMedia, false);
    assert.equal(recCaps.canManageBanners, false);
    assert.equal(recCaps.canManageSettings, false);

    const techCaps = getShopCapabilitiesForRole('TECHNICIAN');
    assert.equal(techCaps.canAccessShopDashboard, false);
    const managerCaps = getShopCapabilitiesForRole('MANAGER');
    assert.equal(managerCaps.canAccessShopDashboard, false);
  });

  await t.test('3. Backend routes enforce Shop RBAC & public visibility guarantees', () => {
    assert.match(shopRouteCode, /authorize\(SHOP_ACCESS_ROLES\)/);
    assert.match(shopRouteCode, /authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(shopRouteCode, /status\(403\)/);
    assert.match(shopRouteCode, /publicOnly:\s*true/);
    assert.match(legacyProductRouteCode, /listShopProducts\(/);
    assert.match(storageCode, /p\.status === 'PUBLISHED'/);
    assert.match(storageCode, /slug .* already in use/i);
    assert.match(storageCode, /linked product/i);
  });

  await t.test('4. Shop Management sidebar navigation has exact 15 entries across 5 groups in exact order & collapsed flyout', () => {
    assert.deepEqual([...SHOP_MANAGEMENT_ROLES], ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST']);
    assert.deepEqual([...SHOP_ADMIN_ROLES], ['SUPER_ADMIN', 'ADMIN']);

    const expectedOrder = [
      { group: 'Overview', label: 'Shop Overview', path: '/dashboard/shop/overview' },
      { group: 'Storefront Management', label: 'Banner Management', path: '/dashboard/shop/banners' },
      { group: 'Storefront Management', label: 'Homepage Sections', path: '/dashboard/shop/homepage-sections' },
      { group: 'Storefront Management', label: 'Homepage Product Showcase', path: '/dashboard/shop/homepage-showcase' },
      { group: 'Storefront Management', label: 'Product Categories', path: '/dashboard/shop/categories' },
      { group: 'Storefront Management', label: 'Product Management', path: '/dashboard/shop/products' },
      { group: 'Storefront Management', label: 'Product Images / Media Library', path: '/dashboard/shop/media' },
      { group: 'Search & Discovery', label: 'SEO Management', path: '/dashboard/shop/seo' },
      { group: 'Search & Discovery', label: 'AEO & Structured Data', path: '/dashboard/shop/aeo' },
      { group: 'Search & Discovery', label: 'Sitemap & Robots.txt', path: '/dashboard/shop/sitemap' },
      { group: 'Search & Discovery', label: 'URL & Redirect Management', path: '/dashboard/shop/redirects' },
      { group: 'Customer Enquiries', label: 'Product Enquiries', path: '/dashboard/shop/enquiries' },
      { group: 'Customer Enquiries', label: 'WhatsApp Enquiry Settings', path: '/dashboard/shop/whatsapp' },
      { group: 'Store Configuration', label: 'Shop Settings', path: '/dashboard/shop/settings' },
      { group: 'Store Configuration', label: 'Storefront Preview', path: '/dashboard/shop/preview' },
    ];

    assert.equal(SHOP_SUB_ROUTES.length, 15);
    SHOP_SUB_ROUTES.forEach((route, idx) => {
      assert.equal(route.group, expectedOrder[idx].group);
      assert.equal(route.label, expectedOrder[idx].label);
      assert.equal(route.path, expectedOrder[idx].path);
    });

    assert.match(layoutCode, /name:\s*'Shop Management'/);
    assert.match(layoutCode, /data-testid="collapsed-shop-flyout"/);
    assert.match(layoutCode, /shop-management-sidebar-submenu/);
    assert.match(dashboardCode, /path="shop\/products"/);
    assert.match(dashboardCode, /path="shop\/categories"/);
    assert.match(dashboardCode, /path="shop\/media"/);
  });

  await t.test('5. Route resolver enforces role authorization & active nav state for Shop routes', () => {
    const resolvedAdmin = resolveDashboardRouteMeta('/dashboard/shop/settings', 'ADMIN');
    assert.equal(resolvedAdmin.isKnownRoute, true);
    assert.equal(resolvedAdmin.isAuthorized, true);
    assert.equal(resolvedAdmin.parentTitle, 'Shop Management');

    const resolvedRecProducts = resolveDashboardRouteMeta('/dashboard/shop/products', 'RECEPTIONIST');
    assert.equal(resolvedRecProducts.isAuthorized, true);
    assert.equal(isDashboardNavItemActive('/dashboard/shop', '/dashboard/shop/products', 'RECEPTIONIST'), true);
    assert.equal(isDashboardNavItemActive('/dashboard/shop/products', '/dashboard/shop/products', 'RECEPTIONIST'), true);

    const resolvedRecSettings = resolveDashboardRouteMeta('/dashboard/shop/settings', 'RECEPTIONIST');
    assert.equal(resolvedRecSettings.isAuthorized, false);
    assert.equal(resolvedRecSettings.title, 'Access Restricted');
  });

  await t.test('6. Product & Category tables enforce exact column headers and zero horizontal-sliding wrapper classes', () => {
    const expectedProductHeaders = [
      'IMAGE',
      'PRODUCT TITLE',
      'SKU',
      'CATEGORY',
      'BRAND / MODEL',
      'PRICE',
      'AVAILABILITY',
      'STATUS',
      'UPDATED',
      'ACTIONS',
    ];
    expectedProductHeaders.forEach((col) => {
      assert.ok(productsPageCode.includes(`>${col}<`), `Product desktop table includes header ${col}`);
    });
    assert.doesNotMatch(productsPageCode, /mts-table-scroll/, 'Product table must not use horizontal scroll container');
    assert.match(productsPageCode, /shop-products-mobile-cards/);
    assert.match(productsPageCode, /shop-products-tablet-table/);
    assert.match(productsPageCode, /shop-products-desktop-table/);

    const expectedCategoryHeaders = [
      'IMAGE',
      'CATEGORY',
      'SLUG',
      'PRODUCT COUNT',
      'STATUS',
      'DISPLAY ORDER',
      'ACTIONS',
    ];
    expectedCategoryHeaders.forEach((col) => {
      assert.ok(categoriesPageCode.includes(`>${col}<`), `Category desktop table includes header ${col}`);
    });
    assert.doesNotMatch(categoriesPageCode, /mts-table-scroll/, 'Category table must not use horizontal scroll container');
    assert.match(categoriesPageCode, /shop-categories-mobile-cards/);
    assert.match(categoriesPageCode, /shop-categories-tablet-table/);
    assert.match(categoriesPageCode, /shop-categories-desktop-table/);
  });

  await t.test('7. Dedicated Light/Dark Skeleton Loaders & Public Storefront enquiry-only compatibility', () => {
    [
      'ShopNavLoadingSkeleton',
      'ShopOverviewSkeleton',
      'ShopProductsListSkeleton',
      'ShopProductFormSkeleton',
      'ShopCategoriesListSkeleton',
      'ShopMediaLibrarySkeleton',
      'ShopProductDetailPreviewSkeleton',
    ].forEach((name) => {
      assert.ok(skeletonsCode.includes(`export function ${name}`), `Defines ${name}`);
      assert.ok(sharedSkeletonsCode.includes(name), `Re-exports ${name}`);
    });

    assert.match(shopPublicCode, /formatNPR/);
    assert.doesNotMatch(shopPublicCode, /showPublicPrice|Reserve on WhatsApp|Enquire on WhatsApp/);
    assert.match(shopPublicCode, /View Details/);
    assert.equal(slugifyShopText('iPhone 15 Pro OLED Display!'), 'iphone-15-pro-oled-display');
  });
});
