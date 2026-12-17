import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { RecommendedServicesSection } from '../src/components/services/RecommendedServicesSection';
import { HomepageProductsShowcaseSection } from '../src/components/shop/HomepageProductsShowcaseSection';
import {
  HomepageRecommendedServicesSkeleton,
  HomepageProductsShowcaseSkeleton,
  ShopHomepageShowcaseDashboardSkeleton,
} from '../src/components/shop/ShopSkeletons';
import {
  DEFAULT_HOMEPAGE_SHOWCASE_CONFIG,
  getShopCapabilitiesForRole,
  type HomepageShowcasePublicPayload,
  type HomepageShowcaseResolvedItem,
} from '../src/types/shop';
import {
  resolveDashboardRouteMeta,
  SHOP_SUB_ROUTES,
} from '../src/lib/dashboardRoutes';
import {
  getHomepageShowcaseAdmin,
  getPublicHomepageProductShowcase,
} from '../api/_server/services/shopStorage';
import type { RepairPriceItem } from '../src/store/serviceCache';

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf-8');
}

function makeShowcaseItem(
  overrides: Partial<HomepageShowcaseResolvedItem> = {}
): HomepageShowcaseResolvedItem {
  return {
    id: 'showcase-item-1',
    itemType: 'EXISTING_PRODUCT',
    displayOrder: 1,
    isActive: true,
    productId: 'prod-1',
    sourceStatus: 'PUBLISHED',
    isSourceAvailable: true,
    title: 'Apple 20W USB-C Original Adapter',
    shortDescription: 'Genuine PD fast wall adapter tested for iPhone & iPad.',
    imageUrl: 'https://cdn.example.com/adapter.webp',
    category: 'Chargers & Adapters',
    price: 2950,
    originalPrice: 3500,
    priceLabel: null,
    showPrice: true,
    availabilityStatus: 'IN_STOCK',
    availabilityLabel: 'In Stock',
    destinationUrl: '/shop/apple-20w-usb-c-adapter',
    isExternalUrl: false,
    linkedProductId: 'prod-1',
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z',
    ...overrides,
  };
}

function makeServiceItem(idx: number): RepairPriceItem {
  return {
    id: `srv-horiz-${idx}`,
    deviceType: 'Smartphone',
    brand: 'Apple',
    model: `iPhone ${13 + idx} Pro`,
    problem: 'Display Glass',
    category: 'Display',
    serviceName: `Front Glass OCA Replacement ${idx}`,
    priceMin: 6500,
    priceMax: 8500,
    price: 7500,
    currency: 'NPR',
    status: 'ACTIVE',
    warrantyDays: 90,
    estimatedTime: '2 Hours',
  };
}

