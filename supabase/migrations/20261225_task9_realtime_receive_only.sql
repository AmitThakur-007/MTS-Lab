-- Migration: 20261225_task9_realtime_receive_only.sql
-- Purpose: Enforce receive-only browser access and private-channel RLS policies on
--          ALL Supabase Realtime broadcast channels used by MTS Lab:
--            1. mts_app_db_changes          (public catalog/theme invalidation)
--            2. mts_staff_<24-hex HMAC>     (staff operational invalidation)
--            3. mts_admin_<24-hex HMAC>     (admin/security/revenue invalidation)
--
-- IMPORTANT NOTES:
-- 1. Both browser subscriptions (src/services/realtime.ts) and server broadcasts
--    (api/_server/services/realtimeSync.ts) MUST set `config: { private: true }`
--    so Supabase Realtime evaluates these `realtime.messages` policies and
--    appends `?private=true` on server REST `httpSend()` requests.
-- 2. All authoritative broadcasts are sent server-side using SUPABASE_SERVICE_ROLE_KEY.
--    Only `service_role` gets INSERT; `anon` and `authenticated` only get SELECT
--    (no INSERT, UPDATE, or DELETE policies -> browser sends are denied by RLS).
-- 3. Auth-model caveat for staff/admin channels:
--    The browser currently authenticates with the app's custom JWT and does NOT
--    call `supabase.auth.setSession()` or `supabase.realtime.setAuth()`.
--    Therefore ALL browser Realtime sockets connect as Postgres role `anon`.
--    The staff/admin SELECT policies allow `anon, authenticated` scoped strictly
--    to valid 24-hex HMAC topic names (`^mts_staff_[0-9a-f]{24}$` and
--    `^mts_admin_[0-9a-f]{24}$`) so disabling "Allow public access" will NOT
--    break dashboard live updates. Those two channels rely on their unguessable
--    96-bit HMAC names (issued only by authenticated GET /api/events/channels)
--    and carry only minimal non-PII invalidation IDs. Upgrading them to
--    DB-verified `TO authenticated` role checks requires passing a Supabase Auth
--    JWT to the browser (separate auth-flow task).
-- 4. Apply this migration and deploy the `private: true` client+server code
--    BEFORE disabling "Allow public access" in
--    Supabase Dashboard -> Realtime -> Settings.

BEGIN;

ALTER TABLE realtime.messages ENABLE ROW LEVEL SECURITY;

-- Clean up any previous policy names (idempotent)
DROP POLICY IF EXISTS "Allow public receive on mts_app_db_changes" ON realtime.messages;
DROP POLICY IF EXISTS "Allow service_role broadcast on mts_app_db_changes" ON realtime.messages;
DROP POLICY IF EXISTS "Deny browser send on mts_app_db_changes" ON realtime.messages;
DROP POLICY IF EXISTS "Allow receive on mts_staff hmac channels" ON realtime.messages;
DROP POLICY IF EXISTS "Allow service_role broadcast on mts_staff hmac channels" ON realtime.messages;
DROP POLICY IF EXISTS "Allow receive on mts_admin hmac channels" ON realtime.messages;
DROP POLICY IF EXISTS "Allow service_role broadcast on mts_admin hmac channels" ON realtime.messages;

-- 1. Public catalog/theme invalidation channel: mts_app_db_changes (receive-only for browsers)
CREATE POLICY "Allow public receive on mts_app_db_changes"
  ON realtime.messages
  FOR SELECT
  TO anon, authenticated
  USING (
    extension = 'broadcast'
    AND (SELECT realtime.topic()) = 'mts_app_db_changes'
  );

CREATE POLICY "Allow service_role broadcast on mts_app_db_changes"
  ON realtime.messages
  FOR INSERT
  TO service_role
  WITH CHECK (
    extension = 'broadcast'
    AND (SELECT realtime.topic()) = 'mts_app_db_changes'
  );

-- 2. Staff operational channel: mts_staff_<24-hex HMAC> (receive-only for browsers)
CREATE POLICY "Allow receive on mts_staff hmac channels"
  ON realtime.messages
  FOR SELECT
  TO anon, authenticated
  USING (
    extension = 'broadcast'
    AND (SELECT realtime.topic()) ~ '^mts_staff_[0-9a-f]{24}$'
  );

CREATE POLICY "Allow service_role broadcast on mts_staff hmac channels"
  ON realtime.messages
  FOR INSERT
  TO service_role
  WITH CHECK (
    extension = 'broadcast'
    AND (SELECT realtime.topic()) ~ '^mts_staff_[0-9a-f]{24}$'
  );

-- 3. Admin/security/revenue channel: mts_admin_<24-hex HMAC> (receive-only for browsers)
CREATE POLICY "Allow receive on mts_admin hmac channels"
  ON realtime.messages
  FOR SELECT
  TO anon, authenticated
  USING (
    extension = 'broadcast'
    AND (SELECT realtime.topic()) ~ '^mts_admin_[0-9a-f]{24}$'
  );

CREATE POLICY "Allow service_role broadcast on mts_admin hmac channels"
  ON realtime.messages
  FOR INSERT
  TO service_role
  WITH CHECK (
    extension = 'broadcast'
    AND (SELECT realtime.topic()) ~ '^mts_admin_[0-9a-f]{24}$'
  );

COMMIT;
