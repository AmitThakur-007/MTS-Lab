import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  BATTERY_WARRANTIES_PER_PAGE,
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

test('Battery Warranty Hub Pagination Suite (20 records/page)', async (t) => {
  await t.test('1. BATTERY_WARRANTIES_PER_PAGE is 20 and paginateArray handles all exact record counts & clamping', () => {
    assert.strictEqual(BATTERY_WARRANTIES_PER_PAGE, 20);

    const expectations: Array<{ total: number; expectedPages: number; lastPageSize: number }> = [
      { total: 0, expectedPages: 1, lastPageSize: 0 },
      { total: 10, expectedPages: 1, lastPageSize: 10 },
      { total: 20, expectedPages: 1, lastPageSize: 20 },
      { total: 21, expectedPages: 2, lastPageSize: 1 },
      { total: 40, expectedPages: 2, lastPageSize: 20 },
      { total: 41, expectedPages: 3, lastPageSize: 1 },
      { total: 86, expectedPages: 5, lastPageSize: 6 },
    ];

    for (const { total, expectedPages, lastPageSize } of expectations) {
      const dataset = Array.from({ length: total }, (_, idx) => ({ id: `bw-${idx + 1}` }));
      const seenIds = new Set<string>();

      for (let p = 1; p <= expectedPages; p++) {
        const result = paginateArray(dataset, p, BATTERY_WARRANTIES_PER_PAGE);
        assert.strictEqual(result.meta.total, total);
        assert.strictEqual(result.meta.limit, 20);
        assert.strictEqual(result.meta.totalPages, expectedPages);
        assert.strictEqual(result.meta.page, p);
        assert.ok(result.data.length <= 20, `Page ${p} for total=${total} must never exceed 20 records`);

        if (p < expectedPages) {
          assert.strictEqual(result.data.length, 20);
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

  await t.test('2. Pagination UI hides on 0 records, omits navigation controls on <=20 records, and handles multi-page states cleanly', () => {
    const emptyHtml = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 1,
        totalItems: 0,
        pageSize: BATTERY_WARRANTIES_PER_PAGE,
        onPageChange: () => {},
        itemLabel: 'record',
        itemsLabel: 'records',
        hideNavigationOnSinglePage: true,
      })
    );
    assert.strictEqual(emptyHtml, '', 'Empty results must not render pagination bar');

    for (const singleCount of [10, 20]) {
      const html = renderToStaticMarkup(
        React.createElement(Pagination, {
          currentPage: 1,
          totalItems: singleCount,
          pageSize: BATTERY_WARRANTIES_PER_PAGE,
          onPageChange: () => {},
          itemLabel: 'record',
          itemsLabel: 'records',
          hideNavigationOnSinglePage: true,
        })
      );
      const text = stripHtmlText(html);
      assert.ok(text.includes(`Showing 1 – ${singleCount} of ${singleCount} records`) || text.includes(`Showing 1–${singleCount} of ${singleCount} records`), `Expected range for ${singleCount} records, got: ${text}`);
      assert.ok(text.includes('Page 1 of 1'));
      assert.strictEqual(getButtonTagByAriaLabel(html, 'Go to previous page'), null, `Previous button must be omitted for ${singleCount} records`);
      assert.strictEqual(getButtonTagByAriaLabel(html, 'Go to next page'), null, `Next button must be omitted for ${singleCount} records`);
    }

    // 21 records -> Page 1 of 2 and Page 2 of 2
    const p21Page1 = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 1,
        totalItems: 21,
        pageSize: BATTERY_WARRANTIES_PER_PAGE,
        onPageChange: () => {},
        itemLabel: 'record',
        itemsLabel: 'records',
        hideNavigationOnSinglePage: true,
      })
    );
    const p21Prev1 = getButtonTagByAriaLabel(p21Page1, 'Go to previous page');
    const p21Next1 = getButtonTagByAriaLabel(p21Page1, 'Go to next page');
    assert.strictEqual(isButtonDisabled(p21Prev1), true, 'Previous must be disabled on page 1');
    assert.strictEqual(isButtonDisabled(p21Next1), false, 'Next must be enabled on page 1 of 2');
    assert.ok(stripHtmlText(p21Page1).includes('Page 1 of 2'));

    const p21Page2 = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 2,
        totalItems: 21,
        pageSize: BATTERY_WARRANTIES_PER_PAGE,
        onPageChange: () => {},
        itemLabel: 'record',
        itemsLabel: 'records',
        hideNavigationOnSinglePage: true,
      })
    );
    const p21Prev2 = getButtonTagByAriaLabel(p21Page2, 'Go to previous page');
    const p21Next2 = getButtonTagByAriaLabel(p21Page2, 'Go to next page');
    assert.strictEqual(isButtonDisabled(p21Prev2), false, 'Previous must be enabled on page 2');
    assert.strictEqual(isButtonDisabled(p21Next2), true, 'Next must be disabled on last page');
    assert.ok(stripHtmlText(p21Page2).includes('21') && stripHtmlText(p21Page2).includes('Page 2 of 2'));

    // 86 records -> Page 1 of 5 and Page 5 of 5
    const p86Page1 = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 1,
        totalItems: 86,
        pageSize: BATTERY_WARRANTIES_PER_PAGE,
        onPageChange: () => {},
        itemLabel: 'record',
        itemsLabel: 'records',
        hideNavigationOnSinglePage: true,
      })
    );
    const text86P1 = stripHtmlText(p86Page1);
    assert.ok(text86P1.includes('Showing 1') && text86P1.includes('20 of 86 records'));
    assert.ok(text86P1.includes('Page 1 of 5'));
    const p86Page1Btn = getButtonTagByAriaLabel(p86Page1, 'Go to page 1');
    assert.ok(p86Page1Btn && p86Page1Btn.includes('aria-current="page"'), 'Active page 1 must expose aria-current="page"');

    const p86Page5 = renderToStaticMarkup(
      React.createElement(Pagination, {
        currentPage: 5,
        totalItems: 86,
        pageSize: BATTERY_WARRANTIES_PER_PAGE,
        onPageChange: () => {},
        itemLabel: 'record',
        itemsLabel: 'records',
        hideNavigationOnSinglePage: true,
      })
    );
    const text86P5 = stripHtmlText(p86Page5);
    assert.ok(text86P5.includes('Showing 81') && text86P5.includes('86 of 86 records'));
    assert.ok(text86P5.includes('Page 5 of 5'));
    const p86Next5 = getButtonTagByAriaLabel(p86Page5, 'Go to next page');
    const p86Page5Btn = getButtonTagByAriaLabel(p86Page5, 'Go to page 5');
    assert.strictEqual(isButtonDisabled(p86Next5), true, 'Next must be disabled on page 5 of 5');
    assert.ok(p86Page5Btn && p86Page5Btn.includes('aria-current="page"'), 'Active page 5 must expose aria-current="page"');
  });

  await t.test('3. Backend GET /api/battery-warranties supports opt-in server-side pagination after search/filters while keeping unpaginated compatibility', () => {
    const routeSrc = fs.readFileSync(path.resolve(process.cwd(), 'api/_server/routes/batteryWarranties.ts'), 'utf8');

    assert.ok(routeSrc.includes('hasPaginationParams = page !== undefined || limit !== undefined'), 'Pagination must remain opt-in for non-paginated internal callers');
    assert.ok(routeSrc.includes("const requestedLimit = Number.parseInt(String(limit ?? '20'), 10);"), 'Default server page size must be 20');
    assert.ok(routeSrc.includes('const totalFiltered = filtered.length;') && routeSrc.includes('filtered.slice(startIndex, startIndex + safeLimit)'), 'Pagination must slice after search and filter steps');
    assert.ok(routeSrc.includes('totalRecords: totalFiltered') && routeSrc.includes('totalPages,'), 'Server must return pagination metadata with totalRecords and totalPages');
    assert.ok(routeSrc.includes('twoYears: enrichedList.filter((w) => w.warrantyPeriodMonths === 24).length'), 'Server summary must include full-dataset 2-year plan metric');
  });

  await t.test('4. BatteryWarrantyManagement UI integrates server-side 20/page pagination, resets page on filter/search, and preserves existing design & responsiveness', () => {
    const pageSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/dashboard/BatteryWarrantyManagement.tsx'), 'utf8');
    const paginationSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/common/Pagination.tsx'), 'utf8');

    assert.ok(pageSrc.includes('BATTERY_WARRANTIES_PER_PAGE'), 'Must import centralized 20/page constant');
    assert.ok(pageSrc.includes("params.append('page', String(requestedPage))") && pageSrc.includes("params.append('limit', String(BATTERY_WARRANTIES_PER_PAGE))"), 'Must pass page and limit=20 to API');
    assert.ok(pageSrc.includes('skipNextFetchEffectRef') && pageSrc.includes('fetchSeqRef'), 'Must guard against duplicate refetches and stale responses');
    assert.ok(pageSrc.includes('typeof summary.twoYears === \'number\''), '2-Year Plans KPI must use full-dataset summary.twoYears');
    assert.ok(pageSrc.includes('setCurrentPage(1)'), 'Search and filter changes must reset to page 1');
    assert.ok(pageSrc.includes('<Pagination') && pageSrc.includes('hideNavigationOnSinglePage'), 'Must render Pagination with hideNavigationOnSinglePage');
    assert.ok(pageSrc.includes('itemLabel="record"') && pageSrc.includes('itemsLabel="records"'), 'Must display record/records label');
    assert.ok(paginationSrc.includes('w-full min-w-0 max-w-full') && paginationSrc.includes('dark:bg-slate-900/95'), 'Pagination must preserve Light/Dark mode and responsive layout');
    assert.ok(pageSrc.includes('grid-cols-1 min-[380px]:grid-cols-2'), 'Must preserve responsive metric grid');
  });
});
