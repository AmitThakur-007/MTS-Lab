-- Task 3 Follow-Up: Atomic Reserve-Before-Bcrypt Login Lockout Guard
-- Additive, idempotent migration assuming 20261222_task3_account_lockout.sql
-- is already applied on live. Apply BEFORE deploying updated API code.
-- Untested against live PostgreSQL in this environment (no local psql available).
--
-- Rules enforced atomically via per-user pg_advisory_xact_lock:
--   1. Attempts 1..10 per (userId, ipAddress) and 1..50 account-wide still check
--      the password; only attempts beyond those limits are refused before bcrypt.
--   2. A correct password on the 10th attempt succeeds and releases the slot.
--   3. Successful logins never increment either failure counter.
--   4. Crashed/timed-out requests cannot hold a slot permanently because every
--      reservation expires automatically (default 30-second lease) and expired
--      rows are pruned on every call.

BEGIN;

CREATE TABLE IF NOT EXISTS public."LoginAttemptReservation" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES public."User"("id") ON DELETE CASCADE,
  "ipAddress" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "LoginAttemptReservation_userId_ip_expires_idx"
  ON public."LoginAttemptReservation" ("userId", "ipAddress", "expiresAt");

CREATE INDEX IF NOT EXISTS "LoginAttemptReservation_userId_expires_idx"
  ON public."LoginAttemptReservation" ("userId", "expiresAt");

ALTER TABLE public."LoginAttemptReservation" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."LoginAttemptReservation" FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public."LoginAttemptReservation" TO service_role;

