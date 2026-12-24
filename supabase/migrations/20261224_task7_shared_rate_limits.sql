-- Task 7: Shared Atomic PostgreSQL Rate Limit Store (service_role only)
-- Additive, idempotent migration. Apply BEFORE deploying updated API code.
-- Untested against live PostgreSQL in this environment (no local psql available).
--
-- Features:
--   1. Exact sliding-window hit timestamps stored in public."SharedRateLimit".
--   2. Per-(bucket, key) pg_advisory_xact_lock serializes concurrent bursts
--      across all serverless instances so parallel requests cannot race past limits.
--   3. Supports check-only inspection (for pair failure rate limits) and
--      short-window duplicate payload suppression (for /api/contact).
--   4. Opportunistic bounded cleanup on hot calls plus batch cleanup RPC
--      cleanup_expired_shared_rate_limits().
--   5. RLS enabled and all table/function privileges restricted strictly to service_role.

BEGIN;

CREATE TABLE IF NOT EXISTS public."SharedRateLimit" (
  "bucket" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "hits" BIGINT[] NOT NULL DEFAULT '{}'::BIGINT[],
  "lastMeta" TEXT NULL,
  "lastMetaAtMs" BIGINT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY ("bucket", "key")
);

CREATE INDEX IF NOT EXISTS "SharedRateLimit_expiresAt_idx"
  ON public."SharedRateLimit" ("expiresAt");

ALTER TABLE public."SharedRateLimit" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public."SharedRateLimit" FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public."SharedRateLimit" TO service_role;

