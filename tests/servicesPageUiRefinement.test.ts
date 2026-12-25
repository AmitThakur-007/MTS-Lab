import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DEVICE_OPTIONS } from '../src/pages/Services';

const servicesPath = path.resolve(process.cwd(), 'src/pages/Services.tsx');
const servicesContent = fs.readFileSync(servicesPath, 'utf8');
const cssPath = path.resolve(process.cwd(), 'src/index.css');
const cssContent = fs.readFileSync(cssPath, 'utf8');

test('Services page removes breadcrumb bar, hero badge, visible hero heading, and subtitle', () => {
  assert.ok(!servicesContent.includes('aria-label="Breadcrumb"'), 'Breadcrumb nav must be removed from Services page');
  assert.ok(!servicesContent.includes('MTS Official Service Catalog'), 'Hero badge must be removed');
  assert.ok(!servicesContent.includes('Smartphone Repair Services & Pricing'), 'Hero heading must be removed');
  assert.ok(
    !servicesContent.includes('Explore lab-certified hardware restoration services with transparent pricing and expert turnaround.'),
    'Hero subtitle must be removed'
  );
  assert.ok(!servicesContent.includes('id="service-catalog-hero"'), 'Hero section wrapper must be removed');
});

test('Services page positions search bar at the top with exact placeholder and hierarchy', () => {
  const mainMatch = servicesContent.match(/<main[\s\S]*?>([\s\S]*)<\/main>/);
  assert.ok(mainMatch, '<main> must exist');
  const mainBody = mainMatch[1];

  const searchIdx = mainBody.indexOf('id="service-catalog-search"');
  const formIdx = mainBody.indexOf('id="service-search-form"');
  const trendingIdx = mainBody.indexOf('id="trending-search-bar"');
  const filtersIdx = mainBody.indexOf('id="service-filters-section"');
  const catalogIdx = mainBody.indexOf('id="services-catalog-results"');

  assert.ok(searchIdx !== -1 && formIdx !== -1 && trendingIdx !== -1 && filtersIdx !== -1 && catalogIdx !== -1);
  assert.ok(searchIdx < formIdx, 'Search form must be inside top search section');
  assert.ok(formIdx < trendingIdx, 'Trending bar must follow search bar');
  assert.ok(trendingIdx < filtersIdx, 'Device categories and Filters & Brands must follow trending bar');
  assert.ok(filtersIdx < catalogIdx, 'Catalog grid must follow device categories and Filters & Brands');

  assert.ok(
    servicesContent.includes('placeholder="Search by device model, repair type, or problem..."'),
    'Search input must use the exact requested placeholder'
  );
  assert.ok(servicesContent.includes('id="search-action-btn"'), 'Search submit button must be present');
  assert.ok(servicesContent.includes('min-w-0'), 'Search input must include min-w-0 to prevent narrow mobile overflow');
});

test('Trending bar is a single horizontally scrollable row with uniform pills and no orange icons', () => {
  const trendingMatch = servicesContent.match(/id="trending-search-bar"[\s\S]*?<\/div>/);
  assert.ok(trendingMatch, '#trending-search-bar must exist');
  const trendingMarkup = trendingMatch[0];

  assert.ok(trendingMarkup.includes('TRENDING:'), 'TRENDING: label must be present');
  assert.ok(trendingMarkup.includes('overflow-x-auto') && trendingMarkup.includes('no-scrollbar'), 'Trending bar must support smooth hidden-scrollbar horizontal scrolling');
  assert.ok(trendingMarkup.includes('w-fit max-w-full mx-auto'), 'Trending bar must center cleanly on wide viewports without left-edge scroll clipping');
  assert.ok(!trendingMarkup.includes('text-amber-500'), 'Trending tags must not contain mismatched orange icons');
  assert.ok(!trendingMarkup.includes('ChipIcon'), 'Trending tags must not render decorative icons');
  assert.ok(trendingMarkup.includes('executeSearch(text)'), 'Trending tags must preserve executeSearch click handler');
  assert.ok(trendingMarkup.includes('bg-[var(--surface)]') && trendingMarkup.includes('bg-[var(--brand-fill)]'), 'Trending pills must use semantic theme tokens');
});

test('Device category pills and Filters & Brands preserve all 5 categories with clean Light/Dark contrast', () => {
  assert.deepEqual(
    DEVICE_OPTIONS.map((d) => d.label),
    ['All Devices', 'Smartphones & iPhones', 'Laptops', 'Tablets & iPads', 'Smart TVs']
  );

  const filterSection = servicesContent.match(/id="service-filters-section"[\s\S]*?id="services-catalog-results"/)?.[0] || '';
  assert.ok(filterSection.includes('role="tablist"'), 'Device categories must preserve tablist semantics');
  assert.ok(filterSection.includes('overflow-x-auto no-scrollbar'), 'Device categories must scroll cleanly in one row on mobile/tablet');
  assert.ok(filterSection.includes('id="toggle-filters-brands-btn"'), 'Filters & Brands control must remain in top control bar');
  assert.ok(!filterSection.includes('<span>Hardware Device</span>'), 'Redundant mobile Hardware Device header row should be removed');
});

test('Global CSS defines .no-scrollbar and .scrollbar-none for cross-browser horizontal scrollbars', () => {
  assert.ok(cssContent.includes('.no-scrollbar'), 'index.css must define .no-scrollbar');
  assert.ok(cssContent.includes('.scrollbar-none'), 'index.css must define .scrollbar-none');
  assert.ok(cssContent.includes('scrollbar-width: none'), 'Scrollbar utility must hide Firefox scrollbar');
});
