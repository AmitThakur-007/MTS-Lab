import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  executePublicRepairTracking,
  clearTrackingRateLimitsForTests,
  TRACKING_ERROR_MESSAGES,
  canonicalizeNepalPhone,
  isPhoneMatching,
  formatNepalTimestamp,
} from '../api/_server/services/publicTrackingService';
import {
  validateTrackingFormInputs,
  toCustomerFriendlyTrackingError,
  sortChronologicalLogs,
  isTechnicalErrorLeak,
  CUSTOMER_TRACKING_MESSAGES,
} from '../src/lib/trackingHelpers';

type QueryResult = { data: any; error: any };

function createMockSupabase(config: {
  repairs?: any[];
  customers?: any[];
  logs?: any[];
  repairError?: any;
  customerError?: any;
  logError?: any;
  throwOnRepair?: boolean;
}) {
  return {
    from(table: string) {
      const filters: Array<{ op: 'ilike' | 'eq' | 'in'; field: string; val: any }> = [];
      let isMaybeSingle = false;

      const execute = async (): Promise<QueryResult> => {
        if (table === 'Repair') {
          if (config.throwOnRepair) {
            throw new Error('ECONNREFUSED: Database socket hung up');
          }
          if (config.repairError) {
            return { data: null, error: config.repairError };
          }
          let rows = [...(config.repairs || [])];
          for (const f of filters) {
            if (f.op === 'ilike') {
              const pattern = String(f.val || '').toLowerCase();
              if (pattern.startsWith('%-')) {
                const suffix = pattern.slice(2).replace(/\\([%_\\])/g, '$1');
                rows = rows.filter((r) => String(r[f.field] || '').toLowerCase().endsWith('-' + suffix));
              } else {
                const exact = pattern.replace(/\\([%_\\])/g, '$1');
                rows = rows.filter((r) => String(r[f.field] || '').toLowerCase() === exact);
              }
            } else if (f.op === 'eq') {
              rows = rows.filter((r) => r[f.field] === f.val);
            } else if (f.op === 'in') {
              rows = rows.filter((r) => f.val.includes(r[f.field]));
            }
          }
          return { data: isMaybeSingle ? rows[0] || null : rows, error: null };
        }

        if (table === 'Customer') {
          if (config.customerError) {
            return { data: null, error: config.customerError };
          }
          let rows = [...(config.customers || [])];
          for (const f of filters) {
            if (f.op === 'in') {
              rows = rows.filter((r) => f.val.includes(r[f.field]));
            } else if (f.op === 'eq') {
              rows = rows.filter((r) => r[f.field] === f.val);
            }
          }
          return { data: isMaybeSingle ? rows[0] || null : rows, error: null };
        }

        if (table === 'RepairLog') {
          if (config.logError) {
            return { data: null, error: config.logError };
          }
          let rows = [...(config.logs || [])];
          for (const f of filters) {
            if (f.op === 'in') {
              rows = rows.filter((r) => f.val.includes(r[f.field]));
            }
          }
          return { data: rows, error: null };
        }

        return { data: [], error: null };
      };

      const builder: any = {
        select() {
          return builder;
        },
        ilike(field: string, val: any) {
          filters.push({ op: 'ilike', field, val });
          return builder;
        },
        eq(field: string, val: any) {
          filters.push({ op: 'eq', field, val });
          return builder;
        },
        in(field: string, val: any) {
          filters.push({ op: 'in', field, val });
          return builder;
        },
        order() {
          return builder;
        },
        limit() {
          return builder;
        },
        maybeSingle() {
          isMaybeSingle = true;
          return execute();
        },
        then(onFulfilled: any, onRejected: any) {
          return execute().then(onFulfilled, onRejected);
        },
      };

      return builder;
    },
  } as any;
}

const SAMPLE_REPAIR = {
  id: 'uuid-internal-repair-999',
  repairNumber: 'MTS-2026-4201',
  customerId: 'uuid-internal-cust-123',
  customerName: 'Aarav Sharma',
  customerPhone: '9841234567',
  customerEmail: 'aarav@example.com',
  customerAddress: 'Lalitpur, Nepal',
  deviceBrand: 'Apple iPhone',
  deviceModel: 'iPhone 15 Pro Max',
  problemDescription: 'Laser back glass & display line service',
  conditionNotes: 'Minor bezel scuff',
  accessoriesReceived: 'SIM tray',
  status: 'TESTING',
  estimatedCost: 18500,
  advancePaid: 5000,
  totalPaid: 5000,
  remarks: 'INTERNAL STAFF NOTE: Assign to senior micro-engineer Ramesh',
  technicianId: 'tech-secret-1',
  createdById: 'recp-secret-2',
  createdAt: '2026-12-06T04:15:00.000Z',
  updatedAt: '2026-12-07T06:45:00.000Z',
};

