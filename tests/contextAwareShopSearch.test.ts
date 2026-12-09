import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildShopProductSearchHaystack,
  matchesShopProductSearch,
  scoreShopProductSearchRelevance,
} from '../api/_server/services/shopStorage';
import type { ShopProductRecord } from '../src/types/shop';

function makeProduct(overrides: Partial<ShopProductRecord> = {}): ShopProductRecord {
  return {
    id: 'prod-1',
    name: 'iPhone 16 Pro Max OLED Display Assembly',
    slug: 'iphone-16-pro-max-oled-display',
    sku: 'MTS-IP16PM-DISP',
    categoryId: 'cat-disp',
    category: 'Displays',
    brand: 'Apple',
    model: 'iPhone 16 Pro Max (A3296)',
    shortDescription: 'Original pull OLED display with 120Hz ProMotion.',
    fullDescription: 'Factory calibrated OLED replacement screen.',
    description: 'Factory calibrated OLED replacement screen.',
    price: 38500,
    discountPrice: null,
    priceLabel: null,
    showPublicPrice: true,
    availabilityStatus: 'IN_STOCK',
    stockQuantity: 3,
    trackStock: true,
    imageUrl: null,
    galleryImages: [],
    specifications: {
      deviceCompatibility: 'iPhone 16 Pro Max A3296, A3084, A3295',
      qualityGrade: 'Service Pack Original',
      condition: 'New Lab Tested',
      packageContents: 'Display + Adhesive Gasket',
      notes: 'Requires True Tone programmer transfer',
      items: [
        { id: 'spec-1', name: 'Part Number', value: '661-41890' },
        { id: 'spec-2', name: 'Panel Type', value: 'LTPO Super Retina XDR' },
      ],
    },
    status: 'PUBLISHED',
    isFeatured: true,
    isBestSeller: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

test('Context-Aware Navigation Search & Integrated Shop Search Verification', async (t) => {
  const root = process.cwd();
  const navbarCode = fs.readFileSync(path.join(root, 'src/components/Navbar.tsx'), 'utf-8');
  const shopCode = fs.readFileSync(path.join(root, 'src/pages/Shop.tsx'), 'utf-8');
  const servicesCode = fs.readFileSync(path.join(root, 'src/pages/Services.tsx'), 'utf-8');
  const routesCode = fs.readFileSync(path.join(root, 'api/_server/routes/shop.ts'), 'utf-8');
  const storageCode = fs.readFileSync(path.join(root, 'api/_server/services/shopStorage.ts'), 'utf-8');

  await t.test('1. Navbar implements clean page-aware search routing without duplicate modal UI', () => {
    assert.equal(
      fs.existsSync(path.join(root, 'src/components/shop/ShopSearchDialog.tsx')),
      false,
      'Duplicate ShopSearchDialog modal must not exist'
    );
    assert.doesNotMatch(navbarCode, /ShopSearchDialog/);
    assert.doesNotMatch(navbarCode, /aria-haspopup/);

    // Explicit route detection
    assert.match(navbarCode, /matchPath\(\{\s*path:\s*'\/',\s*end:\s*true\s*\},\s*location\.pathname\)/);
    assert.match(navbarCode, /matchPath\(\{\s*path:\s*'\/services',\s*end:\s*true\s*\},\s*location\.pathname\)/);
    assert.match(navbarCode, /matchPath\(\{\s*path:\s*'\/shop',\s*end:\s*true\s*\},\s*location\.pathname\)/);
    assert.match(navbarCode, /matchPath\(\{\s*path:\s*'\/shop\/:slug',\s*end:\s*true\s*\},\s*location\.pathname\)/);

    // Home -> Services, /shop -> integrated scroll+focus event, /shop/:slug -> /shop?focus=search
    assert.match(navbarCode, /if\s*\(isHomeRoute\)\s*\{\s*navigate\('\/services\?focus=search'\);\s*return;\s*\}/);
    assert.match(
      navbarCode,
      /if\s*\(isShopIndexRoute\)\s*\{\s*window\.dispatchEvent\(new CustomEvent\('mts-shop-focus-search'\)\);\s*return;\s*\}/
    );
    assert.match(
      navbarCode,
      /if\s*\(isShopDetailRoute\)\s*\{\s*navigate\('\/shop\?focus=search'\);\s*return;\s*\}/
    );
    assert.match(navbarCode, /aria-label=\{isShopContext \? 'Search shop products' : 'Search repair services'\}/);

    // Clean icon & Light/Dark responsive button without excessive glowing style or AI icons
    assert.match(navbarCode, /min-w-\[44px\] min-h-\[44px\]/);
    assert.doesNotMatch(navbarCode, /activeHeroTheme\.accentGlow[\s\S]*?#navbar-search-repair-button|#navbar-search-repair-button[\s\S]*?activeHeroTheme\.accentGlow/);
    assert.doesNotMatch(navbarCode, /\b(Sparkles|Wand2|Bot|Stars)\b/);
  });

  await t.test('2. Shop page smoothly scrolls below promotional banner to integrated search bar with header offset & accessible focus', () => {
    const bannerIdx = shopCode.indexOf('aria-label="Shop Promotional Banner"');
    const searchIdx = shopCode.indexOf('id="shop-search-section"');
    const categoriesIdx = shopCode.indexOf('aria-label="Product Categories"');
    assert.ok(bannerIdx > 0 && searchIdx > bannerIdx && categoriesIdx > searchIdx);

    assert.match(shopCode, /mts-shop-focus-search/);
    assert.match(shopCode, /pendingFocusSearchRef/);
    assert.match(shopCode, /scroll-mt-24 sm:scroll-mt-28/);
    assert.match(shopCode, /document\.querySelector\('nav'\)/);
    assert.match(shopCode, /prefers-reduced-motion: reduce/);
    assert.match(shopCode, /\(hover: none\) and \(pointer: coarse\)/);
    assert.match(shopCode, /focus\(\{\s*preventScroll:\s*true\s*\}\)/);
    assert.match(shopCode, /searchHighlighted/);
    assert.doesNotMatch(shopCode, /mts-shop-apply-search/);
  });

  await t.test('3. Services page ?focus=search respects sticky header offset, reduced motion, and touch-keyboard friendliness', () => {
    assert.match(servicesCode, /document\.querySelector\('nav'\)/);
    assert.match(servicesCode, /prefers-reduced-motion: reduce/);
    assert.match(servicesCode, /\(hover: none\) and \(pointer: coarse\)/);
    assert.match(servicesCode, /focus\(\{\s*preventScroll:\s*true\s*\}\)/);
  });

  await t.test('4. Authoritative /public/shop/catalog search covers all fields without duplicate /search endpoint', () => {
    assert.doesNotMatch(routesCode, /\/public\/search|handleSearchPublicShop|searchPublicShopCatalog/);
    assert.doesNotMatch(storageCode, /export async function searchPublicShopCatalog/);
    assert.match(routesCode, /publicShopRouter\.get\('\/catalog', handleGetPublicCatalog\)/);

    const iphoneDisplay = makeProduct();
    const samsungPanel = makeProduct({
      id: 'prod-2',
      name: 'Samsung Galaxy S24 Ultra Back Glass Panel',
      slug: 'samsung-s24-ultra-back-panel',
      sku: 'MTS-S24U-BACK',
      category: 'Back Glass',
      brand: 'Samsung',
      model: 'Galaxy S24 Ultra (SM-S928B)',
      shortDescription: 'OEM titanium frame back cover glass.',
      fullDescription: 'Compatible with Samsung S24 Ultra models.',
      description: 'Back panel restoration component.',
      isFeatured: false,
      specifications: {
        deviceCompatibility: 'Samsung Galaxy S24 Ultra SM-S928B / SM-S928U',
        notes: 'Includes camera ring bezel; alternative to iPhone 16 Pro Max back service',
        items: [{ id: 's1', name: 'OEM Code', value: 'GH82-33511A' }],
      },
    });

    // Searches across name, brand, model, category, SKU, part number, compatibility, extra spaces, partial words & notes
    assert.equal(matchesShopProductSearch(iphoneDisplay, 'iPhone   16 Pro Max'), true);
    assert.equal(matchesShopProductSearch(iphoneDisplay, 'Apple Display'), true);
    assert.equal(matchesShopProductSearch(iphoneDisplay, 'MTS-IP16PM-DISP'), true);
    assert.equal(matchesShopProductSearch(iphoneDisplay, '661-41890'), true);
    assert.equal(matchesShopProductSearch(iphoneDisplay, 'True Tone'), true);
    assert.equal(matchesShopProductSearch(iphoneDisplay, 'Display'), true);

    assert.equal(matchesShopProductSearch(samsungPanel, 'Samsung S24 Ultra'), true);
    assert.equal(matchesShopProductSearch(samsungPanel, 'GH82-33511A'), true);
    assert.equal(matchesShopProductSearch(samsungPanel, 'Back Glass'), true);
    assert.equal(matchesShopProductSearch(samsungPanel, 'NonExistentPartXYZ'), false);

    // Relevance: direct iPhone 16 Pro Max display ranks far higher than a Samsung panel mentioning it in notes
    const directScore = scoreShopProductSearchRelevance(iphoneDisplay, 'iPhone 16 Pro Max');
    const incidentalScore = scoreShopProductSearchRelevance(samsungPanel, 'iPhone 16 Pro Max');
    assert.ok(directScore > incidentalScore, `Expected ${directScore} > ${incidentalScore}`);

    // Exact SKU match gets highest relevance priority
    const skuScore = scoreShopProductSearchRelevance(samsungPanel, 'MTS-S24U-BACK');
    assert.ok(skuScore >= 120, `Expected exact SKU score >= 120, got ${skuScore}`);

    assert.ok(buildShopProductSearchHaystack(iphoneDisplay).includes('true tone programmer'));
  });
});
