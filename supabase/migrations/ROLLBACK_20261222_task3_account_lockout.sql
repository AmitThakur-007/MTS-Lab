-- Rollback for Task 3: Atomic IP + Account & Temporary Account-Wide Login Lockout
-- Revert API code to pre-Task-3 patch BEFORE running this rollback.
-- Untested against live PostgreSQL in this environment.

BEGIN;

DROP FUNCTION IF EXISTS public.clear_login_lockout_for_user(TEXT);
DROP FUNCTION IF EXISTS public.reset_login_lockout(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.record_failed_login(TEXT, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.record_failed_login(TEXT, TEXT, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.check_login_lockout(TEXT, TEXT);
DROP TABLE IF EXISTS public."LoginAccountLockout";
DROP TABLE IF EXISTS public."LoginAttemptLockout";

COMMIT;