const SAMPLE_LOGS = [
  {
    id: 'log-1',
    repairId: 'uuid-internal-repair-999',
    status: 'RECEIVED',
    message: 'Intake registered by Suman Shrestha.',
    createdAt: '2026-12-06T04:15:00.000Z',
  },
  {
    id: 'log-2',
    repairId: 'uuid-internal-repair-999',
    status: 'DIAGNOSING',
    message: 'Diagnosing started. Note: Flex cable inspection complete by Ramesh.',
    createdAt: '2026-12-06T06:00:00.000Z',
  },
  {
    id: 'log-3',
    repairId: 'uuid-internal-repair-999',
    status: 'IN_PROCESS',
    message: 'Micro-soldering restoration. Note: Display flex bonded cleanly.',
    createdAt: '2026-12-07T03:00:00.000Z',
  },
  {
    id: 'log-4',
    repairId: 'uuid-internal-repair-999',
    status: 'TESTING',
    message: '36-point QA calibration started.',
    createdAt: '2026-12-07T06:45:00.000Z',
  },
];

test('0. Vercel standalone /api/track.ts has zero relative ESM imports that caused FUNCTION_INVOCATION_FAILED', () => {
  const trackTs = fs.readFileSync(path.resolve(process.cwd(), 'api/track.ts'), 'utf8');
  assert.doesNotMatch(
    trackTs,
    /from\s+['"]\.\.?\//,
    'api/track.ts must have zero relative imports to prevent ERR_MODULE_NOT_FOUND under Vercel ESM'
  );
  assert.ok(trackTs.includes('normalizeDeviceBrand'), 'api/track.ts retains normalizeDeviceBrand standardization');
});

test('1. Valid repair number and matching phone number returns sanitized repair record', async () => {
  clearTrackingRateLimitsForTests();
  const supabase = createMockSupabase({ repairs: [SAMPLE_REPAIR], logs: SAMPLE_LOGS });

  const res = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: '#MTS-2026-4201', phone: '9841234567' },
    clientIp: '10.0.0.1',
    supabase,
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
  assert.equal(res.body.repair.repairNumber, 'MTS-2026-4201');
  assert.equal(res.body.repair.deviceBrand, 'iPhone'); // Normalized from Apple iPhone
  assert.equal(res.body.repair.status, 'TESTING');
  assert.equal(res.body.repair.timezone, 'Asia/Kathmandu');
});

test('2 & 20. Valid repair number with WRONG phone number (and BOLA/IDOR attempt) is rejected cleanly', async () => {
  clearTrackingRateLimitsForTests();
  const supabase = createMockSupabase({ repairs: [SAMPLE_REPAIR], logs: SAMPLE_LOGS });

  const res = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '9800000000' },
    clientIp: '10.0.0.2',
    supabase,
  });

  assert.equal(res.statusCode, 404);
  assert.equal(res.body.success, false);
  assert.equal(res.body.repair, null);
  assert.equal(res.body.message, TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND);
});

test('3. Valid phone number with wrong repair number returns safe mismatch message', async () => {
  clearTrackingRateLimitsForTests();
  const supabase = createMockSupabase({ repairs: [SAMPLE_REPAIR], logs: SAMPLE_LOGS });

  const res = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-9999', phone: '9841234567' },
    clientIp: '10.0.0.3',
    supabase,
  });

  assert.equal(res.statusCode, 404);
  assert.equal(res.body.success, false);
  assert.equal(res.body.message, TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND);
});

test('4 & 5. Empty repair number or empty phone number is rejected on both client validator and server (prevents IDOR)', async () => {
  clearTrackingRateLimitsForTests();
  const supabase = createMockSupabase({ repairs: [SAMPLE_REPAIR], logs: SAMPLE_LOGS });

  // Empty repair number
  const c1 = validateTrackingFormInputs('', '9841234567');
  assert.equal(c1.valid, false);
  assert.equal(c1.errorMessage, CUSTOMER_TRACKING_MESSAGES.MISSING_REQUIRED_FIELDS);

  const s1 = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: '', phone: '9841234567' },
    clientIp: '10.0.0.4',
    supabase,
  });
  assert.equal(s1.statusCode, 400);
  assert.equal(s1.body.code, 'MISSING_REQUIRED_FIELDS');

  // Empty phone number (attempted repair-number-only IDOR lookup)
  const c2 = validateTrackingFormInputs('MTS-2026-4201', '');
  assert.equal(c2.valid, false);
  assert.equal(c2.errorMessage, CUSTOMER_TRACKING_MESSAGES.MISSING_REQUIRED_FIELDS);

  const s2 = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '' },
    clientIp: '10.0.0.4',
    supabase,
  });
  assert.equal(s2.statusCode, 400);
  assert.equal(s2.body.code, 'MISSING_REQUIRED_FIELDS');
});

