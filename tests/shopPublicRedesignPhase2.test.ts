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
  const pdpCode = fs.readFileSync(path.join(root, 'src/pages/ShopProductDetailPage.tsx'), 'utf-8');
  const skeletonsCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopSkeletons.tsx'), 'utf-8');
  const storageCode = fs.readFileSync(path.join(root, 'api/_server/services/shopStorage.ts'), 'utf-8');
  const routesCode = fs.readFileSync(path.join(root, 'api/_server/routes/shop.ts'), 'utf-8');

  await t.test('1. Hero, Promo & Skeleton follow exact Banner-First order with Light/Dark unified surfaces', () => {
    const bannerIdx = shopCode.indexOf('aria-label="Shop Promotional Banner"');
    const searchIdx = shopCode.indexOf('aria-label="Product Search"');
    const categoriesIdx = shopCode.indexOf('aria-label="Product Categories"');
    const catalogIdx = shopCode.indexOf('id="shop-catalog-section"');
    assert.ok(bannerIdx > 0 && searchIdx > bannerIdx, 'Promotional Banner must appear BEFORE Product Search');
    assert.ok(categoriesIdx > searchIdx, 'Product Categories must appear directly AFTER Product Search');
    assert.ok(catalogIdx > categoriesIdx, 'Filters and Product Showcase must appear AFTER Product Categories');

    const heroSection = shopCode.slice(bannerIdx, searchIdx);
    assert.doesNotMatch(
      heroSection,
      /bg-\[#081018\]|bg-\[#0b121c\]/,
      'Hero banner must use Light/Dark theme-adaptive ground, not hardcoded dark slab #081018/#0b121c'
    );
    assert.doesNotMatch(
      heroSection,
      /via-slate-100\/92|to-slate-100\/10|from-slate-100/,
      'Hero banner must never wash out product photography with white translucent gradients in Light Mode'
    );
    assert.match(heroSection, /dark:hidden/, 'Light Mode scrim must stay isolated from Dark Mode');
    assert.match(heroSection, /hidden dark:block/, 'Dark Mode scrim must stay preserved and isolated from Light Mode');
    assert.doesNotMatch(
      heroSection,
      /via-\[#0b0f17\]\/88|via-42%|to-\[#0b0f17\]\/10/,
      'Dark Mode hero scrim must fade to transparent before the center-right product area instead of dimming the device'
    );
    assert.match(heroSection, /bg-slate-100/, 'Hero banner frame adapts to Light Mode surface cleanly');

    const promoSection = shopCode.match(/aria-label="Category Promotional Campaign"[\s\S]*?sectionEnabled\.guarantee/);
    assert.ok(promoSection, 'Promo banner section must exist');
    assert.doesNotMatch(
      promoSection[0],
      /bg-\[#081018\]|bg-\[#0b121c\]/,
      'Promo banner must use Light/Dark theme-adaptive ground'
    );
    assert.doesNotMatch(
      promoSection[0],
      /via-slate-100\/92|to-slate-100\/10|from-slate-100/,
      'Promo banner must never wash out product photography in Light Mode'
    );
    assert.doesNotMatch(
      promoSection[0],
      /via-\[#0b0f17\]\/88|via-42%|to-\[#0b0f17\]\/10/,
      'Dark Mode promo scrim must fade to transparent before the center-right product area'
    );

    const storefrontSkeleton = skeletonsCode.match(/export function ShopPublicStorefrontSkeleton[\s\S]*?export function ShopProductProfileSkeleton/);
    assert.ok(storefrontSkeleton, 'ShopPublicStorefrontSkeleton must exist');
    const heroSkelPos = storefrontSkeleton[0].indexOf('<ShopHeroCarouselSkeleton />');
    const searchSkelPos = storefrontSkeleton[0].indexOf('<ShopSearchBarSkeleton />');
    assert.ok(
      heroSkelPos > 0 && searchSkelPos > heroSkelPos,
      'Storefront skeleton must render ShopHeroCarouselSkeleton BEFORE ShopSearchBarSkeleton'
    );
    assert.doesNotMatch(
      skeletonsCode.match(/export function ShopHeroCarouselSkeleton[\s\S]*?export function ShopFilterSortBarSkeleton/)?.[0] || '',
      /bg-\[#081018\]|bg-\[#0b121c\]/,
      'ShopHeroCarouselSkeleton must adapt to Light and Dark mode cleanly'
    );
  });

  await t.test('2. Single authoritative search bar (immediate commit + debounce) + AbortController + Retry UI', () => {
    const searchInputs = shopCode.match(/type="search"/g) || [];
    assert.equal(searchInputs.length, 1, 'Should render a single authoritative search input');
    assert.match(shopCode, /committedSearch/, 'Search submission must commit immediately on Enter/Search click');
    assert.match(shopCode, /handleClearSearch/, 'Clear search must reset input and committed query immediately');
    assert.doesNotMatch(
      shopCode,
      /Filter by keyword, device model, brand, or SKU\.\.\./,
      'Duplicate catalog toolbar search input must be removed'
    );

    assert.match(shopCode, /new AbortController\(\)/, 'Shop catalog fetching must cancel stale requests with AbortController');
    assert.match(shopCode, /catalogRequestSeqRef/, 'Shop catalog fetching must guard against out-of-order responses');
    assert.match(shopCode, /catalogError/, 'Shop storefront must surface an error banner with Retry action');
    assert.match(shopCode, /Retry/, 'Shop error UI must render a Retry action');
    assert.match(pdpCode, /loadError/, 'Product detail page must distinguish transient load errors from 404');
  });

  await t.test('3. Responsive mobile filter drawer, hero touch swipe, keyboard navigation, 4-col desktop grid & numbered pagination', () => {
    assert.match(shopCode, /mobileFilterDrawerOpen/);
    assert.match(shopCode, /onTouchStart=\{handleHeroTouchStart\}/);
    assert.match(shopCode, /onTouchEnd=\{handleHeroTouchEnd\}/);
    assert.match(shopCode, /onKeyDown=\{handleHeroKeyDown\}/);
    assert.match(shopCode, /xl:grid-cols-4/);
    assert.match(shopCode, /paginationPages/);
    assert.match(shopCode, /activeFilterChips/);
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
