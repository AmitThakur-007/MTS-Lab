import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  DEVICE_BRANDS,
  DEFAULT_DEVICE_BRAND,
  normalizeDeviceBrand,
  normalizeDeviceBrandOrDefault,
  isStandardDeviceBrand,
  matchesBrandFilter,
  getBrandSearchIlikeTerms,
  matchesDeviceSearchQuery,
} from '../src/lib/deviceBrands.js';
import {
  MANUFACTURER_CATALOG,
  formatIntakeDeviceLabel,
  getManufacturerDisplayName,
  resolveManufacturerKey,
} from '../src/lib/deviceCatalog.js';
import { formatDeviceName, getRepairDeviceDisplay } from '../src/lib/device.js';
import { sanitizeRepairForSupabase } from '../src/lib/supabase.js';
import { normalizeRepairRecord } from '../api/_server/routes/repairs.js';

const EXPECTED_BRANDS = [
  { value: 'iPhone', label: 'iPhone' },
  { value: 'Samsung', label: 'Samsung' },
  { value: 'Huawei', label: 'Huawei' },
  { value: 'Nokia', label: 'Nokia' },
  { value: 'TECNO', label: 'TECNO' },
  { value: 'Xiaomi', label: 'Xiaomi' },
  { value: 'Redmi', label: 'Redmi' },
  { value: 'POCO', label: 'POCO' },
  { value: 'OnePlus', label: 'OnePlus' },
  { value: 'OPPO', label: 'OPPO' },
  { value: 'Vivo', label: 'Vivo' },
  { value: 'Realme', label: 'Realme' },
  { value: 'Google', label: 'Google' },
  { value: 'Motorola', label: 'Motorola' },
  { value: 'Nothing', label: 'Nothing' },
  { value: 'Infinix', label: 'Infinix' },
  { value: 'Honor', label: 'Honor' },
  { value: 'Sony Xperia', label: 'Sony Xperia' },
  { value: 'ASUS', label: 'ASUS' },
  { value: 'Lenovo', label: 'Lenovo' },
];

const read = (relPath: string) => fs.readFileSync(path.join(process.cwd(), relPath), 'utf8');

test('1. Shared DEVICE_BRANDS & MANUFACTURER_CATALOG expose the exact 20 standardized brands', () => {
  assert.deepEqual([...DEVICE_BRANDS], EXPECTED_BRANDS);
  assert.equal(DEVICE_BRANDS.length, 20);
  assert.equal(DEFAULT_DEVICE_BRAND, 'iPhone');

  const catalogBrands = MANUFACTURER_CATALOG.map((m) => ({
    value: m.id,
    label: m.displayName,
  }));
  assert.deepEqual(catalogBrands, EXPECTED_BRANDS);

  // Xiaomi, Redmi, POCO must remain three separate options
  const values = DEVICE_BRANDS.map((b) => b.value);
  assert.ok(values.includes('Xiaomi'));
  assert.ok(values.includes('Redmi'));
  assert.ok(values.includes('POCO'));

  // Exact disallowed legacy/grouped labels must not appear in dropdown list
  for (const forbidden of [
    'Apple',
    'Apple iPhone',
    'Samsung Galaxy',
    'Google Pixel',
    'Nothing Phone',
    'Other Brand',
    'Other Manufacturer',
    'itel',
  ]) {
    assert.ok(!values.includes(forbidden as any), `Forbidden brand present: ${forbidden}`);
  }
});

