-- Rollback for 20261223_task3_lockout_reserve.sql
-- Restore previous API code FIRST, then run this rollback SQL.
-- Leaves Task 3's LoginAttemptLockout and LoginAccountLockout tables and RPCs intact.

BEGIN;

DROP FUNCTION IF EXISTS public.complete_login_failure(TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.release_login_reservation(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.reserve_login_attempt(TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER);

DROP INDEX IF EXISTS public."LoginAttemptReservation_userId_expires_idx";
DROP INDEX IF EXISTS public."LoginAttemptReservation_userId_ip_expires_idx";
DROP TABLE IF EXISTS public."LoginAttemptReservation";

COMMIT;
