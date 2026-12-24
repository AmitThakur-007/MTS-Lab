-- Task 2: Atomic OTP Verification, Cross-Code Per-User Limits, and HMAC Transition
-- Additive, idempotent migration. Apply BEFORE deploying updated API code.
-- Untested against live PostgreSQL in this environment (no local psql available).
--
-- Note: Compare expiresAt using NOW() (UTC on Supabase). If any table column is
-- TIMESTAMP WITHOUT TIME ZONE storing UTC values, set timezone='UTC' (Supabase default).

BEGIN;

-- 1. Track rolling per-(userId, purpose) OTP failures & resends across codes
--    so resending a code never grants unlimited fresh guessing attempts.
CREATE TABLE IF NOT EXISTS public."OTPUserLimit" (
  "userId" TEXT NOT NULL REFERENCES public."User"("id") ON DELETE CASCADE,
  "purpose" TEXT NOT NULL,
  "windowStart" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "failedAttempts" INTEGER NOT NULL DEFAULT 0 CHECK ("failedAttempts" >= 0),
  "issueCount" INTEGER NOT NULL DEFAULT 0 CHECK ("issueCount" >= 0),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY ("userId", "purpose")
);

CREATE INDEX IF NOT EXISTS "OTPUserLimit_windowStart_idx"
  ON public."OTPUserLimit" ("windowStart");

ALTER TABLE public."OTPUserLimit" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."OTPUserLimit" FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public."OTPUserLimit" TO service_role;

-- 2. Constant-time hash equality helper (prevents timing leaks inside DB comparison)
CREATE OR REPLACE FUNCTION public._otp_hash_equals(p_left TEXT, p_right TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_left BYTEA;
  v_right BYTEA;
  v_len INTEGER;
  v_diff INTEGER := 0;
  v_i INTEGER;
BEGIN
  IF p_left IS NULL OR p_right IS NULL THEN
    RETURN FALSE;
  END IF;

  v_left := convert_to(p_left, 'UTF8');
  v_right := convert_to(p_right, 'UTF8');
  v_len := octet_length(v_left);

  IF v_len <> octet_length(v_right) THEN
    RETURN FALSE;
  END IF;

  FOR v_i IN 0..(v_len - 1) LOOP
    v_diff := v_diff | (get_byte(v_left, v_i) # get_byte(v_right, v_i));
  END LOOP;

  RETURN v_diff = 0;
END;
$$;

-- 3. Check & record OTP issuance/resend against per-(userId, purpose) rolling window
CREATE OR REPLACE FUNCTION public.check_and_record_otp_issue(
  p_user_id TEXT,
  p_purpose TEXT,
  p_max_issues INTEGER DEFAULT 5,
  p_max_user_attempts INTEGER DEFAULT 10,
  p_window_minutes INTEGER DEFAULT 15
)
RETURNS TABLE (
  allowed BOOLEAN,
  reason TEXT,
  issue_count INTEGER,
  user_failed_attempts INTEGER,
  retry_after_seconds INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_window INTERVAL := make_interval(mins => GREATEST(1, COALESCE(p_window_minutes, 15)));
  v_max_issues INTEGER := GREATEST(1, COALESCE(p_max_issues, 5));
  v_max_user_attempts INTEGER := GREATEST(1, COALESCE(p_max_user_attempts, 10));
  v_lim public."OTPUserLimit"%ROWTYPE;
BEGIN
  INSERT INTO public."OTPUserLimit" ("userId", "purpose", "windowStart", "failedAttempts", "issueCount", "updatedAt")
  VALUES (p_user_id, p_purpose, v_now, 0, 0, v_now)
  ON CONFLICT ("userId", "purpose") DO NOTHING;

  SELECT *
    INTO v_lim
    FROM public."OTPUserLimit"
   WHERE "userId" = p_user_id
     AND "purpose" = p_purpose
   FOR UPDATE;

  IF v_lim."windowStart" + v_window <= v_now THEN
    v_lim."windowStart" := v_now;
    v_lim."failedAttempts" := 0;
    v_lim."issueCount" := 0;
  END IF;

  IF v_lim."failedAttempts" >= v_max_user_attempts THEN
    RETURN QUERY SELECT
      FALSE,
      'USER_ATTEMPT_LIMIT',
      v_lim."issueCount",
      v_lim."failedAttempts",
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_lim."windowStart" + v_window) - v_now)))::INTEGER);
    RETURN;
  END IF;

  IF v_lim."issueCount" >= v_max_issues THEN
    RETURN QUERY SELECT
      FALSE,
      'USER_ISSUE_LIMIT',
      v_lim."issueCount",
      v_lim."failedAttempts",
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_lim."windowStart" + v_window) - v_now)))::INTEGER);
    RETURN;
  END IF;

  UPDATE public."OTPUserLimit"
     SET "windowStart" = v_lim."windowStart",
         "failedAttempts" = v_lim."failedAttempts",
         "issueCount" = v_lim."issueCount" + 1,
         "updatedAt" = v_now
   WHERE "userId" = p_user_id
     AND "purpose" = p_purpose;

  RETURN QUERY SELECT TRUE, 'OK', v_lim."issueCount" + 1, v_lim."failedAttempts", 0;
