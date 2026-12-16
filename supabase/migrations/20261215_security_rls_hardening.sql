-- ============================================================================
-- MTS Lab Phase 2 Security Remediation — VULN-007: Supabase RLS Hardening
-- File: supabase/migrations/20261215_security_rls_hardening.sql
--
-- IMPORTANT:
--   - Do NOT auto-execute against production without backup & staging verification.
--   - Table list is derived directly from prisma/schema.prisma (44 models).
--   - Access Inventory Verified Against Codebase:
--       * Frontend (src/) makes ZERO direct PostgREST (.from), RPC (.rpc), or
--         Supabase Storage (.storage) calls.
--       * Frontend Realtime uses Supabase Realtime Broadcast WebSockets
--         (channel 'mts_app_db_changes' + HMAC-scoped staff/admin channels),
--         which do not read public PostgreSQL tables directly.
--       * All public storefront, banner, slide, price, theme, and /api/track
--         operations execute server-side via Express/Vercel using
--         SUPABASE_SERVICE_ROLE_KEY (service_role).
-- ============================================================================

BEGIN;

-- 1. Ensure schema usage is explicit (public schema retained for Supabase Auth/Realtime internals;
--    direct table/sequence privileges for anon & authenticated are revoked below).
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA public TO service_role;

-- 2. Enable Row-Level Security, force least-privilege grants, and install explicit
--    service_role-only policies across all 44 application tables in public.
DO $$
DECLARE
  tbl TEXT;
  app_tables TEXT[] := ARRAY[
    'User',
    'ApprovedDevice',
    'AccessRequest',
    'PasswordResetToken',
    'OTPVerification',
    'LoginActivity',
    'Session',
    'Branch',
    'ShopCategory',
    'Product',
    'ShopMedia',
    'ShopBanner',
    'ShopEnquiry',
    'ShopSettings',
    'ShopRedirect',
    'InventoryCategory',
    'InventoryItem',
    'InventoryTransaction',
    'Customer',
    'Repair',
    'RepairLog',
    'TechnicianNote',
    'Payment',
    'AuditLog',
    'Notification',
    'RepairTransferRequest',
    'AppletShare',
    'RepairPrice',
    'HomeSlide',
    'BatteryWarranty',
    'BatteryWarrantyClaim',
    'Attendance',
    'AttendanceAuditLog',
    'RepairRelatedDamage',
    'RepairRelatedDamageAudit',
    'UnitEconomicsRecord',
    'FixedOverheadExpense',
    'OverheadAllocationConfig',
    'OverheadAllocationItem',
    'FinancialPeriodSnapshot',
    'FinancialAuditEvent',
    'BannerCategory',
    'PromotionalBanner',
    'SlideshowSettings'
  ];
  pol_name TEXT;
BEGIN
  FOREACH tbl IN ARRAY app_tables LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      -- Enable RLS (idempotent)
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

      -- Revoke all direct table privileges from PUBLIC, anon, and authenticated
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', tbl);

      -- Preserve full operational access for backend service_role & postgres
      EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', tbl);

      -- Remove any legacy overly-permissive policies on this table
      FOR pol_name IN
        SELECT policyname
        FROM pg_policies
        WHERE schemaname = 'public'
          AND tablename = tbl
      LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol_name, tbl);
      END LOOP;

      -- Explicit service_role policy (zero permissive policies for anon/authenticated)
      EXECUTE format(
        'CREATE POLICY %I ON public.%I AS PERMISSIVE FOR ALL TO service_role USING (true) WITH CHECK (true)',
        'service_role_full_access_' || lower(tbl),
        tbl
      );
    END IF;
  END LOOP;
END
$$;

-- 3. Also lock down Prisma migration metadata table if present in public
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    ALTER TABLE public._prisma_migrations ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public._prisma_migrations FROM PUBLIC, anon, authenticated;
    GRANT ALL ON TABLE public._prisma_migrations TO service_role;
    DROP POLICY IF EXISTS service_role_full_access_prisma_migrations ON public._prisma_migrations;
    CREATE POLICY service_role_full_access_prisma_migrations
      ON public._prisma_migrations
      AS PERMISSIVE
      FOR ALL
      TO service_role
      USING (true)
      WITH CHECK (true);
  END IF;
END
$$;

-- 4. Revoke direct sequence privileges in public from PUBLIC, anon, and authenticated
DO $$
DECLARE
  seq_rec RECORD;
BEGIN
  FOR seq_rec IN
    SELECT sequence_schema, sequence_name
    FROM information_schema.sequences
    WHERE sequence_schema = 'public'
  LOOP
    EXECUTE format(
      'REVOKE ALL ON SEQUENCE %I.%I FROM PUBLIC, anon, authenticated',
      seq_rec.sequence_schema,
      seq_rec.sequence_name
    );
    EXECUTE format(
      'GRANT ALL ON SEQUENCE %I.%I TO service_role',
      seq_rec.sequence_schema,
      seq_rec.sequence_name
    );
  END LOOP;
END
$$;

-- 5. Harden non-extension public functions (especially SECURITY DEFINER routines):
--    - Enforce safe search_path = public, pg_temp
--    - Revoke EXECUTE from PUBLIC, anon, authenticated; grant EXECUTE to service_role
DO $$
DECLARE
  fn_rec RECORD;
BEGIN
  FOR fn_rec IN
    SELECT
      p.oid,
      n.nspname AS schema_name,
      p.proname AS func_name,
      pg_get_function_identity_arguments(p.oid) AS arg_list,
      p.prosecdef AS is_secdef
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prokind IN ('f', 'p')
      -- Skip functions owned by installed extensions (e.g. pgcrypto, uuid-ossp)
      AND NOT EXISTS (
        SELECT 1
        FROM pg_depend d
        WHERE d.objid = p.oid
          AND d.deptype = 'e'
      )
      -- Only alter routines owned by the executing role (or skip safely if Supabase-managed)
      AND pg_get_userbyid(p.proowner) = current_user
  LOOP
    BEGIN
      IF fn_rec.is_secdef THEN
        EXECUTE format(
          'ALTER FUNCTION %I.%I(%s) SET search_path = public, pg_temp',
          fn_rec.schema_name,
          fn_rec.func_name,
          fn_rec.arg_list
        );
      END IF;

      EXECUTE format(
        'REVOKE ALL ON FUNCTION %I.%I(%s) FROM PUBLIC, anon, authenticated',
        fn_rec.schema_name,
        fn_rec.func_name,
        fn_rec.arg_list
      );
      EXECUTE format(
        'GRANT EXECUTE ON FUNCTION %I.%I(%s) TO service_role',
        fn_rec.schema_name,
        fn_rec.func_name,
        fn_rec.arg_list
      );
    EXCEPTION WHEN insufficient_privilege THEN
      RAISE NOTICE 'Skipping routine %.%(%) due to ownership restrictions',
        fn_rec.schema_name, fn_rec.func_name, fn_rec.arg_list;
    END;
  END LOOP;
END
$$;

-- 6. Apply default future privilege hardening for objects created by the current migration role
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO service_role;

COMMIT;
