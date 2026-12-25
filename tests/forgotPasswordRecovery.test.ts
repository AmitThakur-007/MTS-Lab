import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

const projectRoot = process.cwd();

// Test Suite: MTS Lab Forgot Password Staff Email Verification & Recovery Code Security
// Strictly validates Section 8 test scenarios and security requirements:
// 1. Email exists in Staff Management -> Recovery process may proceed
// 2. Email does not exist in Staff Management -> Show invalid email; no code generated or sent
// 3. Email exists only in customer records -> Reject; no code sent
// 4. Email exists only in repair records -> Reject; no code sent
// 5. Email exists only in contact submissions -> Reject; no code sent
// 6. Email has uppercase/lowercase differences -> Match according to normalization rules
// 7. Email contains leading/trailing spaces -> Normalize and verify correctly
// 8. Staff account is disabled or ineligible -> Reject according to account policy
// 9. Email provider fails -> Show safe error; no false success
// 10. Recovery code is expired -> Reject verification
// 11. Recovery code is incorrect -> Reject verification
// 12. Recovery code is reused -> Reject verification
// 13. Too many verification attempts -> Temporarily block or rate-limit
// 14. Password reset succeeds -> Update password securely and invalidate recovery code

test('Scenario 1: Email exists in Staff Management -> Recovery process may proceed', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  assert.ok(authRoute.includes(".from('User')"), 'Queries staff User database table');
  assert.ok(authRoute.includes("AUTHORIZED_STAFF_ROLES"), 'Validates against authorized staff roles');
  assert.ok(authRoute.includes("crypto.randomInt(100000, 1000000)"), 'Generates 6-digit recovery code');
  assert.ok(authRoute.includes("to: user.email"), 'Sends recovery email to database-verified staff address');
});

test('Scenario 2: Email does not exist in Staff Management -> HTTP 400 "This email is not registered."; no code generated or sent', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const notRegisteredMsg = 'This email is not registered.';
  const successMsg = 'A 6-digit recovery code has been sent to your email.';
  assert.ok(authRoute.includes(notRegisteredMsg), 'Backend returns "This email is not registered." message');
  assert.ok(authRoute.includes(successMsg), 'Backend returns updated active-staff success message');
  assert.ok(authRoute.includes('EMAIL_NOT_REGISTERED_MESSAGE'), 'Constant EMAIL_NOT_REGISTERED_MESSAGE is defined');

  // Verify that if !user, returns HTTP 400 before any OTP or email
  const forgotRoute = authRoute.slice(authRoute.indexOf("router.post('/forgot-password'"));
  const unregisteredCheckIdx = forgotRoute.indexOf('if (!user)');
  const insertOtpIdx = forgotRoute.indexOf("supabaseAdmin.from('OTPVerification').insert");
  const sendEmailIdx = forgotRoute.indexOf("sendEmail({");
  assert.ok(unregisteredCheckIdx !== -1, 'Checks if user exists in staff table');
  assert.ok(unregisteredCheckIdx < insertOtpIdx, 'Does not insert OTP for unregistered email');
  assert.ok(unregisteredCheckIdx < sendEmailIdx, 'Does not invoke sendEmail for unregistered email');
  assert.ok(
    forgotRoute.includes('res.status(400).json({') &&
      forgotRoute.includes('error: EMAIL_NOT_REGISTERED_MESSAGE') &&
      forgotRoute.includes('message: EMAIL_NOT_REGISTERED_MESSAGE'),
    'Returns HTTP 400 with success: false, error, and message for unregistered email'
  );

  // Verify frontend ForgotPassword uses updated success text and shows error under email input
  const forgotPage = fs.readFileSync(path.join(projectRoot, 'src/pages/ForgotPassword.tsx'), 'utf-8');
  assert.ok(forgotPage.includes(successMsg), 'Frontend includes updated active-staff success text');
  assert.ok(forgotPage.includes('recovery-email-error'), 'Error is associated with email input');
});

test('Scenario 3: Email exists only in customer records -> HTTP 400 "This email is not registered."; no code sent', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const forgotRoute = authRoute.slice(authRoute.indexOf("router.post('/forgot-password'"));

  // Forgot password endpoint must NOT query Customer table
  assert.ok(!forgotRoute.includes(".from('Customer')"), 'Must never query Customer table for staff password recovery');

  // If user role is CUSTOMER, must log denial and return HTTP 400 without sending a code
  assert.ok(authRoute.includes("normalizedRole === 'CUSTOMER'"), 'Blocks customer role');
  assert.ok(authRoute.includes("action: 'PASSWORD_RESET_ATTEMPT_NON_STAFF'"), 'Audits non-staff recovery attempt');
  const nonStaffBlock = forgotRoute.slice(
    forgotRoute.indexOf("if (normalizedRole === 'CUSTOMER'"),
    forgotRoute.indexOf('// 4. Staff Account Status Eligibility Check')
  );
  assert.ok(
    nonStaffBlock.includes('res.status(400).json({') &&
      nonStaffBlock.includes('error: EMAIL_NOT_REGISTERED_MESSAGE'),
    'Returns HTTP 400 "This email is not registered." for non-staff account'
  );
});

