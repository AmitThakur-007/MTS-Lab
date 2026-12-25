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

    // Light baseline tokens (Hardware-laboratory Obsidian & Rich Slate palette)
    assert.match(css, /--shop-bg:\s*#F8FAFC;/);
    assert.match(css, /--shop-surface:\s*#FFFFFF;/);
    assert.match(css, /--shop-surface-secondary:\s*#F1F5F9;/);
    assert.match(css, /--shop-border:\s*#E2E8F0;/);
    assert.match(css, /--shop-text-primary:\s*#1E293B;/);
    assert.match(css, /--shop-accent:\s*#111318;/);
    assert.match(css, /--shop-accent-amber:\s*#B45309;/);

    // Dark theme tokens
    assert.match(css, /--shop-bg:\s*#090D16;/);
    assert.match(css, /--shop-surface:\s*#111827;/);
    assert.match(css, /--shop-surface-secondary:\s*#1E293B;/);
    assert.match(css, /--shop-border:\s*#1E293B;/);
    assert.match(css, /--shop-text-primary:\s*#F8FAFC;/);
    assert.match(css, /--shop-accent:\s*#F8FAFC;/);

    // Explicitly themed across .theme-light, .theme-neutral-default, .theme-night, .theme-festival-tihar
    for (const selector of ['.theme-light', '.theme-neutral-default', '.theme-night', '.theme-festival-tihar']) {
      const idx = css.indexOf(selector);
      assert.ok(idx !== -1, `${selector} block must exist in src/index.css`);
      const block = css.slice(idx, css.indexOf('}', idx) + 1);
      assert.ok(block.includes('--shop-bg:'), `${selector} must define --shop-bg`);
      assert.ok(block.includes('--shop-surface:'), `${selector} must define --shop-surface`);
      const shopLines = block.split('\n').filter((l) => l.includes('--shop-')).join('\n');
      assert.ok(!shopLines.includes('#0891B2') && !shopLines.includes('#22D3EE'), `${selector} --shop-* tokens must not use legacy cyan tokens`);
    }
  });

  await t.test('2. ThemeToggle cycles deterministically across Light, Dark & Night using centralized semantic tokens', () => {
    const toggleCode = readRepoFile('src/components/common/ThemeToggle.tsx');
    assert.match(toggleCode, /if\s*\(isNightMode\)\s*\{\s*setUserPreference\('light'\);\s*\}\s*else\s*if\s*\(isDarkMode\)\s*\{\s*setUserPreference\('night'\);\s*\}\s*else\s*\{\s*setUserPreference\('dark'\);\s*\}/);
    assert.match(toggleCode, /bg-\[var\(--modal-surface\)\]/);
    assert.doesNotMatch(toggleCode, /\b(?:bg|text|border|ring)-cyan-\d+/);
  });

  await t.test('3. Shop & Product Detail pages remove sky-blue/cyan, dark:bg-black/zinc-*, preserve crisp photos, and use adaptive surfaces', () => {
    const shopCode = readRepoFile('src/pages/Shop.tsx');
    const pdpCode = readRepoFile('src/pages/ShopProductDetailPage.tsx');
    const heroCode = readRepoFile('src/components/shop/ShopHeroFourBanner.tsx');
    const discoveryCode = readRepoFile('src/components/shop/ShopDesktopDiscoveryBar.tsx');
    const autocompleteCode = readRepoFile('src/components/shop/ShopSearchAutocompleteDropdown.tsx');
    const servicesCode = readRepoFile('src/components/services/RecommendedServicesSection.tsx');
    const skeletonsCode = readRepoFile('src/components/shop/ShopSkeletons.tsx');
    const footerCode = readRepoFile('src/components/Footer.tsx');
    const navbarCode = readRepoFile('src/components/Navbar.tsx');
    const mobileNavCode = readRepoFile('src/components/common/MobileBottomNav.tsx');

    // No harsh pure black, legacy zinc-*, or sky-blue/cyan classes in public Shop views
    for (const [label, src] of [
      ['Shop.tsx', shopCode],
      ['ShopProductDetailPage.tsx', pdpCode],
      ['ShopSkeletons.tsx', skeletonsCode],
      ['ShopHeroFourBanner.tsx', heroCode],
      ['ShopDesktopDiscoveryBar.tsx', discoveryCode],
      ['ShopSearchAutocompleteDropdown.tsx', autocompleteCode],
      ['RecommendedServicesSection.tsx', servicesCode],
      ['MobileBottomNav.tsx', mobileNavCode],
    ] as const) {
      assert.doesNotMatch(src, /dark:bg-black/, `${label} must use #090D16 instead of dark:bg-black`);
      assert.doesNotMatch(src, /\b(?:bg|text|border)-zinc-\d+/, `${label} must not contain unmapped zinc-* tokens`);
      assert.doesNotMatch(src, /\b(?:bg|text|border|ring)-(?:cyan|sky)-\d+/, `${label} must not contain sky-blue or cyan accent tokens`);
    }

    // Hero and PDP images must not be dimmed with opacity classes
    assert.doesNotMatch(heroCode, /<img[^>]*opacity-85/, 'Hero banner <img> must not be dimmed with opacity-85');
    assert.doesNotMatch(pdpCode, /opacity-80/, 'Product gallery thumbnails must not be dimmed with opacity-80');

    // Unified permanent dark Footer on Shop and Product Detail pages; ThemeToggle strictly absent
    assert.match(shopCode, /<Footer\s*\/>/);
    assert.doesNotMatch(shopCode, /themeMode=/);
    const pdpFooters = pdpCode.match(/<Footer(?:\s+className="[^"]*")?\s*\/>/g) || [];
    assert.equal(pdpFooters.length, 4, 'All 4 ShopProductDetailPage states must render the unified permanent dark Footer');
    assert.doesNotMatch(pdpCode, /themeMode=/);
    assert.ok(footerCode.includes('bg-[#090D16]'), 'Footer must enforce permanent #090D16 dark surface');
    assert.ok(!footerCode.includes('themeMode'), 'Footer must never switch to adaptive/light mode');
    assert.ok(!footerCode.includes('ThemeToggle'), 'Footer must never render ThemeToggle');

    // Semantic token surfaces on Navbar and MobileBottomNav
    assert.match(navbarCode, /bg-\[var\(--surface\)\]\/95/);
    assert.match(navbarCode, /border-\[var\(--line\)\]/);
    assert.match(mobileNavCode, /bg-\[var\(--surface\)\]/);
    assert.match(mobileNavCode, /border-\[var\(--line\)\]/);
    assert.match(mobileNavCode, /bg-\[var\(--brand-fill\)\]/);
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
    assert.match(discoveryHtml, /bg-\[var\(--surface\)\]/);
    assert.match(discoveryHtml, /bg-\[var\(--brand-fill\)\]/);
    assert.match(discoveryHtml, /text-\[var\(--on-brand\)\]/);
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
    assert.match(dropdownHtml, /bg-\[var\(--raised\)\]/);
    assert.match(dropdownHtml, /bg-\[var\(--surface\)\]/);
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
    assert.match(heroHtml, /bg-\[var\(--surface\)\]/);
    assert.match(heroHtml, /bg-\[var\(--brand-fill\)\]/);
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
    assert.match(servicesHtml, /bg-\[var\(--surface\)\]/);
    assert.match(servicesHtml, /hover:border-\[var\(--line-strong\)\]/);

    const skeletonHtml = renderToStaticMarkup(React.createElement(ShopPublicStorefrontSkeleton));
    assert.match(skeletonHtml, /bg-\[var\(--surface\)\]/);
    assert.match(skeletonHtml, /bg-\[var\(--raised\)\]/);
    assert.match(skeletonHtml, /motion-reduce:animate-none/);

    const footerHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(TooltipProvider, null, React.createElement(Footer))
      )
    );
    assert.match(footerHtml, /mts-site-footer/);
    assert.match(footerHtml, /bg-\[#090D16\]/);
    assert.match(footerHtml, /bg-\[#111827\]/);
    assert.doesNotMatch(footerHtml, /bg-white/);
    assert.doesNotMatch(footerHtml, /bg-slate-50/);
  });

  await t.test('5. Home page remains untouched by Shop theme changes', () => {
    const homeCode = readRepoFile('src/pages/Home.tsx');
    assert.doesNotMatch(homeCode, /themeMode="adaptive"/);
    assert.doesNotMatch(homeCode, /ShopHeroFourBanner/);
  });

  await t.test('6. Hero banner CTA, text colors, directional scrim, and controls lock high contrast across Light & Dark themes', () => {
    const css = readRepoFile('src/index.css');
    assert.match(css, /:not\(\.mts-shop-hero-isolated\):not\(\.mts-shop-hero-isolated \*\)/);
    assert.match(css, /\.mts-shop-hero-primary-cta\s*\{[\s\S]*background-color:\s*#FFFFFF;[\s\S]*color:\s*#0F172A;/);

    const slide1 = makeHeroSlide({
      id: 'hero-contrast-1',
      title: 'Samsung Galaxy S25 Ultra Back Panel Replacement',
      subtitle: 'Precision Back Glass Restoration',
      promotionalDescription: 'Damaged or cracked back glass?',
      desktopImageUrl: 'https://cdn.example.com/s25-hero.webp',
      ctaText: 'Explore Showcase',
      ctaUrl: '/services',
    });
    const slide2 = makeHeroSlide({
      id: 'hero-contrast-2',
      title: 'OEM OLED Display Calibration',
      subtitle: 'Display Lab',
      promotionalDescription: 'Factory OCA glass lamination.',
      desktopImageUrl: 'https://cdn.example.com/s25-hero-2.webp',
      ctaText: 'Book Repair',
      ctaUrl: '/services',
    });

    const heroHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(ShopHeroFourBanner, {
          heroSlides: [slide1, slide2],
          staticBanners: { slot1: null, slot2: null, slot3: null },
        })
      )
    );

    // Primary CTA Option A: Crisp White Pill Button isolated from .dark .bg-white override
    assert.match(heroHtml, /mts-shop-hero-isolated/);
    assert.match(heroHtml, /mts-shop-hero-primary-cta/);
    assert.match(heroHtml, /keep-white/);
    assert.match(heroHtml, /bg-\[#FFFFFF\]/);
    assert.match(heroHtml, /text-\[#0F172A\]/);
    assert.match(heroHtml, /hover:bg-\[#F1F5F9\]/);
    assert.match(heroHtml, /shadow-md/);
    assert.match(heroHtml, /rounded-full/);

    // Locked hero text colors
    assert.match(heroHtml, /uppercase tracking-wider text-\[#FBBF24\]/);
    assert.match(heroHtml, /text-\[#FFFFFF\]/);
    assert.match(heroHtml, /text-\[#CBD5E1\]/);

    // Scoped directional contrast scrim behind left/bottom text & CTA
    assert.match(heroHtml, /bg-gradient-to-r from-slate-950\/90 via-slate-950\/60 to-transparent/);
    assert.match(heroHtml, /bg-gradient-to-t from-slate-950\/90 via-slate-950\/60 to-transparent/);

    // Carousel arrows & pagination dots (#1E293B / #334155 / #F8FAFC)
    assert.match(heroHtml, /bg-\[#1E293B\]\/90/);
    assert.match(heroHtml, /border-\[#334155\]/);
    assert.match(heroHtml, /text-\[#F8FAFC\]/);
    assert.doesNotMatch(heroHtml, /\b(?:bg|text|border|ring)-(?:cyan|sky)-\d+/);

    // Discovery bar Search button & active pill use #1E293B / #334155 / #F8FAFC in Dark Mode
    const discoveryHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(ShopDesktopDiscoveryBar, {
          products: [makeProduct()],
          isLoadingCatalog: false,
          searchQuery: '',
          onSearchQueryChange: () => {},
          selectedCategory: 'ALL',
          activeDeviceFilter: 'all',
          onSelectCategoryPill: () => {},
          onSelectPopularTag: () => {},
          onSubmitSearch: () => {},
        })
      )
    );
    assert.match(discoveryHtml, /bg-\[var\(--brand-fill\)\][^"]*text-\[var\(--on-brand\)\]/);
    assert.match(discoveryHtml, /border-\[var\(--line-strong\)\][^"]*bg-\[var\(--surface\)\]/);
  });
});
