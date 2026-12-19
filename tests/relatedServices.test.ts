import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  RELATED_LIMIT_MAX,
  BRAND_FAMILIES,
  normalizeServiceMeta,
  inferPartType,
  getRelatedServices,
  buildRelatedHeading,
  buildRelatedAnchorText,
  type RelatedServiceInput,
} from '../src/lib/relatedServices';
import {
  buildSlugMap,
  getServicePageJsonLd,
  safeJsonLdString,
  SITE_URL,
} from '../src/lib/seo';
import { renderRelatedServicesSsrHtml } from '../api/_server/routes/seo';

function makeService(overrides: Partial<RelatedServiceInput> & Pick<RelatedServiceInput, 'id' | 'brand' | 'model' | 'serviceName'>): RelatedServiceInput {
  return {
    category: 'Display',
    problem: '',
    price: 5000,
    priceType: 'FIXED',
    status: 'ACTIVE',
    deviceType: 'Smartphone',
    ...overrides,
  };
}

describe('MTS Lab Related Services — Brand Isolation, Ranking, Heading & SSR Security', () => {
  // =========================================================================
  // A. Cross-brand regression
  // =========================================================================
  test('A. Samsung A01 display page never leaks iPhone/Apple/Iphone displays placed first in catalog', () => {
    const catalog: RelatedServiceInput[] = [
      makeService({ id: 'ip-1', brand: 'iPhone', model: '13', category: 'Display', serviceName: 'Original Display Replacement' }),
      makeService({ id: 'ip-2', brand: 'Apple', model: '14', category: 'Display', serviceName: 'OLED Display Replacement' }),
      makeService({ id: 'ip-3', brand: 'Iphone', model: '15', category: 'Display', serviceName: 'AMOLED Display Replacement' }),
      makeService({ id: 'ip-4', brand: 'Apple iPhone', model: '12', category: 'Display', serviceName: 'Screen Replacement' }),
      makeService({ id: 'sam-a01-disp', brand: 'Samsung', model: 'A01', category: 'Display', serviceName: 'LCD Display Replacement' }),
      makeService({ id: 'sam-s23-disp', brand: 'Samsung', model: 'S23', category: 'Display', serviceName: 'AMOLED Display Replacement' }),
      makeService({ id: 'sam-a12-batt', brand: 'Samsung', model: 'A12', category: 'Battery', serviceName: 'Battery Replacement' }),
      makeService({ id: 'sam-a54-chg', brand: 'Samsung', model: 'A54', category: 'Charging', serviceName: 'Charging Port Replacement' }),
    ];

    const current = catalog.find((s) => s.id === 'sam-a01-disp')!;
    const result = getRelatedServices(current, catalog, { limit: 4 });
    const heading = buildRelatedHeading(result);

    assert.equal(result.items.length, 3);
    for (const item of result.items) {
      const meta = normalizeServiceMeta(item);
      assert.equal(meta.brandKey, 'samsung', `Leaked non-Samsung item: ${item.id} (${item.brand})`);
    }
    assert.equal(result.scope, 'brand');
    assert.equal(heading.title, 'Related Repairs for Samsung');
    const url = new URL(heading.viewAllHref, SITE_URL);
    assert.equal(url.pathname, '/services');
    assert.equal(url.searchParams.get('brand'), 'Samsung');
    assert.equal(url.searchParams.get('deviceType'), null);
  });

  // =========================================================================
  // B. Brand normalization
  // =========================================================================
  test('B. Brand aliases normalize consistently and unknown brands are preserved', () => {
    const cases: Array<[string, string, string]> = [
      ['Samsung', 'samsung', 'Samsung'],
      ['Samsung Galaxy', 'samsung', 'Samsung'],
      ['Apple', 'iphone', 'iPhone'],
      ['iPhone', 'iphone', 'iPhone'],
      ['Iphone', 'iphone', 'iPhone'],
      ['Apple iPhone', 'iphone', 'iPhone'],
      ['Xiaomi', 'xiaomi', 'Xiaomi'],
      ['Redmi', 'redmi', 'Redmi'],
      ['POCO', 'poco', 'POCO'],
      ['OnePlus', 'oneplus', 'OnePlus'],
      ['Vivo', 'vivo', 'Vivo'],
      ['iQOO', 'vivo', 'Vivo'],
      ['OPPO', 'oppo', 'OPPO'],
      ['  Custom Brand  ', 'custom-brand', 'Custom Brand'],
    ];

    for (const [rawBrand, expectedKey, expectedDisplay] of cases) {
      const meta = normalizeServiceMeta(
        makeService({ id: 't', brand: rawBrand, model: 'X1', serviceName: 'Display Replacement' })
      );
      assert.equal(meta.brandKey, expectedKey, `brandKey mismatch for "${rawBrand}"`);
      assert.equal(meta.displayBrand, expectedDisplay, `displayBrand mismatch for "${rawBrand}"`);
    }
  });

  // =========================================================================
  // C. Model and part-type ranking
  // =========================================================================
  test('C1. Ranking prioritizes Tier 1 variety -> Tier 1 same-part -> Tier 2 same-part -> Tier 3 same-brand', () => {
    const current = makeService({
      id: 'sam-a01-disp-1',
      brand: 'Samsung',
      model: 'Galaxy A01',
      category: 'Display',
      serviceName: 'Original Display Replacement',
    });

    const catalog: RelatedServiceInput[] = [
      // Distractors placed first
      makeService({ id: 'ip-1', brand: 'iPhone', model: '15', category: 'Display', serviceName: 'Display Replacement' }),
      makeService({ id: 'sam-s24-spk', brand: 'Samsung', model: 'S24', category: 'Speaker', serviceName: 'Speaker Repair' }),
      makeService({ id: 'sam-s23-disp', brand: 'Samsung', model: 'S23', category: 'Display', serviceName: 'S23 Display Replacement' }),
      makeService({ id: 'sam-a01-disp-2', brand: 'Samsung', model: 'A01', category: 'Display', serviceName: 'Copy Display Replacement' }),
      current,
      makeService({ id: 'sam-a01-batt', brand: 'Samsung', model: 'samsung a01', category: 'Battery', serviceName: 'Battery Replacement' }),
      makeService({ id: 'sam-a01-chg', brand: 'Samsung', model: 'A01', category: 'Charging', serviceName: 'Type-C Port Replacement' }),
      makeService({ id: 'sam-a01-back', brand: 'Samsung', model: 'A01', category: 'Back Glass', serviceName: 'Back Glass Replacement' }),
    ];

    // Limit 4 -> strictly Tier 1a (battery, charging, back-panel) then Tier 1b (copy display)
    const r4 = getRelatedServices(current, catalog, { limit: 4 });
    assert.deepEqual(
      r4.items.map((i) => i.id),
      ['sam-a01-batt', 'sam-a01-chg', 'sam-a01-back', 'sam-a01-disp-2']
    );
    assert.equal(r4.scope, 'model');
    assert.equal(buildRelatedHeading(r4).title, 'More Repairs for Samsung Galaxy A01');

    // Limit 6 -> appends Tier 2 (S23 Display) then Tier 3 (S24 Speaker)
    const r6 = getRelatedServices(current, catalog, { limit: 6 });
    assert.deepEqual(
      r6.items.map((i) => i.id),
      ['sam-a01-batt', 'sam-a01-chg', 'sam-a01-back', 'sam-a01-disp-2', 'sam-s23-disp', 'sam-s24-spk']
    );
    assert.equal(r6.scope, 'brand');
    assert.equal(buildRelatedHeading(r6).title, 'Related Repairs for Samsung');
  });

  test('C2. Brand-family widening is strictly limited to Xiaomi/Redmi/POCO and downgrades scope to generic', () => {
    assert.deepEqual(Object.keys(BRAND_FAMILIES).sort(), ['poco', 'redmi', 'xiaomi']);

    const catalog: RelatedServiceInput[] = [
      makeService({ id: 'mi-1', brand: 'Xiaomi', model: '13', category: 'Display', serviceName: 'Display Replacement' }),
      makeService({ id: 'redmi-1', brand: 'Redmi', model: 'Note 12', category: 'Battery', serviceName: 'Battery Replacement' }),
      makeService({ id: 'poco-1', brand: 'POCO', model: 'F5', category: 'Camera', serviceName: 'Camera Replacement' }),
      makeService({ id: 'sam-1', brand: 'Samsung', model: 'S23', category: 'Display', serviceName: 'Display Replacement' }),
    ];

    const res = getRelatedServices(catalog[0], catalog, { limit: 4 });
    const ids = res.items.map((i) => i.id);
    assert.ok(ids.includes('redmi-1'));
    assert.ok(ids.includes('poco-1'));
    assert.ok(!ids.includes('sam-1'), 'Samsung must not enter Xiaomi family widening');
    assert.equal(res.scope, 'generic', 'Mixed Xiaomi-family result must use generic scope');
    assert.equal(res.displayBrand, null);
    assert.equal(buildRelatedHeading(res).title, 'Other Popular Repairs');
  });

  test('C3. Part-type inference prioritizes category over serviceName over problem and avoids unsafe partial matches', () => {
    assert.equal(inferPartType({ category: 'Battery', serviceName: 'Battery Replacement', problem: 'Phone screen shuts down' }), 'battery');
    assert.equal(inferPartType({ category: 'Front Glass', serviceName: 'OCA Glass Change', problem: 'Cracked outer display glass' }), 'glass');
    assert.equal(inferPartType({ category: 'Back Glass', serviceName: 'Rear Glass Replacement', problem: 'Broken housing' }), 'back-panel');
    assert.equal(inferPartType({ category: 'Charging', serviceName: 'USB Type-C Dock', problem: '' }), 'charging-port');
    assert.equal(inferPartType({ category: 'Audio', serviceName: 'Earpiece Speaker', problem: '' }), 'speaker');
    assert.equal(inferPartType({ category: 'Logic Board', serviceName: 'Power IC Micro-Soldering', problem: '' }), 'ic-repair');
    assert.equal(inferPartType({ category: 'General', serviceName: 'Firmware Update', problem: '' }), 'software');
    assert.equal(inferPartType({ category: 'General', serviceName: 'Device Diagnostic', problem: 'Physical inspection' }), 'other');
    assert.equal(inferPartType({ category: 'Biometrics', serviceName: 'Touch ID Sensor', problem: '' }), 'other');
  });

  // =========================================================================
  // D. Edge cases
  // =========================================================================
  test('D1. Single-service brand falls back to generic popular repairs with non-brand heading', () => {
    const catalog: RelatedServiceInput[] = [
      makeService({ id: 'uniq-1', brand: 'Nothing', model: 'Phone 2', category: 'Display', serviceName: 'Display Replacement' }),
      makeService({ id: 'ip-1', brand: 'iPhone', model: '15', category: 'Display', serviceName: 'Original Display Replacement', price: 32000 }),
      makeService({ id: 'sam-1', brand: 'Samsung', model: 'S24', category: 'Battery', serviceName: 'Original Battery Replacement', price: 6500 }),
      makeService({ id: 'op-1', brand: 'OnePlus', model: '11', category: 'Camera', serviceName: 'Back Camera Replacement', price: 9500 }),
    ];

    const res = getRelatedServices(catalog[0], catalog, { limit: 4 });
    const heading = buildRelatedHeading(res);

    assert.equal(res.scope, 'generic');
    assert.equal(res.displayBrand, null);
    assert.equal(res.items.length, 3);
    assert.equal(heading.title, 'Other Popular Repairs');
    assert.equal(heading.viewAllHref, '/services');
  });

  test('D2. Device-type isolation prevents MacBook and iPad from appearing on iPhone page', () => {
    const catalog: RelatedServiceInput[] = [
      makeService({ id: 'ip-phone', brand: 'iPhone', model: '14', deviceType: 'Smartphone', category: 'Display', serviceName: 'Display Replacement' }),
      makeService({ id: 'ip-pad', brand: 'Apple', model: 'iPad Pro 11', deviceType: 'iPad', category: 'Display', serviceName: 'Display Replacement' }),
      makeService({ id: 'ip-mac', brand: 'Apple', model: 'MacBook Air M2', deviceType: 'Laptop', category: 'Display', serviceName: 'Display Replacement' }),
      makeService({ id: 'ip-phone-2', brand: 'Apple', model: '13', deviceType: 'Smartphone', category: 'Battery', serviceName: 'Battery Replacement' }),
    ];

    const res = getRelatedServices(catalog[0], catalog, { limit: 4 });
    assert.deepEqual(res.items.map((i) => i.id), ['ip-phone-2']);

    // Laptop page with no other laptops returns empty -> UI hides section
    const macRes = getRelatedServices(catalog[2], catalog, { limit: 4 });
    assert.equal(macRes.items.length, 0);
    assert.equal(macRes.scope, 'generic');
  });

  test('D3. Missing/blank model, casing, extra spaces, punctuation, and A01 vs Galaxy A01 normalization', () => {
    const m1 = normalizeServiceMeta(makeService({ id: '1', brand: 'Samsung', model: 'A01', serviceName: 'Display' }));
    const m2 = normalizeServiceMeta(makeService({ id: '2', brand: 'Samsung', model: '  Galaxy   A01!  ', serviceName: 'Battery' }));
    const m3 = normalizeServiceMeta(makeService({ id: '3', brand: 'Samsung Galaxy', model: 'samsung á01', serviceName: 'Port' }));
    assert.equal(m1.modelKey, 'a01');
    assert.equal(m2.modelKey, 'a01');
    assert.equal(m3.modelKey, 'a01');

    const missing = normalizeServiceMeta(makeService({ id: '4', brand: 'Samsung', model: '   ', serviceName: 'Display' }));
    assert.equal(missing.modelKey, null);
    assert.equal(missing.displayModel, null);

    const oversized = normalizeServiceMeta(
      makeService({
        id: '5',
        brand: 'S'.repeat(2000),
        model: 'M'.repeat(2000),
        serviceName: 'Display '.repeat(300),
      })
    );
    assert.ok(oversized.displayBrand.length <= 500);
    assert.ok((oversized.displayModel || '').length <= 500);
  });

  test('D4. Excludes inactive items, self by ID and resolved slug, duplicates, clamps limit, and is deterministic', () => {
    const current = makeService({ id: 'sam-1', brand: 'Samsung', model: 'S23', category: 'Display', serviceName: 'Display Replacement' });
    const sameSlugClone = makeService({ id: 'sam-1-clone', brand: 'Samsung', model: 'S23', category: 'Display', serviceName: 'Display Replacement' });
    const inactive = makeService({ id: 'sam-off', brand: 'Samsung', model: 'S23', category: 'Battery', serviceName: 'Battery Replacement', status: 'INACTIVE' });

    const many = Array.from({ length: 20 }, (_, i) =>
      makeService({
        id: `sam-m-${String(i).padStart(2, '0')}`,
        brand: 'Samsung',
        model: `A${i}`,
        category: i % 2 === 0 ? 'Battery' : 'Display',
        serviceName: `Repair ${i}`,
      })
    );

    const catalog = [current, current, sameSlugClone, inactive, ...many];
    const { serviceIdToSlug } = buildSlugMap(catalog);
    const currentSlug = serviceIdToSlug.get(current.id)!;

    // Force same-slug exclusion test with explicit map
    const customMap = new Map(serviceIdToSlug);
    customMap.set(sameSlugClone.id, currentSlug);

    const r1 = getRelatedServices(current, catalog, { limit: 99, currentSlug, serviceIdToSlug: customMap });
    const r2 = getRelatedServices(current, catalog, { limit: 99, currentSlug, serviceIdToSlug: customMap });

    assert.equal(r1.items.length, RELATED_LIMIT_MAX);
    assert.deepEqual(r1.items.map((i) => i.id), r2.items.map((i) => i.id), 'Repeated calls must be deterministic');

    const ids = r1.items.map((i) => i.id);
    assert.ok(!ids.includes('sam-1'));
    assert.ok(!ids.includes('sam-1-clone'));
    assert.ok(!ids.includes('sam-off'));
    assert.equal(new Set(ids).size, ids.length);
  });

  // =========================================================================
  // E. Property-level leakage check across mixed catalog
  // =========================================================================
  test('E. Property check: zero cross-brand leakage under brand/model scopes and zero device-type leakage', () => {
    const catalog: RelatedServiceInput[] = [
      makeService({ id: 's1', brand: 'Samsung', model: 'S23', category: 'Display', serviceName: 'Display Replacement' }),
      makeService({ id: 's2', brand: 'Samsung', model: 'S23', category: 'Battery', serviceName: 'Battery Replacement' }),
      makeService({ id: 's3', brand: 'Samsung Galaxy', model: 'S24', category: 'Camera', serviceName: 'Camera Replacement' }),
      makeService({ id: 'a1', brand: 'Apple', model: '14', category: 'Display', serviceName: 'Display Replacement' }),
      makeService({ id: 'a2', brand: 'iPhone', model: '14', category: 'Battery', serviceName: 'Battery Replacement' }),
      makeService({ id: 'a3', brand: 'Iphone', model: '15', category: 'Display', serviceName: 'OLED Display Replacement' }),
      makeService({ id: 'pad1', brand: 'Apple', model: 'iPad Air', deviceType: 'iPad', category: 'Display', serviceName: 'Display Replacement' }),
      makeService({ id: 'mac1', brand: 'Apple', model: 'MacBook Pro', deviceType: 'Laptop', category: 'Battery', serviceName: 'Battery Replacement' }),
      makeService({ id: 'v1', brand: 'Vivo', model: 'V27', category: 'Display', serviceName: 'Display Replacement' }),
      makeService({ id: 'v2', brand: 'iQOO', model: 'Z7', category: 'Display', serviceName: 'Display Replacement' }),
      makeService({ id: 'x1', brand: 'Xiaomi', model: '13', category: 'Display', serviceName: 'Display Replacement' }),
      makeService({ id: 'r1', brand: 'Redmi', model: 'Note 12', category: 'Display', serviceName: 'Display Replacement' }),
      makeService({ id: 'o1', brand: 'OnePlus', model: '11', category: 'Display', serviceName: 'Display Replacement' }),
    ];

    for (const current of catalog) {
      const currentMeta = normalizeServiceMeta(current);
      const res = getRelatedServices(current, catalog, { limit: 4 });
      const heading = buildRelatedHeading(res);

      for (const item of res.items) {
        const itemMeta = normalizeServiceMeta(item);
        assert.equal(itemMeta.deviceType, currentMeta.deviceType);
        if (res.scope !== 'generic') {
          assert.equal(itemMeta.brandKey, currentMeta.brandKey);
        }
      }

      if (res.scope === 'generic') {
        assert.equal(heading.title, 'Other Popular Repairs');
        assert.equal(res.displayBrand, null);
      }
    }
  });

  // =========================================================================
  // F. Heading and archive-link tests
  // =========================================================================
  test('F. Archive links use URLSearchParams, canonical brands, and include deviceType only when non-smartphone', () => {
    const modelHeading = buildRelatedHeading({
      items: [makeService({ id: '1', brand: 'iPhone', model: '13', serviceName: 'Battery' })],
      scope: 'model',
      brandKey: 'iphone',
      displayBrand: 'iPhone',
      displayModel: '13',
      deviceType: 'smartphone',
    });
    assert.equal(modelHeading.title, 'More Repairs for iPhone 13');
    const modelUrl = new URL(modelHeading.viewAllHref, SITE_URL);
    assert.equal(modelUrl.searchParams.get('brand'), 'iPhone');
    assert.equal(modelUrl.searchParams.get('model'), '13');
    assert.equal(modelUrl.searchParams.get('deviceType'), null);

    const tabletHeading = buildRelatedHeading({
      items: [makeService({ id: '2', brand: 'Apple', model: 'iPad Air', deviceType: 'iPad', serviceName: 'Battery' })],
      scope: 'brand',
      brandKey: 'iphone',
      displayBrand: 'iPhone',
      displayModel: null,
      deviceType: 'ipad',
    });
    assert.equal(tabletHeading.title, 'Related Repairs for iPhone');
    const tabUrl = new URL(tabletHeading.viewAllHref, SITE_URL);
    assert.equal(tabUrl.searchParams.get('brand'), 'iPhone');
    assert.equal(tabUrl.searchParams.get('deviceType'), 'tablet');

    const genericLaptopHeading = buildRelatedHeading({
      items: [makeService({ id: '3', brand: 'Dell', model: 'XPS 13', deviceType: 'Laptop', serviceName: 'Battery' })],
      scope: 'generic',
      brandKey: 'hp',
      displayBrand: null,
      displayModel: null,
      deviceType: 'laptop',
    });
    assert.equal(genericLaptopHeading.title, 'Other Popular Repairs');
    const laptopUrl = new URL(genericLaptopHeading.viewAllHref, SITE_URL);
    assert.equal(laptopUrl.searchParams.get('brand'), null);
    assert.equal(laptopUrl.searchParams.get('deviceType'), 'laptop');
  });

  // =========================================================================
  // G. Source regression guard
  // =========================================================================
  test('G. ServiceDetail.tsx no longer contains unsafe category OR matching', () => {
    const filePath = path.join(process.cwd(), 'src', 'pages', 'ServiceDetail.tsx');
    const source = fs.readFileSync(filePath, 'utf8');
    assert.ok(
      !source.includes('s.category === service.category'),
      'Unsafe category OR filter must remain removed from ServiceDetail.tsx'
    );
    assert.ok(source.includes('getRelatedServices'), 'ServiceDetail.tsx must use shared getRelatedServices');
    assert.ok(source.includes('buildRelatedHeading'), 'ServiceDetail.tsx must use shared buildRelatedHeading');
  });

  // =========================================================================
  // H. SSR escaping & JSON-LD safety
  // =========================================================================
  test('H. SSR related HTML escapes hostile strings and emits safe ItemList JSON-LD', () => {
    const hostileCatalog: RelatedServiceInput[] = [
      makeService({
        id: 'sam-main',
        brand: 'Samsung',
        model: 'A01',
        category: 'Display',
        serviceName: 'Display Replacement',
      }),
      makeService({
        id: 'sam-xss',
        brand: 'Samsung',
        model: 'A01 "<b>bad</b>"',
        category: 'Battery',
        serviceName: '<script>alert("xss")</script> Battery Replacement',
        estimatedTime: '1 hr "<img src=x>"',
      }),
      makeService({
        id: 'ip-other',
        brand: 'iPhone',
        model: '15',
        category: 'Display',
        serviceName: 'iPhone Display Replacement',
      }),
    ];

    const { serviceIdToSlug } = buildSlugMap(hostileCatalog);
    const currentSlug = serviceIdToSlug.get('sam-main')!;
    const { html, jsonLdItems, result } = renderRelatedServicesSsrHtml(
      hostileCatalog[0],
      hostileCatalog,
      serviceIdToSlug,
      currentSlug,
      4
    );

    assert.equal(result.items.length, 1);
    assert.equal(result.items[0].id, 'sam-xss');
    assert.ok(!html.includes('<script>'), 'Raw <script> tag must never appear in SSR HTML');
    assert.ok(!html.includes('<img src=x>'), 'Raw HTML attributes must never appear in SSR HTML');
    assert.ok(html.includes('&lt;script&gt;'), 'Escaped script tag expected in SSR HTML');
    assert.ok(html.includes(`href="/services/${serviceIdToSlug.get('sam-xss')}"`));
    assert.ok(!html.includes(serviceIdToSlug.get('ip-other')!), 'iPhone slug must not appear on Samsung SSR page');

    assert.equal(jsonLdItems.length, 1);
    assert.equal(jsonLdItems[0].name, buildRelatedAnchorText(hostileCatalog[1]));

    const schemas = getServicePageJsonLd(hostileCatalog[0], currentSlug, jsonLdItems);
    const itemList = schemas.find((s) => s['@type'] === 'ItemList') as Record<string, any> | undefined;
    assert.ok(itemList, 'ItemList schema must be emitted when related items exist');
    assert.equal(itemList.itemListElement[0].position, 1);
    assert.equal(itemList.itemListElement[0].url, `${SITE_URL}/services/${serviceIdToSlug.get('sam-xss')}`);

    const serialized = safeJsonLdString(schemas);
    assert.ok(!serialized.includes('<script>'), 'safeJsonLdString must escape angle brackets');
    assert.ok(serialized.includes('\\u003cscript\\u003e'));
  });
});