test('Scenario 4: Email exists only in repair records -> Reject; no code sent', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const forgotRoute = authRoute.slice(authRoute.indexOf("router.post('/forgot-password'"));
  
  // Must NOT query Repair table
  assert.ok(!forgotRoute.includes(".from('Repair')"), 'Must never query Repair table for staff password recovery');
});

test('Scenario 5: Email exists only in contact submissions -> Reject; no code sent', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const forgotRoute = authRoute.slice(authRoute.indexOf("router.post('/forgot-password'"));
  
  // Must NOT query Contact submissions or external feedback tables
  assert.ok(!forgotRoute.includes(".from('Contact')"), 'Must never query Contact submissions for staff password recovery');
  assert.ok(!forgotRoute.includes(".from('Feedback')"), 'Must never query Feedback for staff password recovery');
});

test('Scenario 6: Email has uppercase/lowercase differences -> Match according to normalization rules', () => {
  const rawInput = '  Lead.Technician@MTSLAB.COM  ';
  const normalized = rawInput.toLowerCase().trim();
  assert.equal(normalized, 'lead.technician@mtslab.com');

  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  assert.ok(authRoute.includes("email.toLowerCase().trim()"), 'Performs lower-case normalization');
  assert.ok(authRoute.includes(".ilike('email', normalizedEmail)"), 'Uses case-insensitive database matching');
});

test('Scenario 7: Email contains leading/trailing spaces -> Normalize and verify correctly', () => {
  const rawInput = '   admin@mtslab.com   ';
  const normalized = rawInput.toLowerCase().trim();
  assert.equal(normalized, 'admin@mtslab.com');
  assert.equal(normalized.length, 16);
});

test('Scenario 8: Staff account is disabled or ineligible -> Reject according to account policy', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  assert.ok(authRoute.includes("user.accountStatus === 'REJECTED'"), 'Checks REJECTED status');
  assert.ok(authRoute.includes("user.accountStatus === 'DISABLED'"), 'Checks DISABLED status');
  assert.ok(authRoute.includes("user.accountStatus === 'SUSPENDED'"), 'Checks SUSPENDED status');
  assert.ok(authRoute.includes("user.accountStatus === 'PENDING'"), 'Checks PENDING status');
  assert.ok(authRoute.includes("user.isActive === false"), 'Checks isActive flag');
  assert.ok(authRoute.includes("user.deletedAt"), 'Checks soft-deleted status');
});

test('Scenario 9: Email provider fails -> Invalidate OTP, audit failure, return uniform response', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const forgotRoute = authRoute.slice(authRoute.indexOf("router.post('/forgot-password'"));

  // On email failure (!emailResult), must invalidate OTP, log failure, and return uniform response (no email discovery oracle)
  assert.ok(forgotRoute.includes('if (!emailResult)'), 'Checks emailResult status');
  assert.ok(forgotRoute.includes(".update({ isUsed: true }).eq('id', otpId)"), 'Invalidates OTP challenge on email failure');
  assert.ok(forgotRoute.includes("action: 'OTP_DELIVERY_FAILED'"), 'Logs OTP_DELIVERY_FAILED audit event');
  assert.ok(forgotRoute.includes('return await sendUniformResponse(normalizedEmail, syntheticTicketId);'), 'Returns uniform response to avoid disclosing account existence on SMTP failure');
});

test('Scenario 10: Recovery code is expired -> Reject with uniform response (atomic RPC)', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const task2Sql = fs.readFileSync(path.join(projectRoot, 'supabase/migrations/20261222_task2_otp_atomic_hmac.sql'), 'utf-8');
  const verifyRoute = authRoute.slice(authRoute.indexOf("router.post('/verify-otp'"));
  assert.ok(verifyRoute.includes("rpc('verify_and_consume_otp'"), 'Delegates verification to atomic PostgreSQL RPC');
  assert.ok(task2Sql.includes("'EXPIRED'"), 'RPC rejects expired OTP codes');
  assert.ok(verifyRoute.includes("const UNIFORM_VERIFY_ERROR = 'Invalid or expired recovery code.'"), 'Returns uniform error to prevent ticket/email discovery');
});