CREATE OR REPLACE FUNCTION public.consume_shared_rate_limit(
  p_bucket TEXT,
  p_key TEXT,
  p_max_requests INTEGER,
  p_window_ms INTEGER,
  p_check_only BOOLEAN DEFAULT FALSE,
  p_dup_hash TEXT DEFAULT NULL,
  p_dup_window_ms INTEGER DEFAULT 0
)
RETURNS TABLE (
  allowed BOOLEAN,
  retry_after_seconds INTEGER,
  remaining INTEGER,
  is_duplicate BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_bucket TEXT := LEFT(COALESCE(NULLIF(BTRIM(p_bucket), ''), 'default'), 120);
  v_key TEXT := LEFT(COALESCE(NULLIF(BTRIM(p_key), ''), 'anonymous'), 256);
  v_max INTEGER := GREATEST(1, COALESCE(p_max_requests, 1));
  v_win_ms INTEGER := GREATEST(1000, COALESCE(p_window_ms, 60000));
  v_dup_win_ms INTEGER := GREATEST(0, COALESCE(p_dup_window_ms, 0));
  v_check_only BOOLEAN := COALESCE(p_check_only, FALSE);
  v_dup_hash TEXT := NULLIF(LEFT(BTRIM(COALESCE(p_dup_hash, '')), 128), '');
  v_now TIMESTAMPTZ := clock_timestamp();
  v_now_ms BIGINT := (EXTRACT(EPOCH FROM v_now) * 1000)::BIGINT;
  v_cutoff_ms BIGINT := v_now_ms - v_win_ms::BIGINT;
  v_row public."SharedRateLimit"%ROWTYPE;
  v_existing_found BOOLEAN := FALSE;
  v_recent BIGINT[] := '{}'::BIGINT[];
  v_count INTEGER := 0;
  v_oldest BIGINT;
  v_retry INTEGER := 0;
  v_ttl_ms BIGINT;
  v_expires TIMESTAMPTZ;
BEGIN
  -- Serialize concurrent first-hit inserts and sliding-window updates for this (bucket, key)
  PERFORM pg_advisory_xact_lock(hashtextextended('shared_rate_limit:' || v_bucket || ':' || v_key, 0));

  -- Opportunistically prune a small batch of expired entries to prevent unbounded growth
  DELETE FROM public."SharedRateLimit"
   WHERE ctid IN (
     SELECT ctid
       FROM public."SharedRateLimit"
      WHERE "expiresAt" <= v_now
      LIMIT 50
   );

  SELECT *
    INTO v_row
    FROM public."SharedRateLimit"
   WHERE "bucket" = v_bucket
     AND "key" = v_key
   FOR UPDATE;

  v_existing_found := FOUND;

  IF v_existing_found AND v_row."hits" IS NOT NULL THEN
    SELECT COALESCE(ARRAY_AGG(h ORDER BY h ASC), '{}'::BIGINT[])
      INTO v_recent
      FROM UNNEST(v_row."hits") AS h
     WHERE h > v_cutoff_ms;
  END IF;

  v_count := COALESCE(array_length(v_recent, 1), 0);

  -- Optional duplicate payload suppression within v_dup_win_ms (e.g. /api/contact 60s guard)
  IF v_dup_hash IS NOT NULL
     AND v_dup_win_ms > 0
     AND v_existing_found
     AND v_row."lastMeta" = v_dup_hash
     AND v_row."lastMetaAtMs" IS NOT NULL
     AND (v_now_ms - v_row."lastMetaAtMs") < v_dup_win_ms::BIGINT THEN
    v_retry := GREATEST(
      1,
      CEIL(((v_row."lastMetaAtMs" + v_dup_win_ms::BIGINT) - v_now_ms)::DOUBLE PRECISION / 1000.0)::INTEGER
    );
    RETURN QUERY SELECT FALSE, v_retry, GREATEST(0, v_max - v_count), TRUE;
    RETURN;
  END IF;

  IF v_count >= v_max THEN
    v_oldest := v_recent[1];
    v_retry := GREATEST(
      1,
      CEIL(((v_oldest + v_win_ms::BIGINT) - v_now_ms)::DOUBLE PRECISION / 1000.0)::INTEGER
    );
    IF v_existing_found THEN
      UPDATE public."SharedRateLimit"
         SET "hits" = v_recent,
             "updatedAt" = v_now
       WHERE "bucket" = v_bucket
         AND "key" = v_key;
    END IF;
    RETURN QUERY SELECT FALSE, v_retry, 0, FALSE;
    RETURN;
  END IF;

  IF v_check_only THEN
    RETURN QUERY SELECT TRUE, 0, GREATEST(0, v_max - v_count), FALSE;
    RETURN;
  END IF;

  v_recent := array_append(v_recent, v_now_ms);
  v_count := COALESCE(array_length(v_recent, 1), 0);
  v_ttl_ms := GREATEST(v_win_ms, v_dup_win_ms)::BIGINT + 60000;
  v_expires := v_now + make_interval(secs => CEIL(v_ttl_ms::DOUBLE PRECISION / 1000.0)::INTEGER);

  INSERT INTO public."SharedRateLimit" (
    "bucket",
    "key",
    "hits",
    "lastMeta",
    "lastMetaAtMs",
    "expiresAt",
    "updatedAt"
  )
  VALUES (
    v_bucket,
    v_key,
    v_recent,
    COALESCE(v_dup_hash, CASE WHEN v_existing_found THEN v_row."lastMeta" ELSE NULL END),
    CASE
      WHEN v_dup_hash IS NOT NULL THEN v_now_ms
      WHEN v_existing_found THEN v_row."lastMetaAtMs"
      ELSE NULL
    END,
    v_expires,
    v_now
  )
  ON CONFLICT ("bucket", "key") DO UPDATE
     SET "hits" = EXCLUDED."hits",
         "lastMeta" = EXCLUDED."lastMeta",
         "lastMetaAtMs" = EXCLUDED."lastMetaAtMs",
         "expiresAt" = GREATEST(public."SharedRateLimit"."expiresAt", EXCLUDED."expiresAt"),
         "updatedAt" = EXCLUDED."updatedAt";

  RETURN QUERY SELECT TRUE, 0, GREATEST(0, v_max - v_count), FALSE;
END;
$$;

CREATE OR REPLACE FUNCTION public.cleanup_expired_shared_rate_limits(
  p_batch_limit INTEGER DEFAULT 5000
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_limit INTEGER := LEAST(50000, GREATEST(1, COALESCE(p_batch_limit, 5000)));
  v_now TIMESTAMPTZ := clock_timestamp();
  v_deleted INTEGER := 0;
BEGIN
  DELETE FROM public."SharedRateLimit"
   WHERE ctid IN (
     SELECT ctid
       FROM public."SharedRateLimit"
      WHERE "expiresAt" <= v_now
      LIMIT v_limit
   );
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$$;

REVOKE ALL ON FUNCTION public.consume_shared_rate_limit(TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_shared_rate_limit(TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, TEXT, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.cleanup_expired_shared_rate_limits(INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_expired_shared_rate_limits(INTEGER) TO service_role;

COMMIT;
