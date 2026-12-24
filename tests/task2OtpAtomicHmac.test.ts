import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuidv4 } from 'uuid';
import { hashOtpCode, legacyOtpHashIfTransitioning } from '../api/_server/utils/otpHash';
import { createMockRpc } from './helpers/phase1MockRpc';

const projectRoot = process.cwd();

test('Task 2 SQL migration & rollback satisfy security, row-locking, constant-time, and idempotency rules', () => {
  const sql = fs.readFileSync(
    path.join(projectRoot, 'supabase/migrations/20261222_task2_otp_atomic_hmac.sql'),
    'utf-8'
  );
  const rollback = fs.readFileSync(
    path.join(projectRoot, 'supabase/migrations/ROLLBACK_20261222_task2_otp_atomic_hmac.sql'),
    'utf-8'
  );

  // Table, index, RLS, privileges
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public."OTPUserLimit"'));
  assert.ok(sql.includes('CREATE INDEX IF NOT EXISTS "OTPUserLimit_windowStart_idx"'));
  assert.ok(sql.includes('ALTER TABLE public."OTPUserLimit" ENABLE ROW LEVEL SECURITY;'));
  assert.ok(sql.includes('REVOKE ALL ON TABLE public."OTPUserLimit" FROM PUBLIC, anon, authenticated;'));
  assert.ok(sql.includes('GRANT ALL ON TABLE public."OTPUserLimit" TO service_role;'));

  // All 4 functions set safe search_path and restrict EXECUTE to service_role
  const searchPaths = sql.match(/SET search_path = public, pg_temp/g) || [];
  assert.equal(searchPaths.length, 4, 'All 4 functions must set search_path = public, pg_temp');
  const secDefiners = sql.match(/SECURITY DEFINER/g) || [];
  assert.equal(secDefiners.length, 3, 'All 3 RPC functions must be SECURITY DEFINER');

  for (const sig of [
    'public._otp_hash_equals(TEXT, TEXT)',
    'public.check_and_record_otp_issue(TEXT, TEXT, INTEGER, INTEGER, INTEGER)',
    'public.verify_and_consume_otp(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER)',
    'public.resend_otp_atomic(TEXT, TEXT, TEXT, TIMESTAMPTZ, INTEGER, INTEGER, INTEGER, INTEGER)',
  ]) {
    assert.ok(sql.includes(`REVOKE ALL ON FUNCTION ${sig} FROM PUBLIC, anon, authenticated;`), `Revoke missing for ${sig}`);
    assert.ok(sql.includes(`GRANT EXECUTE ON FUNCTION ${sig} TO service_role;`), `Grant missing for ${sig}`);
    assert.ok(rollback.includes(`DROP FUNCTION IF EXISTS ${sig};`), `Rollback drop missing for ${sig}`);
  }
  assert.ok(rollback.includes('DROP TABLE IF EXISTS public."OTPUserLimit";'));

  // Constant-time helper converts inputs to BYTEA once before loop
  const eqFn = sql.slice(
    sql.indexOf('CREATE OR REPLACE FUNCTION public._otp_hash_equals'),
    sql.indexOf('CREATE OR REPLACE FUNCTION public.check_and_record_otp_issue')
  );
  assert.ok(eqFn.includes("v_left := convert_to(p_left, 'UTF8');"));
  assert.ok(eqFn.includes("v_right := convert_to(p_right, 'UTF8');"));
  assert.ok(!eqFn.slice(eqFn.indexOf('FOR v_i')).includes('convert_to('));

  // Verify locks OTPVerification row before checking state and never resets attempts on resend
  const verifyFn = sql.slice(
    sql.indexOf('CREATE OR REPLACE FUNCTION public.verify_and_consume_otp'),
    sql.indexOf('CREATE OR REPLACE FUNCTION public.resend_otp_atomic')
  );
  assert.ok(verifyFn.includes('FOR UPDATE;'));
  assert.ok(verifyFn.indexOf('FOR UPDATE;') < verifyFn.indexOf("IF v_otp.\"isUsed\" IS TRUE"));
  assert.ok(verifyFn.indexOf('FOR UPDATE;') < verifyFn.indexOf("IF v_otp.\"expiresAt\" < v_now"));

  const resendFn = sql.slice(sql.indexOf('CREATE OR REPLACE FUNCTION public.resend_otp_atomic'));
  assert.ok(!resendFn.includes('"attempts" = 0'), 'resend_otp_atomic must never reset attempts');
});

