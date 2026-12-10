import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { RepairPriceItem } from '../src/store/serviceCache';
import {
  analyzeServiceSearchQuery,
  searchAndFilterServices,
  getAvailableServicesHeading,
  formatServiceCardDisplayTitle,
  getEmptySearchStateInfo,
  buildServiceWhatsappUrl,
} from '../src/lib/serviceSearch';

const TEST_CATALOG: RepairPriceItem[] = [
  {
    id: 'ip11-disp',
    brand: 'Iphone',
    model: '11',
    category: 'Display',
    problem: 'Broken Screen',
    serviceName: 'Liquid Retina Display Replacement',
    price: 7500,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
  },
  {
    id: 'ip11-batt',
    brand: 'Iphone',
    model: '11',
    category: 'Battery',
    problem: 'Battery Draining Fast',
    serviceName: 'Battery Replacement',
    price: 2800,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
  },
  {
    id: 'ip13-disp',
    brand: 'Apple',
    model: 'iPhone 13',
    category: 'Display',
    problem: 'Display Not Working / Cracked Screen',
    serviceName: 'OLED Display Replacement',
    price: 16500,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
  },
  {
    id: 'ip13-batt',
    brand: 'Apple',
    model: 'iPhone 13',
    category: 'Battery',
    problem: 'Battery Health Low',
    serviceName: 'iPhone 13 Battery Replacement',
    price: 4500,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
  },
  {
    id: 'ip13-ic',
    brand: 'Apple',
    model: 'iPhone 13',
    category: 'Motherboard / IC',
    problem: 'Dead Device / No Power',
    serviceName: 'Motherboard & Power IC Repair',
    price: 6500,
    priceType: 'STARTING_FROM',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
  },
  {
    id: 'ip13pro-disp',
    brand: 'Apple',
    model: 'iPhone 13 Pro',
    category: 'Display',
    problem: 'White Screen / WSOD',
    serviceName: '120Hz ProMotion OLED Display Replacement',
    price: 24500,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
  },
  {
    id: 'ip15pm-back',
    brand: 'Apple',
    model: 'iPhone 15 Pro Max',
    category: 'Back Glass',
    problem: 'Cracked Back Glass',
    serviceName: 'Back Glass Replacement',
    price: 9500,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
  },
  {
    id: 's23-line',
    brand: 'Samsung',
    model: 'Galaxy S23',
    category: 'Lining',
    problem: 'Vertical Green Line on Screen',
    serviceName: 'Laser Green Line Removal',
    price: 7000,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
  },
  {
    id: 's23-disp',
    brand: 'Samsung',
    model: 'Galaxy S23',
    category: 'Display',
    problem: 'Touch Not Working',
    serviceName: 'AMOLED Display Assembly Replacement',
    price: 21000,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
  },
  {
    id: 's23-chg',
    brand: 'Samsung',
    model: 'Galaxy S23',
    category: 'Charging',
    problem: 'Not Charging / Loose Type-C Port',
    serviceName: 'Charging Port & Sub-Board Repair',
    price: 3200,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
  },
  {
    id: 's24u-water',
    brand: 'Samsung',
    model: 'Galaxy S24 Ultra',
    category: 'Water Damage',
    problem: 'Liquid Spill Corrosion',
    serviceName: 'Ultrasonic Water Damage Revival',
    price: 4500,
    priceType: 'STARTING_FROM',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
  },
  {
    id: 'pixel7-cam',
    brand: 'Google',
    model: 'Pixel 7',
    category: 'Camera',
    problem: 'Blurry Rear Camera',
    serviceName: 'Rear Camera Module Replacement',
    price: 6800,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
  },
  {
    id: 'op11-spk',
    brand: 'OnePlus',
    model: 'OnePlus 11',
    category: 'Speaker',
    problem: 'Low Earpiece & Loudspeaker Volume',
    serviceName: 'Loudspeaker Module Replacement',
    price: 2600,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
  },
  {
    id: 'mba-m2-batt',
    brand: 'Apple',
    model: 'MacBook Air M2',
    category: 'Battery',
    problem: 'Battery Draining Fast',
    serviceName: 'Genuine Battery Pack Replacement',
    price: 15500,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Laptop',
  },
  {
    id: 'ipad-pro-glass',
    brand: 'Apple',
    model: 'iPad Pro 11',
    category: 'Front Glass',
    problem: 'Cracked Outer Touch Glass',
    serviceName: 'Front Glass (OCA) Replacement',
    price: 9000,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Tablet',
  },
];

