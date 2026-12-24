-- Rollback for Task 6: Atomic Repair Payment Locking & Idempotency Key
-- Revert API/frontend code to pre-Task-6 version FIRST, then run this rollback SQL.
-- Untested against live PostgreSQL in this environment.
--
-- Note: Dropping "idempotencyKey" discards stored idempotency keys (payment rows
-- themselves are preserved). If you want to keep historical keys for audit,
-- comment out the ALTER TABLE ... DROP COLUMN line.

BEGIN;

DROP FUNCTION IF EXISTS public.delete_repairs_locked(TEXT[]);
DROP FUNCTION IF EXISTS public.update_repair_locked(TEXT, JSONB, BOOLEAN);
DROP FUNCTION IF EXISTS public.create_repair_with_payment(JSONB, TEXT, TEXT, TEXT, BOOLEAN);
DROP FUNCTION IF EXISTS public.record_repair_payment_adjustment(TEXT, TEXT, DOUBLE PRECISION, TEXT, TEXT, TEXT, TIMESTAMPTZ);
DROP FUNCTION IF EXISTS public.record_repair_payment(TEXT, TEXT, DOUBLE PRECISION, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ);

DROP INDEX IF EXISTS public."Payment_idempotencyKey_key";
ALTER TABLE public."Payment" DROP COLUMN IF EXISTS "idempotencyKey";

COMMIT;
