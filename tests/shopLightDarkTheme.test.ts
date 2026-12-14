import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { ShopHeroFourBanner } from '../src/components/shop/ShopHeroFourBanner';
import { ShopDesktopDiscoveryBar } from '../src/components/shop/ShopDesktopDiscoveryBar';
import { ShopSearchAutocompleteDropdown } from '../src/components/shop/ShopSearchAutocompleteDropdown';
import { RecommendedServicesSection } from '../src/components/services/RecommendedServicesSection';
import { ShopPublicStorefrontSkeleton } from '../src/components/shop/ShopSkeletons';
import Footer from '../src/components/Footer';
import { TooltipProvider } from '../src/components/ui/tooltip';
import type { ShopBannerRecord, ShopProductRecord } from '../src/types/shop';
import type { RepairPriceItem } from '../src/store/serviceCache';

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf-8');
}

function makeProduct(overrides: Partial<ShopProductRecord> = {}): ShopProductRecord {
  return {
    id: 'prod-theme-1',
    name: 'iPhone 15 Pro OLED Display',
    slug: 'iphone-15-pro-oled-display',
    sku: 'MTS-IP15P-OLED',
    categoryId: 'cat-displays',
    category: 'Displays',
    brand: 'Apple',
    model: 'iPhone 15 Pro',
    shortDescription: 'Original refurbished LTPO OLED panel',
    fullDescription: 'Factory tested ProMotion display.',
    description: 'Factory tested ProMotion display.',
    price: 18500,
    discountPrice: 16500,
    priceLabel: null,
    showPublicPrice: true,
    availabilityStatus: 'IN_STOCK',
    stockQuantity: 6,
    trackStock: true,
    imageUrl: 'https://cdn.example.com/display.webp',
    galleryImages: [],
    specifications: {},
    status: 'PUBLISHED',
    isFeatured: true,
    isBestSeller: true,
    rating: 4.9,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeHeroSlide(overrides: Partial<ShopBannerRecord> = {}): ShopBannerRecord {
  return {
    id: 'hero-theme-1',
    title: 'Precision Hardware Lab',
    subtitle: 'MTS LAB · NEW ROAD',
    promotionalDescription: 'Factory OCA glass lamination and verified replacement parts.',
    desktopImageUrl: '',
    tabletImageUrl: null,
    mobileImageUrl: null,
    ctaText: 'Browse Parts',
    ctaUrl: '/shop?device=iphones',
    secondaryCtaText: 'Track Repair',
    secondaryCtaUrl: '/track',
    placement: 'SHOP_HERO',
    displayOrder: 1,
    status: 'ACTIVE',
    publishState: 'PUBLISHED',
    hasUnpublishedChanges: false,
    publishedAt: '2026-12-01T00:00:00.000Z',
    publishedSnapshot: null,
    targetDevice: 'all',
    staticSlotConfig: null,
    deviceConfigs: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeServiceItem(overrides: Partial<RepairPriceItem> = {}): RepairPriceItem {
  return {
    id: 'srv-1',
    deviceType: 'Smartphone',
    brand: 'Apple',
    model: 'iPhone 15 Pro',
    problem: 'Broken Front Glass',
    category: 'Display',
    serviceName: 'Front Glass OCA Replacement',
    priceMin: 6500,
    priceMax: 8500,
    price: 7500,
    currency: 'NPR',
    status: 'ACTIVE',
    warrantyDays: 90,
    estimatedTime: '2 Hours',
    ...overrides,
  };
}

test('MTS Lab Public Shop Complete Light and Dark Mode Support', async (t) => {
  await t.test('1. Semantic --shop-* tokens exist for both Light and Dark themes in src/index.css', () => {
    const css = readRepoFile('src/index.css');

    // Light baseline tokens
    assert.match(css, /--shop-bg:\s*#F8FAFC;/);
    assert.match(css, /--shop-surface:\s*#FFFFFF;/);
    assert.match(css, /--shop-surface-secondary:\s*#F1F5F9;/);
    assert.match(css, /--shop-border:\s*#E2E8F0;/);
    assert.match(css, /--shop-text-primary:\s*#0F172A;/);
    assert.match(css, /--shop-accent:\s*#0891B2;/);

    // Dark theme tokens
    assert.match(css, /--shop-bg:\s*#090D16;/);
    assert.match(css, /--shop-surface:\s*#111827;/);
    assert.match(css, /--shop-surface-secondary:\s*#1E293B;/);
    assert.match(css, /--shop-border:\s*#1E293B;/);
    assert.match(css, /--shop-text-primary:\s*#F8FAFC;/);
    assert.match(css, /--shop-accent:\s*#22D3EE;/);

    // Explicitly themed across .theme-light, .theme-neutral-default, .theme-night, .theme-festival-tihar
    for (const selector of ['.theme-light', '.theme-neutral-default', '.theme-night', '.theme-festival-tihar']) {
      const idx = css.indexOf(selector);
      assert.ok(idx !== -1, `${selector} block must exist in src/index.css`);
      const block = css.slice(idx, css.indexOf('}', idx) + 1);
      assert.ok(block.includes('--shop-bg:'), `${selector} must define --shop-bg`);
      assert.ok(block.includes('--shop-surface:'), `${selector} must define --shop-surface`);
    }
  });

  await t.test('2. ThemeToggle toggles deterministically between Light and Dark without intermediate traps', () => {
    const toggleCode = readRepoFile('src/components/common/ThemeToggle.tsx');
    assert.match(toggleCode, /if\s*\(isDarkMode\)\s*\{\s*setUserPreference\('light'\);\s*\}\s*else\s*\{\s*setUserPreference\('dark'\);\s*\}/);
    assert.match(toggleCode, /dark:bg-\[#111827\]/);
    assert.match(toggleCode, /dark:text-cyan-400/);
  });

  await t.test('3. Shop & Product Detail pages remove dark:bg-black/zinc-*, preserve crisp photos, and use adaptive Footer', () => {
    const shopCode = readRepoFile('src/pages/Shop.tsx');
    const pdpCode = readRepoFile('src/pages/ShopProductDetailPage.tsx');
    const heroCode = readRepoFile('src/components/shop/ShopHeroFourBanner.tsx');
    const skeletonsCode = readRepoFile('src/components/shop/ShopSkeletons.tsx');
    const footerCode = readRepoFile('src/components/Footer.tsx');
    const navbarCode = readRepoFile('src/components/Navbar.tsx');
    const mobileNavCode = readRepoFile('src/components/common/MobileBottomNav.tsx');

    // No harsh pure black or legacy zinc-* classes in public Shop views
    for (const [label, src] of [
      ['Shop.tsx', shopCode],
      ['ShopProductDetailPage.tsx', pdpCode],
      ['ShopSkeletons.tsx', skeletonsCode],
    ] as const) {
      assert.doesNotMatch(src, /dark:bg-black/, `${label} must use #090D16 instead of dark:bg-black`);
      assert.doesNotMatch(src, /\b(?:bg|text|border)-zinc-\d+/, `${label} must not contain unmapped zinc-* tokens`);
    }

    // Hero and PDP images must not be dimmed with opacity classes
    assert.doesNotMatch(heroCode, /<img[^>]*opacity-85/, 'Hero banner <img> must not be dimmed with opacity-85');
    assert.doesNotMatch(pdpCode, /opacity-80/, 'Product gallery thumbnails must not be dimmed with opacity-80');

    // Footer scoped adaptive mode on Shop pages only; ThemeToggle still strictly absent from Footer
    assert.match(shopCode, /<Footer themeMode="adaptive"/);
    const adaptiveFooters = pdpCode.match(/<Footer themeMode="adaptive"/g) || [];
    assert.equal(adaptiveFooters.length, 4, 'All 4 ShopProductDetailPage states must pass themeMode="adaptive" to Footer');
    assert.ok(footerCode.includes("themeMode = 'dark'"), 'Footer must default to dark for non-Shop pages');
    assert.ok(!footerCode.includes('ThemeToggle'), 'Footer must never render ThemeToggle');

    // Adaptive glass surfaces on Navbar and MobileBottomNav
    assert.match(navbarCode, /dark:bg-\[#090D16\]\/95/);
    assert.match(mobileNavCode, /dark:bg-\[#090D16\]\/95/);
  });

  await t.test('4. SSR rendering of Shop Discovery, Autocomplete, Hero/Static Banners, Services, Skeletons, and Adaptive Footer', () => {
    const product = makeProduct();
    const service = makeServiceItem();
    const heroNoImage = makeHeroSlide({ id: 'hero-no-img', desktopImageUrl: '' });
    const heroWithImage = makeHeroSlide({
      id: 'hero-with-img',
      desktopImageUrl: 'https://cdn.example.com/hero.webp',
    });

    const discoveryHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(ShopDesktopDiscoveryBar, {
          products: [product],
          isLoadingCatalog: false,
          searchQuery: 'iPhone 15',
          onSearchQueryChange: () => {},
          selectedCategory: 'ALL',
          activeDeviceFilter: 'all',
          onSelectCategoryPill: () => {},
          onSelectPopularTag: () => {},
          onSubmitSearch: () => {},
        })
      )
    );
    assert.match(discoveryHtml, /dark:bg-\[#111827\]/);
    assert.match(discoveryHtml, /dark:bg-cyan-400/);
    assert.match(discoveryHtml, /shop-desktop-discovery-search-input/);

    const dropdownHtml = renderToStaticMarkup(
      React.createElement(ShopSearchAutocompleteDropdown, {
        id: 'test-dropdown',
        query: 'iPhone',
        suggestions: [product],
        totalMatches: 1,
        isLoading: false,
        highlightedIndex: 0,
        onHighlightIndex: () => {},
        onSelectProduct: () => {},
        onSubmitSearch: () => {},
      })
    );
    assert.match(dropdownHtml, /aria-selected="true"/);
    assert.match(dropdownHtml, /dark:bg-\[#1E293B\]/);
    assert.match(dropdownHtml, /16,500/);

    const emptyDropdownHtml = renderToStaticMarkup(
      React.createElement(ShopSearchAutocompleteDropdown, {
        id: 'test-dropdown-empty',
        query: 'NonexistentModel',
        suggestions: [],
        totalMatches: 0,
        isLoading: false,
        highlightedIndex: -1,
        onHighlightIndex: () => {},
        onSelectProduct: () => {},
        onSubmitSearch: () => {},
      })
    );
    assert.match(emptyDropdownHtml, /No matching products found for/);

    const heroHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(ShopHeroFourBanner, {
          heroSlides: [heroNoImage, heroWithImage],
          staticBanners: {
            slot1: null,
            slot2: null,
            slot3: null,
          },
        })
      )
    );
    assert.match(heroHtml, /from-\[#F8FAFC\]/);
    assert.match(heroHtml, /dark:from-\[#090D16\]/);
    assert.match(heroHtml, /https:\/\/cdn\.example\.com\/hero\.webp/);
    assert.doesNotMatch(heroHtml, /opacity-85/);

    const servicesHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(RecommendedServicesSection, {
          initialServices: [service],
        })
      )
    );
    assert.match(servicesHtml, /Front Glass OCA Replacement/);
    assert.match(servicesHtml, /dark:bg-\[#111827\]/);
    assert.match(servicesHtml, /dark:hover:border-cyan-400\/60/);

    const skeletonHtml = renderToStaticMarkup(React.createElement(ShopPublicStorefrontSkeleton));
    assert.match(skeletonHtml, /dark:bg-\[#111827\]/);
    assert.match(skeletonHtml, /motion-reduce:animate-none/);

    const adaptiveFooterHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          TooltipProvider,
          null,
          React.createElement(Footer, { themeMode: 'adaptive' })
        )
      )
    );
    assert.match(adaptiveFooterHtml, /bg-white dark:bg-\[#090D16\]/);
    assert.match(adaptiveFooterHtml, /bg-slate-50 dark:bg-\[#111827\]/);

    const defaultFooterHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(TooltipProvider, null, React.createElement(Footer))
      )
    );
    assert.match(defaultFooterHtml, /bg-slate-950/);
  });

  await t.test('5. Home page remains untouched by Shop theme changes', () => {
    const homeCode = readRepoFile('src/pages/Home.tsx');
    assert.doesNotMatch(homeCode, /themeMode="adaptive"/);
    assert.doesNotMatch(homeCode, /ShopHeroFourBanner/);
  });
});