test('6. Invalid phone format & PostgREST injection payloads are blocked cleanly with 400 INVALID_INPUT', async () => {
  clearTrackingRateLimitsForTests();
  const supabase = createMockSupabase({ repairs: [SAMPLE_REPAIR] });

  assert.equal(validateTrackingFormInputs('MTS-2026-4201', '9841abc').valid, false);
  assert.equal(validateTrackingFormInputs('MTS-2026-4201', '12345').valid, false);

  const sAlphaPhone = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '9841abc567' },
    clientIp: '10.0.0.6',
    supabase,
  });
  assert.equal(sAlphaPhone.statusCode, 400);
  assert.equal(sAlphaPhone.body.code, 'INVALID_INPUT');

  const sInjection = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS,id.neq.0)', phone: '9841234567' },
    clientIp: '10.0.0.6',
    supabase,
  });
  assert.equal(sInjection.statusCode, 400);
  assert.equal(sInjection.body.code, 'INVALID_INPUT');
});

test('7 & 8. Phone normalization matches +977 prefix, 977, trunk 0, and without +977', async () => {
  clearTrackingRateLimitsForTests();
  assert.equal(canonicalizeNepalPhone('+977 9841-234567'), '9841234567');
  assert.equal(canonicalizeNepalPhone('09841234567'), '9841234567');
  assert.equal(isPhoneMatching('+977-9841234567', '9841234567'), true);
  assert.equal(isPhoneMatching('9841234567', '+9779841234567'), true);

  const supabase = createMockSupabase({
    repairs: [{ ...SAMPLE_REPAIR, customerPhone: '+977-9841-234567' }],
    logs: SAMPLE_LOGS,
  });

  // With +977
  const withPrefix = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '+977 9841234567' },
    clientIp: '10.0.0.7',
    supabase,
  });
  assert.equal(withPrefix.statusCode, 200);

  // Without +977
  const withoutPrefix = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '9841234567' },
    clientIp: '10.0.0.8',
    supabase,
  });
  assert.equal(withoutPrefix.statusCode, 200);
});

test('9. Repair record with incomplete optional fields is handled safely without errors', async () => {
  clearTrackingRateLimitsForTests();
  const minimalRepair = {
    id: 'uuid-minimal',
    repairNumber: 'MTS-2026-5001',
    customerPhone: '9800112233',
    deviceModel: 'Galaxy S23',
    status: 'RECEIVED',
  };
  const supabase = createMockSupabase({ repairs: [minimalRepair], logs: [] });

  const res = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-5001', phone: '9800112233' },
    clientIp: '10.0.0.9',
    supabase,
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.repair.customerName, 'Valued Customer');
  assert.equal(res.body.repair.deviceModel, 'Galaxy S23');
  assert.ok(Array.isArray(res.body.repair.logs));
  assert.equal(res.body.repair.logs.length, 1);
  assert.equal(res.body.repair.logs[0].status, 'RECEIVED');
});

test('10. Multiple status-history entries sort chronologically with Asia/Kathmandu timestamps', async () => {
  clearTrackingRateLimitsForTests();
  const supabase = createMockSupabase({ repairs: [SAMPLE_REPAIR], logs: [...SAMPLE_LOGS].reverse() });

  const res = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '9841234567' },
    clientIp: '10.0.0.10',
    supabase,
  });

  assert.equal(res.statusCode, 200);
  const logs = res.body.repair.logs;
  assert.deepEqual(
    logs.map((l: any) => l.status),
    ['RECEIVED', 'DIAGNOSING', 'RESTORATION', 'QA_TESTING']
  );
  assert.ok(logs[0].nepalTime.endsWith('NPT'));
  assert.equal(logs[0].nepalTime, formatNepalTimestamp('2026-12-06T04:15:00.000Z'));

  // Frontend chronological sorter matches oldest -> newest too
  const clientSorted = sortChronologicalLogs([...logs].reverse());
  assert.deepEqual(
    clientSorted.map((l: any) => l.status),
    ['RECEIVED', 'DIAGNOSING', 'RESTORATION', 'QA_TESTING']
  );
});

