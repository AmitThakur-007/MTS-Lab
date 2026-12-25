import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { ErrorState } from '../src/components/common/ErrorState.js';
import { toLoadErrorState } from '../src/lib/loadError.js';

const root = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(root, relPath), 'utf-8');

type FetchState<T> = {
  data: T[];
  loaded: boolean;
  loading: boolean;
  refreshing: boolean;
  error: { message: string; forbidden?: boolean } | null;
};

/**
 * Minimal state controller mirroring Batch 3 refresh/sequence-guard rules
 * so we can exercise first load, successful refresh, failed refresh, and
 * out-of-order late responses deterministically without a real database.
 */
function createBatch3Controller<T>() {
  let seq = 0;
  let state: FetchState<T> = {
    data: [],
    loaded: false,
    loading: true,
    refreshing: false,
    error: null,
  };

  async function run(fetcher: () => Promise<T[]>, options: { background?: boolean } = {}) {
    const reqSeq = ++seq;
    const isBackground = Boolean(options.background && state.loaded);
    if (isBackground) {
      state = { ...state, refreshing: true };
    } else {
      state = { ...state, loading: true, error: null };
    }

    try {
      const next = await fetcher();
      if (reqSeq !== seq) return 'ignored-stale';
      state = {
        data: next,
        loaded: true,
        loading: false,
        refreshing: false,
        error: null,
      };
      return 'applied';
    } catch (err) {
      if (reqSeq !== seq) return 'ignored-stale';
      state = {
        ...state,
        loading: false,
        refreshing: false,
        error: toLoadErrorState(err),
      };
      return 'failed';
    }
  }

  function resetAccount() {
    seq += 1;
    state = {
      data: [],
      loaded: false,
      loading: true,
      refreshing: false,
      error: null,
    };
  }

  return {
    getState: () => state,
    run,
    resetAccount,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test('Batch 3 Async Lifecycle — First load, successful refresh, failed refresh, and late responses', async (t) => {
  await t.test('1. First load shows loading state, then applies initial data cleanly', async () => {
    const ctrl = createBatch3Controller<{ id: string }>();
    const req = deferred<{ id: string }[]>();

    const p = ctrl.run(() => req.promise);
    assert.equal(ctrl.getState().loading, true);
    assert.equal(ctrl.getState().refreshing, false);
    assert.equal(ctrl.getState().loaded, false);

    req.resolve([{ id: 'row-1' }]);
    assert.equal(await p, 'applied');
    assert.equal(ctrl.getState().loading, false);
    assert.equal(ctrl.getState().loaded, true);
    assert.deepEqual(ctrl.getState().data, [{ id: 'row-1' }]);
    assert.equal(ctrl.getState().error, null);
  });

  await t.test('2. Successful refresh keeps existing data visible with refreshing indicator (no skeleton)', async () => {
    const ctrl = createBatch3Controller<{ id: string }>();
    await ctrl.run(async () => [{ id: 'old-1' }]);

    const req = deferred<{ id: string }[]>();
    const p = ctrl.run(() => req.promise, { background: true });

    assert.equal(ctrl.getState().loading, false, 'background refresh must not re-enable initial skeleton');
    assert.equal(ctrl.getState().refreshing, true, 'background refresh sets small loading indicator');
    assert.deepEqual(ctrl.getState().data, [{ id: 'old-1' }], 'existing data stays visible while refreshing');

    req.resolve([{ id: 'new-1' }, { id: 'new-2' }]);
    assert.equal(await p, 'applied');
    assert.equal(ctrl.getState().refreshing, false);
    assert.deepEqual(ctrl.getState().data, [{ id: 'new-1' }, { id: 'new-2' }]);
  });

  await t.test('3. Failed refresh keeps old data and renders "Couldn\'t refresh" with Retry (hidden on 403)', async () => {
    const ctrl = createBatch3Controller<{ id: string }>();
    await ctrl.run(async () => [{ id: 'kept-1' }]);

    assert.equal(
      await ctrl.run(async () => {
        throw new Error('502 Bad Gateway');
      }, { background: true }),
      'failed'
    );
    assert.deepEqual(ctrl.getState().data, [{ id: 'kept-1' }]);
    assert.equal(ctrl.getState().error?.forbidden, false);

    const retryableHtml = renderToStaticMarkup(
      React.createElement(ErrorState, {
        inline: true,
        title: "Couldn't refresh items",
        message: ctrl.getState().error?.message,
        onRetry: ctrl.getState().error?.forbidden ? undefined : () => {},
      })
    );
    assert.match(retryableHtml, /Couldn&#x27;t refresh items/);
    assert.match(retryableHtml, />Retry</);

    assert.equal(
      await ctrl.run(async () => {
        throw { status: 403, message: 'Forbidden' };
      }, { background: true }),
      'failed'
    );
    assert.deepEqual(ctrl.getState().data, [{ id: 'kept-1' }]);
    assert.equal(ctrl.getState().error?.forbidden, true);

    const forbiddenHtml = renderToStaticMarkup(
      React.createElement(ErrorState, {
        inline: true,
        title: "Couldn't refresh items",
        message: ctrl.getState().error?.message,
        onRetry: ctrl.getState().error?.forbidden ? undefined : () => {},
      })
    );
    assert.match(forbiddenHtml, /Couldn&#x27;t refresh items/);
    assert.match(forbiddenHtml, /You don&#x27;t have permission to view this\./);
    assert.doesNotMatch(forbiddenHtml, />Retry</);
  });

  await t.test('4. Late responses from older requests are ignored (including after account switch)', async () => {
    const ctrl = createBatch3Controller<{ id: string }>();
    const older = deferred<{ id: string }[]>();
    const newer = deferred<{ id: string }[]>();

    const pOlder = ctrl.run(() => older.promise);
    const pNewer = ctrl.run(() => newer.promise);

    newer.resolve([{ id: 'newer' }]);
    assert.equal(await pNewer, 'applied');

    older.resolve([{ id: 'stale-older' }]);
    assert.equal(await pOlder, 'ignored-stale');
    assert.deepEqual(ctrl.getState().data, [{ id: 'newer' }]);

    const beforeSwitch = deferred<{ id: string }[]>();
    const pBeforeSwitch = ctrl.run(() => beforeSwitch.promise, { background: true });
    ctrl.resetAccount();
    beforeSwitch.resolve([{ id: 'other-account-row' }]);
    assert.equal(await pBeforeSwitch, 'ignored-stale');
    assert.deepEqual(ctrl.getState().data, []);
    assert.equal(ctrl.getState().loaded, false);
    assert.equal(ctrl.getState().loading, true);
  });
});

test('Batch 3 Screen Contracts — Keep Data on Refresh, Error Banners, Stale Dimming & Sequence Guards', async (t) => {
  await t.test('1. Inventory and InventoryFilesManager keep data on refresh with sequence guards and Retry gating', () => {
    const inventory = read('src/pages/dashboard/Inventory.tsx');
    assert.match(inventory, /const \[refreshing, setRefreshing\]/);
    assert.match(inventory, /itemsLoadedRef/);
    assert.match(inventory, /lastUserIdRef/);
    assert.match(inventory, /Couldn't refresh inventory/);
    assert.match(inventory, /isRefreshing=\{refreshing\}/);

    const files = read('src/components/inventory/InventoryFilesManager.tsx');
    assert.match(files, /fetchSeqRef/);
    assert.match(files, /scopeKeyRef/);
    assert.match(files, /Couldn't refresh files/);
    assert.match(files, /Couldn't load files/);
    assert.match(files, /isSessionExpiredError/);
  });

  await t.test('2. CustomerHub and CustomerProfile guard stale responses, dim pending searches, and keep data on refresh', () => {
    const hub = read('src/pages/dashboard/CustomerHub.tsx');
    assert.match(hub, /statsSeqRef/);
    assert.match(hub, /lastUserIdRef/);
    assert.match(hub, /searchPending/);
    assert.match(hub, /aria-busy=\{searchPending \|\| refreshing\}/);
    assert.match(hub, /opacity-60 pointer-events-none select-none/);
    assert.match(hub, /Couldn't refresh customers/);

    const profile = read('src/pages/dashboard/CustomerProfile.tsx');
    assert.match(profile, /customerSeqRef/);
    assert.match(profile, /profileLoaded/);
    assert.match(profile, /repairsLoaded/);
    assert.match(profile, /Couldn't refresh customer profile/);
    assert.match(profile, /Couldn't refresh repair history/);
    assert.match(profile, /Promise\.allSettled/);
  });

  await t.test('3. CourierManagement, Attendance, and SmsReports cover background refresh, sequence guards, and account switch', () => {
    const courier = read('src/pages/dashboard/CourierManagement.tsx');
    assert.match(courier, /const \[refreshing, setRefreshing\]/);
    assert.match(courier, /metaSeqRef/);
    assert.match(courier, /eligibleSeqRef/);
    assert.match(courier, /detailSeqRef/);
    assert.match(courier, /customerSearchSeqRef/);
    assert.match(courier, /lastUserIdRef/);
    assert.match(courier, /isSearchPending/);
    assert.match(courier, /Couldn't refresh summary counts/);
    assert.match(courier, /Couldn't refresh courier shipments/);
    assert.match(courier, /opacity-60 pointer-events-none select-none/);

    const attendance = read('src/pages/dashboard/Attendance.tsx');
    assert.match(attendance, /rosterSeqRef/);
    assert.match(attendance, /monthlySeqRef/);
    assert.match(attendance, /historySeqRef/);
    assert.match(attendance, /personalSeqRef/);
    assert.match(attendance, /staffHistorySeqRef/);
    assert.match(attendance, /lastUserIdRef/);
    assert.match(attendance, /isRefreshing/);

    const sms = read('src/pages/dashboard/SmsReports.tsx');
    assert.match(sms, /statsRefreshing/);
    assert.match(sms, /statsLoadedRef/);
    assert.match(sms, /lastUserIdRef/);
    assert.match(sms, /isSearchPending/);
    assert.match(sms, /opacity-60 pointer-events-none select-none/);
  });

  await t.test('4. ActivityTimelineSurveillance and PermanentDeletionHub preserve rows on refresh/post-delete and reset on account switch', () => {
    const timeline = read('src/components/security/ActivityTimelineSurveillance.tsx');
    assert.match(timeline, /const \[refreshing, setRefreshing\]/);
    assert.match(timeline, /hasLoadedRef/);
    assert.match(timeline, /lastUserIdRef/);
    assert.match(timeline, /background: hasLoadedRef\.current/);
    assert.match(timeline, /Couldn't refresh activity logs/);

    const deletion = read('src/components/admin/PermanentDeletionHub.tsx');
    assert.match(deletion, /repairRefreshing/);
    assert.match(deletion, /warrantyRefreshing/);
    assert.match(deletion, /repairsLoadedRef/);
    assert.match(deletion, /warrantiesLoadedRef/);
    assert.match(deletion, /lastUserIdRef/);
    assert.match(deletion, /Couldn't refresh repair records/);
    assert.match(deletion, /Couldn't refresh warranty records/);
  });

  await t.test('5. Repairs, Technician screens, Overview, Staff, and RepairPrices implement Batch 3 invariants', () => {
    const repairs = read('src/pages/dashboard/Repairs.tsx');
    assert.match(repairs, /loadErrorForbidden/);
    assert.match(repairs, /lastUserIdRef/);
    assert.match(repairs, /Couldn't refresh repair records/);
    assert.match(repairs, /isSessionExpiredError/);

    const techRepairs = read('src/pages/technician/TechnicianRepairs.tsx');
    assert.match(techRepairs, /const \[refreshing, setRefreshing\]/);
    assert.match(techRepairs, /notesSeqRef/);
    assert.match(techRepairs, /lastUserIdRef/);
    assert.match(techRepairs, /isSearchPending/);
    assert.match(techRepairs, /Couldn't refresh your repairs/);
    assert.match(techRepairs, /opacity-60 pointer-events-none select-none/);

    const techTransfers = read('src/pages/technician/TechnicianTransfers.tsx');
    assert.match(techTransfers, /const \[refreshing, setRefreshing\]/);
    assert.match(techTransfers, /lastUserIdRef/);
    assert.match(techTransfers, /Couldn't refresh transfers/);

    const techOverview = read('src/pages/technician/TechnicianOverview.tsx');
    assert.match(techOverview, /const \[refreshing, setRefreshing\]/);
    assert.match(techOverview, /attendanceSeqRef/);
    assert.match(techOverview, /attendanceLoadedRef/);
    assert.match(techOverview, /lastUserIdRef/);
    assert.match(techOverview, /Couldn't refresh your repairs/);
    assert.match(techOverview, /Couldn't refresh progress stats/);
    assert.match(techOverview, /Couldn't refresh attendance/);

    const overview = read('src/pages/dashboard/Overview.tsx');
    assert.match(overview, /fetchSeqRef/);
    assert.match(overview, /lastUserIdRef/);
    assert.match(overview, /const \[refreshing, setRefreshing\]/);
    assert.match(overview, /Couldn't refresh dashboard overview/);

    const staff = read('src/pages/dashboard/Staff.tsx');
    assert.match(staff, /fetchSeqRef/);
    assert.match(staff, /lastUserIdRef/);

    const prices = read('src/pages/dashboard/RepairPrices.tsx');
    assert.match(prices, /fetchSeqRef/);
    assert.match(prices, /lastUserIdRef/);
  });
});
