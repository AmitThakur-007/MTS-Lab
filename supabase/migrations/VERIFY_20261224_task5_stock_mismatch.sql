-- Task 5: READ-ONLY Inventory Stock Mismatch Audit Query
-- Safe to run on production or staging — contains ONLY SELECT statements.
-- Accounts for the existing schema convention where STOCK_ADJUSTMENT stores
-- unsigned quantity = ABS("newStock" - "previousStock").

-- 1. Detailed item-level mismatches (negative stock, missing initial ledger,
--    or currentStock disagreeing with latest InventoryTransaction.newStock)
WITH latest_tx AS (
  SELECT DISTINCT ON (t."itemId")
    t."itemId",
    t."id" AS latest_tx_id,
    t."type" AS latest_tx_type,
    t."newStock" AS latest_new_stock,
    t."createdAt" AS latest_tx_at
  FROM public."InventoryTransaction" t
  ORDER BY t."itemId", t."createdAt" DESC, t."id" DESC
),
tx_counts AS (
  SELECT
    t."itemId",
    COUNT(*)::INTEGER AS tx_count
  FROM public."InventoryTransaction" t
  GROUP BY t."itemId"
)
SELECT
  i."id" AS item_id,
  i."sku",
  i."name",
  i."status",
  i."currentStock" AS current_stock,
  lt.latest_new_stock,
  (i."currentStock" - lt.latest_new_stock) AS stock_diff,
  COALESCE(tc.tx_count, 0) AS tx_count,
  lt.latest_tx_id,
  lt.latest_tx_type,
  lt.latest_tx_at,
  CASE
    WHEN i."currentStock" < 0 THEN 'NEGATIVE_CURRENT_STOCK'
    WHEN lt.latest_tx_id IS NOT NULL AND i."currentStock" <> lt.latest_new_stock THEN 'CURRENT_NE_LATEST_LEDGER'
    WHEN lt.latest_tx_id IS NULL AND i."currentStock" > 0 THEN 'POSITIVE_STOCK_NO_LEDGER'
    ELSE 'OK'
  END AS issue_type
FROM public."InventoryItem" i
LEFT JOIN latest_tx lt ON lt."itemId" = i."id"
LEFT JOIN tx_counts tc ON tc."itemId" = i."id"
WHERE COALESCE(i."name", '') <> '.folder_metadata'
  AND COALESCE(i."status", '') <> 'INVENTORY_FILE'
  AND (
    i."currentStock" < 0
    OR (lt.latest_tx_id IS NOT NULL AND i."currentStock" <> lt.latest_new_stock)
    OR (lt.latest_tx_id IS NULL AND i."currentStock" > 0)
  )
ORDER BY issue_type, i."name", i."id";

-- 2. Detailed ledger chain & delta anomalies inside InventoryTransaction
WITH ordered_tx AS (
  SELECT
    t."id",
    t."itemId",
    t."type",
    t."quantity",
    t."previousStock",
    t."newStock",
    t."reason",
    t."createdAt",
    LAG(t."newStock") OVER (
      PARTITION BY t."itemId"
      ORDER BY t."createdAt" ASC, t."id" ASC
    ) AS prev_tx_new_stock
  FROM public."InventoryTransaction" t
)
SELECT
  ot."itemId" AS item_id,
  ot."id" AS transaction_id,
  ot."type",
  ot."quantity",
  ot."previousStock" AS previous_stock,
  ot."newStock" AS new_stock,
  ot.prev_tx_new_stock,
  ot."reason",
  ot."createdAt" AS created_at,
  CASE
    WHEN ot."previousStock" < 0 OR ot."newStock" < 0 OR ot."quantity" < 0 THEN 'NEGATIVE_LEDGER_VALUE'
    WHEN ot."type" = 'STOCK_IN' AND ot."newStock" <> ot."previousStock" + ot."quantity" THEN 'BAD_STOCK_IN_MATH'
    WHEN ot."type" = 'STOCK_OUT' AND ot."newStock" <> ot."previousStock" - ot."quantity" THEN 'BAD_STOCK_OUT_MATH'
    WHEN ot."type" = 'STOCK_ADJUSTMENT' AND ABS(ot."newStock" - ot."previousStock") <> ot."quantity" THEN 'BAD_ADJUSTMENT_QTY'
    WHEN ot.prev_tx_new_stock IS NOT NULL AND ot."previousStock" <> ot.prev_tx_new_stock THEN 'BROKEN_STOCK_CHAIN'
    ELSE 'OK'
  END AS anomaly_type
FROM ordered_tx ot
WHERE
  ot."previousStock" < 0
  OR ot."newStock" < 0
  OR ot."quantity" < 0
  OR (ot."type" = 'STOCK_IN' AND ot."newStock" <> ot."previousStock" + ot."quantity")
  OR (ot."type" = 'STOCK_OUT' AND ot."newStock" <> ot."previousStock" - ot."quantity")
  OR (ot."type" = 'STOCK_ADJUSTMENT' AND ABS(ot."newStock" - ot."previousStock") <> ot."quantity")
  OR (ot.prev_tx_new_stock IS NOT NULL AND ot."previousStock" <> ot.prev_tx_new_stock)
ORDER BY ot."itemId", ot."createdAt" ASC, ot."id" ASC;

-- 3. Summary counts
WITH latest_tx AS (
  SELECT DISTINCT ON (t."itemId")
    t."itemId",
    t."newStock" AS latest_new_stock
  FROM public."InventoryTransaction" t
  ORDER BY t."itemId", t."createdAt" DESC, t."id" DESC
),
ordered_tx AS (
  SELECT
    t."itemId",
    t."type",
    t."quantity",
    t."previousStock",
    t."newStock",
    LAG(t."newStock") OVER (
      PARTITION BY t."itemId"
      ORDER BY t."createdAt" ASC, t."id" ASC
    ) AS prev_tx_new_stock
  FROM public."InventoryTransaction" t
)
SELECT
  (SELECT COUNT(*) FROM public."InventoryItem" WHERE "currentStock" < 0) AS negative_stock_items,
  (SELECT COUNT(*) FROM public."InventoryItem" i JOIN latest_tx lt ON lt."itemId" = i."id"
    WHERE COALESCE(i."name", '') <> '.folder_metadata'
      AND COALESCE(i."status", '') <> 'INVENTORY_FILE'
      AND i."currentStock" <> lt.latest_new_stock) AS current_ne_latest_ledger_items,
  (SELECT COUNT(*) FROM public."InventoryItem" i LEFT JOIN latest_tx lt ON lt."itemId" = i."id"
    WHERE COALESCE(i."name", '') <> '.folder_metadata'
      AND COALESCE(i."status", '') <> 'INVENTORY_FILE'
      AND lt."itemId" IS NULL AND i."currentStock" > 0) AS positive_stock_no_ledger_items,
  (SELECT COUNT(*) FROM ordered_tx ot
    WHERE ot."previousStock" < 0 OR ot."newStock" < 0 OR ot."quantity" < 0
      OR (ot."type" = 'STOCK_IN' AND ot."newStock" <> ot."previousStock" + ot."quantity")
      OR (ot."type" = 'STOCK_OUT' AND ot."newStock" <> ot."previousStock" - ot."quantity")
      OR (ot."type" = 'STOCK_ADJUSTMENT' AND ABS(ot."newStock" - ot."previousStock") <> ot."quantity")
      OR (ot.prev_tx_new_stock IS NOT NULL AND ot."previousStock" <> ot.prev_tx_new_stock)) AS ledger_anomaly_rows;