test('11. Completed/Repaired repair displays correct status and stage trace', async () => {
  clearTrackingRateLimitsForTests();
  const repaired = { ...SAMPLE_REPAIR, status: 'READY_FOR_PICKUP' };
  const supabase = createMockSupabase({ repairs: [repaired], logs: SAMPLE_LOGS });

  const res = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '9841234567' },
    clientIp: '10.0.0.11',
    supabase,
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.repair.status, 'READY_FOR_PICKUP');
  assert.deepEqual(
    res.body.repair.logs.map((l: any) => l.status),
    ['RECEIVED', 'DIAGNOSING', 'RESTORATION', 'QA_TESTING', 'REPAIRED']
  );
});

test('12. Delivered repair is trackable same Nepal day and expires next Nepal calendar day', async () => {
  clearTrackingRateLimitsForTests();
  const delivered = {
    ...SAMPLE_REPAIR,
    status: 'DELIVERED',
    updatedAt: '2026-12-07T08:00:00.000Z', // 2026-12-07 13:45 NPT
  };
  const supabase = createMockSupabase({ repairs: [delivered], logs: SAMPLE_LOGS });

  const sameDay = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '9841234567' },
    clientIp: '10.0.0.12',
    supabase,
    now: new Date('2026-12-07T17:00:00.000Z'), // 2026-12-07 22:45 NPT (same Nepal day)
  });
  assert.equal(sameDay.statusCode, 200);
  assert.equal(sameDay.body.repair.status, 'DELIVERED');

  const nextDay = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '9841234567' },
    clientIp: '10.0.0.12',
    supabase,
    now: new Date('2026-12-07T19:00:00.000Z'), // 2026-12-08 00:45 NPT (next Nepal day)
  });
  assert.equal(nextDay.statusCode, 404);
});

test('13. Cancelled and Cannot-Repair repairs are handled cleanly', async () => {
  clearTrackingRateLimitsForTests();
  const cancelled = { ...SAMPLE_REPAIR, status: 'CANCELLED' };
  const supabase = createMockSupabase({ repairs: [cancelled], logs: SAMPLE_LOGS });

  const res = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '9841234567' },
    clientIp: '10.0.0.13',
    supabase,
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.repair.logs[res.body.repair.logs.length - 1].status, 'CANCELLED');
  assert.equal(res.body.repair.logs[res.body.repair.logs.length - 1].statusText, 'Closed');
});

test('14. Missing/deleted repair returns 404 with customer-safe message', async () => {
  clearTrackingRateLimitsForTests();
  const supabase = createMockSupabase({ repairs: [] });

  const res = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-0000', phone: '9841234567' },
    clientIp: '10.0.0.14',
    supabase,
  });

  assert.equal(res.statusCode, 404);
  assert.equal(res.body.message, TRACKING_ERROR_MESSAGES.REPAIR_NOT_FOUND);
});

test('15. Database/network unavailability returns 503 SERVICE_UNAVAILABLE without leaking internal details', async () => {
  clearTrackingRateLimitsForTests();
  const supabase = createMockSupabase({
    repairError: { message: 'relation "Repair" timeout on pg_pool bom1', code: '57014' },
  });

  const res = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '9841234567' },
    clientIp: '10.0.0.15',
    supabase,
  });

  assert.equal(res.statusCode, 503);
  assert.equal(res.body.code, 'SERVICE_UNAVAILABLE');
  assert.equal(res.body.message, TRACKING_ERROR_MESSAGES.SERVICE_UNAVAILABLE);
  assert.ok(!JSON.stringify(res.body).includes('pg_pool'));
});

test('16. Unexpected backend exception returns sanitized 500 error and frontend strips any Vercel/stack leaks', async () => {
  clearTrackingRateLimitsForTests();
  const supabase = createMockSupabase({ throwOnRepair: true });

  const res = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '9841234567' },
    clientIp: '10.0.0.16',
    supabase,
  });

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.code, 'INTERNAL_ERROR');
  assert.equal(res.body.message, TRACKING_ERROR_MESSAGES.INTERNAL_ERROR);
  assert.ok(!JSON.stringify(res.body).includes('ECONNREFUSED'));

  // Also test frontend error mapper against Vercel FUNCTION_INVOCATION_FAILED leak
  const leaked = toCustomerFriendlyTrackingError({
    status: 500,
    message: 'A server error has occurred: FUNCTION_INVOCATION_FAILED bom1::kcxr9-1796641565466-610920ad30f4',
  });
  assert.equal(isTechnicalErrorLeak(leaked.message), false);
  assert.equal(leaked.message, CUSTOMER_TRACKING_MESSAGES.UNEXPECTED_ERROR);
  assert.equal(leaked.retryable, true);
});

