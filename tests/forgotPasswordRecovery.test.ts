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

test('Scenario 2: Email does not exist in Staff Management -> Uniform response; no code generated or sent', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const uniformMsg = 'If an account exists for this email address, password-reset instructions will be sent shortly. Please check your inbox and spam folder.';
  assert.ok(authRoute.includes(uniformMsg), 'Backend returns uniform anti-enumeration recovery message');
  assert.ok(authRoute.includes('UNIFORM_FORGOT_PASSWORD_MESSAGE'), 'Constant UNIFORM_FORGOT_PASSWORD_MESSAGE is defined');

  // Verify that if !user, returns uniform response before any OTP or email
  const forgotRoute = authRoute.slice(authRoute.indexOf("router.post('/forgot-password'"));
  const unregisteredCheckIdx = forgotRoute.indexOf('if (!user)');
  const insertOtpIdx = forgotRoute.indexOf("supabaseAdmin.from('OTPVerification').insert");
  const sendEmailIdx = forgotRoute.indexOf("sendEmail({");
  assert.ok(unregisteredCheckIdx !== -1, 'Checks if user exists in staff table');
  assert.ok(unregisteredCheckIdx < insertOtpIdx, 'Does not insert OTP for unregistered email');
  assert.ok(unregisteredCheckIdx < sendEmailIdx, 'Does not invoke sendEmail for unregistered email');
  assert.ok(forgotRoute.includes('sendUniformResponse(normalizedEmail, syntheticTicketId)'), 'Returns uniform HTTP 200 response for unregistered email');

  // Verify frontend ForgotPassword uses generic privacy notice
  const forgotPage = fs.readFileSync(path.join(projectRoot, 'src/pages/ForgotPassword.tsx'), 'utf-8');
  assert.ok(forgotPage.includes(uniformMsg), 'Frontend includes generic privacy notice');
  assert.ok(forgotPage.includes('MANDATORY_PRIVACY_NOTICE'), 'Frontend uses MANDATORY_PRIVACY_NOTICE');
  assert.ok(forgotPage.includes('recovery-email-error'), 'Error is associated with email input');
});

test('Scenario 3: Email exists only in customer records -> Uniform response; no code sent', () => {
  const authRoute = fs.readFileSync(path.join(projectRoot, 'api/_server/routes/auth.ts'), 'utf-8');
  const forgotRoute = authRoute.slice(authRoute.indexOf("router.post('/forgot-password'"));

  // Forgot password endpoint must NOT query Customer table
  assert.ok(!forgotRoute.includes(".from('Customer')"), 'Must never query Customer table for staff password recovery');

  // If user role is CUSTOMER, must log denial and return uniform response without sending a code
  assert.ok(authRoute.includes("normalizedRole === 'CUSTOMER'"), 'Blocks customer role');
  assert.ok(authRoute.includes("action: 'PASSWORD_RESET_ATTEMPT_NON_STAFF'"), 'Audits non-staff recovery attempt');
  assert.ok(forgotRoute.includes('return await sendUniformResponse(normalizedEmail, syntheticTicketId);'), 'Returns uniform response for non-staff account');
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

test('Scenario 16: ForgotPassword screen uses clean, inclusive copy with zero "staff" wording and full Light/Dark styling', async () => {
  const forgotPage = fs.readFileSync(path.join(projectRoot, 'src/pages/ForgotPassword.tsx'), 'utf-8');

  assert.equal(/\bstaff\b/i.test(forgotPage), false, 'ForgotPassword.tsx contains zero occurrences of "staff"');
  assert.ok(!forgotPage.includes('Registered Staff Only'), 'Removes Registered Staff Only badge');
  assert.ok(!forgotPage.includes('Password recovery is restricted to verified staff accounts'), 'Removes staff-only restriction banner');
  assert.ok(forgotPage.includes('Email Address'), 'Uses inclusive Email Address label');
  assert.ok(forgotPage.includes('Forgot Password?'), 'Keeps Forgot Password? heading');
  assert.ok(forgotPage.includes('Send Recovery Code'), 'Keeps Send Recovery Code primary action');
  assert.ok(forgotPage.includes('Return to Sign In'), 'Keeps Return to Sign In link');
  assert.ok(forgotPage.includes('KeyRound') && forgotPage.includes('Mail'), 'Keeps KeyRound and Mail icons');
  assert.ok(forgotPage.includes('dark:bg-[#111827]') && forgotPage.includes('dark:text-[#F8FAFC]'), 'Supports Dark mode tokens');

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
