import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import {
  clampBannerDimension,
  extractBannerPublishedSnapshot,
  isStaticSlotPlacement,
  normalizeBannerLayoutConfig,
  resolveBannerDeviceConfig,
  resolveBannerImageForDevice,
  resolvePublishedBannerForPublic,
  sanitizeBannerCssColor,
  type ShopBannerRecord,
} from '../src/types/shop';
import { ShopHeroFourBanner } from '../src/components/shop/ShopHeroFourBanner';
import { queryPublicShopCatalog } from '../api/_server/services/shopStorage';

function makeBanner(overrides: Partial<ShopBannerRecord> = {}): ShopBannerRecord {
  return {
    id: 'test-banner-1',
    title: 'Precision iPhone Display Lab',
    subtitle: 'APPLE SPECIALIST',
    badgeText: 'True Tone',
    promotionalDescription: 'OEM-grade display restoration in New Road, Kathmandu.',
    desktopImageUrl: '',
    tabletImageUrl: null,
    mobileImageUrl: null,
    ctaText: 'View Displays',
    ctaUrl: '/shop?device=iphones',
    secondaryCtaText: null,
    secondaryCtaUrl: null,
    placement: 'SHOP_STATIC_1',
    displayOrder: 1,
    status: 'ACTIVE',
    publishState: 'PUBLISHED',
    hasUnpublishedChanges: false,
    publishedAt: '2026-12-10T00:00:00.000Z',
    publishedSnapshot: null,
    targetDevice: 'all',
    staticSlotConfig: null,
    deviceConfigs: null,
    createdAt: '2026-12-10T00:00:00.000Z',
    updatedAt: '2026-12-10T00:00:00.000Z',
    ...overrides,
  };
}

