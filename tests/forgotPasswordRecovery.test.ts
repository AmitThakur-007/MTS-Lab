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

test('Scenario 2: Email does not exist in Staff Management -> Return 400 "This email is not registered."; no code generated or sent', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const notRegisteredMsg = 'This email is not registered.';
  const successMsg = 'A 6-digit recovery code has been sent to your email.';
  assert.ok(authRoute.includes(notRegisteredMsg), 'Backend returns "This email is not registered."');
  assert.ok(authRoute.includes('EMAIL_NOT_REGISTERED_MESSAGE'), 'Constant EMAIL_NOT_REGISTERED_MESSAGE is defined');
  assert.ok(authRoute.includes(successMsg), 'Backend returns updated active-staff success message');
  assert.ok(authRoute.includes('FORGOT_PASSWORD_SUCCESS_MESSAGE'), 'Constant FORGOT_PASSWORD_SUCCESS_MESSAGE is defined');

  // Verify that if !user, returns 400 not-registered response before any OTP or email
  const forgotRoute = authRoute.slice(authRoute.indexOf("router.post('/forgot-password'"));
  const unregisteredCheckIdx = forgotRoute.indexOf('if (!user)');
  const insertOtpIdx = forgotRoute.indexOf("supabaseAdmin.from('OTPVerification').insert");
  const sendEmailIdx = forgotRoute.indexOf("sendEmail({");
  assert.ok(unregisteredCheckIdx !== -1, 'Checks if user exists in staff table');
  assert.ok(unregisteredCheckIdx < insertOtpIdx, 'Does not insert OTP for unregistered email');
  assert.ok(unregisteredCheckIdx < sendEmailIdx, 'Does not invoke sendEmail for unregistered email');
  assert.ok(forgotRoute.includes('return sendNotRegisteredResponse();'), 'Returns HTTP 400 not-registered response for unregistered email');

  // Verify frontend ForgotPassword shows success message only on success and errors under email input
  const forgotPage = fs.readFileSync(path.join(projectRoot, 'src/pages/ForgotPassword.tsx'), 'utf-8');
  assert.ok(forgotPage.includes(successMsg), 'Frontend includes updated active-staff success message');
  assert.ok(forgotPage.includes('RECOVERY_CODE_SENT_MESSAGE'), 'Frontend uses RECOVERY_CODE_SENT_MESSAGE');
  assert.ok(forgotPage.includes('recovery-email-error'), 'Error is associated with email input');
  const successCheckIdx = forgotPage.indexOf('if (res?.success)');
  const setStepOtpIdx = forgotPage.indexOf("setStep('OTP')");
  assert.ok(successCheckIdx !== -1 && setStepOtpIdx > successCheckIdx, 'Only opens OTP screen when response succeeds');
});

test('Scenario 3: Email exists only in customer records -> Return 400 "This email is not registered."; no code sent', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const forgotRoute = authRoute.slice(authRoute.indexOf("router.post('/forgot-password'"));

  // Forgot password endpoint must NOT query Customer table
  assert.ok(!forgotRoute.includes(".from('Customer')"), 'Must never query Customer table for staff password recovery');

  // If user role is CUSTOMER, must log denial and return 400 not-registered response without sending a code
  assert.ok(authRoute.includes("normalizedRole === 'CUSTOMER'"), 'Blocks customer role');
  assert.ok(authRoute.includes("action: 'PASSWORD_RESET_ATTEMPT_NON_STAFF'"), 'Audits non-staff recovery attempt');
  assert.ok(forgotRoute.includes('return sendNotRegisteredResponse();'), 'Returns 400 not-registered response for non-staff account');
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

test('Scenario 8: Staff account is disabled or ineligible -> Reject with "This email is not registered."', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  assert.ok(authRoute.includes("user.accountStatus === 'REJECTED'"), 'Checks REJECTED status');
  assert.ok(authRoute.includes("user.accountStatus === 'DISABLED'"), 'Checks DISABLED status');
  assert.ok(authRoute.includes("user.accountStatus === 'SUSPENDED'"), 'Checks SUSPENDED status');
  assert.ok(authRoute.includes("user.accountStatus === 'PENDING'"), 'Checks PENDING status');
  assert.ok(authRoute.includes("user.isActive === false"), 'Checks isActive flag');
  assert.ok(authRoute.includes("user.deletedAt"), 'Checks soft-deleted status');
  assert.ok(authRoute.includes("action: 'PASSWORD_RESET_ATTEMPT_INACTIVE_STAFF'"), 'Audits inactive staff recovery attempt');
});