END;
$$;

-- 4. Atomically verify and consume an OTP challenge in a single locked transaction
--    Prevents parallel brute-force guesses beyond max attempts and enforces cross-code user caps.
CREATE OR REPLACE FUNCTION public.verify_and_consume_otp(
  p_otp_id TEXT,
  p_purpose TEXT,
  p_user_id TEXT DEFAULT NULL,
  p_expected_hash TEXT DEFAULT NULL,
  p_legacy_hash TEXT DEFAULT NULL,
  p_max_attempts INTEGER DEFAULT 5,
  p_max_user_attempts INTEGER DEFAULT 10,
  p_window_minutes INTEGER DEFAULT 15
)
RETURNS TABLE (
  outcome TEXT,
  otp_id TEXT,
  user_id TEXT,
  email TEXT,
  attempt_number INTEGER,
  user_failed_attempts INTEGER,
  locked BOOLEAN,
  retry_after_seconds INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_window INTERVAL := make_interval(mins => GREATEST(1, COALESCE(p_window_minutes, 15)));
  v_max_attempts INTEGER := GREATEST(1, COALESCE(p_max_attempts, 5));
  v_max_user_attempts INTEGER := GREATEST(1, COALESCE(p_max_user_attempts, 10));
  v_otp public."OTPVerification"%ROWTYPE;
  v_lim public."OTPUserLimit"%ROWTYPE;
  v_effective_max INTEGER;
  v_hash_ok BOOLEAN := FALSE;
  v_next_attempts INTEGER;
  v_next_user_attempts INTEGER;
  v_locked BOOLEAN := FALSE;
  v_retry_secs INTEGER := 0;
BEGIN
  -- Lock the OTP row first so concurrent guesses serialize strictly
  SELECT *
    INTO v_otp
    FROM public."OTPVerification"
   WHERE "id" = p_otp_id
     AND "purpose" = p_purpose
     AND (p_user_id IS NULL OR "userId" = p_user_id)
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'NOT_FOUND', NULL::TEXT, NULL::TEXT, NULL::TEXT, 0, 0, FALSE, 0;
    RETURN;
  END IF;

  IF v_otp."isUsed" IS TRUE THEN
    RETURN QUERY SELECT 'ALREADY_USED', v_otp."id", v_otp."userId", v_otp."email", COALESCE(v_otp."attempts", 0), 0, FALSE, 0;
    RETURN;
  END IF;

  IF v_otp."expiresAt" < v_now THEN
    UPDATE public."OTPVerification"
       SET "isUsed" = TRUE
     WHERE "id" = v_otp."id";
    RETURN QUERY SELECT 'EXPIRED', v_otp."id", v_otp."userId", v_otp."email", COALESCE(v_otp."attempts", 0), 0, FALSE, 0;
    RETURN;
  END IF;

  v_effective_max := LEAST(v_max_attempts, COALESCE(NULLIF(v_otp."maxAttempts", 0), v_max_attempts));

  IF COALESCE(v_otp."attempts", 0) >= v_effective_max THEN
    UPDATE public."OTPVerification"
       SET "isUsed" = TRUE
     WHERE "id" = v_otp."id";
    RETURN QUERY SELECT 'MAX_ATTEMPTS', v_otp."id", v_otp."userId", v_otp."email", COALESCE(v_otp."attempts", 0), 0, TRUE, 0;
    RETURN;
  END IF;

  -- Lock per-(userId, purpose) cross-code rolling limit row (always after OTPVerification lock)
  INSERT INTO public."OTPUserLimit" ("userId", "purpose", "windowStart", "failedAttempts", "issueCount", "updatedAt")
  VALUES (v_otp."userId", v_otp."purpose", v_now, 0, 0, v_now)
  ON CONFLICT ("userId", "purpose") DO NOTHING;

  SELECT *
    INTO v_lim
    FROM public."OTPUserLimit"
   WHERE "userId" = v_otp."userId"
     AND "purpose" = v_otp."purpose"
   FOR UPDATE;

  IF v_lim."windowStart" + v_window <= v_now THEN
    v_lim."windowStart" := v_now;
    v_lim."failedAttempts" := 0;
    v_lim."issueCount" := 0;
  END IF;

  IF v_lim."failedAttempts" >= v_max_user_attempts THEN
    v_retry_secs := GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_lim."windowStart" + v_window) - v_now)))::INTEGER);
    UPDATE public."OTPVerification"
       SET "isUsed" = TRUE
     WHERE "id" = v_otp."id";
    UPDATE public."OTPUserLimit"
       SET "windowStart" = v_lim."windowStart",
           "failedAttempts" = v_lim."failedAttempts",
           "issueCount" = v_lim."issueCount",
           "updatedAt" = v_now
     WHERE "userId" = v_otp."userId"
       AND "purpose" = v_otp."purpose";
    RETURN QUERY SELECT 'USER_LIMIT_EXCEEDED', v_otp."id", v_otp."userId", v_otp."email", COALESCE(v_otp."attempts", 0), v_lim."failedAttempts", TRUE, v_retry_secs;
    RETURN;
  END IF;

  -- Verify hash (constant-time)
  IF p_expected_hash IS NOT NULL AND public._otp_hash_equals(v_otp."codeHash", p_expected_hash) THEN
    v_hash_ok := TRUE;
  ELSIF p_legacy_hash IS NOT NULL AND public._otp_hash_equals(v_otp."codeHash", p_legacy_hash) THEN
    v_hash_ok := TRUE;
  END IF;

  v_next_attempts := COALESCE(v_otp."attempts", 0) + 1;

  IF NOT v_hash_ok THEN
    v_next_user_attempts := v_lim."failedAttempts" + 1;
    v_locked := (v_next_attempts >= v_effective_max) OR (v_next_user_attempts >= v_max_user_attempts);

    UPDATE public."OTPVerification"
       SET "attempts" = v_next_attempts,
           "isUsed" = CASE WHEN v_locked THEN TRUE ELSE "isUsed" END
     WHERE "id" = v_otp."id";

    UPDATE public."OTPUserLimit"
       SET "windowStart" = v_lim."windowStart",
           "failedAttempts" = v_next_user_attempts,
           "issueCount" = v_lim."issueCount",
           "updatedAt" = v_now
     WHERE "userId" = v_otp."userId"
       AND "purpose" = v_otp."purpose";

    IF v_next_user_attempts >= v_max_user_attempts THEN
      v_retry_secs := GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_lim."windowStart" + v_window) - v_now)))::INTEGER);
      RETURN QUERY SELECT 'USER_LIMIT_EXCEEDED', v_otp."id", v_otp."userId", v_otp."email", v_next_attempts, v_next_user_attempts, TRUE, v_retry_secs;
    ELSIF v_next_attempts >= v_effective_max THEN
      RETURN QUERY SELECT 'MAX_ATTEMPTS', v_otp."id", v_otp."userId", v_otp."email", v_next_attempts, v_next_user_attempts, TRUE, 0;
    ELSE
      RETURN QUERY SELECT 'INVALID_CODE', v_otp."id", v_otp."userId", v_otp."email", v_next_attempts, v_next_user_attempts, FALSE, 0;
    END IF;
    RETURN;
  END IF;

  -- Hash matches: consume atomically and clear failedAttempts (keep issueCount for window)
  UPDATE public."OTPVerification"
     SET "isUsed" = TRUE,
         "attempts" = v_next_attempts
   WHERE "id" = v_otp."id";

  UPDATE public."OTPUserLimit"
     SET "windowStart" = v_lim."windowStart",
         "failedAttempts" = 0,
         "issueCount" = v_lim."issueCount",
         "updatedAt" = v_now
   WHERE "userId" = v_otp."userId"
     AND "purpose" = v_otp."purpose";

  RETURN QUERY SELECT 'OK', v_otp."id", v_otp."userId", v_otp."email", v_next_attempts, 0, FALSE, 0;
