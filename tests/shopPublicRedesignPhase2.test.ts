import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildShopProductSearchHaystack,
  matchesShopProductSearch,
} from '../api/_server/services/shopStorage';
import type { ShopProductRecord } from '../src/types/shop';

function makeSampleProduct(overrides: Partial<ShopProductRecord> = {}): ShopProductRecord {
  return {
    id: 'prod-1',
    name: 'iPhone 15 Pro OLED Display Assembly',
    slug: 'iphone-15-pro-oled-display-assembly',
    sku: 'MTS-IP15P-OLED',
    categoryId: 'cat-disp',
    category: 'Displays',
    brand: 'Apple',
    model: 'iPhone 15 Pro (A2848 / A3101)',
    shortDescription: 'Soft OLED replacement display panel',
    fullDescription: 'Factory tested ProMotion 120Hz OLED screen.',
    description: 'Factory tested ProMotion 120Hz OLED screen.',
    price: 18500,
    discountPrice: null,
    priceLabel: null,
    showPublicPrice: true,
    availabilityStatus: 'IN_STOCK',
    stockQuantity: 4,
    trackStock: true,
    imageUrl: null,
    galleryImages: [],
    specifications: {
      deviceCompatibility: 'iPhone 15 Pro A2848, A3101, A3102',
      qualityGrade: 'Refurbished Original Pull',
      condition: 'New Lab Tested',
      packageContents: 'Display Assembly + Waterproof Seal',
      items: [
        { name: 'Panel Technology', value: 'LTPO Super Retina XDR OLED' },
        { name: 'Refresh Rate', value: '120Hz ProMotion' },
        { name: 'Part Code', value: 'OLED-A3101-REV2' },
      ],
    },
    status: 'PUBLISHED',
    isFeatured: true,
    isBestSeller: false,
    rating: 4.8,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

test('Phase 2 — MTS Lab Public Shop Light/Dark, UX & Backend Search/Filter Upgrades', async (t) => {
  const root = process.cwd();
  const shopCode = fs.readFileSync(path.join(root, 'src/pages/Shop.tsx'), 'utf-8');
  const shopHeaderCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopHeader.tsx'), 'utf-8');
  const heroBannerCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopHeroFourBanner.tsx'), 'utf-8');
  const drawerCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopMobileDrawer.tsx'), 'utf-8');
  const pdpCode = fs.readFileSync(path.join(root, 'src/pages/ShopProductDetailPage.tsx'), 'utf-8');
  const skeletonsCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopSkeletons.tsx'), 'utf-8');
  const storageCode = fs.readFileSync(path.join(root, 'api/_server/services/shopStorage.ts'), 'utf-8');
  const routesCode = fs.readFileSync(path.join(root, 'api/_server/routes/shop.ts'), 'utf-8');

  await t.test('1. Shop Sections follow Four-Banner Hero -> Products -> Recommended Services -> Devices order with Light/Dark surfaces', () => {
    const heroIdx = shopCode.indexOf('<ShopHeroFourBanner');
    const productsIdx = shopCode.indexOf('id="shop-products-grid"');
    const recommendedIdx = shopCode.indexOf('<RecommendedServicesSection');
    const devicesIdx = shopCode.indexOf('id="browse-devices"');
    assert.ok(heroIdx > 0 && productsIdx > heroIdx, 'Shop Products Grid must appear after Four-Banner Hero');
    assert.ok(recommendedIdx > productsIdx, 'Recommended Services must appear in its own section after Shop Products');
    assert.ok(devicesIdx > recommendedIdx, 'Browse Devices must appear after Recommended Services');

    const storefrontSkeleton = skeletonsCode.match(/export function ShopPublicStorefrontSkeleton[\s\S]*?export function ShopProductProfileSkeleton/);
    assert.ok(storefrontSkeleton, 'ShopPublicStorefrontSkeleton must exist');
    const heroSkelPos = storefrontSkeleton[0].indexOf('<ShopHeroCarouselSkeleton />');
    const catSkelPos = storefrontSkeleton[0].indexOf('<ShopCategoryListingSkeleton');
    assert.ok(
      heroSkelPos > 0 && catSkelPos > heroSkelPos,
      'Storefront skeleton must render ShopHeroCarouselSkeleton BEFORE ShopCategoryListingSkeleton'
    );
    assert.doesNotMatch(
      skeletonsCode.match(/export function ShopHeroCarouselSkeleton[\s\S]*?export function ShopFilterSortBarSkeleton/)?.[0] || '',
      /bg-\[#081018\]|bg-\[#0b121c\]/,
      'ShopHeroCarouselSkeleton must adapt to Light and Dark mode cleanly'
    );
  });

  await t.test('2. Live ShopHeader search bar + AbortController + Retry UI', () => {
    assert.match(shopHeaderCode, /Search in smartphones and iPhones\.\.\./);
    assert.match(shopHeaderCode, /new AbortController\(\)/);
    assert.match(shopCode, /new AbortController\(\)/, 'Shop catalog fetching must cancel stale requests with AbortController');
    assert.match(shopCode, /loadError/, 'Shop storefront must surface an error banner with Retry action');
    assert.match(shopCode, /Retry Loading/, 'Shop error UI must render a Retry action');
    assert.match(pdpCode, /loadError/, 'Product detail page must distinguish transient load errors from 404');
  });

  await t.test('3. Right-side mobile drawer, hero touch swipe, 2-col mobile grid & 4/5-col desktop grid', () => {
    assert.match(drawerCode, /shop-mobile-drawer/);
    assert.match(heroBannerCode, /onTouchStart=\{handleTouchStart\}/);
    assert.match(heroBannerCode, /onTouchEnd=\{handleTouchEnd\}/);
    assert.match(shopCode, /grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5/);
  });

  await t.test('4. Backend multi-token & spec search plus model/price range filtering and dedup hydration', () => {
    const prod = makeSampleProduct();
    const haystack = buildShopProductSearchHaystack(prod);
    assert.ok(haystack.includes('oled-a3101-rev2'), 'Spec item values must be indexed for search');
    assert.ok(haystack.includes('refurbished original pull'), 'Quality grade must be indexed for search');

    assert.equal(matchesShopProductSearch(prod, 'iphone 15 oled'), true);
    assert.equal(matchesShopProductSearch(prod, 'ltpo 120hz apple'), true);
    assert.equal(matchesShopProductSearch(prod, 'a3101-rev2 waterproof'), true);
    assert.equal(matchesShopProductSearch(prod, 'galaxy s24 battery'), false);

    assert.match(storageCode, /schemaCapabilityDetectPromise/);
    assert.match(storageCode, /snapshotHydrationPromise/);
    assert.match(storageCode, /skipProductCounts\?: boolean/);
    assert.match(storageCode, /availableModels/);
    assert.match(storageCode, /priceRange/);
    assert.match(routesCode, /req\.query\.limit \? Number\(req\.query\.limit\) : undefined/);
  });
});