test('2. normalizeDeviceBrand maps legacy variants cleanly and preserves unrecognized custom brands', () => {
  const cases: Array<[string | null | undefined, string]> = [
    ['apple', 'iPhone'],
    ['Apple', 'iPhone'],
    ['Apple iPhone', 'iPhone'],
    ['iphone', 'iPhone'],
    ['samsung galaxy', 'Samsung'],
    ['Samsung', 'Samsung'],
    ['huwaei', 'Huawei'],
    ['HMD Nokia', 'Nokia'],
    ['tecno', 'TECNO'],
    ['tecno mobile', 'TECNO'],
    ['mi', 'Xiaomi'],
    ['xiaomi redmi', 'Redmi'],
    ['poco', 'POCO'],
    ['1+', 'OnePlus'],
    ['oppo', 'OPPO'],
    ['vivo', 'Vivo'],
    ['real me', 'Realme'],
    ['Google Pixel', 'Google'],
    ['pixel', 'Google'],
    ['moto', 'Motorola'],
    ['Nothing Phone', 'Nothing'],
    ['infinix', 'Infinix'],
    ['honor', 'Honor'],
    ['sony', 'Sony Xperia'],
    ['xperia', 'Sony Xperia'],
    ['asus', 'ASUS'],
    ['rog', 'ASUS'],
    ['lenovo', 'Lenovo'],
    // Unrecognized custom legacy values preserved cleanly
    ['BlackBerry', 'BlackBerry'],
    ['itel', 'itel'],
    ['', ''],
    [null, ''],
  ];

  for (const [input, expected] of cases) {
    assert.equal(normalizeDeviceBrand(input), expected, `Failed normalizing: ${String(input)}`);
  }

  assert.equal(normalizeDeviceBrandOrDefault(undefined), 'iPhone');
  assert.equal(normalizeDeviceBrandOrDefault('  '), 'iPhone');
  assert.equal(normalizeDeviceBrandOrDefault('Apple'), 'iPhone');
  assert.equal(normalizeDeviceBrandOrDefault('BlackBerry'), 'BlackBerry');

  assert.equal(isStandardDeviceBrand('apple'), true);
  assert.equal(isStandardDeviceBrand('Google Pixel'), true);
  assert.equal(isStandardDeviceBrand('BlackBerry'), false);
});

test('3. Display formatters prevent Apple branding and avoid duplicated brand prefixes', () => {
  const ip13 = formatDeviceName('apple', '13 Pro Max');
  assert.equal(ip13.brand, 'iPhone');
  assert.equal(ip13.model, 'iPhone 13 Pro Max');
  assert.equal(ip13.fullName, 'iPhone 13 Pro Max');
  assert.ok(!ip13.fullName.includes('Apple'));
  assert.ok(!ip13.fullName.includes('iPhone iPhone'));

  const ipBlank = formatDeviceName('Apple', '');
  assert.equal(ipBlank.brand, 'iPhone');
  assert.equal(ipBlank.fullName, 'iPhone');

  const sony = formatDeviceName('Sony Xperia', 'Xperia 1 V');
  assert.equal(sony.brand, 'Sony Xperia');
  assert.equal(sony.fullName, 'Sony Xperia 1 V');

  const sonyLegacy = formatDeviceName('sony', 'Xperia 5 IV');
  assert.equal(sonyLegacy.brand, 'Sony Xperia');
  assert.equal(sonyLegacy.fullName, 'Sony Xperia 5 IV');

  const google = formatDeviceName('Google Pixel', 'Pixel 8 Pro');
  assert.equal(google.brand, 'Google');
  assert.equal(google.fullName, 'Google Pixel 8 Pro');

  const nothing = formatDeviceName('Nothing Phone', 'Phone (2)');
  assert.equal(nothing.brand, 'Nothing');
  assert.equal(nothing.fullName, 'Nothing Phone (2)');

  assert.equal(formatIntakeDeviceLabel('Apple', '15 Pro'), 'iPhone 15 Pro');
  assert.equal(formatIntakeDeviceLabel('Sony Xperia', 'Xperia 1 VI'), 'Sony Xperia 1 VI');
  assert.equal(getManufacturerDisplayName('Google Pixel'), 'Google');
  assert.equal(resolveManufacturerKey('Nothing Phone'), 'Nothing');

  const detailDisplay = getRepairDeviceDisplay({
    deviceBrand: 'Google Pixel',
    deviceModel: 'Pixel 9 Pro',
  });
  assert.equal(detailDisplay.brand, 'Google');
  assert.equal(detailDisplay.fullName, 'Google Pixel 9 Pro');
});

test('4. Search & filter helpers match standardized and legacy historical brand values seamlessly', () => {
  // Brand dropdown filter parity
  assert.equal(matchesBrandFilter('apple', 'iPhone'), true);
  assert.equal(matchesBrandFilter('Apple iPhone', 'iPhone'), true);
  assert.equal(matchesBrandFilter('iPhone', 'iPhone'), true);
  assert.equal(matchesBrandFilter('Google Pixel', 'Google'), true);
  assert.equal(matchesBrandFilter('Sony', 'Sony Xperia'), true);
  assert.equal(matchesBrandFilter('Samsung', 'iPhone'), false);
  assert.equal(matchesBrandFilter('BlackBerry', 'ALL'), true);
  assert.equal(matchesBrandFilter('BlackBerry', 'other'), true);
  assert.equal(matchesBrandFilter('apple', 'other'), false);

  // Search query parity
  assert.equal(matchesDeviceSearchQuery('apple', '14 Pro', 'iPhone'), true);
  assert.equal(matchesDeviceSearchQuery('iPhone', '14 Pro', 'apple'), true);
  assert.equal(matchesDeviceSearchQuery('Google Pixel', 'Pixel 8', 'Google'), true);
  assert.equal(matchesDeviceSearchQuery('Sony', 'Xperia 1 V', 'Sony Xperia'), true);
  assert.equal(matchesDeviceSearchQuery('TECNO', 'Camon 30', 'camon'), true);

  // Backend Supabase ILIKE expansion
  const iphoneTerms = getBrandSearchIlikeTerms('iPhone').map((t) => t.toLowerCase());
  assert.ok(iphoneTerms.includes('iphone'));
  assert.ok(iphoneTerms.includes('apple'));

  const googleTerms = getBrandSearchIlikeTerms('Google').map((t) => t.toLowerCase());
  assert.ok(googleTerms.includes('google'));
  assert.ok(googleTerms.includes('google pixel'));
});

