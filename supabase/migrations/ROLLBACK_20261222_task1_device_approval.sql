-- Rollback for Task 1: Strict Device Approval Flow
-- Revert API code to pre-Task-1 patch BEFORE running this rollback.
-- Intentionally preserves all ApprovedDevice rows so approved/revoked states are never lost.
-- Untested against live PostgreSQL in this environment.

BEGIN;

DROP INDEX IF EXISTS public."ApprovedDevice_pending_idx";
DROP INDEX IF EXISTS public."ApprovedDevice_userId_deviceIdentifier_status_idx";

COMMIT;