test('17. Request timeout / AbortError maps to customer-safe connection message with Retry support', () => {
  const mapped = toCustomerFriendlyTrackingError({
    name: 'AbortError',
    errorCode: 'TIMEOUT',
    message: 'The user aborted a request.',
  });
  assert.equal(mapped.message, CUSTOMER_TRACKING_MESSAGES.CONNECTION_PROBLEM);
  assert.equal(mapped.retryable, true);
});

test('18. Repeated rapid submissions enforce server-side rate limiting (429) and frontend duplicate guard', async () => {
  clearTrackingRateLimitsForTests();
  const supabase = createMockSupabase({ repairs: [SAMPLE_REPAIR], logs: SAMPLE_LOGS });

  let lastRes: any = null;
  for (let i = 0; i < 27; i++) {
    lastRes = await executePublicRepairTracking({
      method: 'GET',
      query: { repairNumber: 'MTS-2026-4201', phone: '9841234567' },
      clientIp: '10.0.0.18',
      supabase,
    });
  }
  assert.equal(lastRes.statusCode, 429);
  assert.equal(lastRes.body.code, 'RATE_LIMITED');

  const trackingSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/Tracking.tsx'), 'utf8');
  assert.ok(trackingSrc.includes('inFlightRef'), 'Tracking.tsx guards against duplicate concurrent submits');
  assert.ok(trackingSrc.includes('AbortController'), 'Tracking.tsx enforces request timeout and cancellation');
  assert.ok(trackingSrc.includes('forceFresh: true'), 'Tracking.tsx bypasses stale error cache on retries');
});

test('19. Privacy sanitization strips internal IDs, staff info, financials, remarks, and unrelated PII', async () => {
  clearTrackingRateLimitsForTests();
  const supabase = createMockSupabase({ repairs: [SAMPLE_REPAIR], logs: SAMPLE_LOGS });

  const res = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '9841234567' },
    clientIp: '10.0.0.19',
    supabase,
  });

  assert.equal(res.statusCode, 200);
  const serialized = JSON.stringify(res.body);

  assert.equal(res.body.repair.id, undefined);
  assert.equal(res.body.repair.customerId, undefined);
  assert.equal(res.body.repair.customerEmail, undefined);
  assert.equal(res.body.repair.customerAddress, undefined);
  assert.equal(res.body.repair.estimatedCost, undefined);
  assert.equal(res.body.repair.advancePaid, undefined);
  assert.equal(res.body.repair.totalPaid, undefined);
  assert.equal(res.body.repair.remarks, undefined);
  assert.equal(res.body.repair.technicianId, undefined);
  assert.equal(res.body.repair.createdById, undefined);

  assert.ok(!serialized.includes('uuid-internal-repair-999'), 'Internal repair UUID must never leak');
  assert.ok(!serialized.includes('uuid-internal-cust-123'), 'Internal customer UUID must never leak');
  assert.ok(!serialized.includes('aarav@example.com'), 'Customer email must never leak');
  assert.ok(!serialized.includes('Lalitpur, Nepal'), 'Customer address must never leak');
  assert.ok(!serialized.includes('Suman Shrestha'), 'Internal staff name must never leak');
  assert.ok(!serialized.includes('Ramesh'), 'Internal technician name must never leak');
  assert.ok(!serialized.includes('9841234567'), 'Full customer phone number must be masked');
});

test('21. Linked Customer fallback verification works when repair.customerPhone differs from Customer.alternativePhone', async () => {
  clearTrackingRateLimitsForTests();
  const supabase = createMockSupabase({
    repairs: [{ ...SAMPLE_REPAIR, customerPhone: '9800000001' }],
    customers: [{ id: 'uuid-internal-cust-123', phone: '9800000001', alternativePhone: '+9779851122334' }],
    logs: SAMPLE_LOGS,
  });

  const res = await executePublicRepairTracking({
    method: 'GET',
    query: { repairNumber: 'MTS-2026-4201', phone: '9851122334' },
    clientIp: '10.0.0.21',
    supabase,
  });

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.repair.repairNumber, 'MTS-2026-4201');
});
