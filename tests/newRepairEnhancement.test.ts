import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MANUFACTURER_CATALOG,
  resolveManufacturerKey,
  getManufacturerDisplayName,
  formatIntakeDeviceLabel,
  buildMergedManufacturerCatalog,
} from '../src/lib/deviceCatalog.js';
import { formatDeviceName } from '../src/lib/device.js';
import { detectDeviceCategory } from '../src/pages/technician/types.js';
import { hasAnyRole } from '../src/lib/roles.js';
import * as dashboardRoutes from '../src/lib/dashboardRoutes.js';
import { validateDeviceModelName } from '../src/lib/validation.js';

test('1. Manufacturer catalog includes exact 20 standardized brands with Apple -> iPhone and Google -> Google', () => {
  const requiredDisplayNames = [
    'iPhone',
    'Samsung',
    'Huawei',
    'Nokia',
    'TECNO',
    'Xiaomi',
    'Redmi',
    'POCO',
    'OnePlus',
    'OPPO',
    'Vivo',
    'Realme',
    'Google',
    'Motorola',
    'Nothing',
    'Infinix',
    'Honor',
    'Sony Xperia',
    'ASUS',
    'Lenovo',
  ];

  const actualDisplayNames = MANUFACTURER_CATALOG.map((m) => m.displayName);
  assert.deepEqual(actualDisplayNames, requiredDisplayNames);
  assert.equal(MANUFACTURER_CATALOG.length, 20);
  assert.ok(!actualDisplayNames.includes('Apple'), 'Customer-facing display label must not be generic Apple');
  assert.ok(!actualDisplayNames.includes('Apple iPhone'), 'Display label must be iPhone, not Apple iPhone');
  assert.ok(!actualDisplayNames.includes('Samsung Galaxy'), 'Display label must be Samsung, not Samsung Galaxy');
  assert.ok(!actualDisplayNames.includes('Google Pixel'), 'Display label must be Google, not Google Pixel');
  assert.ok(!actualDisplayNames.includes('Nothing Phone'), 'Display label must be Nothing, not Nothing Phone');
  assert.ok(!actualDisplayNames.includes('Other Manufacturer'), 'Other Manufacturer must not be in standardized catalog');

  const iphoneDef = MANUFACTURER_CATALOG.find((m) => m.displayName === 'iPhone');
  assert.equal(iphoneDef?.id, 'iPhone', 'Canonical standardized key must be "iPhone"');
});

test('2. Manufacturer alias resolution and intake device display formatting preserve historical Apple records cleanly', () => {
  assert.equal(resolveManufacturerKey('apple'), 'iPhone');
  assert.equal(resolveManufacturerKey('Apple'), 'iPhone');
  assert.equal(resolveManufacturerKey('iPhone'), 'iPhone');
  assert.equal(resolveManufacturerKey('Iphone'), 'iPhone');
  assert.equal(resolveManufacturerKey('Huwaei'), 'Huawei');
  assert.equal(resolveManufacturerKey('tecno mobile'), 'TECNO');
  assert.equal(resolveManufacturerKey('Google Pixel'), 'Google');

  assert.equal(getManufacturerDisplayName('apple'), 'iPhone');
  assert.equal(getManufacturerDisplayName('Apple'), 'iPhone');
  assert.equal(getManufacturerDisplayName('tecno'), 'TECNO');
  assert.equal(getManufacturerDisplayName('google'), 'Google');

  assert.equal(formatIntakeDeviceLabel('apple', 'iPhone 15 Pro Max'), 'iPhone 15 Pro Max');
  assert.equal(formatIntakeDeviceLabel('Apple', ''), 'iPhone · Unspecified Model');
  assert.equal(formatIntakeDeviceLabel('tecno', 'Camon 30 Pro 5G'), 'TECNO Camon 30 Pro 5G');
  assert.equal(formatIntakeDeviceLabel('samsung', 'Galaxy S24 Ultra'), 'Samsung Galaxy S24 Ultra');
  assert.equal(formatIntakeDeviceLabel('other', 'Dell XPS 13'), 'Dell XPS 13');
});

