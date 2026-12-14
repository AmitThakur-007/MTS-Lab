import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  SHOP_BANNER_PLACEMENT_LABELS,
  type ShopBannerPlacement,
} from '../src/types/shop';
import { queryPublicShopCatalog } from '../api/_server/services/shopStorage';

test('Master Prompt — Shop Page Redesign, 4-Banner System, Navigation & Scope Preservation', async (t) => {
  const root = process.cwd();
  const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf-8');

  const shopCode = read('src/pages/Shop.tsx');
  const pdpCode = read('src/pages/ShopProductDetailPage.tsx');
  const headerCode = read('src/components/shop/ShopHeader.tsx');
  const drawerCode = read('src/components/shop/ShopMobileDrawer.tsx');
  const bottomNavCode = read('src/components/common/MobileBottomNav.tsx');
  const heroFourCode = read('src/components/shop/ShopHeroFourBanner.tsx');
  const bannersPageCode = read('src/pages/dashboard/shop/ShopBannersPage.tsx');
  const bannerDialogCode = read('src/components/shop/ShopBannerFormDialog.tsx');
  const previewPageCode = read('src/pages/dashboard/shop/ShopStorefrontPreviewPage.tsx');
  const appCode = read('src/App.tsx');

  await t.test('1. Four-Banner Hero Placements & Dashboard Controls (Only Main Banner Auto-Slides)', () => {
    const placements: ShopBannerPlacement[] = [
      'SHOP_HERO',
      'SHOP_STATIC_1',
      'SHOP_STATIC_2',
      'SHOP_STATIC_3',
    ];
    for (const p of placements) {
      assert.ok(SHOP_BANNER_PLACEMENT_LABELS[p], `Placement label defined for ${p}`);
    }

    // Only main slider has setInterval rotation; static banners use StaticBannerCard with zero timer
    const intervalMatches = heroFourCode.match(/setInterval\(/g) || [];
    assert.equal(intervalMatches.length, 1, 'Only main hero banner rotates automatically');
    assert.match(heroFourCode, /visibilitychange/);
    assert.match(heroFourCode, /prefers-reduced-motion: reduce/);
    assert.match(heroFourCode, /configuredSlots/);

    // Dashboard banner manager supports 4 slots, autoplay toggle, slide duration, Desktop/Tablet/Mobile previews
    assert.match(bannersPageCode, /heroAutoplayEnabled/);
    assert.match(bannersPageCode, /heroSlideDurationMs/);
    assert.match(bannersPageCode, /SHOP_STATIC_1/);
    assert.match(bannersPageCode, /SHOP_STATIC_2/);
    assert.match(bannersPageCode, /SHOP_STATIC_3/);
    assert.match(bannerDialogCode, /tabletImageUrl/);
    assert.match(bannerDialogCode, /secondaryCtaText/);
    assert.match(bannerDialogCode, /Live Banner Preview/);
  });

  await t.test('2. Dedicated Shop Header Desktop 2-Row & Mobile Inline Pill Search (Zero Mobile Sign In)', () => {
    assert.match(headerCode, /Search in smartphones and iPhones\.\.\./);
    ['Home', 'Services', 'Smartphones', 'iPhones', 'Android', 'iPads', 'Tablets', 'Track Repair'].forEach((label) => {
      assert.ok(headerCode.includes(`'${label}'`), `Desktop header nav includes ${label}`);
    });
    const mobileStart = headerCode.indexOf('<div className="lg:hidden relative"');
    assert.ok(mobileStart > 0);
    const mobileHeaderBody = headerCode.slice(mobileStart).replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    assert.match(mobileHeaderBody, /rounded-full/);
    assert.match(mobileHeaderBody, /placeholder="Search\.\.\."/);
    assert.doesNotMatch(mobileHeaderBody, /Sign In|Login|My Account|Dashboard/i);
  });

  await t.test('3. Right-Side Mobile Drawer has exact 10 links & Route-Scoped Mobile Bottom Nav avoids Shop and WhatsApp collision', async () => {
    const expectedDrawerLinks = [
      'Home',
      'Services',
      'Shop',
      'Smartphones',
      'iPhones',
      'Android Phones',
      'iPads',
      'Tablets',
      'Track Repair',
      'Contact Us',
    ];
    expectedDrawerLinks.forEach((label) => {
      assert.ok(drawerCode.includes(`'${label}'`), `Drawer includes link ${label}`);
    });
    assert.match(drawerCode, /right-0/);
    assert.match(drawerCode, /document\.body\.style\.overflow = 'hidden'/);
    assert.match(drawerCode, /Escape/);

    const { isBottomNavAllowedRoute } = await import('../src/components/common/MobileBottomNav');
    assert.equal(isBottomNavAllowedRoute('/'), true);
    assert.equal(isBottomNavAllowedRoute('/shop'), true);
    assert.equal(isBottomNavAllowedRoute('/shop/iphone-15-pro'), true);
    assert.equal(isBottomNavAllowedRoute('/services'), true);
    assert.equal(isBottomNavAllowedRoute('/track'), true);
    assert.equal(isBottomNavAllowedRoute('/contact'), true);
    assert.equal(isBottomNavAllowedRoute('/services/display-replacement'), false);
    assert.equal(isBottomNavAllowedRoute('/about'), false);
    assert.equal(isBottomNavAllowedRoute('/login'), false);
    assert.equal(isBottomNavAllowedRoute('/privacy'), false);
    assert.equal(isBottomNavAllowedRoute('/dashboard'), false);

    const expectedBottomLinks = ['Home', 'Shop', 'Services', 'Track Repair', 'Contact'];
    expectedBottomLinks.forEach((label) => {
      assert.ok(bottomNavCode.includes(`'${label}'`), `Bottom nav includes link ${label}`);
    });
    assert.match(bottomNavCode, /home-hero-banner/);
    assert.match(bottomNavCode, /IntersectionObserver/);
    assert.match(bottomNavCode, /min-h-\[48px\]/);
    assert.match(bottomNavCode, /whitespace-nowrap/);
    assert.match(bottomNavCode, /lg:hidden/);
    assert.match(bottomNavCode, /env\(safe-area-inset-bottom\)/);
    assert.match(appCode, /MobileBottomNav/);
    assert.doesNotMatch(shopCode, /<(ShopBottomNav|MobileBottomNav)\b/);
    assert.doesNotMatch(pdpCode, /<(ShopBottomNav|MobileBottomNav)\b/);
  });

  await t.test('4. Shop Products Separated from Services, NPR Pricing, Recommended Services & Zero Cart/AI Stock Fallbacks', () => {
    const recommendedCode = read('src/components/services/RecommendedServicesSection.tsx');
    const homeCode = read('src/pages/Home.tsx');

    assert.match(shopCode, /grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5/);
    assert.match(shopCode, /Shop Products/);
    assert.match(shopCode, /RecommendedServicesSection/);
    assert.match(shopCode, /Browse Devices/);
    assert.match(shopCode, /Why Choose MTS LAB\?/);
    assert.match(shopCode, /Track Your Repair Progress/);
    assert.match(shopCode, /View Details/);

    // Shop product grid must NOT pull /public/repair-prices into product cards
    assert.doesNotMatch(shopCode, /\/public\/repair-prices/);
    assert.doesNotMatch(shopCode, /resolveCategoryImage/);
    assert.doesNotMatch(shopCode, /shop-hero-showcase\.jpg/);
    assert.match(shopCode, /No image available/);

    // Recommended Services section renders cleanly on both Home and Shop without images
    assert.match(homeCode, /RecommendedServicesSection/);
    assert.match(recommendedCode, /Recommended Services/);
    assert.match(recommendedCode, /renderServicePriceBadge/);
    assert.doesNotMatch(recommendedCode, /<img\b/);

    // NPR Pricing visible on Shop, PDP, and Storefront Preview; still zero cart/checkout/card-WhatsApp
    assert.match(shopCode, /formatNPR/);
    assert.match(pdpCode, /formatNPR/);
    assert.match(previewPageCode, /formatNPR/);
    assert.doesNotMatch(shopCode, /Enquire on WhatsApp|Add to Cart|Buy Now|Checkout/i);
    assert.doesNotMatch(pdpCode, /Add to Cart|Buy Now|Checkout/i);
    assert.doesNotMatch(previewPageCode, /Add to Cart|Buy Now|Checkout/i);
  });

  await t.test('5. Backend queryPublicShopCatalog returns 4-banner staticBanners metadata cleanly', async () => {
    const res = await queryPublicShopCatalog({ limit: 8 });
    assert.ok(res.banners);
    assert.ok(Array.isArray(res.banners.hero));
    assert.ok(res.banners.staticBanners);
    assert.ok('slot1' in res.banners.staticBanners);
    assert.ok('slot2' in res.banners.staticBanners);
    assert.ok('slot3' in res.banners.staticBanners);
    assert.ok(res.banners.staticBanners.configuredSlots);
  });
});