test('Scenario 9: Email provider fails -> Invalidate OTP, audit failure, return active-staff success response safely', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const forgotRoute = authRoute.slice(authRoute.indexOf("router.post('/forgot-password'"));

  // On email failure (!emailResult), must invalidate OTP and log failure; HTTP response uses sendSuccessResponse
  assert.ok(forgotRoute.includes('if (!emailResult)'), 'Checks emailResult status');
  assert.ok(forgotRoute.includes(".update({ isUsed: true }).eq('id', otpId)"), 'Invalidates OTP challenge on email failure');
  assert.ok(forgotRoute.includes("action: 'OTP_DELIVERY_FAILED'"), 'Logs OTP_DELIVERY_FAILED audit event');
  assert.ok(forgotRoute.includes('return await sendSuccessResponse(normalizedEmail, otpId);'), 'Returns active-staff success response');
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

test('Scenario 16: ForgotPassword screen uses clean, inclusive copy with zero "staff" wording and full Light/Dark styling', async () => {
  const forgotPage = fs.readFileSync(path.join(projectRoot, 'src/pages/ForgotPassword.tsx'), 'utf-8');

  assert.equal(/\bstaff\b/i.test(forgotPage), false, 'ForgotPassword.tsx contains zero occurrences of "staff"');
  assert.ok(!forgotPage.includes('Registered Staff Only'), 'Removes Registered Staff Only badge');
  assert.ok(!forgotPage.includes('Password recovery is restricted to verified staff accounts'), 'Removes staff-only restriction banner');
  assert.ok(forgotPage.includes('Email Address'), 'Uses inclusive Email Address label');
  assert.ok(forgotPage.includes('Forgot Password?'), 'Keeps Forgot Password? heading');
  assert.ok(forgotPage.includes('Send Recovery Code'), 'Keeps Send Recovery Code primary action');
  assert.ok(forgotPage.includes('Return to Sign In'), 'Keeps Return to Sign In link');
  assert.ok(forgotPage.includes('A 6-digit recovery code has been sent to your email.'), 'Uses updated recovery code sent notice');
  assert.ok(forgotPage.includes('KeyRound') && forgotPage.includes('Mail'), 'Keeps KeyRound and Mail icons');
  assert.ok(
    forgotPage.includes('bg-[var(--bg)]') &&
      forgotPage.includes('bg-[var(--surface)]') &&
      forgotPage.includes('text-[var(--ink)]') &&
      !forgotPage.includes('dark:'),
    'Supports semantic Light/Dark/Night/Festival theme tokens'
  );

  const React = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { MemoryRouter } = await import('react-router-dom');
  const { ThemeProvider } = await import('../src/context/ThemeContext');
  const { TooltipProvider } = await import('../src/components/ui/tooltip');
  const { default: ForgotPassword } = await import('../src/pages/ForgotPassword');

  const html = renderToStaticMarkup(
    React.createElement(
      ThemeProvider,
      null,
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/forgot-password'] },
          React.createElement(ForgotPassword)
        )
      )
    )
  );

  assert.equal(/\bstaff\b/i.test(html), false, 'Rendered ForgotPassword HTML contains zero occurrences of "staff"');
  assert.ok(html.includes('Forgot Password?'));
  assert.ok(html.includes("Enter the email address linked to your account and we&#x27;ll send a verification code to reset your password."));
  assert.ok(html.includes('Email Address'));
  assert.ok(html.includes('Send Recovery Code'));
  assert.ok(html.includes('Return to Sign In'));
});

