-- Task 3: Atomic IP + Account Lockout + Higher Temporary Account-Wide Limit
-- Additive, idempotent migration. Apply BEFORE deploying updated API code.
-- Untested against live PostgreSQL in this environment (no local psql available).
--
-- Limits:
--   1. Per (userId, ipAddress): 10 failed attempts -> 15-minute lock (auto-resets on expiry).
--   2. Account-wide (all IPs combined): 50 failed attempts in a 15-minute rolling window
--      -> 5-minute temporary account-wide lock (auto-resets on expiry or window rollover).

BEGIN;

-- 1a. Per-(account, IP) lockout tracking table
CREATE TABLE IF NOT EXISTS public."LoginAttemptLockout" (
  "userId" TEXT NOT NULL REFERENCES public."User"("id") ON DELETE CASCADE,
  "ipAddress" TEXT NOT NULL,
  "failedAttempts" INTEGER NOT NULL DEFAULT 0 CHECK ("failedAttempts" >= 0),
  "lockoutUntil" TIMESTAMPTZ NULL,
  "lastFailedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY ("userId", "ipAddress")
);

CREATE INDEX IF NOT EXISTS "LoginAttemptLockout_lockoutUntil_idx"
  ON public."LoginAttemptLockout" ("lockoutUntil");

ALTER TABLE public."LoginAttemptLockout" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."LoginAttemptLockout" FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public."LoginAttemptLockout" TO service_role;

