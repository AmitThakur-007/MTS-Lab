import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  BATTERY_WARRANTIES_PER_PAGE,
  clampPage,
  paginateArray,
} from '../src/lib/pagination';
import { Pagination } from '../src/components/common/Pagination';

after(() => {
  setTimeout(() => process.exit(0), 100);
});

function stripHtmlText(html: string): string {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function getButtonTagByAriaLabel(html: string, ariaLabel: string): string | null {
  const regex = new RegExp(`<button[^>]*aria-label="${ariaLabel}"[^>]*>`, 'i');
  const match = html.match(regex);
  return match ? match[0] : null;
}

function isButtonDisabled(buttonTag: string | null): boolean {
  if (!buttonTag) return false;
  const withoutClasses = buttonTag.replace(/\sclass="[^"]*"/gi, '');
  return (
    /\sdisabled(?:=|>|\s|$)/i.test(withoutClasses) ||
    /aria-disabled="true"/i.test(withoutClasses) ||
    /data-disabled(?:=|>|\s|$)/i.test(withoutClasses)
  );
}

test('Battery Warranty Hub Pagination Suite (35 records/page)', async (t) => {
  await t.test('1. BATTERY_WARRANTIES_PER_PAGE is 35 and paginateArray handles exact boundaries, 120+ records & deletion clamping', () => {
    assert.strictEqual(BATTERY_WARRANTIES_PER_PAGE, 35);
    assert.strictEqual(clampPage(0, 120, BATTERY_WARRANTIES_PER_PAGE), 1);
    assert.strictEqual(clampPage(-2, 120, BATTERY_WARRANTIES_PER_PAGE), 1);
    assert.strictEqual(clampPage(9, 105, BATTERY_WARRANTIES_PER_PAGE), 3);

    const expectations: Array<{ total: number; expectedPages: number; lastPageSize: number }> = [
      { total: 0, expectedPages: 1, lastPageSize: 0 },
      { total: 1, expectedPages: 1, lastPageSize: 1 },
      { total: 10, expectedPages: 1, lastPageSize: 10 },
      { total: 34, expectedPages: 1, lastPageSize: 34 },
      { total: 35, expectedPages: 1, lastPageSize: 35 },
      { total: 36, expectedPages: 2, lastPageSize: 1 },
      { total: 70, expectedPages: 2, lastPageSize: 35 },
      { total: 71, expectedPages: 3, lastPageSize: 1 },
      { total: 105, expectedPages: 3, lastPageSize: 35 },
      { total: 120, expectedPages: 4, lastPageSize: 15 },
    ];

    for (const { total, expectedPages, lastPageSize } of expectations) {
      const dataset = Array.from({ length: total }, (_, idx) => ({ id: `bw-${idx + 1}` }));
      const seenIds = new Set<string>();

      for (let p = 1; p <= expectedPages; p++) {
        const result = paginateArray(dataset, p, BATTERY_WARRANTIES_PER_PAGE);
        assert.strictEqual(result.meta.total, total);
        assert.strictEqual(result.meta.limit, 35);
        assert.strictEqual(result.meta.totalPages, expectedPages);
        assert.strictEqual(result.meta.page, p);
        assert.ok(result.data.length <= 35, `Page ${p} for total=${total} must never exceed 35 records`);

        if (p < expectedPages) {
          assert.strictEqual(result.data.length, 35);
        } else {
          assert.strictEqual(result.data.length, lastPageSize);
        }

        for (const item of result.data) {
          assert.ok(!seenIds.has(item.id), `Duplicate item ${item.id} on page ${p}`);
          seenIds.add(item.id);
        }
      }

      assert.strictEqual(seenIds.size, total, `All ${total} items must appear across pages without omissions`);

      // Verify post-deletion out-of-range page clamping moves to nearest valid page
      const clamped = paginateArray(dataset, expectedPages + 3, BATTERY_WARRANTIES_PER_PAGE);
      assert.strictEqual(clamped.meta.page, expectedPages);
      assert.strictEqual(clamped.data.length, lastPageSize);
    }
  });

  await t.test('2. Pagination UI hides on 0 warranties, omits nav on <=35 warranties, formats 1-35 / 36-70 / 71-105 / 106-120 ranges, and blocks disabled clicks', () => {
    const emptyHtml = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 1,
        totalItems: 0,
        pageSize: BATTERY_WARRANTIES_PER_PAGE,
        onPageChange: () => {},
        itemLabel: 'warranty',
        itemsLabel: 'warranties',
        hideNavigationOnSinglePage: true,
      })
    );
    assert.strictEqual(emptyHtml, '', 'Empty results must not render pagination bar');

    for (const singleCount of [10, 35]) {
      const html = renderToStaticMarkup(
        React.createElement(Pagination, {
          currentPage: 1,
          totalItems: singleCount,
          pageSize: BATTERY_WARRANTIES_PER_PAGE,
          onPageChange: () => {},
          itemLabel: 'warranty',
          itemsLabel: 'warranties',
          hideNavigationOnSinglePage: true,
        })
      );
      const text = stripHtmlText(html);
      assert.ok(
        text.includes(`Showing 1 – ${singleCount} of ${singleCount} warranties`) ||
          text.includes(`Showing 1–${singleCount} of ${singleCount} warranties`),
        `Expected range for ${singleCount} warranties, got: ${text}`
      );
      assert.ok(text.includes('Page 1 of 1'));
      assert.strictEqual(getButtonTagByAriaLabel(html, 'Go to previous page'), null, `Previous button must be omitted for ${singleCount} warranties`);
      assert.strictEqual(getButtonTagByAriaLabel(html, 'Go to next page'), null, `Next button must be omitted for ${singleCount} warranties`);
    }

    // 36 records -> Page 1 of 2 and Page 2 of 2
    const p36Page1 = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 1,
        totalItems: 36,
        pageSize: BATTERY_WARRANTIES_PER_PAGE,
        onPageChange: () => {},
        itemLabel: 'warranty',
        itemsLabel: 'warranties',
        hideNavigationOnSinglePage: true,
      })
    );
    assert.strictEqual(isButtonDisabled(getButtonTagByAriaLabel(p36Page1, 'Go to previous page')), true, 'Previous must be disabled on page 1');
    assert.strictEqual(isButtonDisabled(getButtonTagByAriaLabel(p36Page1, 'Go to next page')), false, 'Next must be enabled on page 1 of 2');
    assert.ok(stripHtmlText(p36Page1).includes('Page 1 of 2'));

    const p36Page2 = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 2,
        totalItems: 36,
        pageSize: BATTERY_WARRANTIES_PER_PAGE,
        onPageChange: () => {},
        itemLabel: 'warranty',
        itemsLabel: 'warranties',
        hideNavigationOnSinglePage: true,
      })
    );
    assert.strictEqual(isButtonDisabled(getButtonTagByAriaLabel(p36Page2, 'Go to previous page')), false, 'Previous must be enabled on page 2');
    assert.strictEqual(isButtonDisabled(getButtonTagByAriaLabel(p36Page2, 'Go to next page')), true, 'Next must be disabled on last page');
    assert.ok(stripHtmlText(p36Page2).includes('36') && stripHtmlText(p36Page2).includes('Page 2 of 2'));

    // 120 records -> Page 1 (1-35), Page 2 (36-70), Page 3 (71-105), Page 4 (106-120)
    const expectedRanges: Array<{ page: number; start: number; end: number }> = [
      { page: 1, start: 1, end: 35 },
      { page: 2, start: 36, end: 70 },
      { page: 3, start: 71, end: 105 },
      { page: 4, start: 106, end: 120 },
    ];
    for (const { page, start, end } of expectedRanges) {
      const html = renderToStaticMarkup(
        React.createElement(Pagination, {
          currentPage: page,
          totalItems: 120,
          pageSize: BATTERY_WARRANTIES_PER_PAGE,
          onPageChange: () => {},
          itemLabel: 'warranty',
          itemsLabel: 'warranties',
          hideNavigationOnSinglePage: true,
        })
      );
      const text = stripHtmlText(html);
      assert.ok(text.includes(`Showing ${start}`) && text.includes(`${end} of 120 warranties`), `Page ${page} text mismatch: ${text}`);
      assert.ok(text.includes(`Page ${page} of 4`));
      const activeBtn = getButtonTagByAriaLabel(html, `Go to page ${page}`);
      assert.ok(activeBtn && activeBtn.includes('aria-current="page"'), `Active page ${page} must expose aria-current="page"`);
    }

    // Loading state disables navigation buttons while preserving footer layout
    const loadingHtml = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 2,
        totalItems: 120,
        pageSize: BATTERY_WARRANTIES_PER_PAGE,
        onPageChange: () => {},
        disabled: true,
        itemLabel: 'warranty',
        itemsLabel: 'warranties',
        hideNavigationOnSinglePage: true,
      })
    );
    assert.strictEqual(isButtonDisabled(getButtonTagByAriaLabel(loadingHtml, 'Go to previous page')), true);
    assert.strictEqual(isButtonDisabled(getButtonTagByAriaLabel(loadingHtml, 'Go to next page')), true);
    assert.strictEqual(isButtonDisabled(getButtonTagByAriaLabel(loadingHtml, 'Go to page 3')), true);
  });

  await t.test('3. Backend GET /api/battery-warranties enforces 35/page default, deterministic createdAt + id ordering, and unpaginated compatibility', () => {
    const routeSrc = fs.readFileSync(path.resolve(process.cwd(), 'api/_server/routes/batteryWarranties.ts'), 'utf8');

    assert.ok(routeSrc.includes('BATTERY_WARRANTIES_PER_PAGE'), 'Backend route must reference BATTERY_WARRANTIES_PER_PAGE (35)');
    assert.ok(
      routeSrc.includes(".order('createdAt', { ascending: false })") && routeSrc.includes(".order('id', { ascending: false })"),
      'Database query must include secondary id tie-breaker ordering'
    );
    assert.ok(routeSrc.includes('filtered.sort('), 'Filtered list must enforce deterministic sort order before slicing');
    assert.ok(routeSrc.includes('hasPaginationParams = page !== undefined || limit !== undefined'), 'Pagination must remain opt-in for non-paginated internal callers');
    assert.ok(routeSrc.includes('String(limit ?? BATTERY_WARRANTIES_PER_PAGE)'), 'Default server page size must use BATTERY_WARRANTIES_PER_PAGE (35)');
    assert.ok(routeSrc.includes('const totalFiltered = filtered.length;') && routeSrc.includes('filtered.slice(startIndex, startIndex + safeLimit)'), 'Pagination must slice after search and filter steps');
    assert.ok(routeSrc.includes('totalRecords: totalFiltered') && routeSrc.includes('totalPages,'), 'Server must return pagination metadata with totalRecords and totalPages');
    assert.ok(routeSrc.includes('twoYears: enrichedList.filter((w) => w.warrantyPeriodMonths === 24).length'), 'Server summary must include full-dataset 2-year plan metric');
  });

  await t.test('4. BatteryWarrantyManagement UI integrates 35/page pagination, stable loading footer, error retry, and filter resets', () => {
    const pageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/dashboard/BatteryWarrantyManagement.tsx'), 'utf8');
    const paginationSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/common/Pagination.tsx'), 'utf8');

    assert.ok(pageSrc.includes('BATTERY_WARRANTIES_PER_PAGE') && pageSrc.includes('clampPage'), 'Must import centralized 35/page constant and clampPage');
    assert.ok(pageSrc.includes("params.append('page', String(requestedPage))") && pageSrc.includes("params.append('limit', String(BATTERY_WARRANTIES_PER_PAGE))"), 'Must pass page and limit=35 to API');
    assert.ok(pageSrc.includes('skipNextFetchEffectRef') && pageSrc.includes('fetchSeqRef'), 'Must guard against duplicate refetches and stale responses');
    assert.ok(pageSrc.includes('if (loading || refreshing) return;'), 'Page handler must block duplicate rapid clicks during loading/refresh');
    assert.ok(pageSrc.includes('fetchError') && pageSrc.includes('Retry'), 'Must render clear inline Retry UI on API failure');
    assert.ok(pageSrc.includes('typeof summary.twoYears === \'number\''), '2-Year Plans KPI must use full-dataset summary.twoYears');
    assert.ok(pageSrc.includes('setCurrentPage(1)'), 'Search and filter changes must reset to page 1');
    assert.ok(
      pageSrc.includes('{totalRecords > 0 && (') &&
        pageSrc.includes('disabled={loading || refreshing}') &&
        pageSrc.includes('<Pagination') &&
        pageSrc.includes('hideNavigationOnSinglePage'),
      'Pagination footer must remain mounted across page transitions and disable clicks while loading'
    );
    assert.ok(pageSrc.includes('itemLabel="warranty"') && pageSrc.includes('itemsLabel="warranties"'), 'Must display warranty/warranties label');
    assert.ok(paginationSrc.includes('w-full min-w-0 max-w-full') && paginationSrc.includes('bg-[var(--surface)]') && paginationSrc.includes('border-[var(--line)]'), 'Pagination must preserve Light/Dark mode tokens and responsive layout');
    assert.ok(pageSrc.includes('grid-cols-1 min-[380px]:grid-cols-2'), 'Must preserve responsive metric grid');
  });
});