test('1. Device model searches (iPhone 11, iPhone 13, Samsung S23, MacBook Air) return strictly matching services & dynamic titles', () => {
  // iPhone 11
  const ip11Res = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'iPhone 11',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.equal(ip11Res.analysis.recognizedDevice?.displayName, 'iPhone 11');
  assert.equal(ip11Res.analysis.inferredDeviceType, 'smartphone');
  assert.equal(getAvailableServicesHeading(ip11Res.analysis), 'Available Services for iPhone 11');
  assert.deepEqual(
    ip11Res.items.map((i) => i.id).sort(),
    ['ip11-batt', 'ip11-disp']
  );
  assert.equal(
    formatServiceCardDisplayTitle(ip11Res.items.find((i) => i.id === 'ip11-batt')!, ip11Res.analysis),
    'iPhone 11 Battery Replacement'
  );

  // iPhone 13 (must NOT include iPhone 13 Pro or iPhone 11) + avoids duplicating "iPhone 13 iPhone 13 ..."
  const ip13Res = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'iphone13',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.equal(ip13Res.analysis.recognizedDevice?.displayName, 'iPhone 13');
  assert.equal(getAvailableServicesHeading(ip13Res.analysis), 'Available Services for iPhone 13');
  assert.deepEqual(
    ip13Res.items.map((i) => i.id).sort(),
    ['ip13-batt', 'ip13-disp', 'ip13-ic']
  );
  assert.equal(
    formatServiceCardDisplayTitle(ip13Res.items.find((i) => i.id === 'ip13-disp')!, ip13Res.analysis),
    'iPhone 13 OLED Display Replacement'
  );
  assert.equal(
    formatServiceCardDisplayTitle(ip13Res.items.find((i) => i.id === 'ip13-batt')!, ip13Res.analysis),
    'iPhone 13 Battery Replacement'
  );

  // Samsung S23 -> Samsung Galaxy S23
  const s23Res = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'Samsung S23',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.equal(s23Res.analysis.recognizedDevice?.displayName, 'Samsung Galaxy S23');
  assert.equal(s23Res.analysis.inferredDeviceType, 'smartphone');
  assert.equal(getAvailableServicesHeading(s23Res.analysis), 'Available Services for Samsung Galaxy S23');
  assert.deepEqual(
    s23Res.items.map((i) => i.id).sort(),
    ['s23-chg', 's23-disp', 's23-line']
  );

  // MacBook Air -> Laptop category detection + only MacBook Air services
  const mbaRes = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'MacBook Air',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.equal(mbaRes.analysis.recognizedDevice?.displayName, 'MacBook Air');
  assert.equal(mbaRes.analysis.inferredDeviceType, 'laptop');
  assert.equal(getAvailableServicesHeading(mbaRes.analysis), 'Available Services for MacBook Air');
  assert.deepEqual(mbaRes.items.map((i) => i.id), ['mba-m2-batt']);
  assert.equal(formatServiceCardDisplayTitle(mbaRes.items[0], mbaRes.analysis), 'MacBook Air Genuine Battery Pack Replacement');
});

test('2. Combined queries (iPhone 13 Display, Samsung S23 Green Line, iPhone 15 Pro Max Back Glass, Samsung S24 Ultra Water Damage)', () => {
  const ip13Disp = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'iPhone 13 Display',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.deepEqual(ip13Disp.items.map((i) => i.id), ['ip13-disp']);
  assert.equal(formatServiceCardDisplayTitle(ip13Disp.items[0], ip13Disp.analysis), 'iPhone 13 OLED Display Replacement');

  const s23Line = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'Samsung S23 Green Line',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.deepEqual(s23Line.items.map((i) => i.id), ['s23-line']);
  assert.equal(formatServiceCardDisplayTitle(s23Line.items[0], s23Line.analysis), 'Samsung Galaxy S23 Laser Green Line Removal');

  const ip15Back = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'iPhone 15 Pro Max Back Glass',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.deepEqual(ip15Back.items.map((i) => i.id), ['ip15pm-back']);
  assert.equal(formatServiceCardDisplayTitle(ip15Back.items[0], ip15Back.analysis), 'iPhone 15 Pro Max Back Glass Replacement');

  const s24Water = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'Samsung S24 Ultra Water Damage',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.deepEqual(s24Water.items.map((i) => i.id), ['s24u-water']);
});

test('3. Repair types & conversational symptom queries work accurately without mutating card titles for non-model searches', () => {
  const displayRes = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'Display',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.equal(displayRes.analysis.inferredDeviceType, null);
  assert.equal(getAvailableServicesHeading(displayRes.analysis), 'Available Services for Display Replacement');
  assert.ok(displayRes.items.length >= 4);
  assert.equal(formatServiceCardDisplayTitle(displayRes.items[0], displayRes.analysis), displayRes.items[0].serviceName);

  const batteryDraining = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'battery draining',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.ok(batteryDraining.items.some((i) => i.id === 'ip11-batt'));
  assert.ok(batteryDraining.items.some((i) => i.id === 'mba-m2-batt'));

  const notCharging = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'not charging',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.deepEqual(notCharging.items.map((i) => i.id), ['s23-chg']);

  const noSound = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'no sound',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.deepEqual(noSound.items.map((i) => i.id), ['op11-spk']);

  const cameraIssue = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'camera not working',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.deepEqual(cameraIssue.items.map((i) => i.id), ['pixel7-cam']);

  const deadPhone = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'phone not turning on',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.ok(deadPhone.items.some((i) => i.id === 'ip13-ic'));
});