test('3. Dynamic RepairPrice catalog merging deduplicates models and maps Apple/Iphone and Xiaomi sub-brands cleanly', () => {
  const merged = buildMergedManufacturerCatalog([
    { brand: 'Iphone', model: '15 pro max' },
    { brand: 'Apple', model: 'iPhone 15 Pro Max' },
    { brand: 'Iphone', model: '13 mini' },
    { brand: 'Xiaomi', model: 'Redmi Note 13 Pro' },
    { brand: 'Xiaomi', model: 'POCO X6 Pro' },
    { brand: 'TECNO', model: 'Camon 30 Premier 5G' },
    { brand: 'TECNO', model: 'Spark 30 Pro' },
  ]);

  const appleEntry = merged.find((m) => m.id === 'iPhone');
  assert.ok(appleEntry, 'iPhone catalog entry should exist');
  const lowerAppleModels = appleEntry.models.map((m) => m.toLowerCase());
  assert.equal(
    lowerAppleModels.filter((m) => m === 'iphone 15 pro max').length,
    1,
    'Duplicate iPhone 15 Pro Max entries must be deduplicated'
  );
  assert.equal(
    lowerAppleModels.filter((m) => m === 'iphone 13 mini').length,
    1,
    'Normalized RepairPrice "Iphone" / "13 mini" must map cleanly without duplicating "iPhone 13 Mini"'
  );

  const redmiEntry = merged.find((m) => m.id === 'Redmi');
  assert.ok(redmiEntry?.models.some((m) => m.toLowerCase() === 'redmi note 13 pro'));
  const xiaomiEntry = merged.find((m) => m.id === 'Xiaomi');
  assert.ok(!xiaomiEntry?.models.some((m) => /^redmi\b/i.test(m)), 'Redmi rows should route to Redmi catalog');
  assert.ok(!xiaomiEntry?.models.some((m) => /^poco\b/i.test(m)), 'POCO rows should route to POCO catalog');
});

test('4. validateDeviceModelName accepts manual model names across conventions and rejects empty or excessive input', () => {
  const validExamples = [
    'Galaxy S25 Ultra',
    'iPhone 17 Pro Max',
    'Huawei Pura 80 Pro',
    'Nokia X30',
    'TECNO Camon 40 Pro',
    'Redmi Note 14 Pro+',
    'Google Pixel 10 Pro',
    'Nothing Phone (2a) Plus',
    'OnePlus Nord CE 4 / 5G',
    'ROG Phone 9 Pro - Special Edition',
  ];
  for (const example of validExamples) {
    assert.equal(validateDeviceModelName(example).isValid, true, `Should accept valid model: ${example}`);
  }

  assert.equal(validateDeviceModelName('').isValid, false);
  assert.equal(validateDeviceModelName('   \t\n ').isValid, false);
  assert.equal(validateDeviceModelName('---').isValid, false);
  assert.equal(validateDeviceModelName('X'.repeat(121)).isValid, false);
  assert.equal(validateDeviceModelName('X'.repeat(120)).isValid, true);
});

test('5. Device formatting and technician device category detection support iPhone and expanded manufacturers', () => {
  const formattedTecno = formatDeviceName('tecno', 'camon 30 pro');
  assert.equal(formattedTecno.brand, 'TECNO');
  assert.equal(formattedTecno.fullName, 'TECNO Camon 30 Pro');

  const formattedHuawei = formatDeviceName('huwaei', 'pura 70 pro');
  assert.equal(formattedHuawei.brand, 'Huawei');

  assert.equal(detectDeviceCategory({ deviceBrand: 'apple', deviceModel: 'iPhone 16 Pro' }), 'IPHONE');
  assert.equal(detectDeviceCategory({ deviceBrand: 'iPhone', deviceModel: 'iPhone 15' }), 'IPHONE');
  assert.equal(detectDeviceCategory({ deviceBrand: 'samsung', deviceModel: 'Galaxy S24 Ultra' }), 'SMARTPHONE');
  assert.equal(detectDeviceCategory({ deviceBrand: 'tecno', deviceModel: 'Camon 30' }), 'SMARTPHONE');
});