-- 1. Atomically check active lockouts, prune expired leases, and reserve a
--    short-lived slot BEFORE running bcrypt.compare.
CREATE OR REPLACE FUNCTION public.reserve_login_attempt(
  p_user_id TEXT,
  p_ip_address TEXT,
  p_reservation_id TEXT,
  p_max_attempts INTEGER DEFAULT 10,
  p_lockout_minutes INTEGER DEFAULT 15,
  p_account_max_attempts INTEGER DEFAULT 50,
  p_account_lockout_minutes INTEGER DEFAULT 5,
  p_account_window_minutes INTEGER DEFAULT 15,
  p_lease_seconds INTEGER DEFAULT 30
)
RETURNS TABLE (
  allowed BOOLEAN,
  lock_scope TEXT,
  reason TEXT,
  retry_after_seconds INTEGER,
  lockout_until TIMESTAMPTZ,
  failed_attempts INTEGER,
  account_failed_attempts INTEGER,
  in_flight_ip INTEGER,
  in_flight_account INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ip TEXT := LEFT(COALESCE(NULLIF(BTRIM(p_ip_address), ''), 'unknown'), 128);
  v_max INTEGER := GREATEST(1, COALESCE(p_max_attempts, 10));
  v_acct_max INTEGER := GREATEST(v_max, COALESCE(p_account_max_attempts, 50));
  v_acct_window INTERVAL := make_interval(mins => GREATEST(1, COALESCE(p_account_window_minutes, 15)));
  v_lease_secs INTEGER := GREATEST(5, LEAST(120, COALESCE(p_lease_seconds, 30)));
  v_now TIMESTAMPTZ := NOW();
  v_ip_row public."LoginAttemptLockout"%ROWTYPE;
  v_acct_row public."LoginAccountLockout"%ROWTYPE;
  v_ip_locked BOOLEAN := FALSE;
  v_ip_retry INTEGER := 0;
  v_ip_attempts INTEGER := 0;
  v_ip_until TIMESTAMPTZ := NULL;
  v_acct_locked BOOLEAN := FALSE;
  v_acct_retry INTEGER := 0;
  v_acct_attempts INTEGER := 0;
  v_acct_until TIMESTAMPTZ := NULL;
  v_ip_reserved INTEGER := 0;
  v_acct_reserved INTEGER := 0;
  v_earliest_ip_exp TIMESTAMPTZ := NULL;
  v_earliest_acct_exp TIMESTAMPTZ := NULL;
BEGIN
  IF p_user_id IS NULL OR BTRIM(p_user_id) = ''
     OR p_reservation_id IS NULL OR BTRIM(p_reservation_id) = '' THEN
    RAISE EXCEPTION 'p_user_id and p_reservation_id are required';
  END IF;

  -- Serialize all reservations, completions, and releases for this account so
  -- parallel bursts cannot race past the 10-per-IP or 50-account-wide caps,
  -- even on the very first attempt when no lockout row exists yet.
  PERFORM pg_advisory_xact_lock(hashtextextended('login_lockout:' || p_user_id, 0));

  -- Reclaim slots from crashed/timed-out requests
  DELETE FROM public."LoginAttemptReservation"
   WHERE "userId" = p_user_id
     AND "expiresAt" <= v_now;

  -- Check & auto-clear per-(userId, ipAddress) lockout row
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

  -- Check & auto-clear account-wide lockout row
  SELECT *
    INTO v_acct_row
    FROM public."LoginAccountLockout"
   WHERE "userId" = p_user_id
   FOR UPDATE;

  IF FOUND THEN
    IF (v_acct_row."lockoutUntil" IS NOT NULL AND v_acct_row."lockoutUntil" <= v_now)
       OR (v_acct_row."lockoutUntil" IS NULL AND v_acct_row."windowStart" + v_acct_window <= v_now) THEN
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

  -- Count active in-flight reservations
  SELECT COUNT(*)::INTEGER, MIN("expiresAt")
    INTO v_acct_reserved, v_earliest_acct_exp
    FROM public."LoginAttemptReservation"
   WHERE "userId" = p_user_id
     AND "expiresAt" > v_now;

  SELECT COUNT(*)::INTEGER, MIN("expiresAt")
    INTO v_ip_reserved, v_earliest_ip_exp
    FROM public."LoginAttemptReservation"
   WHERE "userId" = p_user_id
     AND "ipAddress" = v_ip
     AND "expiresAt" > v_now;

  -- Already-active hard lockouts
  IF v_ip_locked AND v_acct_locked THEN
    IF v_acct_retry > v_ip_retry THEN
      RETURN QUERY SELECT FALSE, 'account_wide'::TEXT, 'LOCKED'::TEXT, v_acct_retry, v_acct_until, v_ip_attempts, v_acct_attempts, v_ip_reserved, v_acct_reserved;
    ELSE
      RETURN QUERY SELECT FALSE, 'ip_and_account'::TEXT, 'LOCKED'::TEXT, v_ip_retry, v_ip_until, v_ip_attempts, v_acct_attempts, v_ip_reserved, v_acct_reserved;
    END IF;
    RETURN;
  ELSIF v_acct_locked THEN
    RETURN QUERY SELECT FALSE, 'account_wide'::TEXT, 'LOCKED'::TEXT, v_acct_retry, v_acct_until, v_ip_attempts, v_acct_attempts, v_ip_reserved, v_acct_reserved;
    RETURN;
  ELSIF v_ip_locked THEN
    RETURN QUERY SELECT FALSE, 'ip_and_account'::TEXT, 'LOCKED'::TEXT, v_ip_retry, v_ip_until, v_ip_attempts, v_acct_attempts, v_ip_reserved, v_acct_reserved;
    RETURN;
  END IF;

  -- Soft burst gate: refuse any attempt beyond 50 account-wide or 10 per-IP
  -- (confirmed failures + active in-flight leases) without locking legitimate
  -- callers out permanently before passwords are verified.
  IF (v_acct_attempts + v_acct_reserved) >= v_acct_max THEN
    RETURN QUERY SELECT
      FALSE,
      'account_wide'::TEXT,
      'IN_FLIGHT_LIMIT'::TEXT,
      GREATEST(1, COALESCE(CEIL(EXTRACT(EPOCH FROM (v_earliest_acct_exp - v_now)))::INTEGER, v_lease_secs)),
      NULL::TIMESTAMPTZ,
      v_ip_attempts,
      v_acct_attempts,
      v_ip_reserved,
      v_acct_reserved;
    RETURN;
  END IF;

  IF (v_ip_attempts + v_ip_reserved) >= v_max THEN
    RETURN QUERY SELECT
      FALSE,
      'ip_and_account'::TEXT,
      'IN_FLIGHT_LIMIT'::TEXT,
      GREATEST(1, COALESCE(CEIL(EXTRACT(EPOCH FROM (v_earliest_ip_exp - v_now)))::INTEGER, v_lease_secs)),
      NULL::TIMESTAMPTZ,
      v_ip_attempts,
      v_acct_attempts,
      v_ip_reserved,
      v_acct_reserved;
    RETURN;
  END IF;

  -- Reserve slot for this request (attempts 1..10 per IP, 1..50 account-wide)
  INSERT INTO public."LoginAttemptReservation" (
    "id", "userId", "ipAddress", "expiresAt", "createdAt"
  )
  VALUES (
    p_reservation_id,
    p_user_id,
    v_ip,
    v_now + make_interval(secs => v_lease_secs),
    v_now
  );

  RETURN QUERY SELECT
    TRUE,
    NULL::TEXT,
    NULL::TEXT,
    0,
    NULL::TIMESTAMPTZ,
    v_ip_attempts,
    v_acct_attempts,
    v_ip_reserved + 1,
    v_acct_reserved + 1;
END;
$$;

-- 2. Release a reservation without touching either failure counter (called on
--    successful login, blocked device, or unexpected error during password check).
CREATE OR REPLACE FUNCTION public.release_login_reservation(
  p_user_id TEXT,
  p_reservation_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_user_id IS NULL OR BTRIM(p_user_id) = '' THEN
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended('login_lockout:' || p_user_id, 0));

  DELETE FROM public."LoginAttemptReservation"
   WHERE "userId" = p_user_id
     AND ("id" = p_reservation_id OR "expiresAt" <= NOW());
END;
$$;

-- 3. Atomically release the reservation AND record a confirmed password failure.
CREATE OR REPLACE FUNCTION public.complete_login_failure(
  p_user_id TEXT,
  p_ip_address TEXT,
  p_reservation_id TEXT,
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
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('login_lockout:' || p_user_id, 0));

  DELETE FROM public."LoginAttemptReservation"
   WHERE "userId" = p_user_id
     AND ("id" = p_reservation_id OR "expiresAt" <= NOW());

  RETURN QUERY
  SELECT *
    FROM public.record_failed_login(
      p_user_id,
      p_ip_address,
      p_max_attempts,
      p_lockout_minutes,
      p_account_max_attempts,
      p_account_lockout_minutes,
      p_account_window_minutes
    );
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_login_attempt(TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_login_reservation(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_login_failure(TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.reserve_login_attempt(TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_login_reservation(TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.complete_login_failure(TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER) TO service_role;

COMMIT;