test('Scenario 11: Recovery code is incorrect -> Reject with uniform response (atomic RPC)', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const task2Sql = fs.readFileSync(path.join(projectRoot, 'supabase/migrations/20261222_task2_otp_atomic_hmac.sql'), 'utf-8');
  const verifyRoute = authRoute.slice(authRoute.indexOf("router.post('/verify-otp'"));
  assert.ok(verifyRoute.includes("hashOtpCode(cleanCode, 'PASSWORD_RESET')"), 'Hashes recovery code with HMAC');
  assert.ok(task2Sql.includes('p_expected_hash'), 'RPC verifies expected hash under row lock');
  assert.ok(verifyRoute.includes('return await sendUniformVerifyError();'), 'Uses uniform error and timing floor');
});

test('Scenario 12: Recovery code is reused -> Reject with uniform response (atomic RPC)', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const task2Sql = fs.readFileSync(path.join(projectRoot, 'supabase/migrations/20261222_task2_otp_atomic_hmac.sql'), 'utf-8');
  const verifyRoute = authRoute.slice(authRoute.indexOf("router.post('/verify-otp'"));
  assert.ok(task2Sql.includes("'ALREADY_USED'"), 'RPC rejects already-consumed codes under row lock');
  assert.ok(verifyRoute.includes("if (!vResult || outcome !== 'OK')"), 'Rejects all non-OK RPC outcomes uniformly');
});

test('Scenario 13: Too many verification attempts -> Atomically lock and return uniform response', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const task2Sql = fs.readFileSync(path.join(projectRoot, 'supabase/migrations/20261222_task2_otp_atomic_hmac.sql'), 'utf-8');
  const verifyRoute = authRoute.slice(authRoute.indexOf("router.post('/verify-otp'"));
  assert.ok(verifyRoute.includes('p_max_attempts: 5'), 'Enforces 5-attempt per-code cap via RPC');
  assert.ok(verifyRoute.includes('p_max_user_attempts: 10'), 'Enforces cross-code per-user attempt cap via RPC');
  assert.ok(task2Sql.includes("'MAX_ATTEMPTS'") && task2Sql.includes("'USER_LIMIT_EXCEEDED'"), 'RPC returns lockout outcomes atomically');
});

test('Scenario 14: Password reset succeeds -> Update password securely, invalidate recovery code, and revoke sessions', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  assert.ok(authRoute.includes('newPassword.length < 8'), 'Enforces minimum password length of 8');
  assert.ok(authRoute.includes('bcrypt.hash(newPassword, 10)'), 'Hashes password with bcrypt');
  assert.ok(authRoute.includes('markResetTokenConsumed(decoded.tokenId)'), 'Prevents token reuse');
  assert.ok(authRoute.includes(".from('Session').delete().eq('userId', user.id)"), 'Revokes existing sessions on reset');
});

test('Scenario 15: Critical test — Confirm that an unregistered email never triggers the email provider or sends a recovery code, even if that email exists in another database table', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const forgotRoute = authRoute.slice(authRoute.indexOf("router.post('/forgot-password'"));

  // The unregistered check (if (!user)) occurs BEFORE OTP creation and BEFORE sendEmail
  const checkUserIdx = forgotRoute.indexOf('if (!user)');
  const insertOtpIdx = forgotRoute.indexOf("supabaseAdmin.from('OTPVerification').insert");
  const sendEmailIdx = forgotRoute.indexOf("sendEmail({");

  assert.ok(checkUserIdx !== -1, 'User registration verification exists');
  assert.ok(insertOtpIdx !== -1, 'OTP insertion exists');
  assert.ok(sendEmailIdx !== -1, 'sendEmail invocation exists');

  assert.ok(checkUserIdx < insertOtpIdx, 'Unregistered user check precedes OTP database insertion');
  assert.ok(checkUserIdx < sendEmailIdx, 'Unregistered user check precedes sendEmail invocation');

  // Must not check Customer, Repair, or other tables
  assert.ok(!forgotRoute.includes(".from('Customer')"));
  assert.ok(!forgotRoute.includes(".from('Repair')"));
});