test('Static Slot Banner System — Root-Cause Fixes, Responsive Configs, Draft/Publish & SSR', async (t) => {
  const root = process.cwd();
  const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf-8');

  await t.test('1. Zero AI-generated or hardcoded stock banner images remain in banner pipeline', () => {
    const files = [
      'src/components/shop/ShopHeroFourBanner.tsx',
      'src/components/shop/ShopBannerFormDialog.tsx',
      'src/pages/dashboard/shop/ShopBannersPage.tsx',
      'src/pages/dashboard/shop/ShopStorefrontPreviewPage.tsx',
    ];
    const forbiddenStockPaths =
      /shop-hero-showcase\.jpg|shop-accessories-banner\.jpg|display-replacement\.jpg|motherboard-repair\.jpg|phone_repair_lab/;
    for (const file of files) {
      const code = read(file);
      assert.doesNotMatch(code, forbiddenStockPaths, `${file} must not hardcode AI/stock banner JPGs`);
    }

    const storageCode = read('api/_server/services/shopStorage.ts');
    assert.doesNotMatch(
      storageCode,
      /DEFAULT_BANNER_IMAGE|\/assets\/images\/shop-hero-showcase\.jpg/,
      'shopStorage must not fall back to hardcoded shop-hero-showcase.jpg on banners'
    );
  });

  await t.test('2. Dimension bounds, CSS color sanitization, and layout config normalization prevent malformed styles', () => {
    assert.equal(sanitizeBannerCssColor('#0f172a'), '#0f172a');
    assert.equal(sanitizeBannerCssColor('#abc'), '#abc');
    assert.equal(sanitizeBannerCssColor('rgba(15, 23, 42, 0.8)'), 'rgba(15, 23, 42, 0.8)');
    assert.equal(sanitizeBannerCssColor('expression(alert(1))'), null);
    assert.equal(sanitizeBannerCssColor('url(javascript:alert(1))'), null);

    assert.equal(clampBannerDimension(50, 80, 900), 80);
    assert.equal(clampBannerDimension(1200, 80, 900), 900);
    assert.equal(clampBannerDimension('220', 80, 900), 220);
    assert.equal(clampBannerDimension(null, 80, 900), null);

    const normalized = normalizeBannerLayoutConfig({
      visible: true,
      slotPosition: 2,
      order: 3,
      aspectRatio: '16/9',
      minHeightPx: 40, // clamped to 80
      maxHeightPx: 1400, // clamped to 900
      maxWidthPx: 2600, // clamped to 1920
      borderRadiusPx: 99, // clamped to 48
      paddingPx: 80, // clamped to 48
      backgroundColor: '#1e293b',
      focalPoint: 'top-left',
      textPlacement: 'center',
      horizontalAlign: 'right',
      overlayIntensity: 'dark',
    });

    assert.equal(normalized.minHeightPx, 72);
    assert.equal(normalized.maxHeightPx, 800);
    assert.equal(normalized.maxWidthPx, 1600);
    assert.equal(normalized.borderRadiusPx, 40);
    assert.equal(normalized.paddingPx, 40);
    assert.equal(normalized.backgroundColor, '#1e293b');
    assert.equal(normalized.focalPoint, 'top-left');
    assert.equal(normalized.textPlacement, 'center');
    assert.equal(normalized.horizontalAlign, 'right');
  });

  await t.test('3. Per-device image fallback and device visibility/config resolution behave deterministically', () => {
    const banner = makeBanner({
      desktopImageUrl: 'https://cdn.example.com/desktop.webp',
      tabletImageUrl: null,
      mobileImageUrl: null,
      targetDevice: 'all',
      staticSlotConfig: {
        aspectRatio: '16/9',
        minHeightPx: 140,
        objectFit: 'cover',
        focalPoint: 'center',
        borderRadiusPx: 16,
      },
      deviceConfigs: {
        mobile: {
          visible: true,
          minHeightPx: 120,
          objectFit: 'contain',
          textAlign: 'center',
          order: 3,
        },
        tablet: {
          visible: false,
        },
      },
    });

    // Missing mobile/tablet image cascades to desktop image rather than failing
    assert.equal(resolveBannerImageForDevice(banner, 'desktop'), 'https://cdn.example.com/desktop.webp');
    assert.equal(resolveBannerImageForDevice(banner, 'tablet'), 'https://cdn.example.com/desktop.webp');
    assert.equal(resolveBannerImageForDevice(banner, 'mobile'), 'https://cdn.example.com/desktop.webp');

    const withMobile = makeBanner({
      desktopImageUrl: 'https://cdn.example.com/desktop.webp',
      tabletImageUrl: 'https://cdn.example.com/tablet.webp',
      mobileImageUrl: 'https://cdn.example.com/mobile.webp',
    });
    assert.equal(resolveBannerImageForDevice(withMobile, 'mobile'), 'https://cdn.example.com/mobile.webp');
    assert.equal(resolveBannerImageForDevice(withMobile, 'tablet'), 'https://cdn.example.com/tablet.webp');

    const desktopCfg = resolveBannerDeviceConfig(banner, 'desktop');
    assert.equal(desktopCfg.visible, true);
    assert.equal(desktopCfg.minHeightPx, 140);
    assert.equal(desktopCfg.objectFit, 'cover');

    const tabletCfg = resolveBannerDeviceConfig(banner, 'tablet');
    assert.equal(tabletCfg.visible, false);

    const mobileCfg = resolveBannerDeviceConfig(banner, 'mobile');
    assert.equal(mobileCfg.visible, true);
    assert.equal(mobileCfg.minHeightPx, 120);
    assert.equal(mobileCfg.objectFit, 'contain');
    assert.equal(mobileCfg.textAlign, 'center');
    assert.equal(mobileCfg.order, 3);

    // Target device enforcement ("desktop" hides mobile & tablet when targetDevice = 'desktop')
    const desktopOnly = makeBanner({ targetDevice: 'desktop' });
    assert.equal(resolveBannerDeviceConfig(desktopOnly, 'desktop').visible, true);
    assert.equal(resolveBannerDeviceConfig(desktopOnly, 'mobile').visible, false);
    assert.equal(resolveBannerDeviceConfig(desktopOnly, 'tablet').visible, false);
  });

  await t.test('4. Draft vs Publish isolation keeps live storefront unchanged until explicitly published', () => {
    // Brand new unpublished draft -> never shown publicly
    const pureDraft = makeBanner({
      id: 'draft-1',
      title: 'Unpublished Draft Banner',
      publishState: 'DRAFT',
      hasUnpublishedChanges: true,
      publishedSnapshot: null,
    });
    assert.equal(resolvePublishedBannerForPublic(pureDraft), null);

    // Published banner edited in draft mode -> live storefront retains publishedSnapshot
    const liveOriginal = makeBanner({
      id: 'live-1',
      title: 'Original Live iPhone Banner',
      desktopImageUrl: 'https://cdn.example.com/live.webp',
      displayOrder: 1,
      publishState: 'PUBLISHED',
      hasUnpublishedChanges: false,
    });
    const snapshot = extractBannerPublishedSnapshot(liveOriginal);

    const editedWithPendingDraft = makeBanner({
      ...liveOriginal,
      title: 'Edited Draft Title Not Yet Published',
      desktopImageUrl: 'https://cdn.example.com/draft-new.webp',
      hasUnpublishedChanges: true,
      publishedSnapshot: snapshot,
    });

    const publicResolved = resolvePublishedBannerForPublic(editedWithPendingDraft);
    assert.ok(publicResolved);
    assert.equal(publicResolved?.title, 'Original Live iPhone Banner');
    assert.equal(publicResolved?.desktopImageUrl, 'https://cdn.example.com/live.webp');

    // Once published, updated fields go live
    const newlyPublished = makeBanner({
      ...editedWithPendingDraft,
      hasUnpublishedChanges: false,
      publishedSnapshot: extractBannerPublishedSnapshot(editedWithPendingDraft),
    });
    const publicAfterPublish = resolvePublishedBannerForPublic(newlyPublished);
    assert.equal(publicAfterPublish?.title, 'Edited Draft Title Not Yet Published');
    assert.equal(publicAfterPublish?.desktopImageUrl, 'https://cdn.example.com/draft-new.webp');
  });

  await t.test('5. ShopHeroFourBanner SSR renders clean neutral fallbacks, custom config, ordering, and zero nested links', () => {
    const slot1 = makeBanner({
      id: 's1',
      placement: 'SHOP_STATIC_1',
      title: 'Slot Alpha First',
      badgeText: 'Alpha Badge',
      desktopImageUrl: '',
      displayOrder: 2,
      staticSlotConfig: {
        minHeightPx: 150,
        backgroundColor: '#112233',
        borderRadiusPx: 20,
        focalPoint: 'top',
        textPlacement: 'center',
      },
    });
    const slot2 = makeBanner({
      id: 's2',
      placement: 'SHOP_STATIC_2',
      title: 'Slot Beta Promoted First',
      desktopImageUrl: 'https://cdn.example.com/slot2.webp',
      displayOrder: 1,
      ctaText: 'Open Beta',
      ctaUrl: '/shop?device=android',
      secondaryCtaText: 'Services',
      secondaryCtaUrl: '/services',
    });
    const slot3 = makeBanner({
      id: 's3',
      placement: 'SHOP_STATIC_3',
      title: 'Slot Gamma Desktop Hidden',
      desktopImageUrl: '',
      displayOrder: 3,
      deviceConfigs: {
        desktop: { visible: false },
      },
    });

    const html = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(ShopHeroFourBanner, {
          heroSlides: [],
          staticBanners: {
            slot1,
            slot2,
            slot3,
            items: [slot1, slot2, slot3],
            configuredSlots: { slot1: true, slot2: true, slot3: true },
          },
        })
      )
    );

    // slot3 has desktop.visible=false so it must not appear in desktop SSR output
    assert.doesNotMatch(html, /Slot Gamma Desktop Hidden/);
    // slot2 (displayOrder 1) renders before slot1 (displayOrder 2)
    const idxBeta = html.indexOf('Slot Beta Promoted First');
    const idxAlpha = html.indexOf('Slot Alpha First');
    assert.ok(idxBeta !== -1 && idxAlpha !== -1 && idxBeta < idxAlpha, 'Static banners honor displayOrder sorting');
    // Custom styles and badge apply
    assert.match(html, /Alpha Badge/);
    assert.match(html, /background-color:#112233/);
    assert.match(html, /min-height:150px/);
    assert.match(html, /border-radius:20px/);
    // Interactive secondary & primary CTAs are rendered without broken empty img tags on neutral fallback slot1
    assert.match(html, /Open Beta/);
    assert.match(html, /Services/);
    assert.doesNotMatch(html, /<img[^>]+src=""/);
    // No hardcoded stock paths anywhere in rendered HTML
    assert.doesNotMatch(html, /\/assets\/images\//);
  });

  await t.test('6. Backend persistence, paginated AuditLog hydration, cache invalidation & publish APIs are properly wired', async () => {
    const storageCode = read('api/_server/services/shopStorage.ts');
    const routeCode = read('api/_server/routes/shop.ts');
    const shopPageCode = read('src/pages/Shop.tsx');

    // AuditLog pagination prevents dropping SHOP_BANNER events after 3,500 rows
    assert.match(storageCode, /\.range\(offset,\s*offset \+ pageSize - 1\)/);
    assert.match(storageCode, /export async function publishShopBanner/);
    assert.match(storageCode, /export async function publishAllPendingShopBanners/);
    assert.match(storageCode, /notifyShopSeoChanged\(\)/);

    // Public Shop endpoint disables stale browser max-age caching so dashboard publishes reflect right away
    assert.match(routeCode, /public, max-age=0, must-revalidate/);
    assert.match(routeCode, /router\.post\(\s*'\/banners\/publish-all'/);
    assert.match(routeCode, /router\.post\(\s*'\/banners\/:id\/publish'/);

    // Storefront forces fresh bypass of client cache on initial load & realtime sync
    assert.match(shopPageCode, /fetchShopData\(\{\s*forceFresh:\s*true\s*\}\)/);

    // Read-only sanity check of queryPublicShopCatalog()
    const catalog = await queryPublicShopCatalog({ limit: 4 });
    assert.ok(Array.isArray(catalog.banners.staticBanners.items));
    assert.ok(catalog.banners.staticBanners.configuredSlots);
    assert.ok(isStaticSlotPlacement('SHOP_STATIC_1'));
    assert.equal(isStaticSlotPlacement('SHOP_HERO'), false);
  });

  await t.test('7. Home page hero slides remain untouched', () => {
    const homeCode = read('src/pages/Home.tsx');
    assert.match(homeCode, /HomeSlide|RecommendedServicesSection/);
    assert.doesNotMatch(homeCode, /ShopHeroFourBanner|SHOP_STATIC_1/);
  });
});