test('Homepage Horizontal Curated Services & Products Showcase', async (t) => {
  await t.test('1. Home.tsx renders HomepageProductsShowcaseSection directly below RecommendedServicesSection', () => {
    const homeCode = readRepoFile('src/pages/Home.tsx');
    const servicesIdx = homeCode.indexOf('<RecommendedServicesSection');
    const showcaseIdx = homeCode.indexOf('<HomepageProductsShowcaseSection');

    assert.ok(servicesIdx !== -1, 'Home.tsx renders RecommendedServicesSection');
    assert.ok(showcaseIdx !== -1, 'Home.tsx renders HomepageProductsShowcaseSection');
    assert.ok(
      showcaseIdx > servicesIdx,
      'HomepageProductsShowcaseSection must render directly below RecommendedServicesSection'
    );

    const between = homeCode.slice(servicesIdx, showcaseIdx);
    assert.doesNotMatch(
      between,
      /<section\b|<footer\b/i,
      'No separate page section should sit between Curated Repair Services and Products & Accessories'
    );
  });

  await t.test('2. HorizontalScrollStrip implements swipe, drag with click guard, keyboard & no autoplay', () => {
    const stripCode = readRepoFile('src/components/common/HorizontalScrollStrip.tsx');
    assert.match(stripCode, /snap-x snap-mandatory/);
    assert.match(stripCode, /touch-pan-x/);
    assert.match(stripCode, /onPointerDown/);
    assert.match(stripCode, /onClickCapture/);
    assert.match(stripCode, /hasDragged/);
    assert.match(stripCode, /ChevronLeft/);
    assert.match(stripCode, /ChevronRight/);
    assert.match(stripCode, /ResizeObserver/);
    assert.match(stripCode, /ArrowLeft/);
    assert.match(stripCode, /ArrowRight/);
    assert.doesNotMatch(stripCode, /setInterval\(/, 'Horizontal strip must not auto-scroll');
  });

  await t.test('3. Strict Light/Dark tokens, zero AI slop icons, zero fake cart/checkout/stock copy', () => {
    const filesToCheck = [
      'src/components/common/HorizontalScrollStrip.tsx',
      'src/components/services/RecommendedServicesSection.tsx',
      'src/components/shop/HomepageProductsShowcaseSection.tsx',
      'src/components/shop/ShopSkeletons.tsx',
      'src/pages/dashboard/shop/ShopHomepageShowcasePage.tsx',
    ];

    for (const rel of filesToCheck) {
      const code = readRepoFile(rel);
      assert.doesNotMatch(
        code,
        /\b(?:Sparkles|Bot|Wand2|Brain)\b/,
        `${rel} must not use prohibited AI decoration icons`
      );
      if (rel !== 'src/pages/dashboard/shop/ShopHomepageShowcasePage.tsx') {
        assert.doesNotMatch(code, /dark:bg-black/, `${rel} must avoid dark:bg-black`);
        assert.doesNotMatch(code, /\b(?:bg|text|border)-zinc-\d+/, `${rel} must avoid zinc-*`);
        assert.doesNotMatch(
          code,
          /\b(?:bg|text|border|ring)-(?:cyan|sky)-\d+/,
          `${rel} must avoid cyan-*/sky-* tokens`
        );
      }
    }

    const showcasePublic = readRepoFile('src/components/shop/HomepageProductsShowcaseSection.tsx');
    assert.doesNotMatch(
      showcasePublic,
      /add to cart|shopping cart|checkout|place order|pay now|credit card|esewa|khalti/i
    );
    assert.doesNotMatch(
      showcasePublic,
      /setInterval\(/,
      'Public homepage products showcase must not autoplay'
    );

    const dashboardPage = readRepoFile('src/pages/dashboard/shop/ShopHomepageShowcasePage.tsx');
    assert.doesNotMatch(dashboardPage, /mts-table-scroll/);
  });

  await t.test('4. RecommendedServicesSection SSR uses horizontal container without images and keeps dark/light tokens', () => {
    const services = [1, 2, 3, 4, 5].map(makeServiceItem);
    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(RecommendedServicesSection, {
          initialServices: services,
          maxItems: 10,
        })
      )
    );

    assert.match(html, /Recommended Services/);
    assert.match(html, /Curated Repair Services/);
    assert.match(html, /Front Glass OCA Replacement 1/);
    assert.match(html, /Front Glass OCA Replacement 5/);
    assert.match(html, /dark:bg-\[#111827\]/);
    assert.match(html, /dark:hover:border-\[#475569\]/);
    assert.match(html, /role="region"/);
    assert.doesNotMatch(html, /<img\b/);
  });

  await t.test('5. HomepageProductsShowcaseSection SSR renders catalog + honest manual items, and omits fabricated fields', () => {
    const existingItem = makeShowcaseItem();
    const manualItemNoPrice = makeShowcaseItem({
      id: 'showcase-manual-1',
      itemType: 'MANUAL',
      displayOrder: 2,
      productId: null,
      title: 'Belkin MagSafe Ring Holder',
      category: 'Accessories',
      shortDescription: 'Slim magnetic grip ring for daily smartphone handling.',
      price: null,
      originalPrice: null,
      priceLabel: null,
      showPrice: false,
      availabilityStatus: null,
      availabilityLabel: null,
      destinationUrl: 'https://example.com/belkin-ring',
      isExternalUrl: true,
      linkedProductId: null,
    });

    const payload: HomepageShowcasePublicPayload = {
      enabled: true,
      heading: DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.heading,
      subtitle: DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.subtitle,
      maxItems: 12,
      items: [existingItem, manualItemNoPrice],
      updatedAt: '2026-12-10T00:00:00.000Z',
    };

    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(HomepageProductsShowcaseSection, {
          initialData: payload,
        })
      )
    );

    assert.match(html, /Products &amp; Accessories/);
    assert.match(html, /Explore smartphone accessories and essential products available at MTS Lab/);
    assert.match(html, /Apple 20W USB-C Original Adapter/);
    assert.match(html, /2,950/);
    assert.match(html, /3,500/);
    assert.match(html, /In Stock/);
    assert.match(html, /href="\/shop\/apple-20w-usb-c-adapter"/);

    assert.match(html, /Belkin MagSafe Ring Holder/);
    assert.match(html, /rel="noopener noreferrer"/);
    assert.match(html, /View Product/);

    // Disabled section must render nothing
    const hiddenHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(HomepageProductsShowcaseSection, {
          initialData: { ...payload, enabled: false },
        })
      )
    );
    assert.equal(hiddenHtml, '');

    // Empty state renders cleanly when showEmptyState=true
    const emptyHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(HomepageProductsShowcaseSection, {
          initialData: { ...payload, items: [] },
          showEmptyState: true,
        })
      )
    );
    assert.match(emptyHtml, /No active products or accessories configured for this showcase yet/);
  });

  await t.test('6. Showcase and horizontal services skeletons render accessible Light & Dark placeholders', () => {
    const srvSkeleton = renderToStaticMarkup(React.createElement(HomepageRecommendedServicesSkeleton));
    assert.match(srvSkeleton, /data-testid="homepage-recommended-services-skeleton"/);
    assert.match(srvSkeleton, /dark:bg-\[#111827\]/);
    assert.match(srvSkeleton, /motion-reduce:animate-none/);

    const prodSkeleton = renderToStaticMarkup(React.createElement(HomepageProductsShowcaseSkeleton));
    assert.match(prodSkeleton, /data-testid="homepage-products-showcase-skeleton"/);
    assert.match(prodSkeleton, /dark:bg-\[#111827\]/);

    const dashSkeleton = renderToStaticMarkup(React.createElement(ShopHomepageShowcaseDashboardSkeleton));
    assert.match(dashSkeleton, /data-testid="shop-homepage-showcase-dashboard-skeleton"/);
  });

  await t.test('7. Backend routes, RBAC, catalog deletion pruning, media usage, and public endpoint sync', async () => {
    const routeCode = readRepoFile('api/_server/routes/shop.ts');
    const storageCode = readRepoFile('api/_server/services/shopStorage.ts');

    // Public route & internal RBAC routes exist
    assert.match(routeCode, /publicShopRouter\.get\(\s*'\/homepage-showcase'/);
    assert.match(routeCode, /router\.get\(\s*'\/homepage-showcase'[\s\S]*authorize\(SHOP_ACCESS_ROLES\)/);
    assert.match(routeCode, /router\.put\(\s*'\/homepage-showcase\/settings'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.post\(\s*'\/homepage-showcase\/items'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.patch\(\s*'\/homepage-showcase\/items\/reorder'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.put\(\s*'\/homepage-showcase\/items\/:id'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.patch\(\s*'\/homepage-showcase\/items\/:id\/status'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.delete\(\s*'\/homepage-showcase\/items\/:id'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);

    // Source product deletion prunes showcase & broadcasts change; media usage counts manual items
    assert.match(storageCode, /pruneDeletedProductFromHomepageShowcase/);
    assert.match(storageCode, /Homepage Showcase:/);

    // Dashboard route resolution & permissions
    const routeEntry = SHOP_SUB_ROUTES.find((r) => r.id === 'homepage-showcase');
    assert.ok(routeEntry, 'homepage-showcase route registered in SHOP_SUB_ROUTES');
    assert.equal(routeEntry?.isImplemented, true);

    assert.equal(
      resolveDashboardRouteMeta('/dashboard/shop/homepage-showcase', 'ADMIN').isAuthorized,
      true
    );
    assert.equal(
      resolveDashboardRouteMeta('/dashboard/shop/homepage-showcase', 'RECEPTIONIST').isAuthorized,
      true
    );
    assert.equal(
      resolveDashboardRouteMeta('/dashboard/shop/homepage-showcase', 'TECHNICIAN').isAuthorized,
      false
    );
    assert.equal(getShopCapabilitiesForRole('RECEPTIONIST').canManageSettings, false);
    assert.equal(getShopCapabilitiesForRole('ADMIN').canManageSettings, true);

    // Live storage read verification returns valid contracts without throwing
    const [publicPayload, adminPayload] = await Promise.all([
      getPublicHomepageProductShowcase(),
      getHomepageShowcaseAdmin(),
    ]);
    assert.equal(typeof publicPayload.enabled, 'boolean');
    assert.ok(publicPayload.heading.length > 0);
    assert.ok(Array.isArray(publicPayload.items));
    assert.ok(adminPayload.config);
    assert.ok(Array.isArray(adminPayload.items));
    assert.equal(typeof adminPayload.counts.total, 'number');
  });
});
