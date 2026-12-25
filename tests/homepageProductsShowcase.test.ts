import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { RecommendedServicesSection } from '../src/components/services/RecommendedServicesSection';
import {
  HomepageProductsShowcaseSection,
  HomepageShowcaseSectionView,
  ShowcaseStaticSlotsBlock,
} from '../src/components/shop/HomepageProductsShowcaseSection';
import {
  HomepageRecommendedServicesSkeleton,
  HomepageProductsShowcaseSkeleton,
  HomepageGridSectionSkeleton,
  HomepageStaticSlotsSkeleton,
  HomepageShowcaseStackSkeleton,
  ShopHomepageShowcaseDashboardSkeleton,
} from '../src/components/shop/ShopSkeletons';
import {
  DEFAULT_HOMEPAGE_SHOWCASE_CONFIG,
  getShopCapabilitiesForRole,
  type HomepageShowcasePublicPayload,
  type HomepageShowcaseResolvedItem,
  type HomepageShowcaseResolvedSection,
  type HomepageStaticSlotRecord,
} from '../src/types/shop';
import {
  resolveDashboardRouteMeta,
  SHOP_SUB_ROUTES,
} from '../src/lib/dashboardRoutes';
import {
  getHomepageShowcaseAdmin,
  getPublicHomepageProductShowcase,
  createHomepageShowcaseSection,
  updateHomepageShowcaseSection,
  duplicateHomepageShowcaseSection,
  reorderHomepageShowcaseSections,
  deleteHomepageShowcaseSection,
  addItemsToHomepageShowcaseSection,
  deleteItemFromHomepageShowcaseSection,
  createHomepageStaticSlot,
  updateHomepageStaticSlot,
  reorderHomepageStaticSlots,
  deleteHomepageStaticSlot,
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
      'src/components/shop/ShopShowcaseModals.tsx',
      'src/pages/dashboard/shop/ShopHomepageShowcasePage.tsx',
    ];

    for (const rel of filesToCheck) {
      const code = readRepoFile(rel);
      assert.doesNotMatch(
        code,
        /\b(?:Sparkles|Bot|Wand2|Brain)\b/,
        `${rel} must not use prohibited AI decoration icons`
      );
      if (
        rel !== 'src/pages/dashboard/shop/ShopHomepageShowcasePage.tsx' &&
        rel !== 'src/components/shop/ShopShowcaseModals.tsx'
      ) {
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
    assert.match(html, /bg-\[var\(--surface\)\]/);
    assert.match(html, /hover:border-\[var\(--line-strong\)\]/);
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
    assert.match(srvSkeleton, /bg-\[var\(--surface\)\]/);
    assert.match(srvSkeleton, /motion-reduce:animate-none/);

    const prodSkeleton = renderToStaticMarkup(React.createElement(HomepageProductsShowcaseSkeleton));
    assert.match(prodSkeleton, /data-testid="homepage-products-showcase-skeleton"/);
    assert.match(prodSkeleton, /bg-\[var\(--surface\)\]/);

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

    // Source product deletion prunes showcase & broadcasts change; media usage counts section & manual items
    assert.match(storageCode, /pruneDeletedProductFromHomepageShowcase/);
    assert.match(storageCode, /Homepage Showcase \(/);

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
    assert.ok(Array.isArray(adminPayload.sections));
    assert.ok(Array.isArray(adminPayload.staticSlots));
    assert.equal(typeof adminPayload.counts.total, 'number');
    assert.equal(typeof adminPayload.counts.totalSections, 'number');
    assert.equal(typeof adminPayload.counts.staticSlots, 'number');
  });

  await t.test('8. Section Builder SSR renders multiple Product & Service sections (Horizontal & Grid) + Static Slots', () => {
    const productItem = makeShowcaseItem();
    const serviceExistingItem = makeShowcaseItem({
      id: 'srv-showcase-1',
      itemType: 'EXISTING_SERVICE',
      itemKind: 'SERVICE',
      productId: null,
      serviceId: 'rp-101',
      title: 'Original OLED Screen Replacement',
      category: 'Display',
      brand: 'Apple',
      model: 'iPhone 15 Pro',
      deviceType: 'Smartphone',
      estimatedTime: '2 Hours',
      shortDescription: 'Factory calibrated OLED assembly with True Tone transfer.',
      imageUrl: null,
      price: 28500,
      originalPrice: 32000,
      priceType: 'STARTING_FROM',
      priceLabel: null,
      showPrice: true,
      availabilityStatus: null,
      availabilityLabel: null,
      destinationUrl: '/services/apple-iphone-15-pro-original-oled-screen-replacement-rp-101',
      isExternalUrl: false,
      linkedProductId: null,
    });
    const serviceInspectionItem = makeShowcaseItem({
      id: 'srv-showcase-2',
      itemType: 'MANUAL',
      itemKind: 'SERVICE',
      productId: null,
      serviceId: null,
      title: 'Logic Board Micro-Soldering',
      category: 'Motherboard',
      brand: 'Apple',
      model: 'MacBook Pro M2',
      deviceType: 'Laptop',
      shortDescription: 'Board-level schematic diagnostics and IC rework.',
      imageUrl: 'https://cdn.example.com/microsoldering.webp',
      price: null,
      originalPrice: null,
      priceType: 'ON_INSPECTION',
      priceLabel: 'On Inspection',
      showPrice: true,
      availabilityStatus: null,
      availabilityLabel: null,
      destinationUrl: '/services',
      isExternalUrl: false,
      linkedProductId: null,
    });

    const horizontalProductsSection: HomepageShowcaseResolvedSection = {
      id: 'sec-prod-horiz',
      title: 'Featured iPhone Accessories',
      subtitle: 'Curated cases, adapters, and cables.',
      sectionType: 'PRODUCTS',
      layout: 'HORIZONTAL',
      contentSource: 'MIXED',
      displayOrder: 1,
      maxItems: 12,
      isActive: true,
      isPublished: true,
      ctaLabel: 'Browse Shop',
      ctaUrl: '/shop',
      items: [productItem],
      counts: {
        total: 1,
        active: 1,
        existingProducts: 1,
        existingServices: 0,
        manualItems: 0,
        unavailableSource: 0,
      },
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
    };

    const gridServicesSection: HomepageShowcaseResolvedSection = {
      id: 'sec-srv-grid',
      title: 'Popular Precision Repairs',
      subtitle: 'Component-level smartphone and laptop repairs.',
      sectionType: 'SERVICES',
      layout: 'GRID',
      contentSource: 'MIXED',
      displayOrder: 2,
      maxItems: 8,
      isActive: true,
      isPublished: true,
      ctaLabel: 'All Repair Prices',
      ctaUrl: '/services',
      items: [serviceExistingItem, serviceInspectionItem],
      counts: {
        total: 2,
        active: 2,
        existingProducts: 0,
        existingServices: 1,
        manualItems: 1,
        unavailableSource: 0,
      },
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
    };

    const staticSlots: HomepageStaticSlotRecord[] = [
      {
        id: 'slot-1',
        name: 'MTS Repair Warranty Promise',
        heading: 'Transparent 90-Day Lab Warranty',
        description: 'Zero hidden fees and precision diagnostics at New Road.',
        imageUrl: 'https://cdn.example.com/warranty-slot.webp',
        mobileImageUrl: 'https://cdn.example.com/warranty-slot-mobile.webp',
        altText: 'MTS Lab warranty promise graphic',
        destinationUrl: '/services',
        isExternalUrl: false,
        displayOrder: 1,
        isActive: true,
        isPublished: true,
        createdAt: '2026-12-10T00:00:00.000Z',
        updatedAt: '2026-12-10T00:00:00.000Z',
      },
      {
        id: 'slot-draft',
        name: 'Unpublished Draft Slot',
        heading: 'Should Not Render Publicly',
        description: null,
        imageUrl: 'https://cdn.example.com/draft-slot.webp',
        mobileImageUrl: null,
        altText: 'Draft slot',
        destinationUrl: null,
        isExternalUrl: false,
        displayOrder: 2,
        isActive: true,
        isPublished: false,
        createdAt: '2026-12-10T00:00:00.000Z',
        updatedAt: '2026-12-10T00:00:00.000Z',
      },
    ];

    const multiSectionPayload: HomepageShowcasePublicPayload = {
      enabled: true,
      heading: horizontalProductsSection.title,
      subtitle: horizontalProductsSection.subtitle,
      maxItems: 12,
      items: [productItem],
      sections: [horizontalProductsSection, gridServicesSection],
      staticSlots,
      updatedAt: '2026-12-10T00:00:00.000Z',
    };

    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(HomepageProductsShowcaseSection, {
          initialData: multiSectionPayload,
        })
      )
    );

    assert.match(html, /Featured iPhone Accessories/);
    assert.match(html, /data-testid="homepage-showcase-section-horizontal"/);
    assert.match(html, /Popular Precision Repairs/);
    assert.match(html, /data-testid="homepage-showcase-section-grid"/);
    assert.match(html, /data-testid="homepage-showcase-grid"/);
    assert.match(html, /Original OLED Screen Replacement/);
    assert.match(html, /Logic Board Micro-Soldering/);
    assert.match(html, /On Inspection/);
    assert.match(html, /Transparent 90-Day Lab Warranty/);
    assert.match(html, /object-contain/);
    assert.doesNotMatch(html, /Should Not Render Publicly/);

    // Static slots render AFTER showcase sections
    const gridIdx = html.indexOf('Popular Precision Repairs');
    const slotIdx = html.indexOf('Transparent 90-Day Lab Warranty');
    assert.ok(gridIdx !== -1 && slotIdx > gridIdx, 'Static slots render below showcase sections');

    // Grid, Static Slot & Stack Skeletons render cleanly
    const gridSkeleton = renderToStaticMarkup(React.createElement(HomepageGridSectionSkeleton));
    assert.match(gridSkeleton, /data-testid="homepage-grid-section-skeleton"/);
    assert.match(gridSkeleton, /bg-\[var\(--surface\)\]/);

    const slotSkeleton = renderToStaticMarkup(React.createElement(HomepageStaticSlotsSkeleton));
    assert.match(slotSkeleton, /data-testid="homepage-static-slots-skeleton"/);

    const stackSkeleton = renderToStaticMarkup(React.createElement(HomepageShowcaseStackSkeleton));
    assert.match(stackSkeleton, /data-testid="homepage-showcase-stack-skeleton"/);

    // Direct view assertions
    const singleGridHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(HomepageShowcaseSectionView, {
          section: gridServicesSection,
          failedImageKeys: new Set(),
          onImageError: () => {},
        })
      )
    );
    assert.match(singleGridHtml, /data-testid="homepage-showcase-service-card"/);

    const staticBlockHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(ShowcaseStaticSlotsBlock, {
          slots: [staticSlots[0]],
          failedImageKeys: new Set(),
          onImageError: () => {},
        })
      )
    );
    assert.match(staticBlockHtml, /data-testid="homepage-static-slots-container"/);
  });

  await t.test('9. Section Builder backend routes, RBAC, and RepairPrices live cache sync wiring', () => {
    const routeCode = readRepoFile('api/_server/routes/shop.ts');
    const repairPriceRouteCode = readRepoFile('api/_server/routes/repairPrices.ts');
    const storageCode = readRepoFile('api/_server/services/shopStorage.ts');

    // Section & Static Slot admin RBAC routes
    assert.match(routeCode, /router\.get\(\s*'\/homepage-showcase\/services'[\s\S]*authorize\(SHOP_ACCESS_ROLES\)/);
    assert.match(routeCode, /router\.post\(\s*'\/homepage-showcase\/sections'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.patch\(\s*'\/homepage-showcase\/sections\/reorder'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.put\(\s*'\/homepage-showcase\/sections\/:sectionId'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.post\(\s*'\/homepage-showcase\/sections\/:sectionId\/duplicate'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.delete\(\s*'\/homepage-showcase\/sections\/:sectionId'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.post\(\s*'\/homepage-showcase\/sections\/:sectionId\/items'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.patch\(\s*'\/homepage-showcase\/sections\/:sectionId\/items\/reorder'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.put\(\s*'\/homepage-showcase\/sections\/:sectionId\/items\/:itemId'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.patch\(\s*'\/homepage-showcase\/sections\/:sectionId\/items\/:itemId\/status'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.delete\(\s*'\/homepage-showcase\/sections\/:sectionId\/items\/:itemId'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.post\(\s*'\/homepage-showcase\/static-slots'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.patch\(\s*'\/homepage-showcase\/static-slots\/reorder'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.put\(\s*'\/homepage-showcase\/static-slots\/:slotId'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);
    assert.match(routeCode, /router\.delete\(\s*'\/homepage-showcase\/static-slots\/:slotId'[\s\S]*authorize\(SHOP_ADMIN_ROLES\)/);

    // Live sync wiring across repairPrices -> shop cache
    assert.match(repairPriceRouteCode, /registerRepairServicesLoaderForShowcase/);
    assert.match(routeCode, /onRepairPricesChanged/);
    assert.match(storageCode, /Homepage Static Slot:/);

    // Verify exported storage helper signatures exist
    assert.equal(typeof createHomepageShowcaseSection, 'function');
    assert.equal(typeof updateHomepageShowcaseSection, 'function');
    assert.equal(typeof duplicateHomepageShowcaseSection, 'function');
    assert.equal(typeof reorderHomepageShowcaseSections, 'function');
    assert.equal(typeof deleteHomepageShowcaseSection, 'function');
    assert.equal(typeof addItemsToHomepageShowcaseSection, 'function');
    assert.equal(typeof deleteItemFromHomepageShowcaseSection, 'function');
    assert.equal(typeof createHomepageStaticSlot, 'function');
    assert.equal(typeof updateHomepageStaticSlot, 'function');
    assert.equal(typeof reorderHomepageStaticSlots, 'function');
    assert.equal(typeof deleteHomepageStaticSlot, 'function');
  });
});
