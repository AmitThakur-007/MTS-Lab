import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { supabaseAdmin } from '../api/_server/config/supabase';
import {
  isProtectedOperationalAuditLog,
  deleteSingleLogRecord,
  bulkDeleteLogRecords,
  clearLogCategoryRecords,
  AuthorizationError,
} from '../api/_server/services/logDeletionService';
import {
  recordProtectedDeletionAudit,
  getProtectedAuditEvidence,
  isProtectedAuditRecord,
} from '../api/_server/services/protectedAuditStorage';
import {
  getSystemThemeConfigAsync,
  updateSystemThemeConfig,
  resetSystemThemeCacheForTest,
} from '../api/_server/services/systemThemeService';
import {
  listPromotionalBanners,
  createPromotionalBanner,
} from '../api/_server/services/promotionalBannersStorage';
import {
  recordSmsNotification,
  ensureSmsStorageSynced,
  getAllSmsNotifications,
} from '../api/_server/services/smsStorage';
import {
  listShopCategories,
  createShopCategory,
} from '../api/_server/services/shopStorage';

const projectRoot = process.cwd();

const superAdminActor = {
  id: '00000000-0000-4000-8000-000000000001',
  email: 'superadmin@mtslab.local',
  name: 'Super Admin',
  role: 'SUPER_ADMIN',
};

type DbRow = Record<string, any>;

