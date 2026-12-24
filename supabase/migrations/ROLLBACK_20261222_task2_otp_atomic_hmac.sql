-- Rollback for Task 2: Atomic OTP Verification & Cross-Code Limits
-- Revert API code to pre-Task-2 patch BEFORE running this rollback.
-- Untested against live PostgreSQL in this environment.

BEGIN;

DROP FUNCTION IF EXISTS public.resend_otp_atomic(TEXT, TEXT, TEXT, TIMESTAMPTZ, INTEGER, INTEGER, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.verify_and_consume_otp(TEXT, TEXT, TEXT, TEXT, TEXT, INTEGER, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public.check_and_record_otp_issue(TEXT, TEXT, INTEGER, INTEGER, INTEGER);
DROP FUNCTION IF EXISTS public._otp_hash_equals(TEXT, TEXT);
DROP TABLE IF EXISTS public."OTPUserLimit";

COMMIT;
