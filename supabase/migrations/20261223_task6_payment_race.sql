-- Task 6: Atomic Repair Payment Locking, Idempotency Key & Safe Repair Writers
-- Additive, idempotent migration. Apply BEFORE deploying updated API code.
-- Untested against live PostgreSQL in this environment (no local psql available).
--
-- What this migration does:
--   1. Adds nullable "idempotencyKey" TEXT to public."Payment" with a partial
--      unique index (WHERE "idempotencyKey" IS NOT NULL) so legacy rows and
--      old browser tabs sending no key continue to work unchanged.
--   2. Adds service_role-only SECURITY DEFINER RPCs (SET search_path = public, pg_temp):
--        - public.record_repair_payment(...)
--        - public.create_repair_with_payment(...)
--        - public.update_repair_locked(...)
--        - public.delete_repairs_locked(...)
--   3. Always locks public."Repair" FOR UPDATE (sorted ORDER BY "id" for bulk
--      deletes to prevent deadlocks) before reading/writing Payment totals or
--      recomputing paymentStatus.
--   4. Preserves existing rounding (round half away from zero to 2 decimals for
--      positive amounts), status calculation, overpayment allowance, and 10s
--      duplicate guard (for keyless requests from old browser tabs).

BEGIN;

-- 1. Idempotency key column + partial unique index (NULL allowed for legacy/old tabs)
ALTER TABLE public."Payment"
  ADD COLUMN IF NOT EXISTS "idempotencyKey" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "Payment_idempotencyKey_key"
  ON public."Payment" ("idempotencyKey")
  WHERE "idempotencyKey" IS NOT NULL;

-- Ensure existing RLS remains enforced on Payment (idempotent no-op if already enabled)
ALTER TABLE public."Payment" ENABLE ROW LEVEL SECURITY;