test('5. Backend normalization, Supabase sanitizer, and public tracking normalize legacy brands safely', () => {
  const sanitized = sanitizeRepairForSupabase({
    repairNumber: 'MTS-2026-9999',
    deviceBrand: 'Apple iPhone',
    deviceModel: 'iPhone 15 Pro',
  });
  assert.equal(sanitized.deviceBrand, 'iPhone');

  const normalized = normalizeRepairRecord({
    id: 'rep_999',
    deviceBrand: 'Google Pixel',
    deviceModel: 'Pixel 8',
  });
  assert.equal(normalized.deviceBrand, 'Google');
  assert.equal(normalized.device_brand, 'Google');

  const publicRoute = read('api/_server/routes/public.ts');
  const standaloneTrack = read('api/track.ts');
  assert.ok(publicRoute.includes('normalizeDeviceBrand'), 'public.ts must normalize deviceBrand');
  assert.ok(standaloneTrack.includes('normalizeDeviceBrand'), 'api/track.ts must normalize deviceBrand');
});

test('6. All Brand dropdowns share the single source of truth and Model Name stays free-text everywhere', () => {
  const sharedConfigConsumers = [
    'src/pages/dashboard/NewRepair.tsx',
    'src/components/repair/EditRepairModal.tsx',
    'src/pages/dashboard/Repairs.tsx',
    'src/pages/dashboard/CourierManagement.tsx',
    'src/components/courier/CourierEditModal.tsx',
    'src/components/revenue/RepairProfitabilityTable.tsx',
    'src/components/repair-damage/RecordDamageDialog.tsx',
  ];

  for (const file of sharedConfigConsumers) {
    const content = read(file);
    assert.ok(
      content.includes('DEVICE_BRANDS') || content.includes('MANUFACTURER_CATALOG'),
      `${file} must import shared brand config`
    );
    assert.ok(!content.includes('Apple iPhone'), `${file} must not contain Apple iPhone`);
    assert.ok(!content.includes('Samsung Galaxy'), `${file} must not contain Samsung Galaxy`);
    assert.ok(!content.includes('Google Pixel'), `${file} must not contain Google Pixel`);
    assert.ok(!content.includes('Nothing Phone'), `${file} must not contain Nothing Phone`);
  }

  // Verify EditRepairModal preserves Model Name as plain editable <Input> & does not reset deviceModel on brand change
  const editModal = read('src/components/repair/EditRepairModal.tsx');
  assert.ok(editModal.includes('onValueChange={(v) => setFormData({ ...formData, deviceBrand: v })}'));
  const editModelBlock = editModal.match(/Model Name \*[\s\S]*?onChange=\{\(e\) => setFormData\(\{ \.\.\.formData, deviceModel: e\.target\.value \}\)\}/);
  assert.ok(editModelBlock, 'EditRepairModal must keep Model Name as plain editable Input');
  assert.doesNotMatch(editModelBlock[0], /SelectTrigger|SearchableCatalogCombobox/);

  // Printable documents and courier/warranty helpers must avoid raw .deviceBrand.toUpperCase()
  for (const docFile of [
    'src/components/repair/ServiceSlipDocument.tsx',
    'src/services/warrantyCertificateService.ts',
    'src/pages/dashboard/CourierManagement.tsx',
    'src/pages/dashboard/BatteryWarrantyManagement.tsx',
    'src/lib/courierHelpers.ts',
    'api/_server/services/courierHelpers.ts',
  ]) {
    const doc = read(docFile);
    assert.doesNotMatch(doc, /\.deviceBrand\.toUpperCase\(\)/, `${docFile} must not render raw deviceBrand.toUpperCase()`);
  }
});