-- 1b. Account-wide rolling failure window (guards against distributed guessing across many IPs)
CREATE TABLE IF NOT EXISTS public."LoginAccountLockout" (
  "userId" TEXT PRIMARY KEY REFERENCES public."User"("id") ON DELETE CASCADE,
  "windowStart" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "failedAttempts" INTEGER NOT NULL DEFAULT 0 CHECK ("failedAttempts" >= 0),
  "lockoutUntil" TIMESTAMPTZ NULL,
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "LoginAccountLockout_lockoutUntil_idx"
  ON public."LoginAccountLockout" ("lockoutUntil");

ALTER TABLE public."LoginAccountLockout" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."LoginAccountLockout" FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public."LoginAccountLockout" TO service_role;

-- Drop prior 2-arg/4-arg signatures cleanly if upgrading from an earlier draft
DROP FUNCTION IF EXISTS public.check_login_lockout(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.record_failed_login(TEXT, TEXT, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.record_failed_login(TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.clear_login_lockout_for_user(TEXT);

-- 2. Check both per-(IP + account) and temporary account-wide lockout state;
--    automatically clear expired locks and stale counters.
--    Always lock LoginAttemptLockout before LoginAccountLockout to avoid deadlocks.
CREATE OR REPLACE FUNCTION public.check_login_lockout(
  p_user_id TEXT,
  p_ip_address TEXT
)
RETURNS TABLE (
  is_locked BOOLEAN,
  retry_after_seconds INTEGER,
  lockout_until TIMESTAMPTZ,
  failed_attempts INTEGER,
  account_failed_attempts INTEGER,
  lock_scope TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ip TEXT := LEFT(COALESCE(NULLIF(BTRIM(p_ip_address), ''), 'unknown'), 128);
  v_ip_row public."LoginAttemptLockout"%ROWTYPE;
  v_acct_row public."LoginAccountLockout"%ROWTYPE;
  v_now TIMESTAMPTZ := NOW();
  v_ip_locked BOOLEAN := FALSE;
  v_ip_retry INTEGER := 0;
  v_ip_attempts INTEGER := 0;
  v_ip_until TIMESTAMPTZ := NULL;
  v_acct_locked BOOLEAN := FALSE;
  v_acct_retry INTEGER := 0;
  v_acct_attempts INTEGER := 0;
  v_acct_until TIMESTAMPTZ := NULL;
BEGIN
  -- Per-(userId, ipAddress) check
  SELECT *
    INTO v_ip_row
    FROM public."LoginAttemptLockout"
   WHERE "userId" = p_user_id
     AND "ipAddress" = v_ip
   FOR UPDATE;

  IF FOUND THEN
    IF v_ip_row."lockoutUntil" IS NOT NULL AND v_ip_row."lockoutUntil" <= v_now THEN
      DELETE FROM public."LoginAttemptLockout"
       WHERE "userId" = p_user_id
         AND "ipAddress" = v_ip;
    ELSIF v_ip_row."lockoutUntil" IS NOT NULL AND v_ip_row."lockoutUntil" > v_now THEN
      v_ip_locked := TRUE;
      v_ip_until := v_ip_row."lockoutUntil";
      v_ip_attempts := v_ip_row."failedAttempts";
      v_ip_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_ip_row."lockoutUntil" - v_now)))::INTEGER);
    ELSE
      v_ip_attempts := v_ip_row."failedAttempts";
    END IF;
  END IF;

  -- Account-wide distributed-attack check
  SELECT *
    INTO v_acct_row
    FROM public."LoginAccountLockout"
   WHERE "userId" = p_user_id
   FOR UPDATE;

  IF FOUND THEN
    IF (v_acct_row."lockoutUntil" IS NOT NULL AND v_acct_row."lockoutUntil" <= v_now)
       OR (v_acct_row."lockoutUntil" IS NULL AND v_acct_row."windowStart" + interval '15 minutes' <= v_now) THEN
      DELETE FROM public."LoginAccountLockout"
       WHERE "userId" = p_user_id;
    ELSIF v_acct_row."lockoutUntil" IS NOT NULL AND v_acct_row."lockoutUntil" > v_now THEN
      v_acct_locked := TRUE;
      v_acct_until := v_acct_row."lockoutUntil";
      v_acct_attempts := v_acct_row."failedAttempts";
      v_acct_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_acct_row."lockoutUntil" - v_now)))::INTEGER);
    ELSE
      v_acct_attempts := v_acct_row."failedAttempts";
    END IF;
  END IF;

  IF v_ip_locked AND v_acct_locked THEN
    IF v_acct_retry > v_ip_retry THEN
      RETURN QUERY SELECT TRUE, v_acct_retry, v_acct_until, v_ip_attempts, v_acct_attempts, 'account_wide'::TEXT;
    ELSE
      RETURN QUERY SELECT TRUE, v_ip_retry, v_ip_until, v_ip_attempts, v_acct_attempts, 'ip_and_account'::TEXT;
    END IF;
    RETURN;
  ELSIF v_acct_locked THEN
    RETURN QUERY SELECT TRUE, v_acct_retry, v_acct_until, v_ip_attempts, v_acct_attempts, 'account_wide'::TEXT;
    RETURN;
  ELSIF v_ip_locked THEN
    RETURN QUERY SELECT TRUE, v_ip_retry, v_ip_until, v_ip_attempts, v_acct_attempts, 'ip_and_account'::TEXT;
    RETURN;
  END IF;

  RETURN QUERY SELECT FALSE, 0, NULL::TIMESTAMPTZ, v_ip_attempts, v_acct_attempts, NULL::TEXT;
END;
$$;

