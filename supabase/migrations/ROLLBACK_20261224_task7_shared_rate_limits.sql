-- Rollback for Task 7: Remove SharedRateLimit table and atomic rate-limit RPCs

BEGIN;

DROP FUNCTION IF EXISTS public.cleanup_expired_shared_rate_limits(INTEGER);
DROP FUNCTION IF EXISTS public.consume_shared_rate_limit(TEXT, TEXT, INTEGER, INTEGER, BOOLEAN, TEXT, INTEGER);
DROP TABLE IF EXISTS public."SharedRateLimit";

COMMIT;
