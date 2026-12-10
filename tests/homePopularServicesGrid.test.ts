import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const homePath = path.resolve(process.cwd(), 'src/pages/Home.tsx');
const homeContent = fs.readFileSync(homePath, 'utf8');

const EXPECTED_CATEGORIES = [
  { name: 'Display', mobileLabel: 'Display' },
  { name: 'Front Glass', mobileLabel: 'Front Glass' },
  { name: 'Lining', mobileLabel: 'Lining' },
  { name: 'Flex Change', mobileLabel: 'Flex Change' },
  { name: 'Green / White Screen', mobileLabel: 'Green/White' },
  { name: 'Battery', mobileLabel: 'Battery' },
  { name: 'Charging', mobileLabel: 'Charging' },
  { name: 'Camera', mobileLabel: 'Camera' },
  { name: 'Back Glass', mobileLabel: 'Back Glass' },
  { name: 'Speaker', mobileLabel: 'Speaker' },
  { name: 'Motherboard / IC', mobileLabel: 'Motherboard' },
  { name: 'Water Damage', mobileLabel: 'Water Damage' },
  { name: 'Software', mobileLabel: 'Software' },
];

test('Popular Repair Services preserves all existing categories, mobile labels, and desktop descriptions', () => {
  const blockMatch = homeContent.match(/const POPULAR_REPAIR_CATEGORIES = \[([\s\S]*?)\];/);
  assert.ok(blockMatch, 'POPULAR_REPAIR_CATEGORIES array must exist in Home.tsx');
  const block = blockMatch[1];

  const names = [...block.matchAll(/name:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(names, EXPECTED_CATEGORIES.map((c) => c.name));

  const mobileLabels = [...block.matchAll(/mobileLabel:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(mobileLabels, EXPECTED_CATEGORIES.map((c) => c.mobileLabel));

  const searchParams = [...block.matchAll(/searchParam:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.deepEqual(searchParams, EXPECTED_CATEGORIES.map((c) => c.name));

  const descs = [...block.matchAll(/desc:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.equal(descs.length, EXPECTED_CATEGORIES.length, 'Every category must have a concise desktop description');
});

test('Popular Repair Services uses unique hardware-specific icons with no banned icons', () => {
  const blockMatch = homeContent.match(/const POPULAR_REPAIR_CATEGORIES = \[([\s\S]*?)\];/);
  assert.ok(blockMatch, 'POPULAR_REPAIR_CATEGORIES array must exist');
  const block = blockMatch[1];

  const icons = [...block.matchAll(/icon:\s*([A-Za-z0-9_]+)/g)].map((m) => m[1]);
  assert.equal(icons.length, EXPECTED_CATEGORIES.length, 'Every service must have an icon');

  const uniqueIcons = new Set(icons);
  assert.equal(uniqueIcons.size, icons.length, 'All services must use distinct icons with no duplicates');

  assert.ok(!icons.includes('Tv'), 'Green / White Screen must not use retro Tv icon');
  assert.ok(!icons.includes('Sparkles'), 'Must not use Sparkles icon');
  assert.ok(!icons.includes('Cable'), 'Flex Change must not use Cable/plug icon');
  assert.ok(!icons.includes('ScanLine'), 'Lining must not use generic horizontal ScanLine icon');

  const softwareEntry = block.match(/name:\s*'Software'[\s\S]*?\}/)?.[0] || '';
  assert.ok(!softwareEntry.includes('icon: Cpu'), 'Software must not reuse Cpu icon');
  assert.ok(softwareEntry.includes('SquareTerminal'), 'Software must use distinct terminal icon');
});

test('Popular Repair Services renders 4-column mobile square grid and 4/5-column desktop spacious cards', () => {
  const sectionMatch = homeContent.match(/<section id="services"[\s\S]*?<\/section>/);
  assert.ok(sectionMatch, 'Services section (#services) must exist in Home.tsx');
  const section = sectionMatch[0];

  assert.ok(section.includes('grid-cols-4'), 'Grid must enforce 4 columns on mobile and tablet');
  assert.ok(section.includes('xl:grid-cols-5'), 'Grid must expand to 5 columns on large desktop');
  assert.ok(section.includes('gap-2 sm:gap-3 md:gap-4'), 'Grid must apply responsive gap scaling');
  assert.ok(section.includes('aspect-square md:aspect-auto'), 'Mobile cards must be square while desktop cards expand cleanly');
  assert.ok(section.includes('rounded-2xl'), 'Cards must use rounded-2xl corners');
  assert.ok(section.includes('min-w-0'), 'Cards must include min-w-0 to prevent overflow');
  assert.ok(section.includes('category.mobileLabel'), 'Mobile cards must render concise mobileLabel');
  assert.ok(section.includes('hidden md:block'), 'Desktop title and description must be hidden on mobile');
  assert.ok(section.includes('handleCategoryClick(category.searchParam)'), 'Card click must preserve category navigation');

  // Ensure bulky card elements are absent
  assert.ok(!section.includes('Check Price'), 'Cards must not render Check Price footer rows');
  assert.ok(!section.includes('category.badge'), 'Cards must not render category pill tags');
});

test('Popular Repair Services cards support Light Mode, Dark Mode, and keyboard accessibility', () => {
  const sectionMatch = homeContent.match(/<section id="services"[\s\S]*?<\/section>/);
  assert.ok(sectionMatch, 'Services section must exist');
  const section = sectionMatch[0];

  assert.ok(section.includes('bg-white dark:bg-slate-900'), 'Cards must support light and dark backgrounds');
  assert.ok(section.includes('border-slate-200/90 dark:border-slate-800'), 'Cards must have light/dark borders');
  assert.ok(section.includes('text-slate-900 dark:text-slate-100'), 'Card titles must have light/dark contrast');
  assert.ok(section.includes('dark:text-slate-400'), 'Desktop descriptions must have high-contrast dark text');
  assert.ok(section.includes('focus-visible:ring-2'), 'Cards must preserve keyboard focus-visible indicator');
});