-- 2. Atomic payment recorder: locks Repair row FOR UPDATE, enforces idempotency key
--    (replay on identical repair+amount, conflict on different repair or amount),
--    keeps legacy 10s duplicate guard for keyless requests, inserts Payment and
--    updates Repair.totalPaid / paymentStatus / advancePaid in one transaction.
CREATE OR REPLACE FUNCTION public.record_repair_payment(
  p_repair_id TEXT,
  p_payment_id TEXT,
  p_amount DOUBLE PRECISION,
  p_method TEXT,
  p_reference TEXT DEFAULT NULL,
  p_type TEXT DEFAULT 'SETTLEMENT',
  p_idempotency_key TEXT DEFAULT NULL,
  p_created_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE (
  outcome TEXT,
  payment_id TEXT,
  repair_id TEXT,
  repair_number TEXT,
  customer_name TEXT,
  amount DOUBLE PRECISION,
  method TEXT,
  reference TEXT,
  previous_total_paid DOUBLE PRECISION,
  new_total_paid DOUBLE PRECISION,
  payment_status TEXT,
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
  v_method TEXT := UPPER(BTRIM(COALESCE(p_method, 'CASH')));
  v_type TEXT := UPPER(BTRIM(COALESCE(p_type, 'SETTLEMENT')));
  v_ref TEXT := NULLIF(BTRIM(COALESCE(p_reference, '')), '');
  v_amount DOUBLE PRECISION;
  v_repair public."Repair"%ROWTYPE;
  v_existing_payment public."Payment"%ROWTYPE;
  v_replay_repair public."Repair"%ROWTYPE;
  v_current_paid DOUBLE PRECISION;
  v_current_est DOUBLE PRECISION;
  v_new_total_paid DOUBLE PRECISION;
  v_new_status TEXT;
  v_new_advance_paid DOUBLE PRECISION;
  v_dup_exists BOOLEAN := FALSE;
BEGIN
  -- Input validation
  IF p_repair_id IS NULL OR BTRIM(p_repair_id) = '' OR p_payment_id IS NULL OR BTRIM(p_payment_id) = '' THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::TEXT, p_repair_id, NULL::TEXT, NULL::TEXT,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TEXT, NULL::DOUBLE PRECISION,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF p_amount IS NULL OR p_amount <> p_amount OR p_amount <= 0 OR p_amount > 100000000 THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::TEXT, p_repair_id, NULL::TEXT, NULL::TEXT,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TEXT, NULL::DOUBLE PRECISION,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_method NOT IN ('CASH', 'ESEWA', 'KHALTI', 'BANK', 'BANK_TRANSFER', 'CARD', 'OTHER') THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::TEXT, p_repair_id, NULL::TEXT, NULL::TEXT,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TEXT, NULL::DOUBLE PRECISION,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_type NOT IN ('SETTLEMENT', 'ADVANCE', 'PARTIAL') THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::TEXT, p_repair_id, NULL::TEXT, NULL::TEXT,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TEXT, NULL::DOUBLE PRECISION,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF (v_idem_key IS NOT NULL AND LENGTH(v_idem_key) > 128)
     OR (v_ref IS NOT NULL AND LENGTH(v_ref) > 120) THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::TEXT, p_repair_id, NULL::TEXT, NULL::TEXT,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TEXT, NULL::DOUBLE PRECISION,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Matches roundFinancial(value, 2) half-away-from-zero for positive values
  v_amount := ROUND((p_amount)::numeric, 2)::double precision;
  IF v_amount <= 0 THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::TEXT, p_repair_id, NULL::TEXT, NULL::TEXT,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TEXT, NULL::DOUBLE PRECISION,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Fast-path idempotency check for sequential retries
  IF v_idem_key IS NOT NULL THEN
    SELECT * INTO v_existing_payment
    FROM public."Payment"
    WHERE "idempotencyKey" = v_idem_key
    LIMIT 1;

    IF FOUND THEN
      IF v_existing_payment."repairId" <> p_repair_id
         OR ROUND((v_existing_payment."amount")::numeric, 2)::double precision <> v_amount THEN
        RETURN QUERY SELECT
          'IDEMPOTENCY_CONFLICT'::TEXT,
          v_existing_payment."id",
          NULL::TEXT,
          NULL::TEXT,
          NULL::TEXT,
          ROUND((v_existing_payment."amount")::numeric, 2)::double precision,
          v_existing_payment."method",
          v_existing_payment."reference",
          NULL::DOUBLE PRECISION,
          NULL::DOUBLE PRECISION,
          NULL::TEXT,
          v_existing_payment."createdAt"::TIMESTAMPTZ;
        RETURN;
      END IF;

      SELECT * INTO v_replay_repair
      FROM public."Repair"
      WHERE "id" = v_existing_payment."repairId";

      RETURN QUERY SELECT
        'IDEMPOTENT_REPLAY'::TEXT,
        v_existing_payment."id",
        v_existing_payment."repairId",
        v_replay_repair."repairNumber",
        v_replay_repair."customerName",
        ROUND((v_existing_payment."amount")::numeric, 2)::double precision,
        v_existing_payment."method",
        v_existing_payment."reference",
        COALESCE(v_replay_repair."totalPaid", 0)::double precision,
        COALESCE(v_replay_repair."totalPaid", 0)::double precision,
        COALESCE(v_replay_repair."paymentStatus", 'UNPAID'),
        v_existing_payment."createdAt"::TIMESTAMPTZ;
      RETURN;
    END IF;
  END IF;

  -- Lock Repair row FOR UPDATE to serialize concurrent payments, edits, and deletes
  SELECT * INTO v_repair
  FROM public."Repair"
  WHERE "id" = p_repair_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      'NOT_FOUND'::TEXT, NULL::TEXT, p_repair_id, NULL::TEXT, NULL::TEXT,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TEXT, NULL::DOUBLE PRECISION,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Preserve existing 10-second duplicate submission guard for keyless requests (old tabs)
  IF v_idem_key IS NULL THEN
    SELECT EXISTS (
      SELECT 1
      FROM public."Payment" p
      WHERE p."repairId" = p_repair_id
        AND p."createdAt" >= (v_now - INTERVAL '10 seconds')
        AND ROUND((p."amount")::numeric, 2)::double precision = v_amount
        AND UPPER(BTRIM(COALESCE(p."method", 'CASH'))) = v_method
        AND (v_ref IS NULL OR BTRIM(COALESCE(p."reference", '')) = v_ref)
    ) INTO v_dup_exists;

    IF v_dup_exists THEN
      RETURN QUERY SELECT
        'DUPLICATE_10S'::TEXT, NULL::TEXT, p_repair_id, v_repair."repairNumber",
        v_repair."customerName", v_amount, v_method, v_ref,
        COALESCE(v_repair."totalPaid", 0)::double precision,
        COALESCE(v_repair."totalPaid", 0)::double precision,
        COALESCE(v_repair."paymentStatus", 'UNPAID'),
        NULL::TIMESTAMPTZ;
      RETURN;
    END IF;
  END IF;

  -- Compute totals and status using exact existing rules
  v_current_paid := COALESCE(v_repair."totalPaid", 0)::double precision;
  v_current_est := COALESCE(v_repair."estimatedCost", 0)::double precision;
  v_new_total_paid := ROUND((v_current_paid + v_amount)::numeric, 2)::double precision;
  v_new_status := CASE
    WHEN v_new_total_paid >= v_current_est AND v_current_est > 0 THEN 'PAID'
    WHEN v_new_total_paid > 0 THEN 'PARTIAL'
    ELSE 'UNPAID'
  END;
  v_new_advance_paid := CASE
    WHEN v_type = 'ADVANCE' AND COALESCE(v_repair."advancePaid", 0) = 0 THEN v_amount
    ELSE v_repair."advancePaid"
  END;

  -- Insert Payment row; catch concurrent same-key race cleanly
  BEGIN
    INSERT INTO public."Payment" (
      "id", "repairId", "amount", "method", "reference", "idempotencyKey", "createdAt"
    ) VALUES (
      p_payment_id, p_repair_id, v_amount, v_method, v_ref, v_idem_key, v_now
    );
  EXCEPTION WHEN unique_violation THEN
    IF v_idem_key IS NULL THEN
      RAISE;
    END IF;

    SELECT * INTO v_existing_payment
    FROM public."Payment"
    WHERE "idempotencyKey" = v_idem_key
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE;
    END IF;

    IF v_existing_payment."repairId" <> p_repair_id
       OR ROUND((v_existing_payment."amount")::numeric, 2)::double precision <> v_amount THEN
      RETURN QUERY SELECT
        'IDEMPOTENCY_CONFLICT'::TEXT,
        v_existing_payment."id",
        NULL::TEXT,
        NULL::TEXT,
        NULL::TEXT,
        ROUND((v_existing_payment."amount")::numeric, 2)::double precision,
        v_existing_payment."method",
        v_existing_payment."reference",
        NULL::DOUBLE PRECISION,
        NULL::DOUBLE PRECISION,
        NULL::TEXT,
        v_existing_payment."createdAt"::TIMESTAMPTZ;
      RETURN;
    END IF;

    SELECT * INTO v_replay_repair
    FROM public."Repair"
    WHERE "id" = v_existing_payment."repairId";

    RETURN QUERY SELECT
      'IDEMPOTENT_REPLAY'::TEXT,
      v_existing_payment."id",
      v_existing_payment."repairId",
      v_replay_repair."repairNumber",
      v_replay_repair."customerName",
      ROUND((v_existing_payment."amount")::numeric, 2)::double precision,
      v_existing_payment."method",
      v_existing_payment."reference",
      COALESCE(v_replay_repair."totalPaid", 0)::double precision,
      COALESCE(v_replay_repair."totalPaid", 0)::double precision,
      COALESCE(v_replay_repair."paymentStatus", 'UNPAID'),
      v_existing_payment."createdAt"::TIMESTAMPTZ;
    RETURN;
  END;

  -- Update Repair row inside the same transaction
  UPDATE public."Repair"
  SET "totalPaid" = v_new_total_paid,
      "paymentStatus" = v_new_status,
      "advancePaid" = v_new_advance_paid,
      "updatedAt" = v_now
  WHERE "id" = p_repair_id;

  RETURN QUERY SELECT
    'RECORDED'::TEXT,
    p_payment_id,
    p_repair_id,
    v_repair."repairNumber",
    v_repair."customerName",
    v_amount,
    v_method,
    v_ref,
    v_current_paid,
    v_new_total_paid,
    v_new_status,
    v_now;
END;
$$;

-- 3. Atomic Repair creation (+ optional intake advance Payment via record_repair_payment).
--    p_create_payment_row = FALSE preserves existing Excel-import / courier-in behavior
--    while keeping all Repair creation writers routed through the same SQL function.
--    Dynamic INSERT is restricted to an explicit column allowlist intersected with
--    pg_attribute, with all identifiers quoted via %I and all values parameterized via USING.
CREATE OR REPLACE FUNCTION public.create_repair_with_payment(
  p_repair JSONB,
  p_payment_id TEXT DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'CASH',
  p_payment_reference TEXT DEFAULT 'Intake Advance Deposit',
  p_create_payment_row BOOLEAN DEFAULT TRUE
)
RETURNS TABLE (
  repair JSONB,
  payment_id TEXT,
  payment_created BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET TimeZone = 'UTC'
AS $$
DECLARE
  v_now TIMESTAMPTZ := NOW();
  v_payload JSONB;
  v_row public."Repair"%ROWTYPE;
  v_adv DOUBLE PRECISION;
  v_est DOUBLE PRECISION;
  v_pay_id TEXT;
  v_pay_result RECORD;
  v_payment_created BOOLEAN := FALSE;
  v_created_at TIMESTAMPTZ;
  v_cols TEXT;
  v_vals TEXT;
  v_allowed_insert_cols CONSTANT TEXT[] := ARRAY[
    'id', 'repairNumber', 'customerId', 'customerName', 'customerPhone',
    'customerEmail', 'customerAddress', 'deviceBrand', 'deviceModel',
    'imeiNumber', 'deviceColor', 'deviceCondition', 'conditionNotes',
    'problemDescription', 'accessoriesReceived', 'estimatedCost', 'advancePaid',
    'totalPaid', 'paymentStatus', 'status', 'priority', 'technicianId',
    'assignedAt', 'assignedById', 'assignedByName', 'branchId',
    'expectedCompletionDate', 'remarks', 'receivingMethod', 'isCourierIn',
    'courierCompany', 'courierTrackingNumber', 'courierDate', 'courierReceivedDate',
    'courierInPickupDate', 'courierInStatus', 'courierStatus', 'courierInCharge',
    'courierInPaymentStatus', 'courierArchived', 'senderName', 'senderPhone',
    'senderWhatsapp', 'originDistrict', 'originAddress', 'courierNotes',
    'hasBatteryWarranty', 'batteryWarrantyPeriod', 'batteryType', 'batteryHealth',
    'batterySerial', 'batteryWarrantyExpiry', 'warrantyTerms',
    'createdById', 'createdAt', 'updatedAt'
  ];
BEGIN
  IF p_repair IS NULL OR jsonb_typeof(p_repair) <> 'object' THEN
    RAISE EXCEPTION 'p_repair must be a non-null JSON object';
  END IF;

  v_payload := p_repair;
  IF NULLIF(BTRIM(COALESCE(v_payload->>'id', '')), '') IS NULL THEN
    RAISE EXCEPTION 'Repair id is required';
  END IF;

  v_est := GREATEST(0, COALESCE((v_payload->>'estimatedCost')::double precision, 0));
  v_adv := GREATEST(0, COALESCE((v_payload->>'advancePaid')::double precision, 0));
  v_created_at := COALESCE(NULLIF(v_payload->>'createdAt', '')::TIMESTAMPTZ, v_now);

  IF p_create_payment_row THEN
    -- Insert with totalPaid=0, UNPAID; record_repair_payment sets both atomically with Payment row
    v_payload := v_payload || jsonb_build_object(
      'totalPaid', 0,
      'paymentStatus', 'UNPAID'
    );
  ELSE
    -- Preserve caller behavior (e.g., Excel import / courier-in) without creating Payment rows
    v_payload := v_payload || jsonb_build_object(
      'totalPaid', v_adv,
      'paymentStatus', CASE
        WHEN v_adv > 0 AND v_est > 0 AND v_adv >= v_est THEN 'PAID'
        WHEN v_adv > 0 THEN 'PARTIAL'
        ELSE 'UNPAID'
      END
    );
  END IF;

  IF NOT (v_payload ? 'createdAt') OR NULLIF(v_payload->>'createdAt', '') IS NULL THEN
    v_payload := v_payload || jsonb_build_object('createdAt', v_created_at);
  END IF;
  IF NOT (v_payload ? 'updatedAt') OR NULLIF(v_payload->>'updatedAt', '') IS NULL THEN
    v_payload := v_payload || jsonb_build_object('updatedAt', v_now);
  END IF;

  v_row := jsonb_populate_record(NULL::public."Repair", v_payload);

  -- Only insert allowlisted columns that exist on public."Repair" and are present in v_payload
  -- so omitted columns keep their PostgreSQL DEFAULT values and unexpected columns are rejected.
  SELECT
    string_agg(format('%I', a.attname), ', ' ORDER BY a.attnum),
    string_agg(format('($1).%I', a.attname), ', ' ORDER BY a.attnum)
  INTO v_cols, v_vals
  FROM pg_attribute a
  WHERE a.attrelid = 'public."Repair"'::regclass
    AND a.attnum > 0
    AND NOT a.attisdropped
    AND a.attname = ANY(v_allowed_insert_cols)
    AND (v_payload ? a.attname);

  IF v_cols IS NULL THEN
    RAISE EXCEPTION 'No valid Repair columns provided';
  END IF;

  EXECUTE format('INSERT INTO public."Repair" (%s) VALUES (%s)', v_cols, v_vals)
  USING v_row;

  IF p_create_payment_row AND v_adv > 0 THEN
    v_pay_id := COALESCE(NULLIF(BTRIM(COALESCE(p_payment_id, '')), ''), gen_random_uuid()::TEXT);
    SELECT * INTO v_pay_result
    FROM public.record_repair_payment(
      v_row."id",
      v_pay_id,
      v_adv,
      COALESCE(NULLIF(BTRIM(COALESCE(p_payment_method, '')), ''), 'CASH'),
      COALESCE(NULLIF(BTRIM(COALESCE(p_payment_reference, '')), ''), 'Intake Advance Deposit'),
      'ADVANCE',
      'intake:' || v_row."id",
      v_created_at
    );

    IF v_pay_result.outcome <> 'RECORDED' THEN
      RAISE EXCEPTION 'Failed to record intake advance payment: %', COALESCE(v_pay_result.outcome, 'UNKNOWN');
    END IF;

    v_payment_created := TRUE;
  END IF;

  SELECT * INTO v_row FROM public."Repair" WHERE "id" = v_row."id";
  RETURN QUERY SELECT to_jsonb(v_row), v_pay_id, v_payment_created;
END;
$$;

-- 4. Atomic locked Repair update: prevents stale PATCH /repairs/:id from
--    overwriting totalPaid or computing paymentStatus from stale totals.
--    Dynamic UPDATE is restricted to an explicit column allowlist (excluding
--    id, repairNumber, createdAt, createdById, and totalPaid), intersected with
--    pg_attribute, with identifiers quoted via %I and values parameterized via USING.
CREATE OR REPLACE FUNCTION public.update_repair_locked(
  p_repair_id TEXT,
  p_patch JSONB,
  p_recompute_payment_status BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (
  repair JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
SET TimeZone = 'UTC'
AS $$
DECLARE
  v_existing public."Repair"%ROWTYPE;
  v_updated public."Repair"%ROWTYPE;
  v_clean_patch JSONB;
  v_next_est DOUBLE PRECISION;
  v_next_paid DOUBLE PRECISION;
  v_set_clause TEXT;
  v_allowed_update_cols CONSTANT TEXT[] := ARRAY[
    'customerId', 'customerName', 'customerPhone', 'customerEmail', 'customerAddress',
    'deviceBrand', 'deviceModel', 'imeiNumber', 'deviceColor', 'deviceCondition',
    'conditionNotes', 'problemDescription', 'accessoriesReceived',
    'estimatedCost', 'advancePaid', 'paymentStatus',
    'status', 'priority', 'priorityUpdatedAt', 'technicianId', 'branchId',
    'expectedCompletionDate', 'remarks', 'partsUsed', 'repairImages',
    'managerUpdatedAt', 'managerUpdatedBy', 'receivingMethod', 'isCourierIn',
    'courierCompany', 'courierTrackingNumber', 'courierDate', 'courierReceivedDate',
    'courierInPickupDate', 'courierInStatus', 'courierStatus', 'courierInCharge',
    'courierInPaymentStatus', 'courierNotes', 'senderName', 'senderPhone',
    'senderWhatsapp', 'originDistrict', 'originAddress', 'isCourierOut',
    'returnCourierCompany', 'returnCourierTrackingNumber', 'returnCourierDispatchDate',
    'courierOutDeliveredDate', 'courierOutStatus', 'courierOutCharge',
    'courierOutPaymentStatus', 'destinationDistrict', 'destinationAddress',
    'receiverName', 'receiverPhone', 'receiverWhatsapp', 'returnCourierNotes',
    'isReturnCourierDispatched', 'returnCourierDispatchedAt',
    'returnCourierDispatchedById', 'returnCourierDispatchedByName',
    'courierArchived', 'assignedAt', 'assignedById', 'assignedByName',
    'hasBatteryWarranty', 'batteryWarrantyPeriod', 'batteryType', 'batteryHealth',
    'batterySerial', 'batteryWarrantyExpiry', 'warrantyTerms', 'updatedAt'
  ];
BEGIN
  IF p_repair_id IS NULL OR BTRIM(p_repair_id) = '' THEN
    RETURN;
  END IF;

  SELECT * INTO v_existing
  FROM public."Repair"
  WHERE "id" = p_repair_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  -- Explicitly strip immutable and ledger-owned columns before populating record
  v_clean_patch := COALESCE(p_patch, '{}'::jsonb) - 'id' - 'repairNumber' - 'createdAt' - 'createdById' - 'totalPaid';
  IF jsonb_typeof(v_clean_patch) <> 'object' THEN
    RAISE EXCEPTION 'p_patch must be a JSON object';
  END IF;

  v_updated := jsonb_populate_record(v_existing, v_clean_patch);

  IF p_recompute_payment_status THEN
    -- Always derive paid amount from the locked Repair row totalPaid so stale edits
    -- (including old tabs sending advancePaid) cannot downgrade paymentStatus.
    v_next_est := COALESCE(v_updated."estimatedCost", 0)::double precision;
    v_next_paid := COALESCE(v_existing."totalPaid", v_existing."advancePaid", 0)::double precision;

    IF v_next_paid <= 0 THEN
      v_updated."paymentStatus" := 'UNPAID';
    ELSIF v_next_est > 0 AND v_next_paid >= v_next_est THEN
      v_updated."paymentStatus" := 'PAID';
    ELSE
      v_updated."paymentStatus" := 'PARTIAL';
    END IF;

    v_clean_patch := v_clean_patch || jsonb_build_object('paymentStatus', v_updated."paymentStatus");
  END IF;

  IF NOT (v_clean_patch ? 'updatedAt') OR v_updated."updatedAt" IS NULL THEN
    v_updated."updatedAt" := NOW();
    v_clean_patch := v_clean_patch || jsonb_build_object('updatedAt', v_updated."updatedAt");
  END IF;

  -- Build parameterized SET list strictly from allowlisted real public."Repair" columns
  SELECT string_agg(format('%I = ($1).%I', a.attname, a.attname), ', ' ORDER BY a.attnum)
  INTO v_set_clause
  FROM pg_attribute a
  WHERE a.attrelid = 'public."Repair"'::regclass
    AND a.attnum > 0
    AND NOT a.attisdropped
    AND a.attname = ANY(v_allowed_update_cols)
    AND (v_clean_patch ? a.attname);

  IF v_set_clause IS NOT NULL THEN
    EXECUTE format('UPDATE public."Repair" SET %s WHERE "id" = $2', v_set_clause)
    USING v_updated, p_repair_id;
  END IF;

  SELECT * INTO v_updated FROM public."Repair" WHERE "id" = p_repair_id;
  RETURN QUERY SELECT to_jsonb(v_updated);
END;
$$;

-- 5. Atomic locked delete for single/bulk Repair deletion and batch intake rollback.
--    Locks Repair rows in sorted id order to prevent deadlocks and Payment orphan races.
CREATE OR REPLACE FUNCTION public.delete_repairs_locked(
  p_repair_ids TEXT[]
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
  v_ids TEXT[];
  v_deleted_ids TEXT[];
BEGIN
  IF p_repair_ids IS NULL OR array_length(p_repair_ids, 1) IS NULL THEN
    RETURN QUERY SELECT 0, ARRAY[]::TEXT[];
    RETURN;
  END IF;

  SELECT ARRAY_AGG(DISTINCT x ORDER BY x)
  INTO v_ids
  FROM UNNEST(p_repair_ids) AS x
  WHERE x IS NOT NULL AND BTRIM(x) <> '';

  IF v_ids IS NULL OR array_length(v_ids, 1) IS NULL THEN
    RETURN QUERY SELECT 0, ARRAY[]::TEXT[];
    RETURN;
  END IF;

  -- Lock matching Repair rows in deterministic sorted order to prevent deadlocks
  PERFORM 1
  FROM public."Repair"
  WHERE "id" = ANY(v_ids)
  ORDER BY "id"
  FOR UPDATE;

  DELETE FROM public."RepairLog" WHERE "repairId" = ANY(v_ids);
  DELETE FROM public."TechnicianNote" WHERE "repairId" = ANY(v_ids);
  DELETE FROM public."Payment" WHERE "repairId" = ANY(v_ids);

  -- Preserve independent BatteryWarranty Hub records
  UPDATE public."BatteryWarranty"
  SET "repairId" = NULL,
      "updatedAt" = NOW()
  WHERE "repairId" = ANY(v_ids);

  WITH deleted AS (
    DELETE FROM public."Repair"
    WHERE "id" = ANY(v_ids)
    RETURNING "id"
  )
  SELECT COALESCE(ARRAY_AGG("id" ORDER BY "id"), ARRAY[]::TEXT[])
  INTO v_deleted_ids
  FROM deleted;

  RETURN QUERY SELECT COALESCE(array_length(v_deleted_ids, 1), 0), v_deleted_ids;
END;
$$;

-- 5.5 Append-only payment adjustment RPC (SUPER_ADMIN / ADMIN only via API).
--     Never modifies or deletes existing Payment rows; always inserts a new signed
--     Payment adjustment row while locking Repair FOR UPDATE. Requires a non-empty
--     reason and idempotency key, and rejects any adjustment that would drop totalPaid < 0.
--     Zero dynamic SQL (no EXECUTE).
CREATE OR REPLACE FUNCTION public.record_repair_payment_adjustment(
  p_repair_id TEXT,
  p_payment_id TEXT,
  p_amount DOUBLE PRECISION,
  p_method TEXT DEFAULT 'OTHER',
  p_reason TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_created_at TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE (
  outcome TEXT,
  payment_id TEXT,
  repair_id TEXT,
  repair_number TEXT,
  customer_name TEXT,
  amount DOUBLE PRECISION,
  method TEXT,
  reference TEXT,
  previous_total_paid DOUBLE PRECISION,
  new_total_paid DOUBLE PRECISION,
  payment_status TEXT,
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
  v_reason TEXT := NULLIF(BTRIM(COALESCE(p_reason, '')), '');
  v_method TEXT := UPPER(BTRIM(COALESCE(p_method, 'OTHER')));
  v_ref TEXT;
  v_amount DOUBLE PRECISION;
  v_repair public."Repair"%ROWTYPE;
  v_existing_payment public."Payment"%ROWTYPE;
  v_replay_repair public."Repair"%ROWTYPE;
  v_current_paid DOUBLE PRECISION;
  v_current_est DOUBLE PRECISION;
  v_new_total_paid DOUBLE PRECISION;
  v_new_status TEXT;
BEGIN
  IF p_repair_id IS NULL OR BTRIM(p_repair_id) = ''
     OR p_payment_id IS NULL OR BTRIM(p_payment_id) = ''
     OR v_reason IS NULL OR LENGTH(v_reason) > 500
     OR v_idem_key IS NULL OR LENGTH(v_idem_key) > 128 THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::TEXT, p_repair_id, NULL::TEXT, NULL::TEXT,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TEXT, NULL::DOUBLE PRECISION,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF p_amount IS NULL OR p_amount <> p_amount OR p_amount = 0 OR ABS(p_amount) > 100000000 THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::TEXT, p_repair_id, NULL::TEXT, NULL::TEXT,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TEXT, NULL::DOUBLE PRECISION,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF v_method NOT IN ('CASH', 'ESEWA', 'KHALTI', 'BANK', 'BANK_TRANSFER', 'CARD', 'OTHER') THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::TEXT, p_repair_id, NULL::TEXT, NULL::TEXT,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TEXT, NULL::DOUBLE PRECISION,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Matches roundFinancial(value, 2) half-away-from-zero for both positive and negative values
  v_amount := ROUND((p_amount)::numeric, 2)::double precision;
  IF v_amount = 0 THEN
    RETURN QUERY SELECT
      'INVALID_INPUT'::TEXT, NULL::TEXT, p_repair_id, NULL::TEXT, NULL::TEXT,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TEXT, NULL::DOUBLE PRECISION,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  v_ref := LEFT('ADJ: ' || v_reason, 120);

  -- Fast-path idempotency check
  SELECT * INTO v_existing_payment
  FROM public."Payment"
  WHERE "idempotencyKey" = v_idem_key
  LIMIT 1;

  IF FOUND THEN
    IF v_existing_payment."repairId" <> p_repair_id
       OR ROUND((v_existing_payment."amount")::numeric, 2)::double precision <> v_amount THEN
      RETURN QUERY SELECT
        'IDEMPOTENCY_CONFLICT'::TEXT,
        v_existing_payment."id",
        NULL::TEXT, NULL::TEXT, NULL::TEXT,
        ROUND((v_existing_payment."amount")::numeric, 2)::double precision,
        v_existing_payment."method",
        v_existing_payment."reference",
        NULL::DOUBLE PRECISION, NULL::DOUBLE PRECISION, NULL::TEXT,
        v_existing_payment."createdAt"::TIMESTAMPTZ;
      RETURN;
    END IF;

    SELECT * INTO v_replay_repair
    FROM public."Repair"
    WHERE "id" = v_existing_payment."repairId";

    RETURN QUERY SELECT
      'IDEMPOTENT_REPLAY'::TEXT,
      v_existing_payment."id",
      v_existing_payment."repairId",
      v_replay_repair."repairNumber",
      v_replay_repair."customerName",
      ROUND((v_existing_payment."amount")::numeric, 2)::double precision,
      v_existing_payment."method",
      v_existing_payment."reference",
      COALESCE(v_replay_repair."totalPaid", 0)::double precision,
      COALESCE(v_replay_repair."totalPaid", 0)::double precision,
      COALESCE(v_replay_repair."paymentStatus", 'UNPAID'),
      v_existing_payment."createdAt"::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Lock Repair row FOR UPDATE
  SELECT * INTO v_repair
  FROM public."Repair"
  WHERE "id" = p_repair_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT
      'NOT_FOUND'::TEXT, NULL::TEXT, p_repair_id, NULL::TEXT, NULL::TEXT,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TEXT, NULL::DOUBLE PRECISION,
      NULL::DOUBLE PRECISION, NULL::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Re-check idempotency key after acquiring the Repair lock and before the
  -- below-zero guard so a concurrent duplicate of a valid negative adjustment
  -- returns IDEMPOTENT_REPLAY (or IDEMPOTENCY_CONFLICT) instead of WOULD_GO_NEGATIVE.
  SELECT * INTO v_existing_payment
  FROM public."Payment"
  WHERE "idempotencyKey" = v_idem_key
  LIMIT 1;

  IF FOUND THEN
    IF v_existing_payment."repairId" <> p_repair_id
       OR ROUND((v_existing_payment."amount")::numeric, 2)::double precision <> v_amount THEN
      RETURN QUERY SELECT
        'IDEMPOTENCY_CONFLICT'::TEXT,
        v_existing_payment."id",
        NULL::TEXT, NULL::TEXT, NULL::TEXT,
        ROUND((v_existing_payment."amount")::numeric, 2)::double precision,
        v_existing_payment."method",
        v_existing_payment."reference",
        NULL::DOUBLE PRECISION, NULL::DOUBLE PRECISION, NULL::TEXT,
        v_existing_payment."createdAt"::TIMESTAMPTZ;
      RETURN;
    END IF;

    RETURN QUERY SELECT
      'IDEMPOTENT_REPLAY'::TEXT,
      v_existing_payment."id",
      v_existing_payment."repairId",
      v_repair."repairNumber",
      v_repair."customerName",
      ROUND((v_existing_payment."amount")::numeric, 2)::double precision,
      v_existing_payment."method",
      v_existing_payment."reference",
      COALESCE(v_repair."totalPaid", 0)::double precision,
      COALESCE(v_repair."totalPaid", 0)::double precision,
      COALESCE(v_repair."paymentStatus", 'UNPAID'),
      v_existing_payment."createdAt"::TIMESTAMPTZ;
    RETURN;
  END IF;

  v_current_paid := COALESCE(v_repair."totalPaid", 0)::double precision;
  v_current_est := COALESCE(v_repair."estimatedCost", 0)::double precision;
  v_new_total_paid := ROUND((v_current_paid + v_amount)::numeric, 2)::double precision;

  IF v_new_total_paid < 0 THEN
    RETURN QUERY SELECT
      'WOULD_GO_NEGATIVE'::TEXT, NULL::TEXT, p_repair_id,
      v_repair."repairNumber", v_repair."customerName",
      v_amount, v_method, v_ref,
      v_current_paid, v_current_paid,
      COALESCE(v_repair."paymentStatus", 'UNPAID'),
      NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  v_new_status := CASE
    WHEN v_new_total_paid >= v_current_est AND v_current_est > 0 THEN 'PAID'
    WHEN v_new_total_paid > 0 THEN 'PARTIAL'
    ELSE 'UNPAID'
  END;

  BEGIN
    INSERT INTO public."Payment" (
      "id", "repairId", "amount", "method", "reference", "idempotencyKey", "createdAt"
    ) VALUES (
      p_payment_id, p_repair_id, v_amount, v_method, v_ref, v_idem_key, v_now
    );
  EXCEPTION WHEN unique_violation THEN
    SELECT * INTO v_existing_payment
    FROM public."Payment"
    WHERE "idempotencyKey" = v_idem_key
    LIMIT 1;

    IF NOT FOUND THEN
      RAISE;
    END IF;

    IF v_existing_payment."repairId" <> p_repair_id
       OR ROUND((v_existing_payment."amount")::numeric, 2)::double precision <> v_amount THEN
      RETURN QUERY SELECT
        'IDEMPOTENCY_CONFLICT'::TEXT,
        v_existing_payment."id",
        NULL::TEXT, NULL::TEXT, NULL::TEXT,
        ROUND((v_existing_payment."amount")::numeric, 2)::double precision,
        v_existing_payment."method",
        v_existing_payment."reference",
        NULL::DOUBLE PRECISION, NULL::DOUBLE PRECISION, NULL::TEXT,
        v_existing_payment."createdAt"::TIMESTAMPTZ;
      RETURN;
    END IF;

    SELECT * INTO v_replay_repair
    FROM public."Repair"
    WHERE "id" = v_existing_payment."repairId";

    RETURN QUERY SELECT
      'IDEMPOTENT_REPLAY'::TEXT,
      v_existing_payment."id",
      v_existing_payment."repairId",
      v_replay_repair."repairNumber",
      v_replay_repair."customerName",
      ROUND((v_existing_payment."amount")::numeric, 2)::double precision,
      v_existing_payment."method",
      v_existing_payment."reference",
      COALESCE(v_replay_repair."totalPaid", 0)::double precision,
      COALESCE(v_replay_repair."totalPaid", 0)::double precision,
      COALESCE(v_replay_repair."paymentStatus", 'UNPAID'),
      v_existing_payment."createdAt"::TIMESTAMPTZ;
    RETURN;
  END;

  UPDATE public."Repair"
  SET "totalPaid" = v_new_total_paid,
      "paymentStatus" = v_new_status,
      "updatedAt" = v_now
  WHERE "id" = p_repair_id;

  RETURN QUERY SELECT
    'RECORDED'::TEXT,
    p_payment_id,
    p_repair_id,
    v_repair."repairNumber",
    v_repair."customerName",
    v_amount,
    v_method,
    v_ref,
    v_current_paid,
    v_new_total_paid,
    v_new_status,
    v_now;
END;
$$;

-- 6. Strict least-privilege permissions: service_role ONLY
REVOKE ALL ON FUNCTION public.record_repair_payment(TEXT, TEXT, DOUBLE PRECISION, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_repair_payment(TEXT, TEXT, DOUBLE PRECISION, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO service_role;

REVOKE ALL ON FUNCTION public.record_repair_payment_adjustment(TEXT, TEXT, DOUBLE PRECISION, TEXT, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_repair_payment_adjustment(TEXT, TEXT, DOUBLE PRECISION, TEXT, TEXT, TEXT, TIMESTAMPTZ) TO service_role;

REVOKE ALL ON FUNCTION public.create_repair_with_payment(JSONB, TEXT, TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_repair_with_payment(JSONB, TEXT, TEXT, TEXT, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.update_repair_locked(TEXT, JSONB, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_repair_locked(TEXT, JSONB, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.delete_repairs_locked(TEXT[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delete_repairs_locked(TEXT[]) TO service_role;

COMMIT;