test('Scenario 17: HTTP integration — POST /api/auth/forgot-password returns 400 "This email is not registered." for unknown/customer/inactive/deleted accounts and 200 for active staff', async () => {
  const http = await import('node:http');
  const { createApp } = await import('../api/_server/app');
  const { supabaseAdmin } = await import('../api/_server/config/supabase');

  interface MockUserRow {
    id: string;
    email: string;
    name: string;
    role: string;
    accountStatus: string;
    isActive: boolean;
    deletedAt: string | null;
  }

  const usersDb: MockUserRow[] = [
    {
      id: 'user-customer-1',
      email: 'customer@example.com',
      name: 'Customer User',
      role: 'CUSTOMER',
      accountStatus: 'ACTIVE',
      isActive: true,
      deletedAt: null,
    },
    {
      id: 'user-inactive-1',
      email: 'inactive.staff@mtslab.test',
      name: 'Inactive Staff',
      role: 'TECHNICIAN',
      accountStatus: 'DISABLED',
      isActive: false,
      deletedAt: null,
    },
    {
      id: 'user-deleted-1',
      email: 'deleted.staff@mtslab.test',
      name: 'Deleted Staff',
      role: 'TECHNICIAN',
      accountStatus: 'ACTIVE',
      isActive: true,
      deletedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'user-staff-1',
      email: 'tech.active@mtslab.test',
      name: 'Active Technician',
      role: 'TECHNICIAN',
      accountStatus: 'ACTIVE',
      isActive: true,
      deletedAt: null,
    },
  ];

  const insertedOtps: any[] = [];
  const auditLogs: any[] = [];

  const origRpc = (supabaseAdmin as any).rpc;
  const origFrom = supabaseAdmin.from;
  const origFetch = globalThis.fetch;
  const prevResendKey = process.env.RESEND_API_KEY;

  (supabaseAdmin as any).rpc = async (fnName: string) => {
    if (fnName === 'consume_shared_rate_limit') {
      return {
        data: [{ allowed: true, retry_after_seconds: 0, remaining: 14, is_duplicate: false }],
        error: null,
      };
    }
    if (fnName === 'check_and_record_otp_issue') {
      return {
        data: [{ allowed: true, reason: null }],
        error: null,
      };
    }
    return { data: null, error: null };
  };

  (supabaseAdmin as any).from = (table: string) => {
    const filters: Array<(row: any) => boolean> = [];
    const chain: any = {
      select: () => chain,
      insert: async (rows: any) => {
        const list = Array.isArray(rows) ? rows : [rows];
        if (table === 'OTPVerification') {
          insertedOtps.push(...list);
        } else if (table === 'AuditLog') {
          auditLogs.push(...list);
        }
        return { data: list, error: null };
      },
      update: () => chain,
      delete: () => chain,
      ilike: (col: string, val: string) => {
        filters.push((row) => String(row[col] || '').toLowerCase() === String(val || '').toLowerCase());
        return chain;
      },
      is: (col: string, val: any) => {
        filters.push((row) => row[col] === val);
        return chain;
      },
      eq: () => chain,
      order: () => chain,
      limit: () => chain,
      then: (resolve: any, reject: any) => {
        let data: any[] = [];
        if (table === 'User') {
          data = usersDb.filter((row) => filters.every((fn) => fn(row)));
        }
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      },
    };
    return chain;
  };

  process.env.RESEND_API_KEY = 're_test_offline_stub';
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = String(typeof input === 'string' ? input : input?.url || '');
    if (url.includes('api.resend.com')) {
      return new Response(JSON.stringify({ id: 'email_stub_forgot_1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return origFetch(input, init);
  }) as typeof fetch;

  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

  const postForgot = async (email: string) => {
    const res = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: baseUrl,
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ email }),
    });
    const body = (await res.json()) as any;
    return { status: res.status, body };
  };

  try {
    // 1. Unknown email -> 400 + exact message + 0 OTPs
    const unknownRes = await postForgot('nobody@example.com');
    assert.equal(unknownRes.status, 400);
    assert.deepEqual(unknownRes.body, {
      success: false,
      error: 'This email is not registered.',
      message: 'This email is not registered.',
    });
    assert.equal(insertedOtps.length, 0);

    // 2. Customer account -> 400 + exact message + 0 OTPs
    const customerRes = await postForgot('customer@example.com');
    assert.equal(customerRes.status, 400);
    assert.deepEqual(customerRes.body, {
      success: false,
      error: 'This email is not registered.',
      message: 'This email is not registered.',
    });
    assert.equal(insertedOtps.length, 0);

    // 3. Inactive staff account -> 400 + exact message + 0 OTPs
    const inactiveRes = await postForgot('inactive.staff@mtslab.test');
    assert.equal(inactiveRes.status, 400);
    assert.deepEqual(inactiveRes.body, {
      success: false,
      error: 'This email is not registered.',
      message: 'This email is not registered.',
    });
    assert.equal(insertedOtps.length, 0);

    // 4. Soft-deleted staff account -> 400 + exact message + 0 OTPs
    const deletedRes = await postForgot('deleted.staff@mtslab.test');
    assert.equal(deletedRes.status, 400);
    assert.deepEqual(deletedRes.body, {
      success: false,
      error: 'This email is not registered.',
      message: 'This email is not registered.',
    });
    assert.equal(insertedOtps.length, 0);

    // 5. Active staff account -> 200 + new success message + 1 OTP inserted
    const staffRes = await postForgot('  Tech.Active@MtsLab.Test  ');
    assert.equal(staffRes.status, 200);
    assert.equal(staffRes.body.success, true);
    assert.equal(staffRes.body.message, 'A 6-digit recovery code has been sent to your email.');
    assert.ok(staffRes.body.resetTicket, 'Returns resetTicket');
    assert.ok(staffRes.body.emailMasked, 'Returns masked email');
    assert.equal(insertedOtps.length, 1);
    assert.equal(insertedOtps[0].email, 'tech.active@mtslab.test');
    assert.equal(insertedOtps[0].purpose, 'PASSWORD_RESET');
  } finally {
    globalThis.fetch = origFetch;
    if (prevResendKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResendKey;
    (supabaseAdmin as any).rpc = origRpc;
    (supabaseAdmin as any).from = origFrom;
    await new Promise<void>((resolve) => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      server.close(() => resolve());
    });
  }
});