-- 3. Atomically record a failed login attempt for BOTH (userId, ipAddress) and account-wide window.
--    Always lock LoginAttemptLockout before LoginAccountLockout to avoid deadlocks.
CREATE OR REPLACE FUNCTION public.record_failed_login(
  p_user_id TEXT,
  p_ip_address TEXT,
  p_max_attempts INTEGER DEFAULT 10,
  p_lockout_minutes INTEGER DEFAULT 15,
  p_account_max_attempts INTEGER DEFAULT 50,
  p_account_lockout_minutes INTEGER DEFAULT 5,
  p_account_window_minutes INTEGER DEFAULT 15
)
RETURNS TABLE (
  failed_attempts INTEGER,
  account_failed_attempts INTEGER,
  is_locked BOOLEAN,
  lock_scope TEXT,
  lockout_until TIMESTAMPTZ,
  retry_after_seconds INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ip TEXT := LEFT(COALESCE(NULLIF(BTRIM(p_ip_address), ''), 'unknown'), 128);
  v_max INTEGER := GREATEST(1, COALESCE(p_max_attempts, 10));
  v_mins INTEGER := GREATEST(1, COALESCE(p_lockout_minutes, 15));
  v_acct_max INTEGER := GREATEST(v_max, COALESCE(p_account_max_attempts, 50));
  v_acct_mins INTEGER := GREATEST(1, COALESCE(p_account_lockout_minutes, 5));
  v_acct_window INTERVAL := make_interval(mins => GREATEST(1, COALESCE(p_account_window_minutes, 15)));
  v_now TIMESTAMPTZ := NOW();
  v_ip_row public."LoginAttemptLockout"%ROWTYPE;
  v_acct_row public."LoginAccountLockout"%ROWTYPE;
  v_ip_locked BOOLEAN := FALSE;
  v_ip_retry INTEGER := 0;
  v_acct_locked BOOLEAN := FALSE;
  v_acct_retry INTEGER := 0;
BEGIN
  -- 3a. Update per-(userId, ipAddress) counter
  INSERT INTO public."LoginAttemptLockout" (
    "userId", "ipAddress", "failedAttempts", "lockoutUntil", "lastFailedAt", "updatedAt"
  )
  VALUES (
    p_user_id,
    v_ip,
    1,
    CASE WHEN 1 >= v_max THEN v_now + make_interval(mins => v_mins) ELSE NULL END,
    v_now,
    v_now
  )
  ON CONFLICT ("userId", "ipAddress") DO UPDATE
  SET
    "failedAttempts" = CASE
      WHEN public."LoginAttemptLockout"."lockoutUntil" IS NOT NULL
           AND public."LoginAttemptLockout"."lockoutUntil" <= v_now
        THEN 1
      WHEN public."LoginAttemptLockout"."lockoutUntil" IS NOT NULL
           AND public."LoginAttemptLockout"."lockoutUntil" > v_now
        THEN public."LoginAttemptLockout"."failedAttempts"
      ELSE public."LoginAttemptLockout"."failedAttempts" + 1
    END,
    "lockoutUntil" = CASE
      WHEN public."LoginAttemptLockout"."lockoutUntil" IS NOT NULL
           AND public."LoginAttemptLockout"."lockoutUntil" > v_now
        THEN public."LoginAttemptLockout"."lockoutUntil"
      WHEN (
        CASE
          WHEN public."LoginAttemptLockout"."lockoutUntil" IS NOT NULL
               AND public."LoginAttemptLockout"."lockoutUntil" <= v_now
            THEN 1
          ELSE public."LoginAttemptLockout"."failedAttempts" + 1
        END
      ) >= v_max
        THEN v_now + make_interval(mins => v_mins)
      ELSE NULL
    END,
    "lastFailedAt" = v_now,
    "updatedAt" = v_now
  RETURNING * INTO v_ip_row;

  v_ip_locked := (v_ip_row."lockoutUntil" IS NOT NULL AND v_ip_row."lockoutUntil" > v_now);
  IF v_ip_locked THEN
    v_ip_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_ip_row."lockoutUntil" - v_now)))::INTEGER);
  END IF;

  -- 3b. Update account-wide rolling window counter (guards against distributed multi-IP guessing)
  INSERT INTO public."LoginAccountLockout" (
    "userId", "windowStart", "failedAttempts", "lockoutUntil", "updatedAt"
  )
  VALUES (
    p_user_id,
    v_now,
    1,
    CASE WHEN 1 >= v_acct_max THEN v_now + make_interval(mins => v_acct_mins) ELSE NULL END,
    v_now
  )
  ON CONFLICT ("userId") DO UPDATE
  SET
    "windowStart" = CASE
      WHEN (public."LoginAccountLockout"."lockoutUntil" IS NOT NULL AND public."LoginAccountLockout"."lockoutUntil" <= v_now)
           OR (public."LoginAccountLockout"."lockoutUntil" IS NULL AND public."LoginAccountLockout"."windowStart" + v_acct_window <= v_now)
        THEN v_now
      ELSE public."LoginAccountLockout"."windowStart"
    END,
    "failedAttempts" = CASE
      WHEN (public."LoginAccountLockout"."lockoutUntil" IS NOT NULL AND public."LoginAccountLockout"."lockoutUntil" <= v_now)
           OR (public."LoginAccountLockout"."lockoutUntil" IS NULL AND public."LoginAccountLockout"."windowStart" + v_acct_window <= v_now)
        THEN 1
      WHEN public."LoginAccountLockout"."lockoutUntil" IS NOT NULL
           AND public."LoginAccountLockout"."lockoutUntil" > v_now
        THEN public."LoginAccountLockout"."failedAttempts"
      ELSE public."LoginAccountLockout"."failedAttempts" + 1
    END,
    "lockoutUntil" = CASE
      WHEN public."LoginAccountLockout"."lockoutUntil" IS NOT NULL
           AND public."LoginAccountLockout"."lockoutUntil" > v_now
        THEN public."LoginAccountLockout"."lockoutUntil"
      WHEN (
        CASE
          WHEN (public."LoginAccountLockout"."lockoutUntil" IS NOT NULL AND public."LoginAccountLockout"."lockoutUntil" <= v_now)
               OR (public."LoginAccountLockout"."lockoutUntil" IS NULL AND public."LoginAccountLockout"."windowStart" + v_acct_window <= v_now)
            THEN 1
          ELSE public."LoginAccountLockout"."failedAttempts" + 1
        END
      ) >= v_acct_max
        THEN v_now + make_interval(mins => v_acct_mins)
      ELSE NULL
    END,
    "updatedAt" = v_now
  RETURNING * INTO v_acct_row;

  v_acct_locked := (v_acct_row."lockoutUntil" IS NOT NULL AND v_acct_row."lockoutUntil" > v_now);
  IF v_acct_locked THEN
    v_acct_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_acct_row."lockoutUntil" - v_now)))::INTEGER);
  END IF;

  IF v_acct_locked AND (NOT v_ip_locked OR v_acct_retry > v_ip_retry) THEN
    RETURN QUERY SELECT
      v_ip_row."failedAttempts",
      v_acct_row."failedAttempts",
      TRUE,
      'account_wide'::TEXT,
      v_acct_row."lockoutUntil",
      v_acct_retry;
    RETURN;
  ELSIF v_ip_locked THEN
    RETURN QUERY SELECT
      v_ip_row."failedAttempts",
      v_acct_row."failedAttempts",
      TRUE,
      'ip_and_account'::TEXT,
      v_ip_row."lockoutUntil",
      v_ip_retry;
    RETURN;
  END IF;

  RETURN QUERY SELECT
    v_ip_row."failedAttempts",
    v_acct_row."failedAttempts",
    FALSE,
    NULL::TEXT,
    NULL::TIMESTAMPTZ,
    0;