END;
$$;

-- 5. Atomically resend/rotate an OTP code WITHOUT resetting attempts
CREATE OR REPLACE FUNCTION public.resend_otp_atomic(
  p_otp_id TEXT,
  p_purpose TEXT,
  p_new_code_hash TEXT,
  p_expires_at TIMESTAMPTZ,
  p_cooldown_seconds INTEGER DEFAULT 60,
  p_max_resends INTEGER DEFAULT 5,
  p_max_user_attempts INTEGER DEFAULT 10,
  p_window_minutes INTEGER DEFAULT 15
)
RETURNS TABLE (
  outcome TEXT,
  otp_id TEXT,
  user_id TEXT,
  email TEXT,
  retry_after_seconds INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_window INTERVAL := make_interval(mins => GREATEST(1, COALESCE(p_window_minutes, 15)));
  v_cooldown INTERVAL := make_interval(secs => GREATEST(1, COALESCE(p_cooldown_seconds, 60)));
  v_max_resends INTEGER := GREATEST(1, COALESCE(p_max_resends, 5));
  v_max_user_attempts INTEGER := GREATEST(1, COALESCE(p_max_user_attempts, 10));
  v_otp public."OTPVerification"%ROWTYPE;
  v_lim public."OTPUserLimit"%ROWTYPE;
BEGIN
  SELECT *
    INTO v_otp
    FROM public."OTPVerification"
   WHERE "id" = p_otp_id
     AND "purpose" = p_purpose
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'NOT_FOUND', NULL::TEXT, NULL::TEXT, NULL::TEXT, 0;
    RETURN;
  END IF;

  IF v_otp."isUsed" IS TRUE
     OR COALESCE(v_otp."attempts", 0) >= COALESCE(NULLIF(v_otp."maxAttempts", 0), 5)
     OR v_otp."expiresAt" < v_now THEN
    RETURN QUERY SELECT 'SESSION_CLOSED', v_otp."id", v_otp."userId", v_otp."email", 0;
    RETURN;
  END IF;

  IF v_otp."createdAt" IS NOT NULL AND (v_otp."createdAt" + v_cooldown) > v_now THEN
    RETURN QUERY SELECT
      'COOLDOWN',
      v_otp."id",
      v_otp."userId",
      v_otp."email",
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_otp."createdAt" + v_cooldown) - v_now)))::INTEGER);
    RETURN;
  END IF;

  INSERT INTO public."OTPUserLimit" ("userId", "purpose", "windowStart", "failedAttempts", "issueCount", "updatedAt")
  VALUES (v_otp."userId", v_otp."purpose", v_now, 0, 0, v_now)
  ON CONFLICT ("userId", "purpose") DO NOTHING;

  SELECT *
    INTO v_lim
    FROM public."OTPUserLimit"
   WHERE "userId" = v_otp."userId"
     AND "purpose" = v_otp."purpose"
   FOR UPDATE;

  IF v_lim."windowStart" + v_window <= v_now THEN
    v_lim."windowStart" := v_now;
    v_lim."failedAttempts" := 0;
    v_lim."issueCount" := 0;
  END IF;

  IF v_lim."failedAttempts" >= v_max_user_attempts THEN
    RETURN QUERY SELECT
      'USER_ATTEMPT_LIMIT',
      v_otp."id",
      v_otp."userId",
      v_otp."email",
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_lim."windowStart" + v_window) - v_now)))::INTEGER);
    RETURN;
  END IF;

  IF v_lim."issueCount" >= v_max_resends THEN
    RETURN QUERY SELECT
      'RESEND_LIMIT',
      v_otp."id",
      v_otp."userId",
      v_otp."email",
      GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_lim."windowStart" + v_window) - v_now)))::INTEGER);
    RETURN;
  END IF;

  -- Rotate code hash and expiry WITHOUT resetting attempts to 0
  UPDATE public."OTPVerification"
     SET "codeHash" = p_new_code_hash,
         "expiresAt" = p_expires_at,
         "createdAt" = v_now
   WHERE "id" = v_otp."id";

  UPDATE public."OTPUserLimit"
     SET "windowStart" = v_lim."windowStart",
         "failedAttempts" = v_lim."failedAttempts",
         "issueCount" = v_lim."issueCount" + 1,
         "updatedAt" = v_now
   WHERE "userId" = v_otp."userId"
     AND "purpose" = v_otp."purpose";

  RETURN QUERY SELECT 'OK', v_otp."id", v_otp."userId", v_otp."email", 0;
END;
$$;

-- Restrict execute privileges strictly to service_role
REVOKE ALL ON FUNCTION public._otp_hash_equals(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.check_and_record_otp_issue(TEXT, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_and_consume_otp(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.resend_otp_atomic(TEXT, TEXT, TEXT, TIMESTAMPTZ, INTEGER, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public._otp_hash_equals(TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.check_and_record_otp_issue(TEXT, TEXT, INTEGER, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_and_consume_otp(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.resend_otp_atomic(TEXT, TEXT, TEXT, TIMESTAMPTZ, INTEGER, INTEGER, INTEGER, INTEGER) TO service_role;

COMMIT;