test('6. DashboardLayout sidebar navigation places New Repair in 3rd position with strict RBAC and zero duplicates', () => {
  const layoutContent = fs.readFileSync(path.join(process.cwd(), 'src/components/DashboardLayout.tsx'), 'utf-8');
  const arrayMatch = layoutContent.match(/return \[\s*(\{ name: isManagerRole[\s\S]*?)\]\.filter\(/);
  assert.ok(arrayMatch, 'Standard navigation array must exist in DashboardLayout.tsx');

  const itemRegex = /\{\s*name:\s*(isManagerRole \? 'Manager Hub' : 'Overview'|'[^']+')\s*,\s*path:\s*'([^']+)'[\s\S]*?roles:\s*(\[[^\]]+\])/g;
  const items: Array<{ name: string; path: string; roles: string[] }> = [];
  const resolveRoleArray = (rawRoles: string): string[] => {
    const inner = rawRoles.trim().replace(/^\[/, '').replace(/\]$/, '').trim();
    if (!inner) return [];
    const roles: string[] = [];
    for (const part of inner.split(',')) {
      const token = part.trim();
      if (!token) continue;
      const literalMatch = token.match(/^['"]([^'"]+)['"]$/);
      if (literalMatch) {
        roles.push(literalMatch[1]);
        continue;
      }
      const spreadMatch = token.match(/^\.\.\.([A-Za-z_$][A-Za-z0-9_$]*)$/);
      if (spreadMatch) {
        const exported = (dashboardRoutes as Record<string, unknown>)[spreadMatch[1]];
        assert.ok(
          Array.isArray(exported) && exported.every((r) => typeof r === 'string'),
          `Spread role constant "${spreadMatch[1]}" must be an exported string array in dashboardRoutes.ts`
        );
        roles.push(...exported);
        continue;
      }
      assert.fail(`Unsupported role entry "${token}" in DashboardLayout.tsx roles array: ${rawRoles}`);
    }
    return roles;
  };

  let m: RegExpExecArray | null;
  while ((m = itemRegex.exec(arrayMatch[1])) !== null) {
    const parsedRoles = resolveRoleArray(m[3]);
    items.push({ name: m[1], path: m[2], roles: parsedRoles });
  }

  const newRepairEntries = items.filter((item) => item.path === '/dashboard/repairs/new');
  assert.equal(newRepairEntries.length, 1, 'New Repair nav item must appear exactly once with zero duplicates');

  for (const role of ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST']) {
    const visible = items.filter((item) => hasAnyRole(role, item.roles));
    assert.equal(visible[1]?.path, '/dashboard/repairs', `${role}: Repairs must be 2nd nav item`);
    assert.equal(visible[2]?.path, '/dashboard/repairs/new', `${role}: New Repair must be 3rd nav item`);
    assert.equal(visible[2]?.name, "'New Repair'", `${role}: 3rd nav item must be labeled New Repair`);
  }

  for (const role of ['ACCOUNTANT', 'INVENTORY_MANAGER', 'USER']) {
    const visible = items.filter((item) => hasAnyRole(role, item.roles));
    assert.ok(!visible.some((item) => item.path === '/dashboard/repairs/new'), `${role} must not see New Repair`);
  }
});

test('7. NewRepair.tsx uses manual Model Name input, keeps manufacturer selector independent, and preserves full validation/idempotency/themes', () => {
  const newRepairSrc = fs.readFileSync(path.join(process.cwd(), 'src/pages/dashboard/NewRepair.tsx'), 'utf-8');
  const comboboxSrc = fs.readFileSync(path.join(process.cwd(), 'src/components/repair/SearchableCatalogCombobox.tsx'), 'utf-8');
  const repairsRouteSrc = fs.readFileSync(path.join(process.cwd(), 'api/_server/routes/repairs.ts'), 'utf-8');

  // Manufacturer uses SearchableCatalogCombobox, while Model Name is a direct manual <Input>
  assert.match(newRepairSrc, /id=\{`device-brand-\$\{idx\}`\}/);
  const modelFieldMatch = newRepairSrc.match(
    /htmlFor=\{`device-model-\$\{idx\}`\}[\s\S]*?device_\$\{idx\}_deviceModel/
  );
  assert.ok(modelFieldMatch, 'Model Name field block should exist');
  assert.match(modelFieldMatch[0], /<Input\b/);
  assert.doesNotMatch(modelFieldMatch[0], /SearchableCatalogCombobox|SelectTrigger/);
  assert.match(newRepairSrc, /Enter device model \(e\.g\. Galaxy S25 Ultra\)/);
  assert.match(newRepairSrc, /validateDeviceModelName/);
  assert.match(newRepairSrc, /handleManufacturerChange/);
  assert.doesNotMatch(newRepairSrc, /isModelCompatibleWithBrand/);
  assert.doesNotMatch(newRepairSrc, /getModelOptionsForDevice/);
  assert.doesNotMatch(newRepairSrc, /repair-prices/);

  // Confirm form resilience, payment method, responsiveness, dark mode, and iframe safety
  assert.match(newRepairSrc, /submitInFlightRef/);
  assert.match(newRepairSrc, /clientRequestId/);
  assert.match(newRepairSrc, /paymentMethod/);
  assert.match(newRepairSrc, /customer-notes-input/);
  assert.match(newRepairSrc, /grid-cols-1 md:grid-cols-2/);
  assert.match(newRepairSrc, /xl:grid-cols-12/);
  assert.match(newRepairSrc, /min-h-\[44px\]/);
  assert.match(newRepairSrc, /tabular-nums/);
  assert.match(newRepairSrc, /bg-\[var\(--surface\)\]/);
  assert.doesNotMatch(newRepairSrc, /window\.open\(/);
  assert.doesNotMatch(newRepairSrc, /window\.alert\(/);
  assert.doesNotMatch(newRepairSrc, /SelectItem value="apple">Apple iPhone/);
  assert.doesNotMatch(newRepairSrc, /device\.deviceBrand\.toUpperCase\(\)/);

  assert.match(comboboxSrc, /role="combobox"/);
  assert.match(comboboxSrc, /role="listbox"/);
  assert.match(comboboxSrc, /ArrowDown/);
  assert.match(comboboxSrc, /Escape/);
  assert.match(comboboxSrc, /min-h-\[44px\]/);
  assert.match(comboboxSrc, /bg-\[var\(--surface\)\]/);

  assert.match(repairsRouteSrc, /ALLOWED_INTAKE_PAYMENT_METHODS/);
  assert.match(repairsRouteSrc, /getIntakeIdempotencyKey/);
  assert.match(repairsRouteSrc, /Intake Advance Deposit/);
  assert.match(repairsRouteSrc, /create_repair_with_payment/);
  assert.match(repairsRouteSrc, /Device model name must be 120 characters or fewer/);
});

test('8. NewRepair.tsx removes redundant header/breadcrumb elements and simplifies receiving method copy', () => {
  const newRepairSrc = fs.readFileSync(path.join(process.cwd(), 'src/pages/dashboard/NewRepair.tsx'), 'utf-8');
  const dashboardRoutesSrc = fs.readFileSync(path.join(process.cwd(), 'src/lib/dashboardRoutes.ts'), 'utf-8');

  // Redundant header, back button, breadcrumb, and badge removed from page
  assert.doesNotMatch(newRepairSrc, /aria-label="Go back"/);
  assert.doesNotMatch(newRepairSrc, /New Intake & Multi-Device Registration/);
  assert.doesNotMatch(newRepairSrc, /New Repair Intake/);
  assert.doesNotMatch(newRepairSrc, /Register walk-in or courier devices/);
  assert.doesNotMatch(newRepairSrc, /Multi-Device & Courier Active/);
  assert.doesNotMatch(newRepairSrc, /<Breadcrumb\b/);

  // Global top navigation still identifies Repairs > New Repair
  assert.match(dashboardRoutesSrc, /id:\s*'repairs-new'[\s\S]*?title:\s*'New Repair'[\s\S]*?parentTitle:\s*'Repairs'/);

  // Receiving method card heading & simplified Walk-in / Courier copy
  assert.match(newRepairSrc, /<span>How was the device received\?<\/span>/);
  assert.doesNotMatch(newRepairSrc, /Device Receiving Method/);
  assert.doesNotMatch(newRepairSrc, /Select whether the customer delivered/);
  assert.match(newRepairSrc, />\s*Walk-in\s*</);
  assert.match(newRepairSrc, /Customer dropped off the device in person at the shop\./);
  assert.match(newRepairSrc, />\s*Courier\s*</);
  assert.match(newRepairSrc, /Device sent via courier \(NCM, Pathao Parcel, Yango Delivery, etc\.\)\./);

  // Icons & selection handlers preserved
  assert.match(newRepairSrc, /<Truck\b/);
  assert.match(newRepairSrc, /<User\b/);
  assert.match(newRepairSrc, /<Package\b/);
  assert.match(newRepairSrc, /setReceivingMethod\('WALK_IN'\)/);
  assert.match(newRepairSrc, /setReceivingMethod\('COURIER'\)/);
});