END;
$$;

-- 4. Clear ONLY the (userId, ipAddress) row on successful login so a valid login
--    from one IP does not reset an active distributed attack counter from other IPs.
CREATE OR REPLACE FUNCTION public.reset_login_lockout(
  p_user_id TEXT,
  p_ip_address TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ip TEXT := LEFT(COALESCE(NULLIF(BTRIM(p_ip_address), ''), 'unknown'), 128);
BEGIN
  DELETE FROM public."LoginAttemptLockout"
   WHERE "userId" = p_user_id
     AND "ipAddress" = v_ip;
END;
$$;

-- 5. Clear ALL lockout records (per-IP and account-wide) for a user after a verified
--    password reset so the account owner can sign in immediately with the new password.
--    Always delete LoginAttemptLockout before LoginAccountLockout to match lock ordering.
CREATE OR REPLACE FUNCTION public.clear_login_lockout_for_user(
  p_user_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  DELETE FROM public."LoginAttemptLockout"
   WHERE "userId" = p_user_id;
  DELETE FROM public."LoginAccountLockout"
   WHERE "userId" = p_user_id;
END;
$$;

-- Lock down execute privileges strictly to service_role
REVOKE ALL ON FUNCTION public.check_login_lockout(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_failed_login(TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reset_login_lockout(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.clear_login_lockout_for_user(TEXT) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.check_login_lockout(TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_failed_login(TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.reset_login_lockout(TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.clear_login_lockout_for_user(TEXT) TO service_role;

COMMIT;
