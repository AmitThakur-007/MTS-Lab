import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getOrganizationJsonLd,
  getWebSiteJsonLd,
  getShopStorefrontJsonLd,
  getShopProductJsonLd,
  applyProductSeoTemplate,
  buildDefaultShopProductSeo,
  validateShopProductSeoAeo,
  SITE_URL,
} from '../src/lib/seo';
import {
  DEFAULT_WHATSAPP_ENQUIRY_TEMPLATE,
  buildShopWhatsAppEnquiryPayload,
  getShopCapabilitiesForRole,
} from '../src/types/shop';
import { SHOP_SUB_ROUTES, resolveDashboardRouteMeta } from '../src/lib/dashboardRoutes';
import { normalizeShopRedirectPath } from '../api/_server/services/shopStorage';

test('Shop Management Phase 3 — SEO, AEO, Redirects, Sitemap, Robots.txt & All 14 Dashboard Modules', async (t) => {
  const root = process.cwd();
  const prismaSchema = fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf-8');
  const sqlMigrationPath = path.join(root, 'supabase/migrations/20261209_shop_seo_aeo_phase3.sql');
  const sqlMigration = fs.existsSync(sqlMigrationPath)
    ? fs.readFileSync(sqlMigrationPath, 'utf-8')
    : '';
  const shopRouteCode = fs.readFileSync(path.join(root, 'api/_server/routes/shop.ts'), 'utf-8');
  const storageCode = fs.readFileSync(path.join(root, 'api/_server/services/shopStorage.ts'), 'utf-8');
  const seoRouteCode = fs.readFileSync(path.join(root, 'api/_server/routes/seo.ts'), 'utf-8');
  const dashboardCode = fs.readFileSync(path.join(root, 'src/pages/Dashboard.tsx'), 'utf-8');
  const commandPaletteCode = fs.readFileSync(path.join(root, 'src/components/common/CommandPalette.tsx'), 'utf-8');
  const shopPublicCode = fs.readFileSync(path.join(root, 'src/pages/Shop.tsx'), 'utf-8');
  const productDetailCode = fs.readFileSync(path.join(root, 'src/pages/ShopProductDetailPage.tsx'), 'utf-8');
  const whatsappBtnCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopWhatsAppButton.tsx'), 'utf-8');
  const productDialogCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopProductFormDialog.tsx'), 'utf-8');
  const skeletonsCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopSkeletons.tsx'), 'utf-8');
  const sharedSkeletonsCode = fs.readFileSync(path.join(root, 'src/components/common/SkeletonLoaders.tsx'), 'utf-8');

  const phase3DashboardFiles = [
    'ShopHomepageSectionsPage.tsx',
    'ShopHomepageShowcasePage.tsx',
    'ShopSeoManagementPage.tsx',
    'ShopAeoStructuredDataPage.tsx',
    'ShopSitemapRobotsPage.tsx',
    'ShopRedirectsPage.tsx',
    'ShopWhatsappSettingsPage.tsx',
    'ShopSettingsPage.tsx',
  ];

  await t.test('1. Prisma schema & SQL migration define Product SEO/AEO columns, ShopSettings, and ShopRedirect', () => {
    [
      'seoTitle',
      'seoMetaDescription',
      'seoCanonicalUrl',
      'focusKeyword',
      'secondaryKeywords',
      'ogTitle',
      'ogDescription',
      'ogImageUrl',
      'noIndex',
      'aeoDirectAnswer',
      'aeoFaqsJson',
    ].forEach((col) => {
      assert.ok(prismaSchema.includes(col), `Prisma schema defines ${col}`);
      if (sqlMigration) {
        assert.ok(sqlMigration.includes(col), `SQL migration defines ${col}`);
      }
    });

    assert.match(prismaSchema, /model ShopSettings \{/);
    assert.match(prismaSchema, /model ShopRedirect \{/);
    if (sqlMigration) {
      assert.match(sqlMigration, /CREATE TABLE IF NOT EXISTS (public\.)?"ShopSettings"/);
      assert.match(sqlMigration, /CREATE TABLE IF NOT EXISTS (public\.)?"ShopRedirect"/);
    }
  });

  await t.test('2. JSON-LD & AEO builders generate valid, honest structured data without fabricated claims', () => {
    const org = getOrganizationJsonLd();
    const website = getWebSiteJsonLd();
    const storefrontSchemas = getShopStorefrontJsonLd();
    assert.equal(org['@type'], 'Organization');
    assert.equal(website['@type'], 'WebSite');
    assert.equal(storefrontSchemas.length, 4);

    // Without price & without FAQs -> BreadcrumbList + Product only, zero Offer, zero FAQPage, zero aggregateRating
    const unpricedJsonLd = getShopProductJsonLd({
      name: 'Genuine iPhone 14 Pro Charging Flex',
      slug: 'genuine-iphone-14-pro-charging-flex',
      brand: 'Apple',
      model: 'iPhone 14 Pro',
      showPublicPrice: false,
      price: 3500,
    });
    assert.equal(unpricedJsonLd.length, 2);
    assert.equal((unpricedJsonLd[1] as Record<string, unknown>).offers, undefined);
    assert.equal((unpricedJsonLd[1] as Record<string, unknown>).aggregateRating, undefined);
    assert.equal((unpricedJsonLd[1] as Record<string, unknown>).review, undefined);

    // With showPublicPrice=true & valid FAQs -> includes Offer and FAQPage
    const fullJsonLd = getShopProductJsonLd({
      name: 'Original Samsung S24 Ultra OLED Display',
      slug: 'original-samsung-s24-ultra-oled-display',
      brand: 'Samsung',
      model: 'S24 Ultra',
      showPublicPrice: true,
      price: 28500,
      specifications: {
        deviceCompatibility: 'Galaxy S24 Ultra (SM-S928)',
        qualityGrade: 'Service Pack Original',
      },
      aeoFaqs: [
        {
          question: 'Is lab fitting available at MTS Lab New Road?',
          answer: 'Yes, contact MTS Lab via WhatsApp to schedule installation.',
        },
        {
          question: 'Incomplete FAQ without answer should be ignored',
          answer: '   ',
        },
      ],
    });
    assert.equal(fullJsonLd.length, 3);
    assert.ok((fullJsonLd[1] as Record<string, unknown>).offers);
    assert.ok(Array.isArray((fullJsonLd[1] as Record<string, unknown>).additionalProperty));
    assert.equal((fullJsonLd[2] as Record<string, unknown>)['@type'], 'FAQPage');
    assert.equal(((fullJsonLd[2] as Record<string, unknown>).mainEntity as unknown[]).length, 1);
  });

  await t.test('3. Product SEO defaults, templates & advisory validation work deterministically', () => {
    const templated = applyProductSeoTemplate('{productName} ({category}) | MTS Lab', {
      name: 'Type-C 65W GaN Charger',
      category: 'Chargers',
    });
    assert.equal(templated, 'Type-C 65W GaN Charger (Chargers) | MTS Lab');

    const defaults = buildDefaultShopProductSeo({
      name: 'iPhone 15 Pro OLED Display',
      slug: 'iphone-15-pro-oled-display',
      brand: 'Apple',
      model: 'iPhone 15 Pro',
      showPublicPrice: true,
      price: 32000,
    });
    assert.equal(defaults.seoCanonicalUrl, `${SITE_URL}/shop/iphone-15-pro-oled-display`);
    assert.ok(defaults.seoTitle.length > 10 && defaults.seoTitle.length <= 68);
    assert.ok(defaults.aeoDirectAnswer.includes('WhatsApp'));

    const sparseReport = validateShopProductSeoAeo({
      name: 'USB Cable',
      slug: 'usb-cable',
    });
    assert.ok(sparseReport.advisoryScore < 70);
    assert.ok(sparseReport.issues.length >= 3);
  });

  await t.test('4. Redirect path normalizer, loop protection & robots.txt security rules are enforced', () => {
    assert.equal(normalizeShopRedirectPath('https://www.mobiletechnologystation.com.np/shop/old-item/'), '/shop/old-item');
    assert.equal(normalizeShopRedirectPath('shop/USB-Cable/?utm=1'), '/shop/usb-cable?utm=1');
    assert.equal(normalizeShopRedirectPath('javascript:alert(1)'), null);
    assert.equal(normalizeShopRedirectPath('//evil.example.com/shop'), null);

    assert.match(storageCode, /assertNoRedirectLoop/);
    assert.match(storageCode, /upsertAutoSlugRedirect/);
    assert.match(storageCode, /Disallow: \/dashboard/);
    assert.match(storageCode, /Disallow: \/login/);
    assert.match(storageCode, /Disallow: \/api\//);
    assert.match(storageCode, /buildDynamicRobotsTxt/);
    assert.match(seoRouteCode, /generateDynamicSitemapSnapshot/);
    assert.match(seoRouteCode, /resolveShopRedirect/);
    assert.match(seoRouteCode, /res\.status\(404\)/);
  });

  await t.test('5. Custom WhatsApp template builder & RBAC guard all Phase 3 routes', () => {
    const customPayload = buildShopWhatsAppEnquiryPayload({
      productName: 'Anker 100W Cable',
      productSlug: 'anker-100w-cable',
      sku: 'MTS-ANK-100',
      whatsappNumber: '9779800001111',
      messageTemplate: 'Ask about {productName} ({sku}) at {productUrl}',
    });
    assert.ok(customPayload.whatsappUrl.startsWith('https://wa.me/9779800001111?text='));
    assert.ok(customPayload.message.includes('Anker 100W Cable (MTS-ANK-100)'));
    assert.ok(DEFAULT_WHATSAPP_ENQUIRY_TEMPLATE.includes('{productName}'));

    assert.equal(getShopCapabilitiesForRole('RECEPTIONIST').canManageSettings, false);
    assert.equal(getShopCapabilitiesForRole('ADMIN').canManageSettings, true);
    assert.equal(resolveDashboardRouteMeta('/dashboard/shop/seo', 'RECEPTIONIST').isAuthorized, true);
    assert.equal(resolveDashboardRouteMeta('/dashboard/shop/settings', 'RECEPTIONIST').isAuthorized, false);
    assert.equal(resolveDashboardRouteMeta('/dashboard/shop/whatsapp', 'RECEPTIONIST').isAuthorized, false);
    assert.equal(resolveDashboardRouteMeta('/dashboard/shop/seo', 'ADMIN').isAuthorized, true);
    assert.equal(resolveDashboardRouteMeta('/dashboard/shop/redirects', 'ADMIN').isAuthorized, true);

    assert.match(shopRouteCode, /publicShopRouter\.get\('\/config'/);
    assert.match(shopRouteCode, /router\.put\(\s*'\/seo'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(shopRouteCode, /router\.post\(\s*'\/redirects'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(shopRouteCode, /router\.put\(\s*'\/whatsapp-settings'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
  });

  await t.test('6. All 15 Shop sub-routes are marked implemented, mounted, and wired cleanly', () => {
    assert.equal(SHOP_SUB_ROUTES.length, 15);
    for (const route of SHOP_SUB_ROUTES) {
      assert.equal(route.isImplemented, true, `${route.id} must have isImplemented=true`);
    }

    [
      'shop/homepage-sections',
      'shop/homepage-showcase',
      'shop/seo',
      'shop/aeo',
      'shop/sitemap',
      'shop/redirects',
      'shop/whatsapp',
      'shop/settings',
    ].forEach((routePath) => {
      assert.ok(dashboardCode.includes(`path="${routePath}"`), `Dashboard mounts ${routePath}`);
      assert.ok(commandPaletteCode.includes(`/dashboard/${routePath}`), `CommandPalette indexes ${routePath}`);
    });
  });

  await t.test('7. Responsive UI, advisory labels, zero cart/checkout UI, and all 23 Shop skeletons exist', () => {
    for (const fileName of phase3DashboardFiles) {
      const code = fs.readFileSync(path.join(root, 'src/pages/dashboard/shop', fileName), 'utf-8');
      assert.doesNotMatch(code, /mts-table-scroll/, `${fileName} must not use horizontal mts-table-scroll`);
    }

    const seoPageCode = fs.readFileSync(path.join(root, 'src/pages/dashboard/shop/ShopSeoManagementPage.tsx'), 'utf-8');
    assert.match(seoPageCode, /Advisory Only/i);
    assert.match(productDialogCode, /id:\s*'seo'[\s\S]*activeTab === 'seo'/);
    assert.match(productDialogCode, /Advisory Only/i);

    const publicCombined = `${shopPublicCode}\n${productDetailCode}\n${whatsappBtnCode}`;
    assert.doesNotMatch(publicCombined, /add to cart|shopping cart|checkout|place order|pay now|credit card|esewa|khalti/i);
    assert.match(productDetailCode, /FAQPage|Frequently Asked Questions/);
    assert.match(productDetailCode, /Quick Answer &amp; Lab Summary/);

    const all23Skeletons = [
      'ShopNavLoadingSkeleton',
      'ShopOverviewSkeleton',
      'ShopProductsListSkeleton',
      'ShopProductFormSkeleton',
      'ShopCategoriesListSkeleton',
      'ShopMediaLibrarySkeleton',
      'ShopProductDetailPreviewSkeleton',
      'ShopBannersListSkeleton',
      'ShopEnquiriesListSkeleton',
      'ShopStorefrontPreviewSkeleton',
      'ShopPublicStorefrontSkeleton',
      'ShopProductProfileSkeleton',
      'ShopHomepageSectionsSkeleton',
      'ShopSeoManagementSkeleton',
      'ShopAeoStructuredDataSkeleton',
      'ShopSitemapRobotsSkeleton',
      'ShopRedirectsListSkeleton',
      'ShopWhatsappSettingsSkeleton',
      'ShopSettingsSkeleton',
      'ShopCategoryListingSkeleton',
      'ShopSearchResultsSkeleton',
      'ShopProductGridSkeleton',
      'ShopProductGallerySkeleton',
      'HomepageRecommendedServicesSkeleton',
      'HomepageProductsShowcaseSkeleton',
      'ShopHomepageShowcaseDashboardSkeleton',
    ];
    for (const name of all23Skeletons) {
      assert.ok(skeletonsCode.includes(`export function ${name}`), `Defines ${name}`);
      assert.ok(sharedSkeletonsCode.includes(name), `Re-exports ${name}`);
    }
  });
});