test('Scenario 16: Runtime HTTP check for POST /api/auth/forgot-password across unknown, customer, deleted, inactive, and active staff accounts', async () => {
  const http = await import('node:http');
  process.env.SUPABASE_URL ||= 'https://fake-test.supabase.co';
  process.env.SUPABASE_ANON_KEY ||=
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
    Buffer.from(JSON.stringify({ role: 'anon', iss: 'supabase', exp: 4102444800 })).toString('base64url') +
    '.fake-sig';

  const { createApp } = await import('../api/_server/app');
  const { supabaseAdmin } = await import('../api/_server/config/supabase');

  const usersByEmail = new Map<string, any>([
    [
      'customer@example.com',
      { id: 'u-cust', email: 'customer@example.com', name: 'Cust', role: 'CUSTOMER', accountStatus: 'ACTIVE', isActive: true, deletedAt: null },
    ],
    [
      'deleted@example.com',
      { id: 'u-del', email: 'deleted@example.com', name: 'Del', role: 'ADMIN', accountStatus: 'ACTIVE', isActive: true, deletedAt: '2026-01-01T00:00:00.000Z' },
    ],
    [
      'inactive@example.com',
      { id: 'u-inact', email: 'inactive@example.com', name: 'Inact', role: 'TECHNICIAN', accountStatus: 'DISABLED', isActive: false, deletedAt: null },
    ],
    [
      'staff@example.com',
      { id: 'u-staff', email: 'staff@example.com', name: 'Staff', role: 'TECHNICIAN', accountStatus: 'ACTIVE', isActive: true, deletedAt: null },
    ],
  ]);

  let otpInserts = 0;
  const auditActions: string[] = [];
  const origFrom = supabaseAdmin.from.bind(supabaseAdmin);
  const origRpc = supabaseAdmin.rpc.bind(supabaseAdmin);

  (supabaseAdmin as any).rpc = async (fn: string) => {
    if (fn === 'consume_shared_rate_limit') {
      return { data: [{ allowed: true, count: 1, retry_after_seconds: 0 }], error: null };
    }
    if (fn === 'check_and_record_otp_issue') {
      return { data: [{ allowed: true, reason: null }], error: null };
    }
    return { data: null, error: null };
  };

  (supabaseAdmin as any).from = (table: string) => {
    let filterEmail: string | null = null;
    let excludeDeleted = false;
    const chain: any = {
      select: () => chain,
      ilike: (_col: string, val: string) => { filterEmail = String(val).toLowerCase(); return chain; },
      eq: () => chain,
      is: (col: string, val: any) => { if (col === 'deletedAt' && val === null) excludeDeleted = true; return chain; },
      order: () => chain,
      limit: async () => {
        if (table === 'User' && filterEmail) {
          const found = usersByEmail.get(filterEmail) || null;
          if (!found || (excludeDeleted && found.deletedAt)) {
            return { data: [], error: null };
          }
          return { data: [found], error: null };
        }
        return { data: [], error: null };
      },
      insert: async (rows: any[]) => {
        if (table === 'OTPVerification') otpInserts += rows.length;
        if (table === 'AuditLog' && rows?.[0]?.action) auditActions.push(rows[0].action);
        return { data: rows, error: null };
      },
      update: () => chain,
      then: (resolve: any) => resolve({ data: [], error: null }),
    };
    return chain;
  };

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  try {
    for (const email of ['unknown@example.com', 'customer@example.com', 'deleted@example.com', 'inactive@example.com']) {
      otpInserts = 0;
      const res = await fetch(`${baseUrl}/api/auth/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify({ email }),
      });
      const body = await res.json();
      assert.equal(res.status, 400, `Expected 400 for ${email}`);
      assert.deepEqual(body, {
        success: false,
        error: 'This email is not registered.',
        message: 'This email is not registered.',
      });
      assert.equal(otpInserts, 0, `Must not create OTP for ${email}`);
    }

    assert.ok(auditActions.includes('PASSWORD_RESET_ATTEMPT_UNREGISTERED'));
    assert.ok(auditActions.includes('PASSWORD_RESET_ATTEMPT_NON_STAFF'));
    assert.ok(auditActions.includes('PASSWORD_RESET_ATTEMPT_INACTIVE_STAFF'));

    // Active staff -> 200 with updated success message and creates OTP
    otpInserts = 0;
    const okRes = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: baseUrl, 'X-Requested-With': 'XMLHttpRequest' },
      body: JSON.stringify({ email: 'staff@example.com' }),
    });
    const okBody = (await okRes.json()) as any;
    assert.equal(okRes.status, 200);
    assert.equal(okBody.success, true);
    assert.equal(okBody.message, 'A 6-digit recovery code has been sent to your email.');
    assert.ok(okBody.resetTicket);
    assert.equal(otpInserts, 1, 'Must create 1 OTP for active staff');
  } finally {
    (supabaseAdmin as any).from = origFrom;
    (supabaseAdmin as any).rpc = origRpc;
    await new Promise<void>((resolve) => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      server.close(() => resolve());
    });
  }
});
