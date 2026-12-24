-- Task 5: Atomic Inventory Stock Locking, Idempotency Keys & Safe Inventory Writers
-- Additive, idempotent migration. Apply BEFORE deploying updated API code.
-- Untested against live PostgreSQL in this environment (no local psql available).
--
-- What this migration does:
--   1. Adds nullable "idempotencyKey" TEXT to public."InventoryTransaction" and
--      public."InventoryItem" with partial unique indexes (WHERE "idempotencyKey"
--      IS NOT NULL) so legacy rows and old browser tabs without a key keep working.
--   2. Adds NOT VALID non-negative CHECK constraints on "InventoryItem"."currentStock"
--      and "InventoryTransaction" stock/quantity columns so migration never fails on
--      pre-existing dirty data while blocking any new negative writes immediately.
--   3. Ensures RLS remains enabled on public."InventoryItem" and
--      public."InventoryTransaction".
--   4. Adds service_role-only SECURITY DEFINER RPCs (SET search_path = public, pg_temp):
--        - public.record_inventory_stock_change(...)
--        - public.create_inventory_item_with_stock(...)
--        - public.update_inventory_item_locked(...)
--        - public.delete_inventory_items_locked(...)
--   5. Every stock mutation locks public."InventoryItem" FOR UPDATE (sorted ORDER BY
--      "id" for deletes to prevent deadlocks), re-checks idempotencyKey AFTER the
--      row lock, rejects negative stock, and writes InventoryItem + ledger row
--      in one transaction.

BEGIN;

-- 1. Idempotency key columns + partial unique indexes (NULL allowed for legacy/old tabs)
ALTER TABLE public."InventoryTransaction"
  ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "InventoryTransaction_idempotencyKey_key"
  ON public."InventoryTransaction" ("idempotencyKey")
  WHERE "idempotencyKey" IS NOT NULL;

ALTER TABLE public."InventoryItem"
  ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "InventoryItem_idempotencyKey_key"
  ON public."InventoryItem" ("idempotencyKey")
  WHERE "idempotencyKey" IS NOT NULL;

-- 2. Defense-in-depth non-negative constraints (NOT VALID so dirty legacy rows do not block deploy)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'InventoryItem_currentStock_nonneg'
      AND conrelid = 'public."InventoryItem"'::regclass
  ) THEN
    ALTER TABLE public."InventoryItem"
      ADD CONSTRAINT "InventoryItem_currentStock_nonneg"
      CHECK ("currentStock" >= 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'InventoryTransaction_stock_nonneg'
      AND conrelid = 'public."InventoryTransaction"'::regclass
  ) THEN
    ALTER TABLE public."InventoryTransaction"
      ADD CONSTRAINT "InventoryTransaction_stock_nonneg"
      CHECK ("previousStock" >= 0 AND "newStock" >= 0 AND "quantity" >= 0) NOT VALID;
  END IF;
END;
$$;

-- Ensure existing RLS remains enforced (idempotent no-op if already enabled)
ALTER TABLE public."InventoryItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."InventoryTransaction" ENABLE ROW LEVEL SECURITY;