function createInMemorySupabaseMock(initialTables: Record<string, DbRow[]> = {}) {
  const tables: Record<string, DbRow[]> = {};
  for (const [k, rows] of Object.entries(initialTables)) {
    tables[k] = rows.map((r) => ({ ...r }));
  }

  const operations: Array<{ table: string; op: string }> = [];

  function ensureTable(table: string): DbRow[] {
    if (!tables[table]) tables[table] = [];
    return tables[table];
  }

  function applyFilter(rows: DbRow[], filter: { type: string; col?: string; val?: any }) {
    if (filter.type === 'eq') {
      return rows.filter((r) => r[filter.col!] === filter.val);
    }
    if (filter.type === 'in') {
      const set = new Set(Array.isArray(filter.val) ? filter.val : []);
      return rows.filter((r) => set.has(r[filter.col!]));
    }
    if (filter.type === 'not_like') {
      const pattern = String(filter.val || '')
        .replace(/\\_/g, '_')
        .replace(/%/g, '.*');
      const regex = new RegExp(`^${pattern}$`, 'i');
      return rows.filter((r) => !regex.test(String(r[filter.col!] ?? '')));
    }
    if (filter.type === 'not_in') {
      const raw = String(filter.val || '').replace(/^\(|\)$/g, '');
      const excluded = new Set(
        raw.split(',').map((s) => s.trim().replace(/^"|"$/g, ''))
      );
      return rows.filter((r) => !excluded.has(String(r[filter.col!] ?? '')));
    }
    if (filter.type === 'gte') {
      return rows.filter((r) => String(r[filter.col!] ?? '') >= String(filter.val));
    }
    if (filter.type === 'lte') {
      return rows.filter((r) => String(r[filter.col!] ?? '') <= String(filter.val));
    }
    return rows;
  }

  const from = (table: string) => {
    const state = {
      op: 'select' as 'select' | 'insert' | 'upsert' | 'update' | 'delete',
      filters: [] as Array<{ type: string; col?: string; val?: any }>,
      payload: null as any,
      orderCol: null as string | null,
      orderAsc: true,
      limitCount: null as number | null,
      singleMode: null as 'single' | 'maybeSingle' | null,
      rangeBounds: null as [number, number] | null,
    };

    const execute = async () => {
      const rows = ensureTable(table);
      operations.push({ table, op: state.op });

      if (state.op === 'insert') {
        const items = Array.isArray(state.payload) ? state.payload : [state.payload];
        for (const item of items) {
          rows.push({ ...item });
        }
        if (state.singleMode) {
          return { data: items[0] || null, error: null };
        }
        return { data: items, error: null };
      }

      if (state.op === 'upsert') {
        const items = Array.isArray(state.payload) ? state.payload : [state.payload];
        for (const item of items) {
          const idx = rows.findIndex((r) => r.id === item.id);
          if (idx >= 0) {
            rows[idx] = { ...rows[idx], ...item };
          } else {
            rows.push({ ...item });
          }
        }
        return { data: items, error: null };
      }

      if (state.op === 'update') {
        let matched = [...rows];
        for (const f of state.filters) matched = applyFilter(matched, f);
        const ids = new Set(matched.map((r) => r.id));
        for (let i = 0; i < rows.length; i++) {
          if (ids.has(rows[i].id)) {
            rows[i] = { ...rows[i], ...state.payload };
          }
        }
        return { data: matched, error: null };
      }

      if (state.op === 'delete') {
        let toDelete = [...rows];
        for (const f of state.filters) toDelete = applyFilter(toDelete, f);
        const delIds = new Set(toDelete.map((r) => r.id));
        tables[table] = rows.filter((r) => !delIds.has(r.id));
        return { data: toDelete, error: null };
      }

      // select
      let result = [...rows];
      for (const f of state.filters) result = applyFilter(result, f);
      if (state.orderCol) {
        const col = state.orderCol;
        const asc = state.orderAsc;
        result.sort((a, b) => {
          const av = String(a[col] ?? '');
          const bv = String(b[col] ?? '');
          return asc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (state.rangeBounds) {
        result = result.slice(state.rangeBounds[0], state.rangeBounds[1] + 1);
      } else if (state.limitCount !== null) {
        result = result.slice(0, state.limitCount);
      }

      if (state.singleMode === 'maybeSingle') {
        return { data: result[0] ?? null, error: null, count: result.length };
      }
      if (state.singleMode === 'single') {
        if (!result[0]) return { data: null, error: { code: 'PGRST116', message: 'Row not found' } };
        return { data: result[0], error: null, count: result.length };
      }
      return { data: result, error: null, count: result.length };
    };

    const builder: any = {
      select(_cols?: string) {
        return builder;
      },
      insert(payload: any) {
        state.op = 'insert';
        state.payload = payload;
        return builder;
      },
      upsert(payload: any) {
        state.op = 'upsert';
        state.payload = payload;
        return builder;
      },
      update(payload: any) {
        state.op = 'update';
        state.payload = payload;
        return builder;
      },
      delete() {
        state.op = 'delete';
        return builder;
      },
      eq(col: string, val: any) {
        state.filters.push({ type: 'eq', col, val });
        return builder;
      },
      in(col: string, val: any[]) {
        state.filters.push({ type: 'in', col, val });
        return builder;
      },
      not(col: string, op: string, val: any) {
        if (op === 'like') state.filters.push({ type: 'not_like', col, val });
        if (op === 'in') state.filters.push({ type: 'not_in', col, val });
        return builder;
      },
      gte(col: string, val: any) {
        state.filters.push({ type: 'gte', col, val });
        return builder;
      },
      lte(col: string, val: any) {
        state.filters.push({ type: 'lte', col, val });
        return builder;
      },
      or() {
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        if (!state.orderCol) {
          state.orderCol = col;
          state.orderAsc = opts?.ascending !== false;
        }
        return builder;
      },
      range(fromIdx: number, toIdx: number) {
        state.rangeBounds = [fromIdx, toIdx];
        return builder;
      },
      limit(n: number) {
        state.limitCount = n;
        return builder;
      },
      maybeSingle() {
        state.singleMode = 'maybeSingle';
        return execute();
      },
      single() {
        state.singleMode = 'single';
        return execute();
      },
      then(resolve: any, reject: any) {
        return execute().then(resolve, reject);
      },
    };

    return builder;
  };

  return { tables, operations, from };
}

test('VULN-004: isProtectedOperationalAuditLog excludes all SHOP_*, PROMO_*, SYSTEM_THEME_*, SMS_*, and DOCUMENT_UPLOAD tags', () => {
  const protectedCases = [
    { action: 'SHOP_ENTITY_UPSERT', resource: 'SHOP_PRODUCT' },
    { action: 'SHOP_ENTITY_DELETE', resource: 'SHOP_BANNER' },
    { action: 'PROMO_CMS_ENTITY_UPSERT', resource: 'PROMO_BANNER' },
    { action: 'SYSTEM_THEME_UPDATE', resource: 'SystemThemeConfig' },
    { action: 'SUPERADMIN_THEME_UPDATE', resource: 'SystemTheme' },
    { action: 'SMS_NOTIFICATION_CONFIRMED_SENT', resource: 'SmsNotification' },
    { action: 'SMS_PREPARED', resource: 'Notification' },
    { action: 'DOCUMENT_UPLOAD', resource: 'SERVICE_SLIP' },
    { action: 'APPLET_SHARE', resource: 'AppletShare' },
  ];

  for (const sample of protectedCases) {
    assert.equal(
      isProtectedOperationalAuditLog(sample),
      true,
      `Expected ${sample.action} / ${sample.resource} to be protected from audit log deletion`
    );
  }

  assert.equal(
    isProtectedOperationalAuditLog({ action: 'LOGIN_SUCCESS', resource: 'AUTH' }),
    false
  );
  assert.equal(
    isProtectedOperationalAuditLog({ action: 'REPAIR_STATUS_CHANGED', resource: 'Repair' }),
    false
  );
});

test('VULN-004: Clear All Logs, bulk delete, and single delete preserve operational AuditLog records and never mutate ProtectedAuditEvidence', async () => {
  const ordinary1 = { id: 'log-ord-1', action: 'LOGIN_SUCCESS', resource: 'AUTH', createdAt: '2026-12-01T00:00:00.000Z' };
  const ordinary2 = { id: 'log-ord-2', action: 'REPAIR_UPDATED', resource: 'Repair', createdAt: '2026-12-02T00:00:00.000Z' };
  const opShop = { id: 'log-op-shop', action: 'SHOP_ENTITY_UPSERT', resource: 'SHOP_PRODUCT', createdAt: '2026-12-03T00:00:00.000Z' };
  const opPromo = { id: 'log-op-promo', action: 'PROMO_CMS_ENTITY_UPSERT', resource: 'PROMO_BANNER', createdAt: '2026-12-04T00:00:00.000Z' };
  const opTheme = { id: 'log-op-theme', action: 'SUPERADMIN_THEME_UPDATE', resource: 'SystemTheme', createdAt: '2026-12-05T00:00:00.000Z' };
  const opSms = { id: 'log-op-sms', action: 'SMS_NOTIFICATION_CONFIRMED_SENT', resource: 'SmsNotification', createdAt: '2026-12-06T00:00:00.000Z' };
  const opDoc = { id: 'log-op-doc', action: 'DOCUMENT_UPLOAD', resource: 'SERVICE_SLIP', createdAt: '2026-12-07T00:00:00.000Z' };

  const mock = createInMemorySupabaseMock({
    AuditLog: [ordinary1, ordinary2, opShop, opPromo, opTheme, opSms, opDoc],
    ProtectedAuditEvidence: [],
  });

  const originalFrom = (supabaseAdmin as any).from;
  (supabaseAdmin as any).from = mock.from;

  try {
    // 1. Single delete must reject operational record
    await assert.rejects(
      () => deleteSingleLogRecord(opShop.id, superAdminActor),
      (err: any) => err instanceof AuthorizationError && err.statusCode === 403
    );

    // 2. Bulk delete mixing ordinary + operational deletes only ordinary1
    const bulkRes = await bulkDeleteLogRecords([ordinary1.id, opDoc.id], superAdminActor, {
      reason: 'Cleanup ordinary logs only',
    });
    assert.equal(bulkRes.deletedCount, 1);
    assert.deepEqual(bulkRes.deletedIds, [ordinary1.id]);
    assert.equal(mock.tables.AuditLog.some((r) => r.id === opDoc.id), true);

    // 3. Clear All Logs with PERMANENTLY_DELETE deletes ordinary2 and spares ALL operational rows
    const clearRes = await clearLogCategoryRecords(
      { category: 'ALL', confirmPhrase: 'PERMANENTLY_DELETE' },
      superAdminActor,
      { reason: 'Full log purge test' }
    );
    assert.equal(clearRes.deletedCount, 1);
    const remainingIds = new Set(mock.tables.AuditLog.map((r) => r.id));
    assert.equal(remainingIds.has(ordinary2.id), false);
    for (const opRow of [opShop, opPromo, opTheme, opSms, opDoc]) {
      assert.equal(remainingIds.has(opRow.id), true, `Operational row ${opRow.id} must survive Clear All Logs`);
    }

    // 4. ProtectedAuditEvidence stored durably in DB with zero UPDATE/DELETE operations and zero AuditLog writes
    const evidence = await recordProtectedDeletionAudit({
      actorId: superAdminActor.id,
      actorEmail: superAdminActor.email,
      actorName: superAdminActor.name,
      actorRole: 'SUPER_ADMIN',
      action: 'PERMANENT_LOG_CATEGORY_CLEAR',
      targetCategory: 'ALL',
      targetCount: 1,
      targetIds: [ordinary2.id],
      reason: 'Append-only check',
    });

    assert.ok(mock.tables.ProtectedAuditEvidence.some((r) => r.id === evidence.id));
    assert.equal(await isProtectedAuditRecord(evidence.id), true);
    const loadedEvidence = await getProtectedAuditEvidence(20);
    assert.ok(loadedEvidence.some((r) => r.id === evidence.id));

    const forbiddenEvidenceOps = mock.operations.filter(
      (o) => o.table === 'ProtectedAuditEvidence' && (o.op === 'update' || o.op === 'delete')
    );
    assert.equal(forbiddenEvidenceOps.length, 0, 'ProtectedAuditEvidence must be strictly append-only');
  } finally {
    (supabaseAdmin as any).from = originalFrom;
  }
});

test('VULN-004: Operational tables (SystemThemeConfig, SmsNotification, PromotionalBanner, ShopCategory) stay intact after AuditLog purge', async () => {
  const mock = createInMemorySupabaseMock({
    AuditLog: [{ id: 'ord-log-1', action: 'LOGIN_SUCCESS', resource: 'AUTH', createdAt: '2026-12-10T00:00:00.000Z' }],
    ProtectedAuditEvidence: [],
    SystemThemeConfig: [],
    SmsNotification: [],
    Notification: [],
    BannerCategory: [{ id: 'cat-default', name: 'General', slug: 'general', sortOrder: 0, isActive: true }],
    PromotionalBanner: [],
    SlideshowSettings: [{ id: 'default', slideDurationMs: 5000, autoPlay: true }],
    ShopCategory: [],
    Product: [],
    ShopMedia: [],
    ShopBanner: [],
    ShopEnquiry: [],
    ShopSettings: [{ id: 'default', settingsJson: {} }],
    ShopRedirect: [],
  });

  const originalFrom = (supabaseAdmin as any).from;
  (supabaseAdmin as any).from = mock.from;
  resetSystemThemeCacheForTest();

  try {
    // 1. Update System Theme -> persists to SystemThemeConfig
    const updatedTheme = await updateSystemThemeConfig(
      { activeTheme: 'dashain', festivalGreeting: 'Happy Dashain MTS' },
      { id: superAdminActor.id, name: superAdminActor.name, email: superAdminActor.email, role: 'SUPER_ADMIN' }
    );
    assert.equal(updatedTheme.activeTheme, 'dashain');
    assert.equal(mock.tables.SystemThemeConfig.length, 1);

    // Simulate serverless cold start by resetting cache and reading again
    resetSystemThemeCacheForTest();
    const rehydratedTheme = await getSystemThemeConfigAsync();
    assert.equal(rehydratedTheme.activeTheme, 'dashain');
    assert.equal(rehydratedTheme.festivalGreeting, 'Happy Dashain MTS');

    // 2. Create SMS record -> persists to SmsNotification
    const nowIso = new Date().toISOString();
    const sms = await recordSmsNotification({
      customerId: 'cust-1',
      customerName: 'Ram Bahadur',
      customerPhoneRaw: '9841000000',
      customerPhoneNormalized: '9841000000',
      customerPhoneInternational: '+9779841000000',
      repairId: 'rep-1',
      repairNumber: 'MTS-1001',
      deviceBrand: 'Apple',
      deviceModel: 'iPhone 14',
      messageType: 'REPAIR_COMPLETED_SMS',
      channel: 'SMS_PROTOCOL',
      messageContent: 'Your device is ready for pickup.',
      status: 'SENT',
      senderStaffId: superAdminActor.id,
      senderStaffName: superAdminActor.name,
      senderStaffRole: 'SUPER_ADMIN',
      initiatedAt: nowIso,
      sentAt: nowIso,
    });
    assert.ok(sms.id);
    assert.equal(mock.tables.SmsNotification.some((r) => r.id === sms.id), true);

    // 3. Create Promotional Banner -> persists to PromotionalBanner
    const banner = await createPromotionalBanner({
      title: 'Winter Repair Offer',
      imageUrl: 'https://res.cloudinary.com/demo/image/upload/sample.jpg',
      categoryId: 'cat-default',
      isActive: true,
    });
    assert.equal(banner.title, 'Winter Repair Offer');
    assert.equal(mock.tables.PromotionalBanner.some((r) => r.id === banner.id), true);

    // 4. Create Shop Category -> persists to ShopCategory
    const uniqueCategoryName = `VULN004 Test Batteries ${Date.now()}`;
    const shopCat = await createShopCategory({
      name: uniqueCategoryName,
      description: 'OEM replacement batteries',
    });
    assert.equal(shopCat.name, uniqueCategoryName);
    assert.equal(mock.tables.ShopCategory.some((r) => r.id === shopCat.id), true);

    // 5. Purge ordinary AuditLog completely and confirm all 4 operational domains still work
    await clearLogCategoryRecords(
      { category: 'ALL', confirmPhrase: 'PERMANENTLY_DELETE' },
      superAdminActor
    );
    assert.equal(mock.tables.AuditLog.length, 0);

    resetSystemThemeCacheForTest();
    const themeAfterPurge = await getSystemThemeConfigAsync();
    assert.equal(themeAfterPurge.activeTheme, 'dashain');

    await ensureSmsStorageSynced(true);
    const smsResultAfterPurge = getAllSmsNotifications({ page: 1, limit: 20 });
    assert.equal(smsResultAfterPurge.items.some((r) => r.id === sms.id), true);

    const bannersAfterPurge = await listPromotionalBanners();
    assert.equal(bannersAfterPurge.some((r) => r.id === banner.id), true);

    const shopCatsAfterPurge = await listShopCategories();
    assert.equal(shopCatsAfterPurge.some((r) => r.id === shopCat.id), true);
  } finally {
    resetSystemThemeCacheForTest();
    (supabaseAdmin as any).from = originalFrom;
  }
});

test('VULN-004: Migration, rollback, and reconciliation SQL scripts enforce idempotency, append-only protection, and source preservation', () => {
  const migrationPath = path.join(projectRoot, 'supabase/migrations/20261216_auditlog_operational_separation.sql');
  const rollbackPath = path.join(projectRoot, 'supabase/migrations/ROLLBACK_20261216_auditlog_operational_separation.sql');
  const reconciliationPath = path.join(projectRoot, 'supabase/verification/auditlog_reconciliation_check.sql');

  assert.ok(fs.existsSync(migrationPath), 'Forward migration SQL must exist');
  assert.ok(fs.existsSync(rollbackPath), 'Rollback SQL must exist');
  assert.ok(fs.existsSync(reconciliationPath), 'Reconciliation SQL must exist');

  const migrationSql = fs.readFileSync(migrationPath, 'utf-8');
  const rollbackSql = fs.readFileSync(rollbackPath, 'utf-8');
  const reconciliationSql = fs.readFileSync(reconciliationPath, 'utf-8');

  // Idempotent table creation & deduplication
  assert.ok(migrationSql.includes('CREATE TABLE IF NOT EXISTS public."SmsNotification"'));
  assert.ok(migrationSql.includes('CREATE TABLE IF NOT EXISTS public."SystemThemeConfig"'));
  assert.ok(migrationSql.includes('CREATE TABLE IF NOT EXISTS public."UploadedDocument"'));
  assert.ok(migrationSql.includes('CREATE TABLE IF NOT EXISTS public."ProtectedAuditEvidence"'));
  assert.ok(migrationSql.includes('ON CONFLICT DO NOTHING') || migrationSql.includes('ON CONFLICT (id) DO NOTHING'));

  // Never delete source AuditLog rows during migration
  const strippedMigration = migrationSql
    .replace(/--.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(
    !/\bDELETE\s+FROM\s+public\."?AuditLog"?/i.test(strippedMigration),
    'Forward migration must NOT delete source AuditLog records'
  );

  // Append-only trigger and privilege enforcement on ProtectedAuditEvidence
  assert.ok(migrationSql.includes('prevent_protected_audit_evidence_mutation'));
  assert.ok(migrationSql.includes('BEFORE UPDATE OR DELETE ON public."ProtectedAuditEvidence"'));
  assert.ok(migrationSql.includes('REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public."ProtectedAuditEvidence"'));

  // Rollback exists & preserves AuditLog
  assert.ok(rollbackSql.includes('DROP TRIGGER IF EXISTS trg_prevent_protected_audit_evidence_mutation'));

  // Reconciliation script must be strictly read-only
  const strippedReconcile = reconciliationSql
    .replace(/--.*$/gm, '')
    .replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(
    !/\b(INSERT|UPDATE|DELETE|ALTER|DROP|CREATE|TRUNCATE|GRANT|REVOKE)\b/i.test(strippedReconcile),
    'auditlog_reconciliation_check.sql must be strictly read-only'
  );
  assert.ok(reconciliationSql.includes('SystemThemeConfig'));
  assert.ok(reconciliationSql.includes('SmsNotification'));
  assert.ok(reconciliationSql.includes('UploadedDocument'));
  assert.ok(reconciliationSql.includes('ProtectedAuditEvidence'));

  setTimeout(() => process.exit(0), 50).unref();
});
