import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildShopProductSearchHaystack,
  matchesShopProductSearch,
  scoreShopProductSearchRelevance,
} from '../api/_server/services/shopStorage';
import {
  getShopSuggestionThumbnailUrl,
  getEffectiveShopSuggestionPrice,
  filterAndRankShopSuggestions,
  splitHighlightSegments,
} from '../src/lib/shopSearchSuggestions';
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
  const desktopDiscoveryCode = fs.readFileSync(
    path.join(root, 'src/components/shop/ShopDesktopDiscoveryBar.tsx'),
    'utf-8'
  );
  const dropdownCode = fs.readFileSync(
    path.join(root, 'src/components/shop/ShopSearchAutocompleteDropdown.tsx'),
    'utf-8'
  );
  const servicesCode = fs.readFileSync(path.join(root, 'src/pages/Services.tsx'), 'utf-8');
  const routesCode = fs.readFileSync(path.join(root, 'api/_server/routes/shop.ts'), 'utf-8');
  const storageCode = fs.readFileSync(path.join(root, 'api/_server/services/shopStorage.ts'), 'utf-8');

  await t.test('1. Unified Navbar renders pill search exclusively on /shop and compact search + ThemeToggle on non-shop pages', () => {
    const loginCode = fs.readFileSync(path.join(root, 'src/pages/Login.tsx'), 'utf-8');
    const appCode = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf-8');

    assert.equal(
      fs.existsSync(path.join(root, 'src/components/shop/ShopSearchDialog.tsx')),
      false,
      'Duplicate ShopSearchDialog modal must not exist'
    );
    assert.equal(
      fs.existsSync(path.join(root, 'src/components/shop/ShopHeader.tsx')),
      false,
      'Separate ShopHeader must not exist — unified Navbar is used everywhere'
    );
    assert.doesNotMatch(navbarCode, /ShopSearchDialog/);
    assert.doesNotMatch(navbarCode, /aria-haspopup/);

    // Explicit route detection preserved
    assert.match(navbarCode, /matchPath\(\{\s*path:\s*'\/',\s*end:\s*true\s*\},\s*location\.pathname\)/);
    assert.match(navbarCode, /matchPath\(\{\s*path:\s*'\/services',\s*end:\s*true\s*\},\s*location\.pathname\)/);
    assert.match(navbarCode, /matchPath\(\{\s*path:\s*'\/shop',\s*end:\s*true\s*\},\s*location\.pathname\)/);
    assert.match(navbarCode, /matchPath\(\{\s*path:\s*'\/shop\/:slug',\s*end:\s*true\s*\},\s*location\.pathname\)/);

    // Shop-only pill-shaped search input supports mobile inline ('Search...') & desktop row 2 ('Search smartphones, iPhones, accessories...')
    assert.match(navbarCode, /id="navbar-shop-pill-search-input"/);
    assert.match(navbarCode, /'Search\.\.\.'/);
    assert.match(navbarCode, /'Search smartphones, iPhones, accessories\.\.\.'/);
    assert.match(navbarCode, /flex-1 min-w-0 mx-2 relative/);
    assert.match(navbarCode, /rounded-full/);

    // Non-shop pages render compact Search icon button redirecting to /services and mobile/desktop ThemeToggle
    assert.match(navbarCode, /id="navbar-search-repair-button"/);
    assert.match(navbarCode, /navigate\('\/services\?focus=search'\)/);
    assert.match(navbarCode, /<ThemeToggle size="sm" isHeroOverlay=\{isHeroOverlay\} className="lg:hidden"/);
    assert.match(navbarCode, /min-w-\[44px\] min-h-\[44px\]/);
    assert.doesNotMatch(navbarCode, /\b(Sparkles|Wand2|Bot|Stars)\b/);

    // Sign In (/login, /signin) and /track-repair share the unified Navbar
    assert.match(loginCode, /<Navbar \/>/);
    assert.match(appCode, /path="\/track-repair"/);
    assert.match(appCode, /path="\/signin"/);
  });

  await t.test('2. Redundant Shop catalog search box removed while mobile strips & desktop device filter pills remain', () => {
    assert.doesNotMatch(shopCode, /id="shop-catalog-search-input"/);
    assert.match(shopCode, /id="shop-device-filters"/);
    assert.match(shopCode, /id="mobile-shop-device-filters"/);
    assert.match(shopCode, /id="mobile-shop-popular-devices"/);
    assert.match(shopCode, /Popular Devices/);
    assert.match(shopCode, /iPhone 16 Pro Max/);
    assert.match(shopCode, /Samsung S25 Ultra/);
    assert.match(shopCode, /Accessories/);
    assert.match(shopCode, /mts-shop-focus-header-search/);
    assert.match(shopCode, /All Devices/);
    assert.match(shopCode, /Smartphones/);
    assert.match(shopCode, /iPhones/);
    assert.match(shopCode, /Android Phones/);
    assert.match(shopCode, /iPads/);
    assert.match(shopCode, /Tablets/);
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

    const directScore = scoreShopProductSearchRelevance(iphoneDisplay, 'iPhone 16 Pro Max');
    const incidentalScore = scoreShopProductSearchRelevance(samsungPanel, 'iPhone 16 Pro Max');
    assert.ok(directScore > incidentalScore, `Expected ${directScore} > ${incidentalScore}`);

    const skuScore = scoreShopProductSearchRelevance(samsungPanel, 'MTS-S24U-BACK');
    assert.ok(skuScore >= 120, `Expected exact SKU score >= 120, got ${skuScore}`);

    assert.ok(buildShopProductSearchHaystack(iphoneDisplay).includes('true tone programmer'));
  });

  await t.test('5. Mobile/tablet Navbar search preserved while desktop (>= 1024px) separates search, categories & suggestions below header', () => {
    // Mobile (<768px) renders inline search pill in Row 1; Tablet (768-1023px) renders Row 2; Desktop (>=1024px) removes search from Navbar
    const brandPos = navbarCode.indexOf('<MtsLabBrandMark heroOverlay={isHeroOverlay} />');
    const mobileSearchPos = navbarCode.indexOf("renderShopSearchControl('mobile-inline')");
    const navRow1CapsulePos = navbarCode.indexOf('{desktopNavCapsule}');
    const tabletRow2SearchPos = navbarCode.indexOf("renderShopSearchControl('desktop-row')");
    assert.ok(brandPos > 0 && mobileSearchPos > brandPos && navRow1CapsulePos > mobileSearchPos);
    assert.ok(tabletRow2SearchPos > navRow1CapsulePos, 'Tablet pill search must render below primary nav capsule');
    assert.match(navbarCode, /\(max-width: 767px\)/);
    assert.match(navbarCode, /\(min-width: 1024px\)/);
    assert.match(navbarCode, /hidden md:block lg:hidden/);
    assert.match(navbarCode, /id="navbar-shop-pill-search-clear"/);
    assert.match(navbarCode, /id="navbar-shop-search-suggestions"/);
    assert.match(navbarCode, /ShopSearchAutocompleteDropdown/);
    assert.match(navbarCode, /window\.visualViewport/);
    assert.match(navbarCode, /pointerdown/);
    assert.match(navbarCode, /ArrowDown/);
    assert.match(navbarCode, /ArrowUp/);
    assert.match(navbarCode, /Escape/);
    assert.match(navbarCode, /mts-shop-catalog-loaded/);
    assert.match(navbarCode, /\/public\/shop\/catalog\?limit=100/);

    // Shared live autocomplete dropdown displays real thumbnails, highlighted titles, category tags & NPR prices
    assert.match(dropdownCode, /HighlightedQueryText/);
    assert.match(dropdownCode, /formatNPR\(priceInfo\.effectivePrice/);
    assert.match(dropdownCode, /min-h-\[56px\]/);
    assert.match(dropdownCode, /max-h-80 overflow-y-auto overscroll-contain/);
    assert.match(dropdownCode, /dark:bg-zinc-900/);
    assert.match(dropdownCode, /product\.category/);

    // Separated desktop discovery bar (>= 1024px) above hero banner
    assert.match(desktopDiscoveryCode, /hidden lg:block relative z-30 w-full max-w-6xl mx-auto px-6 pt-4 pb-2/);
    assert.match(desktopDiscoveryCode, /max-w-2xl mx-auto relative/);
    assert.match(desktopDiscoveryCode, /h-12 w-full rounded-full/);
    assert.match(desktopDiscoveryCode, /id="shop-desktop-discovery-search-input"/);
    assert.match(desktopDiscoveryCode, /id="shop-desktop-discovery-search-clear"/);
    assert.match(desktopDiscoveryCode, /id="shop-desktop-discovery-search-submit"/);
    assert.match(desktopDiscoveryCode, /id="shop-desktop-search-suggestions"/);
    assert.match(desktopDiscoveryCode, /bg-zinc-950 text-white border-zinc-950 dark:bg-white dark:text-zinc-950/);
    assert.match(desktopDiscoveryCode, /Popular:/);
    assert.match(desktopDiscoveryCode, /iPhone 16 Pro Max/);
    assert.match(desktopDiscoveryCode, /Galaxy S25 Ultra/);
    assert.match(desktopDiscoveryCode, /Original Chargers/);
    assert.match(desktopDiscoveryCode, /AirPods/);
    assert.doesNotMatch(desktopDiscoveryCode, /\b(Sparkles|Wand2|Wand|BrainCircuit|BrainCog|Bot|Stars)\b/);
    assert.doesNotMatch(desktopDiscoveryCode, /border-l-4|animate-pulse/);

    // Shop page preserves mobile padding (70px), tablet padding (148px), desktop clearance (88px), sequential flex flow & cross-device responsive bento banner
    const heroBannerCode = fs.readFileSync(
      path.join(root, 'src/components/shop/ShopHeroFourBanner.tsx'),
      'utf-8'
    );
    const pdpCode = fs.readFileSync(
      path.join(root, 'src/pages/ShopProductDetailPage.tsx'),
      'utf-8'
    );
    assert.match(navbarCode, /bg-white\/95 dark:bg-zinc-950\/95/);
    assert.match(heroBannerCode, /lg:max-w-6xl/);
    assert.match(heroBannerCode, /md:grid-cols-12/);
    assert.match(heroBannerCode, /md:h-\[260px\] lg:h-\[310px\]/);
    assert.match(heroBannerCode, /min-h-\[210px\] sm:min-h-\[240px\]/);
    assert.match(heroBannerCode, /lg:px-14/);
    assert.match(heroBannerCode, /h-8 w-8/);
    assert.match(heroBannerCode, /md:grid-rows-3/);
    assert.match(heroBannerCode, /grid-cols-2 md:grid-cols-1/);
    assert.match(heroBannerCode, /aspect-square md:aspect-auto/);
    assert.match(heroBannerCode, /col-span-2 md:col-span-1/);
    assert.match(heroBannerCode, /bg-gradient-to-t from-black\/80 via-black\/30 to-transparent/);
    assert.match(heroBannerCode, /object-cover object-center/);
    assert.doesNotMatch(heroBannerCode, /(?:^|[\s"'`])-mt-/);
    assert.match(shopCode, /bg-zinc-50 dark:bg-black/);
    assert.match(pdpCode, /bg-zinc-50 dark:bg-black/);
    assert.match(shopCode, /mts-shop-catalog-loaded/);
    assert.match(shopCode, /pt-\[70px\] md:pt-\[148px\] lg:pt-\[88px\]/);
    assert.match(shopCode, /flex flex-col gap-6 lg:gap-7/);
    assert.doesNotMatch(shopCode, /(?:^|[\s"'`])-mt-/);
    const mobileCatsPos = shopCode.indexOf('id="mobile-shop-device-filters"');
    const mobilePopularPos = shopCode.indexOf('id="mobile-shop-popular-devices"');
    const desktopBarPos = shopCode.indexOf('<ShopDesktopDiscoveryBar');
    const heroPos = shopCode.indexOf('<ShopHeroFourBanner');
    assert.ok(
      mobileCatsPos > 0 && mobilePopularPos > mobileCatsPos && desktopBarPos > mobilePopularPos && heroPos > desktopBarPos,
      'Mobile strips and Desktop Discovery Bar must appear directly below header and above ShopHeroFourBanner'
    );
  });

  await t.test('6. Live Shop search suggestion helpers filter, rank, highlight, and resolve real thumbnails & NPR pricing', () => {
    const prodA = makeProduct({
      id: 'p-iphone',
      name: 'iPhone 15 Pro OLED Display',
      slug: 'iphone-15-pro-oled',
      brand: 'Apple',
      model: 'iPhone 15 Pro',
      category: 'Displays',
      price: 32000,
      discountPrice: 28500,
      showPublicPrice: true,
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/iphone15pro.jpg',
      isFeatured: true,
    });
    const prodB = makeProduct({
      id: 'p-samsung',
      name: 'Samsung Galaxy S24 Battery',
      slug: 'samsung-s24-battery',
      brand: 'Samsung',
      model: 'Galaxy S24',
      category: 'Batteries',
      price: 5500,
      discountPrice: null,
      showPublicPrice: true,
      imageUrl: null,
      galleryImages: [
        { id: 'g1', url: 'https://res.cloudinary.com/demo/image/upload/s24-batt.jpg', altText: 'Battery', sortOrder: 0, isMain: true },
      ],
      isFeatured: false,
    });
    const draftProd = makeProduct({
      id: 'p-draft',
      name: 'iPhone 15 Pro Draft Part',
      status: 'DRAFT',
    });

    const res = filterAndRankShopSuggestions([prodB, prodA, draftProd], 'iphone 15');
    assert.equal(res.totalMatches, 1);
    assert.equal(res.suggestions[0]?.id, 'p-iphone');

    assert.equal(
      getShopSuggestionThumbnailUrl(prodA),
      'https://res.cloudinary.com/demo/image/upload/iphone15pro.jpg'
    );
    assert.equal(
      getShopSuggestionThumbnailUrl(prodB),
      'https://res.cloudinary.com/demo/image/upload/s24-batt.jpg'
    );

    const priceA = getEffectiveShopSuggestionPrice(prodA);
    assert.equal(priceA.effectivePrice, 28500);
    assert.equal(priceA.basePrice, 32000);
    assert.equal(priceA.hasDiscount, true);

    const hiddenPrice = getEffectiveShopSuggestionPrice(
      makeProduct({ showPublicPrice: false, priceLabel: 'Enquire on WhatsApp' })
    );
    assert.equal(hiddenPrice.effectivePrice, null);
    assert.equal(hiddenPrice.priceLabel, 'Enquire on WhatsApp');

    const segments = splitHighlightSegments('iPhone 15 Pro OLED Display', 'iphone oled');
    const matchedTexts = segments.filter((s) => s.matched).map((s) => s.text.toLowerCase());
    assert.deepEqual(matchedTexts, ['iphone', 'oled']);
  });
});