test('hashOtpCode uses domain-separated HMAC and legacyOtpHashIfTransitioning honors OTP_SALT transition', () => {
  const prevSalt = process.env.OTP_SALT;
  try {
    delete process.env.OTP_SALT;
    const code = '123456';
    const hLogin = hashOtpCode(code, 'LOGIN_2FA');
    const hReset = hashOtpCode(code, 'PASSWORD_RESET');
    assert.notEqual(hLogin, hReset, 'Different OTP purposes must produce distinct HMAC digests');
    assert.equal(hLogin.length, 64);

    const legacyUnset = legacyOtpHashIfTransitioning(code);
    assert.equal(
      legacyUnset,
      crypto.createHash('sha256').update(code).digest('hex'),
      'When OTP_SALT is unset, legacy SHA-256 transition hash must be returned'
    );
    assert.notEqual(hLogin, legacyUnset, 'HMAC digest must differ from unsalted SHA-256');

    process.env.OTP_SALT = 'test-otp-salt-at-least-32-characters-long-123456';
    assert.equal(
      legacyOtpHashIfTransitioning(code),
      null,
      'When OTP_SALT is set, legacy unsalted SHA-256 fallback must be disabled'
    );
    assert.notEqual(
      hashOtpCode(code, 'LOGIN_2FA'),
      hLogin,
      'Configuring OTP_SALT must change HMAC output from jwtSecret fallback'
    );
  } finally {
    if (prevSalt === undefined) delete process.env.OTP_SALT;
    else process.env.OTP_SALT = prevSalt;
  }
});

test('verify_and_consume_otp mock evaluates at most 5 of 50 parallel wrong guesses and blocks cross-code resets', async () => {
  const userId = '22222222-2222-4222-8222-222222222222';
  const otpId = uuidv4();
  const realHash = hashOtpCode('654321', 'PASSWORD_RESET');
  const otps = new Map<string, any>([
    [
      otpId,
      {
        id: otpId,
        userId,
        email: 'otp@mtslab.test',
        codeHash: realHash,
        purpose: 'PASSWORD_RESET',
        expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
        isUsed: false,
        attempts: 0,
      },
    ],
  ]);
  const rpc = createMockRpc({ otps });

  const results = await Promise.all(
    Array.from({ length: 50 }, (_, idx) =>
      rpc('verify_and_consume_otp', {
        p_otp_id: otpId,
        p_purpose: 'PASSWORD_RESET',
        p_expected_hash: hashOtpCode(String(100000 + idx), 'PASSWORD_RESET'),
        p_max_attempts: 5,
        p_max_user_attempts: 10,
        p_window_minutes: 15,
      })
    )
  );

  const outcomes = results.map((r: any) => r.data[0].outcome);
  const invalidCount = outcomes.filter((o: string) => o === 'INVALID_CODE').length;
  const maxCount = outcomes.filter((o: string) => o === 'MAX_ATTEMPTS').length;
  const usedCount = outcomes.filter((o: string) => o === 'ALREADY_USED').length;

  assert.equal(invalidCount, 4);
  assert.equal(maxCount, 1);
  assert.equal(usedCount, 45);
  assert.equal(otps.get(otpId).attempts, 5);
  assert.equal(otps.get(otpId).isUsed, true);

  // Fresh code after 5 wrong guesses on first code allows at most 5 more (10 total per user window)
  const otpId2 = uuidv4();
  otps.set(otpId2, {
    id: otpId2,
    userId,
    email: 'otp@mtslab.test',
    codeHash: realHash,
    purpose: 'PASSWORD_RESET',
    expiresAt: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    isUsed: false,
    attempts: 0,
  });
  for (let i = 0; i < 4; i++) {
    const r: any = await rpc('verify_and_consume_otp', {
      p_otp_id: otpId2,
      p_purpose: 'PASSWORD_RESET',
      p_expected_hash: hashOtpCode(`99999${i}`, 'PASSWORD_RESET'),
      p_max_attempts: 5,
      p_max_user_attempts: 10,
      p_window_minutes: 15,
    });
    assert.equal(r.data[0].outcome, 'INVALID_CODE');
  }
  const tenth: any = await rpc('verify_and_consume_otp', {
    p_otp_id: otpId2,
    p_purpose: 'PASSWORD_RESET',
    p_expected_hash: hashOtpCode('888888', 'PASSWORD_RESET'),
    p_max_attempts: 5,
    p_max_user_attempts: 10,
    p_window_minutes: 15,
  });
  assert.equal(tenth.data[0].outcome, 'USER_LIMIT_EXCEEDED');
  const issueAfterLimit: any = await rpc('check_and_record_otp_issue', {
    p_user_id: userId,
    p_purpose: 'PASSWORD_RESET',
    p_max_issues: 5,
    p_max_user_attempts: 10,
    p_window_minutes: 15,
  });
  assert.equal(issueAfterLimit.data[0].allowed, false);
  assert.equal(issueAfterLimit.data[0].reason, 'USER_ATTEMPT_LIMIT');
});