-- 3. Atomic stock change recorder (STOCK_IN, STOCK_OUT, STOCK_ADJUSTMENT)
--    - Locks InventoryItem row FOR UPDATE
--    - Re-checks idempotencyKey AFTER acquiring the lock (and handles unique_violation)
--    - Rejects negative resulting stock (INSUFFICIENT_STOCK / INVALID_INPUT)
--    - Writes InventoryItem.currentStock and InventoryTransaction in one transaction
--    - Preserves STOCK_ADJUSTMENT quantity = ABS(newStock - previousStock)
CREATE OR REPLACE FUNCTION public.record_inventory_stock_change(
  p_item_id TEXT,
  p_tx_id TEXT,
  p_mode TEXT,
  p_quantity INTEGER,
  p_reason TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_repair_number TEXT DEFAULT NULL,
  p_repair_id TEXT DEFAULT NULL,
  p_performed_by_id TEXT DEFAULT NULL,
  p_performed_by_name TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_created_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE (
  outcome TEXT,
  item JSONB,
  transaction_id TEXT,
  previous_stock INTEGER,
  new_stock INTEGER,
  delta INTEGER,
  tx_type TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET TimeZone = 'UTC'
AS $$
DECLARE
  v_now TIMESTAMPTZ := COALESCE(p_created_at, NOW());
  v_idem_key TEXT := NULLIF(BTRIM(COALESCE(p_idempotency_key, '')), '');
  v_mode TEXT := UPPER(BTRIM(COALESCE(p_mode, '')));
  v_reason TEXT := NULLIF(BTRIM(COALESCE(p_reason, '')), '');
  v_repair_number TEXT := NULLIF(BTRIM(COALESCE(p_repair_number, '')), '');
  v_repair_id TEXT := NULLIF(BTRIM(COALESCE(p_repair_id, '')), '');
  v_item public."InventoryItem"%ROWTYPE;
  v_updated_item public."InventoryItem"%ROWTYPE;
  v_existing_tx public."InventoryTransaction"%ROWTYPE;
  v_replay_item public."InventoryItem"%ROWTYPE;
  v_prev_stock INTEGER;
  v_new_stock INTEGER;
  v_tx_qty INTEGER;
  v_is_match BOOLEAN;
BEGIN
  -- Input validation
  IF p_item_id IS NULL OR BTRIM(p_item_id) = ''
     OR p_tx_id IS NULL OR BTRIM(p_tx_id) = '' THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT,
      NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_mode NOT IN ('STOCK_IN', 'STOCK_OUT', 'STOCK_ADJUSTMENT') THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT,
      NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF p_quantity IS NULL THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT,
      NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_mode IN ('STOCK_IN', 'STOCK_OUT') AND p_quantity <= 0 THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT,
      NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_mode = 'STOCK_ADJUSTMENT' AND p_quantity < 0 THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT,
      NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_idem_key IS NOT NULL AND LENGTH(v_idem_key) > 128 THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT,
      NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Fast-path idempotency check for sequential retries
  IF v_idem_key IS NOT NULL THEN
    SELECT * INTO v_existing_tx
    FROM public."InventoryTransaction"
    WHERE "idempotencyKey" = v_idem_key
    LIMIT 1;

    IF FOUND THEN
      v_is_match := (
        v_existing_tx."itemId" = p_item_id
        AND v_existing_tx."type" = v_mode
        AND (
          (v_mode IN ('STOCK_IN', 'STOCK_OUT') AND v_existing_tx."quantity" = p_quantity)
          OR (v_mode = 'STOCK_ADJUSTMENT' AND v_existing_tx."newStock" = p_quantity)
        )
      );

      IF NOT v_is_match THEN
        RETURN QUERY SELECT
          'IDEMPOTENCY_CONFLICT'::TEXT, NULL::JSONB, v_existing_tx."id",
          v_existing_tx."previousStock", v_existing_tx."newStock",
          (v_existing_tx."newStock" - v_existing_tx."previousStock"),
          v_existing_tx."type", v_existing_tx."createdAt"::TIMESTAMPTZ;
        RETURN;
      END IF;

      SELECT * INTO v_replay_item
      FROM public."InventoryItem"
      WHERE "id" = v_existing_tx."itemId";

      RETURN QUERY SELECT
        'IDEMPOTENT_REPLAY'::TEXT,
        CASE WHEN FOUND THEN to_jsonb(v_replay_item) ELSE NULL::JSONB END,
        v_existing_tx."id",
        v_existing_tx."previousStock",
        v_existing_tx."newStock",
        (v_existing_tx."newStock" - v_existing_tx."previousStock"),
        v_existing_tx."type",
        v_existing_tx."createdAt"::TIMESTAMPTZ;
      RETURN;
    END IF;
  END IF;

  -- Lock InventoryItem row FOR UPDATE to serialize concurrent stock ops, edits, and deletes
  SELECT * INTO v_item
  FROM public."InventoryItem"
  WHERE "id" = p_item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      'NOT_FOUND'::TEXT, NULL::JSONB, NULL::TEXT,
      NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Re-check idempotencyKey AFTER acquiring the InventoryItem row lock
  IF v_idem_key IS NOT NULL THEN
    SELECT * INTO v_existing_tx
    FROM public."InventoryTransaction"
    WHERE "idempotencyKey" = v_idem_key
    LIMIT 1;

    IF FOUND THEN
      v_is_match := (
        v_existing_tx."itemId" = p_item_id
        AND v_existing_tx."type" = v_mode
        AND (
          (v_mode IN ('STOCK_IN', 'STOCK_OUT') AND v_existing_tx."quantity" = p_quantity)
          OR (v_mode = 'STOCK_ADJUSTMENT' AND v_existing_tx."newStock" = p_quantity)
        )
      );

      IF NOT v_is_match THEN
        RETURN QUERY SELECT
          'IDEMPOTENCY_CONFLICT'::TEXT, NULL::JSONB, v_existing_tx."id",
          v_existing_tx."previousStock", v_existing_tx."newStock",
          (v_existing_tx."newStock" - v_existing_tx."previousStock"),
          v_existing_tx."type", v_existing_tx."createdAt"::TIMESTAMPTZ;
        RETURN;
      END IF;

      RETURN QUERY SELECT
        'IDEMPOTENT_REPLAY'::TEXT,
        to_jsonb(v_item),
        v_existing_tx."id",
        v_existing_tx."previousStock",
        v_existing_tx."newStock",
        (v_existing_tx."newStock" - v_existing_tx."previousStock"),
        v_existing_tx."type",
        v_existing_tx."createdAt"::TIMESTAMPTZ;
      RETURN;
    END IF;
  END IF;

  v_prev_stock := COALESCE(v_item."currentStock", 0);

  IF v_mode = 'STOCK_IN' THEN
    IF v_prev_stock < 0 THEN
      RETURN QUERY SELECT
        'INVALID_INPUT'::TEXT, to_jsonb(v_item), NULL::TEXT,
        v_prev_stock, NULL::INTEGER, NULL::INTEGER, v_mode, NULL::TIMESTAMPTZ;
      RETURN;
    END IF;
    v_new_stock := v_prev_stock + p_quantity;
    v_tx_qty := p_quantity;
  ELSIF v_mode = 'STOCK_OUT' THEN
    IF v_prev_stock < p_quantity THEN
      RETURN QUERY SELECT
        'INSUFFICIENT_STOCK'::TEXT, to_jsonb(v_item), NULL::TEXT,
        v_prev_stock, v_prev_stock, 0, v_mode, NULL::TIMESTAMPTZ;
      RETURN;
    END IF;
    v_new_stock := v_prev_stock - p_quantity;
    v_tx_qty := p_quantity;
  ELSE
    v_new_stock := p_quantity;
    v_tx_qty := ABS(v_new_stock - v_prev_stock);
  END IF;

  IF v_new_stock < 0 THEN
    RETURN QUERY SELECT
      'INSUFFICIENT_STOCK'::TEXT, to_jsonb(v_item), NULL::TEXT,
      v_prev_stock, v_prev_stock, 0, v_mode, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Insert ledger row first inside this transaction so a unique_violation on
  -- idempotencyKey aborts before updating InventoryItem (all atomic in one TX).
  BEGIN
    INSERT INTO public."InventoryTransaction" (
      "id", "itemId", "type", "quantity", "previousStock", "newStock",
      "reason", "repairNumber", "repairId", "notes",
      "performedById", "performedByName", "idempotencyKey", "createdAt"
    ) VALUES (
      p_tx_id, p_item_id, v_mode, v_tx_qty, v_prev_stock, v_new_stock,
      v_reason, v_repair_number, v_repair_id, p_notes,
      p_performed_by_id, p_performed_by_name, v_idem_key, v_now
    );
  EXCEPTION WHEN unique_violation THEN
    IF v_idem_key IS NOT NULL THEN
      SELECT * INTO v_existing_tx
      FROM public."InventoryTransaction"
      WHERE "idempotencyKey" = v_idem_key
      LIMIT 1;

      IF FOUND THEN
        v_is_match := (
          v_existing_tx."itemId" = p_item_id
          AND v_existing_tx."type" = v_mode
          AND (
            (v_mode IN ('STOCK_IN', 'STOCK_OUT') AND v_existing_tx."quantity" = p_quantity)
            OR (v_mode = 'STOCK_ADJUSTMENT' AND v_existing_tx."newStock" = p_quantity)
          )
        );

        IF NOT v_is_match THEN
          RETURN QUERY SELECT
            'IDEMPOTENCY_CONFLICT'::TEXT, NULL::JSONB, v_existing_tx."id",
            v_existing_tx."previousStock", v_existing_tx."newStock",
            (v_existing_tx."newStock" - v_existing_tx."previousStock"),
            v_existing_tx."type", v_existing_tx."createdAt"::TIMESTAMPTZ;
          RETURN;
        END IF;

        RETURN QUERY SELECT
          'IDEMPOTENT_REPLAY'::TEXT,
          to_jsonb(v_item),
          v_existing_tx."id",
          v_existing_tx."previousStock",
          v_existing_tx."newStock",
          (v_existing_tx."newStock" - v_existing_tx."previousStock"),
          v_existing_tx."type",
          v_existing_tx."createdAt"::TIMESTAMPTZ;
        RETURN;
      END IF;
    END IF;
    RAISE;
  END;

  UPDATE public."InventoryItem"
  SET "currentStock" = v_new_stock,
      "updatedAt" = v_now
  WHERE "id" = p_item_id
  RETURNING * INTO v_updated_item;

  RETURN QUERY SELECT
    'APPLIED'::TEXT,
    to_jsonb(v_updated_item),
    p_tx_id,
    v_prev_stock,
    v_new_stock,
    (v_new_stock - v_prev_stock),
    v_mode,
    v_now;
END;
$$;

-- 4. Atomic inventory item creation with optional initial STOCK_IN ledger row
--    Uses InventoryItem."idempotencyKey" so retries never create duplicate items
--    even when initialStock = 0.
CREATE OR REPLACE FUNCTION public.create_inventory_item_with_stock(
  p_item JSONB,
  p_tx_id TEXT,
  p_performed_by_id TEXT DEFAULT NULL,
  p_performed_by_name TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS TABLE (
  outcome TEXT,
  item JSONB,
  transaction_id TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET TimeZone = 'UTC'
AS $$
DECLARE
  v_now TIMESTAMPTZ := COALESCE((p_item->>'createdAt')::TIMESTAMPTZ, NOW());
  v_updated_at TIMESTAMPTZ := COALESCE((p_item->>'updatedAt')::TIMESTAMPTZ, v_now);
  v_idem_key TEXT := NULLIF(BTRIM(COALESCE(p_idempotency_key, '')), '');
  v_id TEXT := NULLIF(BTRIM(COALESCE(p_item->>'id', '')), '');
  v_name TEXT := NULLIF(BTRIM(COALESCE(p_item->>'name', '')), '');
  v_sku TEXT := NULLIF(BTRIM(COALESCE(p_item->>'sku', '')), '');
  v_status TEXT := UPPER(BTRIM(COALESCE(p_item->>'status', 'ACTIVE')));
  v_initial_stock INTEGER;
  v_min_stock INTEGER;
  v_max_stock INTEGER;
  v_purchase_price DOUBLE PRECISION;
  v_selling_price DOUBLE PRECISION;
  v_existing public."InventoryItem"%ROWTYPE;
  v_created public."InventoryItem"%ROWTYPE;
  v_tx_id TEXT := NULL;
BEGIN
  IF p_item IS NULL OR v_id IS NULL OR v_name IS NULL THEN
    RETURN QUERY SELECT 'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT;
    RETURN;
  END IF;

  IF v_idem_key IS NOT NULL AND LENGTH(v_idem_key) > 128 THEN
    RETURN QUERY SELECT 'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT;
    RETURN;
  END IF;

  BEGIN
    v_initial_stock := COALESCE((p_item->>'currentStock')::INTEGER, 0);
    v_min_stock := COALESCE((p_item->>'minStockLevel')::INTEGER, 5);
    v_max_stock := CASE
      WHEN p_item ? 'maxStockLevel' AND NULLIF(BTRIM(COALESCE(p_item->>'maxStockLevel', '')), '') IS NOT NULL
        THEN (p_item->>'maxStockLevel')::INTEGER
      ELSE NULL
    END;
    v_purchase_price := CASE
      WHEN p_item ? 'purchasePrice' AND NULLIF(BTRIM(COALESCE(p_item->>'purchasePrice', '')), '') IS NOT NULL
        THEN (p_item->>'purchasePrice')::DOUBLE PRECISION
      ELSE NULL
    END;
    v_selling_price := CASE
      WHEN p_item ? 'sellingPrice' AND NULLIF(BTRIM(COALESCE(p_item->>'sellingPrice', '')), '') IS NOT NULL
        THEN (p_item->>'sellingPrice')::DOUBLE PRECISION
      ELSE NULL
    END;
  EXCEPTION WHEN OTHERS THEN
    RETURN QUERY SELECT 'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT;
    RETURN;
  END;

  IF v_initial_stock < 0 OR v_min_stock < 0 OR (v_max_stock IS NOT NULL AND v_max_stock < 0) THEN
    RETURN QUERY SELECT 'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT;
    RETURN;
  END IF;

  IF (v_purchase_price IS NOT NULL AND v_purchase_price < 0)
     OR (v_selling_price IS NOT NULL AND v_selling_price < 0) THEN
    RETURN QUERY SELECT 'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT;
    RETURN;
  END IF;

  IF v_idem_key IS NOT NULL THEN
    SELECT * INTO v_existing
    FROM public."InventoryItem"
    WHERE "idempotencyKey" = v_idem_key
    LIMIT 1;

    IF FOUND THEN
      IF v_existing."name" <> v_name
         OR COALESCE(v_existing."currentStock", 0) <> v_initial_stock
         OR COALESCE(v_existing."brand", '') <> COALESCE(NULLIF(BTRIM(COALESCE(p_item->>'brand', '')), ''), '') THEN
        RETURN QUERY SELECT 'IDEMPOTENCY_CONFLICT'::TEXT, to_jsonb(v_existing), NULL::TEXT;
        RETURN;
      END IF;
      RETURN QUERY SELECT 'IDEMPOTENT_REPLAY'::TEXT, to_jsonb(v_existing), NULL::TEXT;
      RETURN;
    END IF;
  END IF;

  BEGIN
    INSERT INTO public."InventoryItem" (
      "id", "name", "brand", "model", "sku", "category", "subcategory",
      "compatibility", "unit", "currentStock", "minStockLevel", "maxStockLevel",
      "purchasePrice", "sellingPrice", "supplier", "storageLocation",
      "description", "notes", "imageUrl", "status", "createdById",
      "idempotencyKey", "createdAt", "updatedAt"
    ) VALUES (
      v_id,
      v_name,
      NULLIF(BTRIM(COALESCE(p_item->>'brand', '')), ''),
      NULLIF(BTRIM(COALESCE(p_item->>'model', '')), ''),
      v_sku,
      COALESCE(NULLIF(BTRIM(COALESCE(p_item->>'category', '')), ''), 'Spare Parts'),
      NULLIF(BTRIM(COALESCE(p_item->>'subcategory', '')), ''),
      NULLIF(BTRIM(COALESCE(p_item->>'compatibility', '')), ''),
      COALESCE(NULLIF(BTRIM(COALESCE(p_item->>'unit', '')), ''), 'Piece'),
      v_initial_stock,
      v_min_stock,
      v_max_stock,
      v_purchase_price,
      v_selling_price,
      NULLIF(BTRIM(COALESCE(p_item->>'supplier', '')), ''),
      NULLIF(BTRIM(COALESCE(p_item->>'storageLocation', '')), ''),
      NULLIF(BTRIM(COALESCE(p_item->>'description', '')), ''),
      NULLIF(BTRIM(COALESCE(p_item->>'notes', '')), ''),
      NULLIF(BTRIM(COALESCE(p_item->>'imageUrl', '')), ''),
      v_status,
      NULLIF(BTRIM(COALESCE(p_item->>'createdById', '')), ''),
      v_idem_key,
      v_now,
      v_updated_at
    )
    RETURNING * INTO v_created;
  EXCEPTION WHEN unique_violation THEN
    IF v_idem_key IS NOT NULL THEN
      SELECT * INTO v_existing
      FROM public."InventoryItem"
      WHERE "idempotencyKey" = v_idem_key
      LIMIT 1;

      IF FOUND THEN
        IF v_existing."name" <> v_name
           OR COALESCE(v_existing."currentStock", 0) <> v_initial_stock
           OR COALESCE(v_existing."brand", '') <> COALESCE(NULLIF(BTRIM(COALESCE(p_item->>'brand', '')), ''), '') THEN
          RETURN QUERY SELECT 'IDEMPOTENCY_CONFLICT'::TEXT, to_jsonb(v_existing), NULL::TEXT;
          RETURN;
        END IF;
        RETURN QUERY SELECT 'IDEMPOTENT_REPLAY'::TEXT, to_jsonb(v_existing), NULL::TEXT;
        RETURN;
      END IF;
    END IF;
    RETURN QUERY SELECT 'DUPLICATE_SKU'::TEXT, NULL::JSONB, NULL::TEXT;
    RETURN;
  END;

  IF v_initial_stock > 0 THEN
    IF p_tx_id IS NULL OR BTRIM(p_tx_id) = '' THEN
      RAISE EXCEPTION 'Transaction ID is required when initialStock > 0';
    END IF;
    v_tx_id := p_tx_id;
    INSERT INTO public."InventoryTransaction" (
      "id", "itemId", "type", "quantity", "previousStock", "newStock",
      "reason", "performedById", "performedByName", "createdAt"
    ) VALUES (
      v_tx_id, v_created."id", 'STOCK_IN', v_initial_stock, 0, v_initial_stock,
      'Initial Stock Setup', p_performed_by_id, p_performed_by_name, v_now
    );
  END IF;

  RETURN QUERY SELECT 'CREATED'::TEXT, to_jsonb(v_created), v_tx_id;
END;
$$;

-- 5. Atomic inventory item update with strict column allowlist
--    Locks InventoryItem row FOR UPDATE; if currentStock is explicitly changed,
--    updates stock AND records a STOCK_ADJUSTMENT ledger row in the same TX.
CREATE OR REPLACE FUNCTION public.update_inventory_item_locked(
  p_item_id TEXT,
  p_updates JSONB,
  p_has_stock_change BOOLEAN DEFAULT FALSE,
  p_new_stock INTEGER DEFAULT NULL,
  p_tx_id TEXT DEFAULT NULL,
  p_performed_by_id TEXT DEFAULT NULL,
  p_performed_by_name TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_reason TEXT DEFAULT 'Updated via Item Edit'
)
RETURNS TABLE (
  outcome TEXT,
  item JSONB,
  transaction_id TEXT,
  previous_stock INTEGER,
  new_stock INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET TimeZone = 'UTC'
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_idem_key TEXT := NULLIF(BTRIM(COALESCE(p_idempotency_key, '')), '');
  v_reason TEXT := COALESCE(NULLIF(BTRIM(COALESCE(p_reason, '')), ''), 'Updated via Item Edit');
  v_item public."InventoryItem"%ROWTYPE;
  v_updated public."InventoryItem"%ROWTYPE;
  v_existing_tx public."InventoryTransaction"%ROWTYPE;
  v_prev_stock INTEGER;
  v_next_stock INTEGER;
  v_tx_id TEXT := NULL;
  v_status TEXT;
BEGIN
  IF p_item_id IS NULL OR BTRIM(p_item_id) = '' THEN
    RETURN QUERY SELECT 'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT, NULL::INTEGER, NULL::INTEGER;
    RETURN;
  END IF;

  IF v_idem_key IS NOT NULL AND LENGTH(v_idem_key) > 128 THEN
    RETURN QUERY SELECT 'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT, NULL::INTEGER, NULL::INTEGER;
    RETURN;
  END IF;

  IF p_has_stock_change AND (p_new_stock IS NULL OR p_new_stock < 0) THEN
    RETURN QUERY SELECT 'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT, NULL::INTEGER, NULL::INTEGER;
    RETURN;
  END IF;

  IF p_updates IS NOT NULL AND p_updates ? 'status' THEN
    v_status := UPPER(BTRIM(COALESCE(p_updates->>'status', '')));
    IF v_status NOT IN ('ACTIVE', 'ARCHIVED', 'INACTIVE', 'OUT_OF_STOCK') THEN
      RETURN QUERY SELECT 'INVALID_INPUT'::TEXT, NULL::JSONB, NULL::TEXT, NULL::INTEGER, NULL::INTEGER;
      RETURN;
    END IF;
  END IF;

  -- Lock InventoryItem row FOR UPDATE
  SELECT * INTO v_item
  FROM public."InventoryItem"
  WHERE "id" = p_item_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'NOT_FOUND'::TEXT, NULL::JSONB, NULL::TEXT, NULL::INTEGER, NULL::INTEGER;
    RETURN;
  END IF;

  -- Re-check idempotencyKey AFTER acquiring the lock
  IF p_has_stock_change AND v_idem_key IS NOT NULL THEN
    SELECT * INTO v_existing_tx
    FROM public."InventoryTransaction"
    WHERE "idempotencyKey" = v_idem_key
    LIMIT 1;

    IF FOUND THEN
      IF v_existing_tx."itemId" <> p_item_id
         OR v_existing_tx."type" <> 'STOCK_ADJUSTMENT'
         OR v_existing_tx."newStock" <> p_new_stock THEN
        RETURN QUERY SELECT
          'IDEMPOTENCY_CONFLICT'::TEXT, to_jsonb(v_item), v_existing_tx."id",
          v_existing_tx."previousStock", v_existing_tx."newStock";
        RETURN;
      END IF;
      RETURN QUERY SELECT
        'IDEMPOTENT_REPLAY'::TEXT, to_jsonb(v_item), v_existing_tx."id",
        v_existing_tx."previousStock", v_existing_tx."newStock";
      RETURN;
    END IF;
  END IF;

  v_prev_stock := COALESCE(v_item."currentStock", 0);
  v_next_stock := CASE WHEN p_has_stock_change THEN p_new_stock ELSE v_prev_stock END;

  -- Insert ledger row BEFORE updating InventoryItem when stock changed so any
  -- unique_violation on idempotencyKey leaves InventoryItem untouched.
  IF p_has_stock_change AND v_next_stock <> v_prev_stock THEN
    IF p_tx_id IS NULL OR BTRIM(p_tx_id) = '' THEN
      RAISE EXCEPTION 'Transaction ID is required for stock adjustment';
    END IF;
    v_tx_id := p_tx_id;
    BEGIN
      INSERT INTO public."InventoryTransaction" (
        "id", "itemId", "type", "quantity", "previousStock", "newStock",
        "reason", "performedById", "performedByName", "idempotencyKey", "createdAt"
      ) VALUES (
        v_tx_id, p_item_id, 'STOCK_ADJUSTMENT', ABS(v_next_stock - v_prev_stock),
        v_prev_stock, v_next_stock, v_reason, p_performed_by_id, p_performed_by_name,
        v_idem_key, v_now
      );
    EXCEPTION WHEN unique_violation THEN
      IF v_idem_key IS NOT NULL THEN
        SELECT * INTO v_existing_tx
        FROM public."InventoryTransaction"
        WHERE "idempotencyKey" = v_idem_key
        LIMIT 1;
        IF FOUND THEN
          IF v_existing_tx."itemId" <> p_item_id
             OR v_existing_tx."type" <> 'STOCK_ADJUSTMENT'
             OR v_existing_tx."newStock" <> p_new_stock THEN
            RETURN QUERY SELECT
              'IDEMPOTENCY_CONFLICT'::TEXT, to_jsonb(v_item), v_existing_tx."id",
              v_existing_tx."previousStock", v_existing_tx."newStock";
            RETURN;
          END IF;
          RETURN QUERY SELECT
            'IDEMPOTENT_REPLAY'::TEXT, to_jsonb(v_item), v_existing_tx."id",
            v_existing_tx."previousStock", v_existing_tx."newStock";
          RETURN;
        END IF;
      END IF;
      RAISE;
    END;
  END IF;

  UPDATE public."InventoryItem"
  SET
    "name" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'name' THEN NULLIF(BTRIM(COALESCE(p_updates->>'name', '')), '') ELSE "name" END,
    "brand" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'brand' THEN NULLIF(BTRIM(COALESCE(p_updates->>'brand', '')), '') ELSE "brand" END,
    "model" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'model' THEN NULLIF(BTRIM(COALESCE(p_updates->>'model', '')), '') ELSE "model" END,
    "sku" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'sku' THEN NULLIF(BTRIM(COALESCE(p_updates->>'sku', '')), '') ELSE "sku" END,
    "category" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'category' THEN COALESCE(NULLIF(BTRIM(COALESCE(p_updates->>'category', '')), ''), "category") ELSE "category" END,
    "subcategory" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'subcategory' THEN NULLIF(BTRIM(COALESCE(p_updates->>'subcategory', '')), '') ELSE "subcategory" END,
    "compatibility" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'compatibility' THEN NULLIF(BTRIM(COALESCE(p_updates->>'compatibility', '')), '') ELSE "compatibility" END,
    "unit" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'unit' THEN COALESCE(NULLIF(BTRIM(COALESCE(p_updates->>'unit', '')), ''), "unit") ELSE "unit" END,
    "supplier" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'supplier' THEN NULLIF(BTRIM(COALESCE(p_updates->>'supplier', '')), '') ELSE "supplier" END,
    "storageLocation" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'storageLocation' THEN NULLIF(BTRIM(COALESCE(p_updates->>'storageLocation', '')), '') ELSE "storageLocation" END,
    "description" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'description' THEN NULLIF(BTRIM(COALESCE(p_updates->>'description', '')), '') ELSE "description" END,
    "notes" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'notes' THEN NULLIF(BTRIM(COALESCE(p_updates->>'notes', '')), '') ELSE "notes" END,
    "imageUrl" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'imageUrl' THEN NULLIF(BTRIM(COALESCE(p_updates->>'imageUrl', '')), '') ELSE "imageUrl" END,
    "status" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'status' THEN v_status ELSE "status" END,
    "minStockLevel" = CASE WHEN p_updates IS NOT NULL AND p_updates ? 'minStockLevel' AND NULLIF(BTRIM(COALESCE(p_updates->>'minStockLevel', '')), '') IS NOT NULL THEN GREATEST(0, (p_updates->>'minStockLevel')::INTEGER) ELSE "minStockLevel" END,
    "maxStockLevel" = CASE
      WHEN p_updates IS NOT NULL AND p_updates ? 'maxStockLevel' THEN
        CASE WHEN NULLIF(BTRIM(COALESCE(p_updates->>'maxStockLevel', '')), '') IS NOT NULL
          THEN GREATEST(0, (p_updates->>'maxStockLevel')::INTEGER)
          ELSE NULL
        END
      ELSE "maxStockLevel"
    END,
    "purchasePrice" = CASE
      WHEN p_updates IS NOT NULL AND p_updates ? 'purchasePrice' AND NULLIF(BTRIM(COALESCE(p_updates->>'purchasePrice', '')), '') IS NOT NULL
        THEN GREATEST(0, (p_updates->>'purchasePrice')::DOUBLE PRECISION)
      ELSE "purchasePrice"
    END,
    "sellingPrice" = CASE
      WHEN p_updates IS NOT NULL AND p_updates ? 'sellingPrice' AND NULLIF(BTRIM(COALESCE(p_updates->>'sellingPrice', '')), '') IS NOT NULL
        THEN GREATEST(0, (p_updates->>'sellingPrice')::DOUBLE PRECISION)
      ELSE "sellingPrice"
    END,
    "currentStock" = v_next_stock,
    "updatedAt" = v_now
  WHERE "id" = p_item_id
  RETURNING * INTO v_updated;

  RETURN QUERY SELECT 'APPLIED'::TEXT, to_jsonb(v_updated), v_tx_id, v_prev_stock, v_next_stock;
END;
$$;

-- 6. Deadlock-safe permanent delete for inventory items + ledger rows
--    Locks matching InventoryItem rows in ascending ID order before deleting.
CREATE OR REPLACE FUNCTION public.delete_inventory_items_locked(
  p_item_ids TEXT[]
)
RETURNS TABLE (
  deleted_count INTEGER,
  deleted_ids TEXT[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET TimeZone = 'UTC'
AS $$
DECLARE
  v_locked_ids TEXT[];
  v_count INTEGER := 0;
BEGIN
  IF p_item_ids IS NULL OR ARRAY_LENGTH(p_item_ids, 1) IS NULL THEN
    RETURN QUERY SELECT 0, ARRAY[]::TEXT[];
    RETURN;
  END IF;

  SELECT ARRAY_AGG("id" ORDER BY "id")
  INTO v_locked_ids
  FROM (
    SELECT "id"
    FROM public."InventoryItem"
    WHERE "id" = ANY(p_item_ids)
    ORDER BY "id"
    FOR UPDATE
  ) locked;

  IF v_locked_ids IS NULL OR ARRAY_LENGTH(v_locked_ids, 1) IS NULL THEN
    RETURN QUERY SELECT 0, ARRAY[]::TEXT[];
    RETURN;
  END IF;

  DELETE FROM public."InventoryTransaction"
  WHERE "itemId" = ANY(v_locked_ids);

  DELETE FROM public."InventoryItem"
  WHERE "id" = ANY(v_locked_ids);

  GET DIAGNOSTICS v_count = ROW_COUNT;

  RETURN QUERY SELECT v_count, v_locked_ids;
END;
$$;

-- 7. Strict privilege lockdown: service_role ONLY
REVOKE ALL ON FUNCTION public.record_inventory_stock_change(TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_inventory_stock_change(TEXT, TEXT, TEXT, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO service_role;

REVOKE ALL ON FUNCTION public.create_inventory_item_with_stock(JSONB, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_inventory_item_with_stock(JSONB, TEXT, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.update_inventory_item_locked(TEXT, JSONB, BOOLEAN, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_inventory_item_locked(TEXT, JSONB, BOOLEAN, INTEGER, TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.delete_inventory_items_locked(TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_inventory_items_locked(TEXT[]) TO service_role;

COMMIT;
