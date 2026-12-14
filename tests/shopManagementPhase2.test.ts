import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  sanitizeShopCtaUrl,
  isShopBannerCurrentlyEligible,
  buildShopWhatsAppEnquiryPayload,
  getShopCapabilitiesForRole,
} from '../src/types/shop';
import {
  SHOP_SUB_ROUTES,
  resolveDashboardRouteMeta,
} from '../src/lib/dashboardRoutes';
import { getShopProductJsonLd } from '../src/lib/seo';

test('Shop Management Phase 2 — Storefront Showcase, Banners, Product Profiles & WhatsApp Enquiries', async (t) => {
  const root = process.cwd();
  const prismaSchema = fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf-8');
  const sqlMigrationPath = path.join(root, 'supabase/migrations/20261208_shop_management_phase2.sql');
  const sqlMigration = fs.existsSync(sqlMigrationPath)
    ? fs.readFileSync(sqlMigrationPath, 'utf-8')
    : '';
  const shopRouteCode = fs.readFileSync(path.join(root, 'api/_server/routes/shop.ts'), 'utf-8');
  const storageCode = fs.readFileSync(path.join(root, 'api/_server/services/shopStorage.ts'), 'utf-8');
  const seoRouteCode = fs.readFileSync(path.join(root, 'api/_server/routes/seo.ts'), 'utf-8');
  const appCode = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf-8');
  const dashboardCode = fs.readFileSync(path.join(root, 'src/pages/Dashboard.tsx'), 'utf-8');
  const layoutCode = fs.readFileSync(path.join(root, 'src/components/DashboardLayout.tsx'), 'utf-8');
  const shopPublicCode = fs.readFileSync(path.join(root, 'src/pages/Shop.tsx'), 'utf-8');
  const productDetailCode = fs.readFileSync(path.join(root, 'src/pages/ShopProductDetailPage.tsx'), 'utf-8');
  const whatsappBtnCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopWhatsAppButton.tsx'), 'utf-8');
  const bannersPageCode = fs.readFileSync(path.join(root, 'src/pages/dashboard/shop/ShopBannersPage.tsx'), 'utf-8');
  const enquiriesPageCode = fs.readFileSync(path.join(root, 'src/pages/dashboard/shop/ShopEnquiriesPage.tsx'), 'utf-8');
  const previewPageCode = fs.readFileSync(path.join(root, 'src/pages/dashboard/shop/ShopStorefrontPreviewPage.tsx'), 'utf-8');
  const skeletonsCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopSkeletons.tsx'), 'utf-8');
  const sharedSkeletonsCode = fs.readFileSync(path.join(root, 'src/components/common/SkeletonLoaders.tsx'), 'utf-8');

  await t.test('1. Phase 2 schema & idempotent migration define ShopBanner and ShopEnquiry', () => {
    assert.match(prismaSchema, /model ShopBanner \{/);
    assert.match(prismaSchema, /model ShopEnquiry \{/);
    if (sqlMigration) {
      assert.match(sqlMigration, /CREATE TABLE IF NOT EXISTS (public\.)?"ShopBanner"/);
      assert.match(sqlMigration, /CREATE TABLE IF NOT EXISTS (public\.)?"ShopEnquiry"/);
    }
  });

  await t.test('2. URL sanitizer, banner schedule eligibility & WhatsApp enquiry payload helpers enforce security and format', () => {
    assert.equal(sanitizeShopCtaUrl('/shop?category=displays'), '/shop?category=displays');
    assert.equal(sanitizeShopCtaUrl('https://wa.me/9779869276668'), 'https://wa.me/9779869276668');
    assert.equal(sanitizeShopCtaUrl('javascript:alert(1)'), null);
    assert.equal(sanitizeShopCtaUrl('data:text/html,<script>'), null);
    assert.equal(sanitizeShopCtaUrl('//evil.example.com'), null);

    const now = new Date('2026-12-08T12:00:00Z');
    assert.equal(isShopBannerCurrentlyEligible({ status: 'ACTIVE', startsAt: null, endsAt: null }, now), true);
    assert.equal(isShopBannerCurrentlyEligible({ status: 'INACTIVE', startsAt: null, endsAt: null }, now), false);
    assert.equal(
      isShopBannerCurrentlyEligible({ status: 'ACTIVE', startsAt: '2026-12-09T00:00:00Z', endsAt: null }, now),
      false
    );
    assert.equal(
      isShopBannerCurrentlyEligible({ status: 'ACTIVE', startsAt: null, endsAt: '2026-12-07T00:00:00Z' }, now),
      false
    );

    const payload = buildShopWhatsAppEnquiryPayload({
      productName: 'iPhone 15 Pro OLED Display',
      productSlug: 'iphone-15-pro-oled-display',
      sku: 'MTS-IP15P-OLED',
      customEnquiryMessage: 'Please share warranty terms.',
    });
    assert.ok(payload.whatsappUrl.startsWith('https://wa.me/9779869276668?text='));
    assert.equal(payload.productUrl, 'https://www.mobiletechnologystation.com.np/shop/iphone-15-pro-oled-display');
    assert.match(payload.message, /iPhone 15 Pro OLED Display/);
    assert.match(payload.message, /MTS-IP15P-OLED/);
  });

  await t.test('3. Strict Non-Transactional Showcase: zero cart, checkout, payment, or online order UI', () => {
    const combined = `${shopPublicCode}\n${productDetailCode}\n${whatsappBtnCode}`;
    const shopTypesCode = fs.readFileSync(path.join(root, 'src/types/shop.ts'), 'utf-8');
    assert.doesNotMatch(combined, /add to cart|shopping cart|checkout|place order|pay now|credit card|esewa|khalti/i);
    assert.match(`${whatsappBtnCode}\n${shopTypesCode}`, /https:\/\/wa\.me\//);
    assert.match(whatsappBtnCode, /buildShopWhatsAppEnquiryPayload/);
    assert.match(whatsappBtnCode, /\/api\/public\/shop\/enquiries\/track/);
  });

  await t.test('4. RBAC & Backend API routes properly guard banners, enquiries, preview, and public publishing', () => {
    const adminCaps = getShopCapabilitiesForRole('ADMIN');
    assert.equal(adminCaps.canManageBanners, true);
    assert.equal(adminCaps.canViewEnquiries, true);

    const recCaps = getShopCapabilitiesForRole('RECEPTIONIST');
    assert.equal(recCaps.canManageBanners, false);
    assert.equal(recCaps.canViewEnquiries, true);
    assert.equal(recCaps.canUpdateEnquiries, true);

    assert.match(shopRouteCode, /publicShopRouter\.get\('\/catalog'/);
    assert.match(shopRouteCode, /publicShopRouter\.get\('\/banners'/);
    assert.match(shopRouteCode, /publicShopRouter\.post\('\/enquiries\/track'/);
    assert.match(shopRouteCode, /router\.post\(\s*'\/banners'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(shopRouteCode, /router\.get\(\s*'\/enquiries'[\s\S]*authorize\(SHOP_ACCESS_ROLES\)/);
    assert.match(shopRouteCode, /router\.get\(\s*'\/preview'[\s\S]*authorize\(SHOP_ACCESS_ROLES\)/);
    assert.match(storageCode, /getPublicShopProductDetail/);
    assert.match(storageCode, /queryPublicShopCatalog/);
  });

  await t.test('5. Routes, Sidebar Implementation Badges & Public Profile Page + SEO/Sitemap are wired', () => {
    const bannersRoute = SHOP_SUB_ROUTES.find((r) => r.id === 'banners');
    const enquiriesRoute = SHOP_SUB_ROUTES.find((r) => r.id === 'enquiries');
    const previewRoute = SHOP_SUB_ROUTES.find((r) => r.id === 'preview');
    assert.equal(bannersRoute?.isImplemented, true);
    assert.equal(enquiriesRoute?.isImplemented, true);
    assert.equal(previewRoute?.isImplemented, true);

    assert.equal(resolveDashboardRouteMeta('/dashboard/shop/banners', 'RECEPTIONIST').isAuthorized, false);
    assert.equal(resolveDashboardRouteMeta('/dashboard/shop/banners', 'ADMIN').isAuthorized, true);
    assert.equal(resolveDashboardRouteMeta('/dashboard/shop/enquiries', 'RECEPTIONIST').isAuthorized, true);
    assert.equal(resolveDashboardRouteMeta('/dashboard/shop/preview', 'RECEPTIONIST').isAuthorized, true);

    assert.match(dashboardCode, /path="shop\/banners"/);
    assert.match(dashboardCode, /path="shop\/enquiries"/);
    assert.match(dashboardCode, /path="shop\/preview"/);
    assert.match(layoutCode, /!child\.isImplemented/);
    assert.match(appCode, /path="\/shop\/:slug"/);
    assert.match(seoRouteCode, /\/shop\/:slug/);
    assert.match(seoRouteCode, /listShopProducts\(\{ publicOnly: true \}\)/);

    const jsonLd = getShopProductJsonLd({
      name: 'Samsung S24 Ultra Battery',
      slug: 'samsung-s24-ultra-battery',
      brand: 'Samsung',
      category: 'Batteries',
      showPublicPrice: true,
      price: 4500,
    });
    assert.equal(jsonLd.length, 2);
    assert.equal(jsonLd[1]['@type'], 'Product');
  });

  await t.test('6. Phase 2 Dashboard Pages & Public Storefront avoid horizontal slide tables & define all Light/Dark skeletons', () => {
    assert.doesNotMatch(bannersPageCode, /mts-table-scroll/);
    assert.doesNotMatch(enquiriesPageCode, /mts-table-scroll/);
    assert.match(bannersPageCode, /shop-banners-mobile-cards/);
    assert.match(enquiriesPageCode, /shop-enquiries-mobile-cards/);
    assert.match(previewPageCode, /includeDrafts/);
    assert.match(productDetailCode, /Product Unavailable/);

    [
      'ShopBannersListSkeleton',
      'ShopEnquiriesListSkeleton',
      'ShopStorefrontPreviewSkeleton',
      'ShopPublicStorefrontSkeleton',
      'ShopProductProfileSkeleton',
    ].forEach((name) => {
      assert.ok(skeletonsCode.includes(`export function ${name}`), `Defines ${name}`);
      assert.ok(sharedSkeletonsCode.includes(name), `Re-exports ${name}`);
    });
  });
});