test('4. Unsupported models & brand filter conflicts return zero fabricated cards and accurate WhatsApp enquiry links', () => {
  const unsupported = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'iPhone 17 Display',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.equal(unsupported.items.length, 0);
  assert.equal(unsupported.analysis.hasUnsupportedDeviceModel, true);

  const emptyUnsupported = getEmptySearchStateInfo({
    analysis: unsupported.analysis,
    selectedBrand: 'All Brands',
    selectedDeviceType: 'all',
    selectedCategory: 'all',
    catalogItems: TEST_CATALOG,
  });
  assert.equal(emptyUnsupported.reason, 'unsupported_model');
  assert.equal(
    emptyUnsupported.whatsappUrl,
    buildServiceWhatsappUrl('iPhone 17 Display')
  );
  assert.ok(emptyUnsupported.whatsappUrl.startsWith('https://wa.me/9779869276668?text='));
  assert.ok(
    decodeURIComponent(emptyUnsupported.whatsappUrl).includes(
      'Namaste MTS LAB, I would like to enquire about repair availability and pricing for iPhone 17 Display.'
    )
  );

  // Incompatible brand filter (Apple selected + searching Samsung S23)
  const conflictRes = searchAndFilterServices({
    catalogItems: TEST_CATALOG,
    activeQuery: 'Samsung S23',
    selectedDeviceType: 'smartphone',
    selectedBrand: 'Apple',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  assert.equal(conflictRes.items.length, 0);
  const emptyConflict = getEmptySearchStateInfo({
    analysis: conflictRes.analysis,
    selectedBrand: 'Apple',
    selectedDeviceType: 'smartphone',
    selectedCategory: 'all',
    catalogItems: TEST_CATALOG,
  });
  assert.equal(emptyConflict.reason, 'brand_conflict');
});

test('5. Deduplicates duplicate catalog IDs and keeps iPad tablet category inference intact', () => {
  const duplicated = [...TEST_CATALOG, TEST_CATALOG[2]];
  const res = searchAndFilterServices({
    catalogItems: duplicated,
    activeQuery: 'iPhone 13',
    selectedDeviceType: 'all',
    selectedBrand: 'All Brands',
    selectedCategory: 'all',
    sortBy: 'recommended',
  });
  const ids = res.items.map((i) => i.id);
  assert.equal(ids.length, new Set(ids).size);

  const ipadAnalysis = analyzeServiceSearchQuery('iPad Pro', TEST_CATALOG);
  assert.equal(ipadAnalysis.inferredDeviceType, 'tablet');
  assert.equal(ipadAnalysis.recognizedDevice?.displayName, 'iPad Pro');
});

test('6. Services.tsx wires live debounce, submit scroll/highlight, clear/reset parity, dynamic heading, card title & WhatsApp CTA', () => {
  const servicesSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/Services.tsx'),
    'utf8'
  );

  assert.ok(servicesSource.includes("from '@/lib/serviceSearch'"), 'Services.tsx must import serviceSearch helpers');
  assert.ok(servicesSource.includes('commitSearchQuery'), 'Services.tsx must unify search commit logic');
  assert.ok(servicesSource.includes('scrollAndHighlightResults'), 'Services.tsx must scroll & highlight on explicit submit');
  assert.ok(servicesSource.includes('resetSearchState'), 'Services.tsx must share resetSearchState across Clear and Reset Search');
  assert.ok(servicesSource.includes('id="reset-search-btn"'), 'Services.tsx must render Reset Search button in Available Services header');
  assert.ok(servicesSource.includes('id="search-clear-btn"'), 'Services.tsx must preserve Clear (×) button');
  assert.ok(servicesSource.includes('availableServicesHeading'), 'Services.tsx must render dynamic Available Services heading');
  assert.ok(servicesSource.includes('formatServiceCardDisplayTitle'), 'Services.tsx must format dynamic card titles');
  assert.ok(servicesSource.includes('Enquire on WhatsApp'), 'Services.tsx empty state must render Enquire on WhatsApp CTA');
  assert.ok(servicesSource.includes('searchAutoDeviceTypeRef'), 'Services.tsx must track auto-synced device tab state');
});
