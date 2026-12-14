import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  getPublicShopProductEffectivePrice,
  hasAnyPublicPricedProducts,
  resolveShopProductAvailability,
  buildShopWhatsAppEnquiryPayload,
} from '../src/types/shop';
import {
  getTriggerAnchorStyle,
  getPanelWrapperAnchorStyle,
} from '../src/components/common/WhatsAppChatWidget';

test('Phase 1 — MTS Lab Public Shop Frontend Redesign Verification', async (t) => {
  const root = process.cwd();
  const shopCode = fs.readFileSync(path.join(root, 'src/pages/Shop.tsx'), 'utf-8');
  const navbarCode = fs.readFileSync(path.join(root, 'src/components/Navbar.tsx'), 'utf-8');
  const heroBannerCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopHeroFourBanner.tsx'), 'utf-8');
  const desktopDiscoveryCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopDesktopDiscoveryBar.tsx'), 'utf-8');
  const dropdownCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopSearchAutocompleteDropdown.tsx'), 'utf-8');
  const pdpCode = fs.readFileSync(path.join(root, 'src/pages/ShopProductDetailPage.tsx'), 'utf-8');
  const whatsappBtnCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopWhatsAppButton.tsx'), 'utf-8');
  const skeletonsCode = fs.readFileSync(path.join(root, 'src/components/shop/ShopSkeletons.tsx'), 'utf-8');
  const sharedSkeletonsCode = fs.readFileSync(path.join(root, 'src/components/common/SkeletonLoaders.tsx'), 'utf-8');
  const storageCode = fs.readFileSync(path.join(root, 'api/_server/services/shopStorage.ts'), 'utf-8');

  await t.test('1. Strict No-AI Visual Policy: zero AI-style icons or fabricated claims in public Shop & Nav UI', () => {
    const publicShopFiles = [shopCode, navbarCode, heroBannerCode, desktopDiscoveryCode, dropdownCode, pdpCode, whatsappBtnCode];
    for (const content of publicShopFiles) {
      assert.doesNotMatch(
        content,
        /\b(Sparkles|Wand2|Wand|BrainCircuit|BrainCog|Bot|Stars)\b/,
        'Public Shop must not import or render AI-style icons'
      );
      assert.doesNotMatch(
        content,
        /220V Nepal Compatible/i,
        'Must not hardcode unverified compatibility claims like 220V Nepal Compatible'
      );
      assert.doesNotMatch(
        content,
        /border-l-4|animate-pulse/,
        'Anti-slop: avoid border-l-4 accent stripes and pulsing status dots on Shop UI'
      );
    }
  });

  await t.test('2. Non-Transactional Showcase with Visible NPR Pricing & Zero Card WhatsApp Buttons', () => {
    const combined = `${shopCode}\n${navbarCode}\n${desktopDiscoveryCode}\n${dropdownCode}\n${pdpCode}\n${whatsappBtnCode}`;
    assert.doesNotMatch(
      combined,
      /add to cart|shopping cart|checkout|place order|pay now|buy now|credit card|esewa|khalti/i
    );
    assert.match(shopCode, /formatNPR/);
    assert.doesNotMatch(
      shopCode,
      /Enquire on WhatsApp|Reserve on WhatsApp/,
      'Shop storefront cards must never display WhatsApp enquiry buttons directly on cards'
    );
    assert.match(shopCode, /View Details/);

    const payload = buildShopWhatsAppEnquiryPayload({
      productName: 'iPhone 15 Pro OLED Display',
      productSlug: 'iphone-15-pro-oled-display',
      sku: 'MTS-IP15P',
    });
    assert.ok(payload.whatsappUrl.startsWith('https://wa.me/9779869276668?text='));
    assert.ok(payload.message.includes('iPhone 15 Pro OLED Display'));
    assert.ok(payload.message.includes('https://www.mobiletechnologystation.com.np/shop/iphone-15-pro-oled-display'));
  });

  await t.test('3. Product images bind strictly to real uploaded photos or neutral fallback without AI/stock placeholders', () => {
    assert.match(shopCode, /object-contain/);
    assert.match(shopCode, /No image available/);
    assert.doesNotMatch(shopCode, /shop-hero-showcase\.jpg|display-replacement\.jpg|phone_repair_lab/);
    assert.match(pdpCode, /object-contain/);
    assert.doesNotMatch(pdpCode, /object-cover/, 'PDP hardware photos must use object-contain, never object-cover');
    assert.match(pdpCode, /Image unavailable/);
  });

  await t.test('4. Shop Search Bar, Four-Banner Hero Accessibility & Separated Storefront Sections', () => {
    assert.match(navbarCode, /id="navbar-shop-pill-search-input"/);
    assert.match(navbarCode, /aria-label="Search shop products"/);
    assert.doesNotMatch(shopCode, /id="shop-catalog-search-input"/);
    assert.match(heroBannerCode, /onMouseEnter=\{\(\) => setIsHovered\(true\)\}/);
    assert.match(heroBannerCode, /prefers-reduced-motion: reduce/);
    assert.match(heroBannerCode, /visibilitychange/);
    assert.match(shopCode, /Shop Products/);
    assert.match(shopCode, /RecommendedServicesSection/);
    assert.match(shopCode, /Browse Devices/);
  });

  await t.test('5. Honest availability fallback & backend catalog/price helpers stay intact', () => {
    const unknownAvail = resolveShopProductAvailability({
      availabilityStatus: '' as any,
      trackStock: false,
      stockQuantity: 0,
    });
    assert.equal(unknownAvail.status, 'ENQUIRE');
    assert.equal(unknownAvail.label, 'Enquire for Availability');

    const invalidAvail = resolveShopProductAvailability({
      availabilityStatus: 'UNKNOWN_STATE' as any,
      trackStock: false,
      stockQuantity: 5,
    });
    assert.equal(invalidAvail.status, 'ENQUIRE');
    assert.equal(invalidAvail.label, 'Enquire for Availability');

    const onOrder = resolveShopProductAvailability({
      availabilityStatus: 'ON_ORDER',
      trackStock: true,
      stockQuantity: 0,
    });
    assert.equal(onOrder.status, 'ON_ORDER');
    assert.equal(onOrder.label, 'Available on Order');

    assert.equal(
      hasAnyPublicPricedProducts([
        { showPublicPrice: false, price: 2500, discountPrice: null },
        { showPublicPrice: true, price: 0, discountPrice: null },
      ]),
      false
    );
    assert.equal(
      hasAnyPublicPricedProducts([
        { showPublicPrice: false, price: 2500, discountPrice: null },
        { showPublicPrice: true, price: 3200, discountPrice: 2800 },
      ]),
      true
    );
    assert.equal(
      getPublicShopProductEffectivePrice({ showPublicPrice: true, price: 3200, discountPrice: 2800 }),
      2800
    );

    assert.match(storageCode, /sortMode === 'price_asc' \|\| sortMode === 'price_desc'/);
    assert.match(storageCode, /totalPublishedCount:\s*visiblePublished\.length/);
    assert.match(storageCode, /hasPublicPricedProducts/);
  });

  await t.test('6. All 7 layout-matched Light/Dark reduced-motion public Shop skeletons exist and are exported', () => {
    const requiredPublicSkeletons = [
      'ShopHeroCarouselSkeleton',
      'ShopCategoryListingSkeleton',
      'ShopSearchBarSkeleton',
      'ShopFilterSortBarSkeleton',
      'ShopProductGridSkeleton',
      'ShopProductProfileSkeleton',
      'ShopProductGallerySkeleton',
    ];
    for (const name of requiredPublicSkeletons) {
      assert.ok(skeletonsCode.includes(`export function ${name}`), `Defines ${name}`);
      assert.ok(sharedSkeletonsCode.includes(name), `Re-exports ${name}`);
    }
    assert.match(shopCode, /ShopPublicStorefrontSkeleton/);
    assert.match(shopCode, /ShopProductGridSkeleton/);
    assert.match(pdpCode, /ShopProductProfileSkeleton/);
    assert.match(pdpCode, /ShopProductGallerySkeleton/);
  });

  await t.test('7. Mobile sticky PDP bar & MobileBottomNav have zero overlap with floating WhatsAppChatWidget', () => {
    const defaultTrigger = getTriggerAnchorStyle('bottom-right');
    assert.equal(defaultTrigger.bottom, 'calc(16px + env(safe-area-inset-bottom, 0px))');

    const bottomNavClearedTrigger = getTriggerAnchorStyle('bottom-right', {
      bottomNavVisible: true,
    });
    assert.equal(
      bottomNavClearedTrigger.bottom,
      'calc(var(--bottom-nav-height, 68px) + 16px + env(safe-area-inset-bottom, 0px))'
    );

    const restoredTrigger = getTriggerAnchorStyle('bottom-right', {
      bottomNavVisible: false,
    });
    assert.equal(restoredTrigger.bottom, 'calc(16px + env(safe-area-inset-bottom, 0px))');

    const pdpClearedTrigger = getTriggerAnchorStyle('bottom-right', { extraBottomPx: 76 });
    assert.equal(pdpClearedTrigger.bottom, 'calc(92px + env(safe-area-inset-bottom, 0px))');

    const stackedPdpTrigger = getTriggerAnchorStyle('bottom-right', {
      extraBottomPx: 76,
      bottomNavVisible: true,
    });
    assert.equal(
      stackedPdpTrigger.bottom,
      'calc(var(--bottom-nav-height, 68px) + 84px + env(safe-area-inset-bottom, 0px))'
    );

    const bottomNavClearedPanel = getPanelWrapperAnchorStyle(
      'bottom-right',
      { isMobile: true, isKeyboardOpen: false, maxHeightPx: null, bottomOffsetPx: null },
      { bottomNavVisible: true }
    );
    assert.equal(
      bottomNavClearedPanel.bottom,
      'calc(var(--bottom-nav-height, 68px) + 14px + env(safe-area-inset-bottom, 0px))'
    );

    const pdpClearedPanel = getPanelWrapperAnchorStyle(
      'bottom-right',
      { isMobile: true, isKeyboardOpen: false, maxHeightPx: null, bottomOffsetPx: null },
      { extraBottomPx: 76 }
    );
    assert.equal(pdpClearedPanel.bottom, 'calc(90px + env(safe-area-inset-bottom, 0px))');
  });
});
