-- Rollback for Task 5: Atomic Inventory Stock Locking & Idempotency Keys
-- Revert API/frontend code to pre-Task-5 version FIRST, then run this rollback SQL.
-- Untested against live PostgreSQL in this environment.
--
-- Note: Dropping "idempotencyKey" discards stored idempotency keys, while ALL
-- InventoryItem and InventoryTransaction rows are preserved intact.

BEGIN;

DROP FUNCTION IF EXISTS public.delete_inventory_items_locked(TEXT[]);
DROP FUNCTION IF EXISTS public.update_inventory_item_locked(TEXT, JSONB, BOOLEAN, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.create_inventory_item_with_stock(JSONB, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.record_inventory_stock_change(TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ);

ALTER TABLE public."InventoryTransaction"
  DROP CONSTRAINT IF EXISTS "InventoryTransaction_stock_nonneg";

ALTER TABLE public."InventoryItem"
  DROP CONSTRAINT IF EXISTS "InventoryItem_currentStock_nonneg";

DROP INDEX IF EXISTS public."InventoryItem_idempotencyKey_key";
ALTER TABLE public."InventoryItem" DROP COLUMN IF EXISTS "idempotencyKey";

DROP INDEX IF EXISTS public."InventoryTransaction_idempotencyKey_key";
ALTER TABLE public."InventoryTransaction" DROP COLUMN IF EXISTS "idempotencyKey";

COMMIT;
